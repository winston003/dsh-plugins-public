'use strict';
/**
 * 探索性浏览器探针：打开 3092 play 实例，找到 Agent 大楼入口，打印 DOM/控制台诊断。
 * 用法：DSH_URL="http://127.0.0.1:3092/?token=..." node tests/browser-probe.cjs
 */
const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const { spawn } = require('node:child_process');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const chromePath = process.env.REVIEW_TEST_CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';

class CDP {
  constructor(socket) {
    this.socket = socket; this.next = 0; this.pending = new Map(); this.errors = []; this.logs = [];
    socket.addEventListener('message', (event) => {
      const m = JSON.parse(event.data);
      if (m.id) { const p = this.pending.get(m.id); if (!p) return; this.pending.delete(m.id); clearTimeout(p.timer); m.error ? p.reject(new Error(m.error.message)) : p.resolve(m.result); return; }
      if (m.method === 'Runtime.exceptionThrown') this.errors.push(m.params.exceptionDetails.text + ':' + (m.params.exceptionDetails.exception?.description || ''));
      if (m.method === 'Runtime.consoleAPICalled') this.logs.push(m.params.type + ': ' + (m.params.args || []).map((a) => a.value ?? a.description ?? '').join(' ').slice(0, 300));
      if (m.method === 'Log.entryAdded') this.logs.push('log:' + m.params.entry.level + ': ' + m.params.entry.text.slice(0, 300));
    });
  }
  call(method, params = {}) {
    const id = ++this.next;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => { this.pending.delete(id); reject(new Error('CDP timeout: ' + method)); }, 15000);
      this.pending.set(id, { resolve, reject, timer });
      this.socket.send(JSON.stringify({ id, method, params }));
    });
  }
  async eval(expression) {
    const r = await this.call('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
    return r.result.value;
  }
  async until(expression, timeout = 20000) {
    const start = Date.now();
    while (Date.now() - start < timeout) { if (await this.eval(expression)) return; await sleep(120); }
    throw new Error('Condition timeout: ' + expression);
  }
}

(async () => {
  const url = process.env.DSH_URL;
  if (!url) throw new Error('DSH_URL required');
  const temp = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), 'dsh-tower-probe-')));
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
    if (!port) throw new Error('chrome debug unavailable: ' + stderr);
    const targets = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
    socket = new WebSocket(targets.find((t) => t.type === 'page').webSocketDebuggerUrl);
    await new Promise((resolve, reject) => { socket.addEventListener('open', resolve, { once: true }); socket.addEventListener('error', reject, { once: true }); });
    const cdp = new CDP(socket);
    await cdp.call('Runtime.enable'); await cdp.call('Page.enable'); await cdp.call('Log.enable');
    await cdp.call('Emulation.setDeviceMetricsOverride', { width: 1560, height: 1000, deviceScaleFactor: 1, mobile: false });
    await cdp.call('Page.navigate', { url });
    await sleep(3000);
    const info = await cdp.eval(`(() => {
      const boot = window.__DSH_BOOT__ || null;
      const bootKeys = boot ? Object.keys(boot) : [];
      const side = document.querySelector('.dsw-sidebar, [data-testid="sidebar"], aside');
      const labels = [...document.querySelectorAll('button, [role="button"], a')]
        .map((el) => ({ text: (el.textContent || '').trim().slice(0, 40), aria: el.getAttribute('aria-label'), title: el.getAttribute('title'), cls: String(el.className || '').slice(0, 60) }))
        .filter((x) => x.aria || x.title || /大楼|tower/i.test(x.text));
      return { url: location.href, title: document.title, bootKeys, sideFound: !!side, labels: labels.slice(0, 40), bodyLen: document.body.innerHTML.length };
    })()`);
    console.log(JSON.stringify(info, null, 2));
    // 尝试点击 Agent 大楼入口
    const clicked = await cdp.eval(`(() => {
      const cand = [...document.querySelectorAll('button, [role="button"], a')].filter((el) => {
        const t = (el.textContent || '') + ' ' + (el.getAttribute('aria-label') || '') + ' ' + (el.getAttribute('title') || '');
        return /Agent 大楼|agent-tower|Agent Tower/i.test(t);
      });
      if (!cand.length) return { clicked: false, count: 0 };
      cand[0].click();
      return { clicked: true, count: cand.length, text: (cand[0].textContent || '').slice(0, 40) };
    })()`);
    console.log('click:', JSON.stringify(clicked));
    await sleep(2000);
    const after = await cdp.eval(`(() => ({ hasPanel: !!document.querySelector('.dsh-at-root'), hasCanvas: !!document.querySelector('.dsh-at-canvas-wrap canvas'), hasReview: !!document.querySelector('.dsh-at-review'), text: (document.querySelector('.dsh-at-root')?.textContent || '').slice(0, 240) }))()`);
    console.log('after click:', JSON.stringify(after, null, 2));
    console.log('errors:', JSON.stringify(cdp.errors, null, 2));
    console.log('logs:', JSON.stringify(cdp.logs.slice(-20), null, 2));
    const shot = await cdp.call('Page.captureScreenshot', { format: 'png' });
    await fs.writeFile(path.join(temp, 'shot.png'), Buffer.from(shot.data, 'base64'));
    console.log('screenshot:', path.join(temp, 'shot.png'));
    console.log('temp:', temp);
  } finally {
    socket?.close(); chrome.kill('SIGTERM');
    await new Promise((resolve) => { if (chrome.exitCode !== null) resolve(); else { chrome.once('exit', resolve); setTimeout(resolve, 3000).unref(); } });
  }
})().catch((error) => { console.error('PROBE FAILED:', error.message); process.exit(1); });
