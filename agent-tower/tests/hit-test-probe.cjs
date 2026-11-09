'use strict';
/**
 * 命中测试探针：真实鼠标坐标下，3D 面板里的按钮/楼层标签能不能被点到。
 * 用法：DSH_URL="http://127.0.0.1:3092/?token=..." node tests/hit-test-probe.cjs
 */
const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const { spawn } = require('node:child_process');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const chromePath = process.env.REVIEW_TEST_CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';

class CDP {
  constructor(socket) {
    this.socket = socket; this.next = 0; this.pending = new Map(); this.errors = [];
    socket.addEventListener('message', (event) => {
      const m = JSON.parse(event.data);
      if (m.id) { const p = this.pending.get(m.id); if (!p) return; this.pending.delete(m.id); clearTimeout(p.timer); m.error ? p.reject(new Error(m.error.message)) : p.resolve(m.result); return; }
      if (m.method === 'Runtime.exceptionThrown') this.errors.push(m.params.exceptionDetails.text + ':' + (m.params.exceptionDetails.exception?.description || ''));
    });
  }
  call(method, params = {}) {
    const id = ++this.next;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => { this.pending.delete(id); reject(new Error('CDP timeout: ' + method)); }, 20000);
      this.pending.set(id, { resolve, reject, timer });
      this.socket.send(JSON.stringify({ id, method, params }));
    });
  }
  async eval(expression) {
    const r = await this.call('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
    return r.result.value;
  }
  async until(expression, timeout = 25000) {
    const start = Date.now();
    while (Date.now() - start < timeout) { if (await this.eval(expression)) return; await sleep(120); }
    throw new Error('条件超时: ' + expression);
  }
  async mouseClick(x, y) {
    await this.call('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 });
    await this.call('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 });
    await sleep(150);
  }
  async shot(file) {
    const r = await this.call('Page.captureScreenshot', { format: 'png' });
    await fs.writeFile(file, Buffer.from(r.data, 'base64'));
  }
}

(async () => {
  const url = process.env.DSH_URL;
  if (!url) throw new Error('需要 DSH_URL');
  const temp = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), 'tower-hit-')));
  const profile = path.join(temp, 'profile');
  const chrome = spawn(chromePath, ['--headless=new', '--remote-debugging-port=0', '--remote-debugging-address=127.0.0.1', '--user-data-dir=' + profile, '--no-first-run', '--no-default-browser-check', '--disable-background-networking', '--disable-sync', '--disable-extensions', '--disable-component-update', '--disable-features=MediaRouter', 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
  let stderr = ''; chrome.stderr.on('data', (d) => { stderr = (stderr + d.toString()).slice(-2000); });
  let socket;
  try {
    let port;
    for (let i = 0; i < 150; i += 1) {
      try { port = Number((await fs.readFile(path.join(profile, 'DevToolsActivePort'), 'utf8')).split('\n')[0]); break; } catch { /* wait */ }
      await sleep(120);
    }
    if (!port) throw new Error('chrome 不可用: ' + stderr);
    const targets = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
    socket = new WebSocket(targets.find((t) => t.type === 'page').webSocketDebuggerUrl);
    await new Promise((resolve, reject) => { socket.addEventListener('open', resolve, { once: true }); socket.addEventListener('error', reject, { once: true }); });
    const cdp = new CDP(socket);
    await cdp.call('Runtime.enable'); await cdp.call('Page.enable');
    await cdp.call('Emulation.setDeviceMetricsOverride', { width: 1560, height: 1000, deviceScaleFactor: 1, mobile: false });
    await cdp.call('Page.navigate', { url });
    await cdp.until(`document.readyState === 'complete' && document.querySelectorAll('button').length > 5`);
    await cdp.eval(`(() => { const hit=[...document.querySelectorAll('button, [role="button"], a')].find((el)=>((el.textContent||'')+' '+(el.getAttribute('aria-label')||'')).includes('Agent 大楼 3D')); hit&&hit.click(); return !!hit; })()`);
    await cdp.until(`!!document.querySelector('.dsh-at-footer') && !!document.querySelector('.dsh-at-canvas-wrap canvas')`, 25000);

    // 1) 结构：画布区域里每个按钮的命中目标
    const report = await cdp.eval(`(() => {
      const canvasWrap = document.querySelector('.dsh-at-canvas-wrap');
      const stage = document.querySelector('.dsh-at-stage');
      const out = { canvasWrapRect: rect(canvasWrap), stageRect: rect(stage), layers: [], buttons: [] };
      function rect(el){ if(!el) return null; const r=el.getBoundingClientRect(); return {x:Math.round(r.x),y:Math.round(r.y),w:Math.round(r.width),h:Math.round(r.height)}; }
      // canvas-wrap 的直接子元素与 z-index / pointer-events
      for (const child of canvasWrap.children) {
        const cs = getComputedStyle(child);
        out.layers.push({ tag: child.tagName, cls: String(child.className||'').slice(0,60), zIndex: cs.zIndex, pointerEvents: cs.pointerEvents, position: cs.position, rect: rect(child) });
      }
      // canvas 元素自身
      const canvas = canvasWrap.querySelector('canvas');
      const ccs = canvas ? getComputedStyle(canvas) : null;
      out.canvas = canvas ? { zIndex: ccs.zIndex, pointerEvents: ccs.pointerEvents, position: ccs.position, rect: rect(canvas) } : null;
      // 所有可点按钮（面板内）
      const btns = [...document.querySelectorAll('.dsh-at-root button, .dsh-at-root [role="button"]')];
      for (const b of btns) {
        if (b.closest('[role="dialog"]')) continue;
        const r = b.getBoundingClientRect();
        if (!r.width || !r.height) continue;
        const cx = r.x + r.width/2, cy = r.y + r.height/2;
        const hit = document.elementFromPoint(cx, cy);
        const chain = [];
        let n = hit;
        for (let i=0;i<4 && n;i++){ chain.push(n.tagName + '.' + String(n.className||'').slice(0,40)); n = n.parentElement; }
        out.buttons.push({ text: (b.textContent||'').trim().slice(0,36), aria: b.getAttribute('aria-label'), title: b.getAttribute('title'), rect: {x:Math.round(r.x),y:Math.round(r.y),w:Math.round(r.width),h:Math.round(r.height)}, hitChain: chain, hitIsSelf: hit === b || b.contains(hit) });
      }
      return out;
    })()`);
    console.log('=== LAYERS ===');
    console.log(JSON.stringify(report.layers, null, 1));
    console.log('=== CANVAS ===', JSON.stringify(report.canvas));
    console.log('=== BUTTONS (未命中自身的问题项) ===');
    const bad = report.buttons.filter((b) => !b.hitIsSelf);
    console.log('total buttons', report.buttons.length, 'bad', bad.length);
    console.log(JSON.stringify(bad, null, 1));

    // 1.5) 定位异常标签的容器链
    const deep = await cdp.eval(`(() => {
      function rect(el){ const r=el.getBoundingClientRect(); return {x:Math.round(r.x),y:Math.round(r.y),w:Math.round(r.width),h:Math.round(r.height)}; }
      const btn = [...document.querySelectorAll('.dsh-at-root button')].find((b)=> (b.getAttribute('aria-label')||'').includes('个人智能工作台'));
      if (!btn) return { found:false };
      const chain = []; let n = btn;
      while (n && chain.length < 10) { const cs = getComputedStyle(n); chain.push({ tag:n.tagName, cls:String(n.className||'').slice(0,40), rect: rect(n), pos: cs.position, left: cs.left, top: cs.top, overflow: cs.overflow, pointerEvents: cs.pointerEvents }); n = n.parentElement; }
      return { found:true, chain, inlineLeft: btn.style.left, inlineTop: btn.style.top };
    })()`);
    console.log('=== ANOMALOUS LABEL CHAIN ===');
    console.log(JSON.stringify(deep, null, 1));

    // 2) 真实鼠标点一个楼层标签
    const floorBtn = report.buttons.find((b) => b.hitIsSelf && /F[0-9]/.test((b.aria||'') + ' ' + (b.text||'')) && b.rect.w > 0);
    console.log('floor button for mouse test:', JSON.stringify(floorBtn && { aria: floorBtn.aria, text: floorBtn.text, rect: floorBtn.rect }));
    if (floorBtn) {
      await cdp.mouseClick(floorBtn.rect.x + floorBtn.rect.w / 2, floorBtn.rect.y + floorBtn.rect.h / 2);
      await sleep(1200);
      const after = await cdp.eval(`({ floorCard: document.querySelector('.dsh-at-canvas-wrap').textContent.includes('关心什么'), backBtn: [...document.querySelectorAll('.dsh-at-root button')].map(b=>(b.textContent||'').trim()).filter(t=>/园区|返回/.test(t)), sceneText: (document.querySelector('.dsh-at-toolbar')?.textContent||'').slice(0,80) })`);
      console.log('after real mouse click on floor label:', JSON.stringify(after));
    }

    await cdp.shot(path.join(temp, 'hit.png'));
    console.log('screenshot:', path.join(temp, 'hit.png'), 'errors:', cdp.errors);
  } finally {
    socket?.close(); chrome.kill('SIGTERM');
    await new Promise((resolve) => { if (chrome.exitCode !== null) resolve(); else { chrome.once('exit', resolve); setTimeout(resolve, 2000).unref(); } });
  }
})().catch((error) => { console.error('PROBE FAILED:', error.stack || error.message); process.exit(1); });
