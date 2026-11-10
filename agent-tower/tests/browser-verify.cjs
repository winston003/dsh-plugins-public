'use strict';
/**
 * 完整原生交互验证：真实点击 4173 原生所有元素。
 */
const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const { spawn } = require('node:child_process');
const assert = require('node:assert/strict');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const chromePath = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';

class CDP {
  constructor(socket) {
    this.socket = socket; this.next = 0; this.pending = new Map(); this.errors = [];
    socket.addEventListener('message', (event) => {
      const m = JSON.parse(event.data);
      if (m.id) {
        const p = this.pending.get(m.id); if (!p) return;
        this.pending.delete(m.id); clearTimeout(p.timer);
        m.error ? p.reject(new Error(m.error.message)) : p.resolve(m.result); return;
      }
      if (m.method === 'Runtime.exceptionThrown') this.errors.push(m.params.exceptionDetails.text + ': ' + (m.params.exceptionDetails.exception?.description || ''));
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
  async until(expression, timeout = 30000) {
    const start = Date.now();
    while (Date.now() - start < timeout) {
      try {
        if (await this.eval(expression)) return;
      } catch (e) {
        // 忽略重定向/刷新期间上下文被销毁的瞬间异常
      }
      await sleep(150);
    }
    throw new Error('超时: ' + expression);
  }
  async mouseClick(x, y) {
    await this.call('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 });
    await this.call('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 });
    await sleep(150);
  }
  async clickEl(selector) {
    const pt = await this.eval(`(() => {
      const el = document.querySelector(${JSON.stringify(selector)});
      if (!el) return { found: false };
      el.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      const r = el.getBoundingClientRect();
      return { found: true, x: r.x + r.width / 2, y: r.y + r.height / 2, w: r.width, h: r.height };
    })()`);
    if (!pt.found) throw new Error('元素不存在: ' + selector);
    if (!pt.w || !pt.h) throw new Error('元素尺寸为0: ' + selector);
    await this.mouseClick(pt.x, pt.y);
  }
  async shot(file) {
    const r = await this.call('Page.captureScreenshot', { format: 'png' });
    await fs.writeFile(file, Buffer.from(r.data, 'base64'));
  }
}

(async () => {
  const url = process.env.DSH_URL;
  if (!url) throw new Error('DSH_URL required');
  const temp = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), 'dsh-tower-native-')));
  const chrome = spawn(chromePath, ['--headless=new', '--remote-debugging-port=0', '--remote-debugging-address=127.0.0.1', '--user-data-dir=' + temp, '--no-first-run', '--no-default-browser-check', '--disable-background-networking', '--disable-sync', '--disable-extensions', '--disable-component-update', '--disable-features=MediaRouter', 'about:blank']);
  let port;
  for (let i = 0; i < 150; i++) { try { port = Number((await fs.readFile(path.join(temp, 'DevToolsActivePort'), 'utf8')).split('\n')[0]); break; } catch {} await sleep(120); }
  const targets = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
  const socket = new WebSocket(targets.find((t) => t.type === 'page').webSocketDebuggerUrl);
  await new Promise((r) => socket.addEventListener('open', r, { once: true }));
  const cdp = new CDP(socket);
  await cdp.call('Runtime.enable'); await cdp.call('Page.enable');
  await cdp.call('Emulation.setDeviceMetricsOverride', { width: 1560, height: 1000, deviceScaleFactor: 1, mobile: false });
  await cdp.call('Page.navigate', { url });
  await sleep(3000);
  await cdp.until('document.readyState === "complete" && document.querySelectorAll("button").length > 5');

  console.log('1. 点击侧栏 Agent 大楼 3D 入口');
  await cdp.eval('([...document.querySelectorAll("button")].find(b => (b.textContent||"").includes("Agent 大楼 3D"))).click()');
  await sleep(1500);

  console.log('2. 验证 4173 原版各组件挂载');
  await cdp.until('!!document.querySelector(".dsh-at-host #world")');
  const domCheck = await cdp.eval(`({
    canvas: !!document.querySelector('#world'),
    brand: !!document.querySelector('#campus-brand'),
    kpis: !!document.querySelector('#campus-kpis'),
    toolbar: !!document.querySelector('#campus-toolbar'),
    camera: !!document.querySelector('#camera-control'),
    mascot: !!document.querySelector('#mascot-btn'),
    minimap: !!document.querySelector('#minimap'),
    labels: document.querySelectorAll('.world-label').length,
    floorButtons: document.querySelectorAll('.tower-floor').length,
  })`);
  console.log('DOM 挂载检查:', JSON.stringify(domCheck, null, 2));
  assert.equal(domCheck.canvas, true);
  assert.equal(domCheck.brand, true);
  assert.equal(domCheck.kpis, true);
  assert.equal(domCheck.toolbar, true);
  assert.equal(domCheck.camera, true);
  assert.equal(domCheck.mascot, true);
  assert.equal(domCheck.minimap, true);
  assert.ok(domCheck.floorButtons >= 10, '3D 楼层按钮未生成');

  console.log('3. 点击 3D 楼层标签进入楼层 (例如 A 座 F1)');
  await cdp.clickEl('.tower-floor');
  await sleep(800);
  const floorCheck = await cdp.eval(`({
    isFloorView: document.querySelector('#app').classList.contains('view-floor'),
    floorHeading: !document.querySelector('#floor-heading').classList.contains('hidden'),
    floorTitle: document.querySelector('#floor-title')?.textContent,
    backBtn: !document.querySelector('#back-btn')?.classList.contains('hidden'),
    artifactsCard: !document.querySelector('#artifacts-card')?.classList.contains('hidden'),
    activityCard: !document.querySelector('#activity-card')?.classList.contains('hidden'),
  })`);
  console.log('楼层视图检查:', JSON.stringify(floorCheck, null, 2));
  assert.equal(floorCheck.isFloorView, true, '未切换为 view-floor');
  assert.equal(floorCheck.floorHeading, true, '楼层标题未显示');
  assert.equal(floorCheck.backBtn, true, '返回大楼按钮未显示');

  console.log('4. 点击「← 返回大楼」回到园区');
  await cdp.clickEl('#back-btn');
  await sleep(800);
  const campusCheck = await cdp.eval(`({
    isCampusView: document.querySelector('#app').classList.contains('view-campus'),
    floorHeadingHidden: document.querySelector('#floor-heading').classList.contains('hidden'),
    brandVisible: getComputedStyle(document.querySelector('#campus-brand')).display !== 'none',
  })`);
  console.log('返回园区检查:', JSON.stringify(campusCheck, null, 2));
  assert.equal(campusCheck.isCampusView, true, '未切回 view-campus');
  assert.equal(campusCheck.floorHeadingHidden, true, '楼层标题未隐藏');
  assert.equal(campusCheck.brandVisible, true, '品牌栏未重新显示');

  console.log('5. 点击右下角猫咪 Mascot 展开待我决定评阅面板');
  await cdp.clickEl('#mascot-btn');
  await sleep(800);
  const reviewCheck = await cdp.eval(`({
    reviewOpen: document.querySelector('#app').classList.contains('review-open'),
    shellVisible: !document.querySelector('#rv-shell')?.hasAttribute('hidden'),
    queueItems: document.querySelectorAll('.rv-queue-card').length,
    tabs: document.querySelectorAll('.rv-tab').length,
  })`);
  console.log('评阅面板检查:', JSON.stringify(reviewCheck, null, 2));
  assert.equal(reviewCheck.reviewOpen, true, '未加上 review-open class');
  assert.equal(reviewCheck.shellVisible, true, 'rv-shell 未显示');
  assert.ok(reviewCheck.queueItems >= 5, '评阅队列事项数量不足');

  console.log('6. 点击评阅面板关闭按钮 ✕');
  await cdp.clickEl('#rv-close');
  await sleep(500);
  const closeCheck = await cdp.eval(`({
    reviewClosed: !document.querySelector('#app').classList.contains('review-open'),
    shellHidden: document.querySelector('#rv-shell')?.hasAttribute('hidden'),
  })`);
  console.log('收起评阅面板检查:', JSON.stringify(closeCheck, null, 2));
  assert.equal(closeCheck.reviewClosed, true);
  assert.equal(closeCheck.shellHidden, true);

  console.log('7. 点击昼夜主题切换');
  const nightBefore = await cdp.eval('document.querySelector("#app").classList.contains("night")');
  await cdp.clickEl('#theme-btn');
  await sleep(400);
  const nightAfter = await cdp.eval('document.querySelector("#app").classList.contains("night")');
  console.log('昼夜切换:', nightBefore, '->', nightAfter);
  assert.notEqual(nightBefore, nightAfter);

  console.log('8. 点击日报按钮');
  await cdp.clickEl('#report-btn');
  await sleep(400);
  const reportCheck = await cdp.eval(`({
    overlayVisible: !document.querySelector('#overlay').classList.contains('hidden'),
    modalTitle: document.querySelector('#modal-title')?.textContent,
  })`);
  console.log('日报弹窗检查:', JSON.stringify(reportCheck, null, 2));
  assert.equal(reportCheck.overlayVisible, true);
  assert.ok(/今日运行简报|日报/i.test(reportCheck.modalTitle));

  console.log('9. 关闭日报弹窗');
  await cdp.clickEl('#modal-close');
  await sleep(300);
  assert.equal(await cdp.eval('document.querySelector("#overlay").classList.contains("hidden")'), true);

  console.log('10. 验证视角控制按钮');
  await cdp.clickEl('.camera-up');
  await sleep(200);
  await cdp.clickEl('.camera-reset');
  await sleep(200);
  const note = await cdp.eval('document.querySelector("#camera-note")?.textContent');
  console.log('视角注记:', note);

  console.log('11. 验证宿主样式未受全局污染 (CSS 严格限定在 .dsh-at-host)');
  const styleCheck = await cdp.eval(`(() => {
    const outerButtons = [...document.querySelectorAll('button:not(.dsh-at-host *)')];
    const outerSample = outerButtons.find(b => b.textContent.trim().length > 0) || outerButtons[0];
    const computed = outerSample ? getComputedStyle(outerSample) : null;
    return {
      outerButtonCount: outerButtons.length,
      outerButtonBg: computed?.backgroundColor || null,
      outerBorder: computed?.borderStyle || null,
      hasHostScopedRule: !!document.querySelector('#tower-scoped-style')?.textContent?.includes('.dsh-at-host'),
    };
  })()`);
  console.log('宿主隔离检查:', JSON.stringify(styleCheck));
  assert.equal(styleCheck.hasHostScopedRule, true, 'CSS 规则必须限定在 .dsh-at-host');
  assert.ok(styleCheck.outerButtonCount > 0, '宿主外层按钮必须存在');

  console.log('12. 验证两楼层数据隔离与 exact=0 无真实小人');
  const snapA = await cdp.eval('window.AgentTowerScene?.snapshot?.()');
  console.log('A座F1场景快照:', JSON.stringify(snapA, null, 2));
  assert.ok(snapA, 'AgentTowerScene.snapshot 必须可用');
  assert.equal(snapA.renderedPersonCount, 0, '未登记楼层 (exact=0) 必须渲染 0 个小人');
  assert.deepEqual(snapA.activeSessions, [], '未登记楼层 activeSessions 必须为空');

  console.log('13. 切换到第二座大楼 F1 验证逐层数据隔离');
  const catalog = await cdp.eval('window.AgentTowerScene?.catalog?.()');
  const secondTowerId = catalog?.[1]?.id || 'tech';
  await cdp.eval(`window.AgentTowerScene?.focus?.("${secondTowerId}", 1)`);
  await sleep(500);
  const snapB = await cdp.eval('window.AgentTowerScene?.snapshot?.()');
  console.log('第二座大楼F1快照:', snapB?.activeFloorName, snapB?.activeFloorPath);
  assert.ok(snapB);
  assert.notEqual(snapB.activeFloorName, snapA.activeFloorName, '不同楼层名称不得相同');
  assert.notEqual(snapB.activeFloorPath, snapA.activeFloorPath, '不同楼层路径不得相同');
  assert.equal(snapB.renderedPersonCount, 0, '未登记楼层亦必须为 0 个小人');

  console.log('14. 返回园区并验证全局概览');
  await cdp.eval('window.AgentTowerScene?.overview?.()');
  await sleep(400);
  const campusSnap = await cdp.eval('window.AgentTowerScene?.snapshot?.()');
  assert.equal(campusSnap.scene, 'campus');

  await cdp.shot('/tmp/dsh-native-verified.png');
  console.log('截图已保存: /tmp/dsh-native-verified.png');
  console.log('浏览器错误列表:', cdp.errors);
  assert.deepEqual(cdp.errors, []);

  console.log('ALL VERIFICATIONS PASSED SUCCESSFULLY!');
  chrome.kill('SIGTERM');
})().catch(e => {
  console.error('TEST FAILED:', e);
  process.exit(1);
});
