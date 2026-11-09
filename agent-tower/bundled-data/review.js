/* In-page review surface. All dynamic evidence is rendered as text, never as HTML. */
(() => {
  'use strict';
  const app = document.getElementById('app');
  const root = document.createElement('div'); root.id = 'review-root';
  root.innerHTML = `
    <section class="rv-shell" id="rv-shell" aria-label="待我决定工作台" hidden>
      <header class="rv-header"><div><span class="rv-eyebrow">REVIEW DESK</span><h2>待我决定 <span id="rv-heading-count">—</span></h2></div><div class="rv-header-actions"><span class="rv-connection" id="rv-connection">连接中</span><button id="rv-refresh" type="button" title="重新读取材料">刷新</button><button id="rv-close" type="button" aria-label="收起评阅面板">✕</button></div></header>
      <div class="rv-scope">本机评阅模式 <span>意见落盘 · 尚未连接 ZCode 执行 / 组织审批</span></div>
      <div id="rv-alert" class="rv-alert" role="status" hidden></div>
      <div class="rv-layout">
        <nav class="rv-queue" aria-label="评阅事项"><div class="rv-queue-heading">你的判断 <span id="rv-pending-count">—</span></div><div id="rv-human-list"></div><div class="rv-queue-heading rv-machine-heading">Agent 的工作</div><div id="rv-machine-list"></div><button class="rv-history-button" id="rv-history" type="button">↺ 本地意见回执 <span id="rv-receipt-count">0</span></button><small id="rv-snapshot-time" class="rv-snapshot"></small></nav>
        <div class="rv-detail" id="rv-detail"></div>
      </div>
    </section>
    <dialog class="rv-confirm" id="rv-confirm" aria-labelledby="rv-confirm-title"><form method="dialog"><button class="rv-confirm-x" value="cancel" aria-label="取消">✕</button></form><span class="rv-eyebrow">确认这一次决定</span><h2 id="rv-confirm-title"></h2><p id="rv-confirm-subject"></p><p id="rv-confirm-effect" class="rv-confirm-effect"></p><p class="rv-muted">只保存对这个材料版本的本机意见，不替你批准发布、扩权、预算或正式执行。</p><div class="rv-confirm-actions"><button id="rv-confirm-cancel" type="button">返回检查</button><button id="rv-confirm-submit" type="button" class="rv-primary">确认并保存意见</button></div></dialog>
    <div class="rv-toast" id="rv-toast" role="status" hidden></div>`;
  app.appendChild(root);
  const $ = id => document.getElementById('rv-' + id);
  let state = null, selected = 'weekly-report', tab = 'summary', opened = false, loading = false;
  let previewGeneration = 0, activeRequest = null, submitting = false, toastTimer;
  const notes = new Map();
  const date = value => value ? new Date(value).toLocaleString('zh-CN', { hour12: false }) : '尚未采集';
  const statusName = item => ({ pending: '待你评阅', recorded: '意见已记录', deferred: '已暂缓', 'agent-work': '待机器复测', 'source-missing': '材料不全' }[item.status] || '未知');
  function el(tag, cls, text) { const n = document.createElement(tag); if (cls) n.className = cls; if (text !== undefined) n.textContent = text; return n; }
  function button(text, cls, fn) { const b = el('button', cls, text); b.type = 'button'; if (fn) b.addEventListener('click', fn); return b; }
  function message(text, error = false) { $('alert').textContent = text; $('alert').hidden = !text; $('alert').classList.toggle('rv-error', error); }
  function toast(text) { clearTimeout(toastTimer); $('toast').textContent = text; $('toast').hidden = false; toastTimer = setTimeout(() => { $('toast').hidden = true; }, 4500); }
  async function api(url, init) {
    const response = await fetch(url, { cache: 'no-store', ...init });
    let value; try { value = await response.json(); } catch { throw new Error('当前服务器不是评阅服务，请用 node review-server.cjs 启动。'); }
    if (!response.ok) throw Object.assign(new Error(value.message || '操作失败'), { code: value.error, status: response.status });
    return value;
  }
  function openPanel() { opened = true; $('shell').hidden = false; root.classList.add('rv-is-open'); app.classList.add('review-open'); document.getElementById('mascot-btn')?.setAttribute('aria-expanded', 'true'); document.getElementById('overlay')?.classList.add('hidden'); window.dispatchEvent(new Event('resize')); }
  function closePanel() { opened = false; $('shell').hidden = true; root.classList.remove('rv-is-open'); app.classList.remove('review-open'); const mascot = document.getElementById('mascot-btn'); mascot?.setAttribute('aria-expanded', 'false'); window.dispatchEvent(new Event('resize')); mascot?.focus(); }
  function select(id) { selected = id; tab = 'summary'; previewGeneration++; message(''); render(); openPanel(); }
  function offline(error) {
    state = null; $('connection').textContent = '未连接本机服务'; $('connection').classList.remove('rv-online');
    $('detail').replaceChildren(); const box = el('div', 'rv-empty');
    box.append(el('span', 'rv-empty-icon', '◌'), el('h3', '', '先连接本机评阅入口'), el('p', '', error || '双击 HTML 不具有读取实验材料或保存意见的能力。'));
    box.append(el('p', 'rv-muted', '在此目录运行以下命令，再打开本机地址：'), el('code', 'rv-command', 'node review-server.cjs'), el('code', 'rv-command', 'http://127.0.0.1:4183'));
    box.append(el('p', 'rv-muted', '不会调用模型或访问生产服务。尚未接线时，不会伪造“批准成功”。'));
    $('detail').append(box); openPanel();
  }
  async function load({ preserve = true } = {}) {
    if (loading || submitting) return;
    loading = true; $('refresh').disabled = true;
    try {
      if (!/^https?:$/.test(location.protocol)) throw new Error('当前以文件方式打开。请启动本机评阅服务。');
      const previous = state?.items.find(i => i.id === selected)?.version;
      state = await api('/api/review/state');
      if (!Array.isArray(state.items) || state.mode !== 'local-review') throw new Error('服务返回的模式不匹配');
      $('connection').textContent = '本机材料已连接'; $('connection').classList.add('rv-online');
      render();
      if (previous && previous !== state.items.find(i => i.id === selected)?.version) message('材料出现了新版本。旧意见仅属于旧版本，请重新查看后再决定。');
      else message('');
      // 默认收起;仅保留右下角“待我决定”和 Agent 消息两个既有入口,不再生成第二套评阅台。
    } catch (e) {
      if (!state) offline(e.message);
      else { message('刷新失败：' + e.message + '。现有卡片是上次快照，不能据此提交。', true); $('connection').textContent = '连接中断'; $('connection').classList.remove('rv-online'); }
    } finally { loading = false; $('refresh').disabled = false; }
  }
  function render() {
    if (!state) return;
    const human = state.items.filter(i => !i.machine), pending = human.filter(i => i.status === 'pending').length;
    $('human-list').replaceChildren(); $('machine-list').replaceChildren();
    for (const item of state.items) {
      const b = button('', 'rv-queue-card' + (item.id === selected ? ' rv-selected' : ''), () => select(item.id));
      b.dataset.item = item.id; b.setAttribute('aria-pressed', String(item.id === selected));
      const top = el('div', 'rv-queue-card-top'); top.append(el('span', 'rv-queue-icon', item.icon), el('span', 'rv-status rv-status-' + item.status, statusName(item)));
      b.append(top, el('strong', '', item.shortTitle), el('small', '', item.location));
      $(item.machine ? 'machine-list' : 'human-list').append(b);
    }
    $('heading-count').textContent = pending; $('pending-count').textContent = pending;
    $('receipt-count').textContent = state.receiptCount;
    $('snapshot-time').textContent = '材料快照\n' + date(state.generatedAt);
    const mascotBadge = document.querySelector('#mascot-btn span'); if (mascotBadge) mascotBadge.textContent = String(pending);
    const mascot = document.getElementById('mascot-btn'); if (mascot) { mascot.setAttribute('aria-label', `打开待评阅事项，${pending} 项待评阅`); mascot.title = `${pending} 项待评阅`; }
    const metrics = document.getElementById('campus-kpis');
    if (metrics && !metrics.dataset.reviewMetrics) {
      metrics.dataset.reviewMetrics = 'true'; metrics.replaceChildren();
      for (const [id, label] of [['pending','待评阅'], ['machine','待复测'], ['recorded','本地意见']]) {
        const cell = el('div'); cell.append(el('small', '', label)); const v = el('b'); v.id = 'rv-metric-' + id; cell.append(v); metrics.append(cell);
      }
      metrics.setAttribute('aria-label', '本轮实验评阅概览，不代表园区运行指标');
    }
    if ($('metric-pending')) { $('metric-pending').textContent = pending; $('metric-machine').textContent = state.items.filter(i => i.machine).length; $('metric-recorded').textContent = state.receiptCount; }
    highlightScene();
    if (selected === 'history') renderHistory(); else renderDetail(state.items.find(i => i.id === selected) || state.items[0]);
  }
  function section(title) { const n = el('section', 'rv-section'); n.append(el('h4', '', title)); return n; }
  function renderDetail(item) {
    previewGeneration++;
    const detail = $('detail'); detail.replaceChildren();
    const heading = el('div', 'rv-detail-heading');
    const tags = el('div', 'rv-tags'); tags.append(el('span', 'rv-type', item.category), el('span', 'rv-status rv-status-' + item.status, statusName(item)));
    heading.append(tags, el('h3', '', item.title), el('p', 'rv-description', item.question));
    const meta = el('div', 'rv-meta'); meta.append(el('span', '', item.asker), button('⌖ ' + item.location, 'rv-location', () => {
      window.AgentTowerScene?.focus(item.tower, item.floor); toast('已定位到场景示意位置；没有切换身份或执行任务。');
    })); heading.append(meta); detail.append(heading);
    if (item.previousVersionReceipt && !item.latestReceipt) detail.append(el('p', 'rv-version-warning', '材料已更新。上一版本有评阅记录，但不会自动套用到此版本。'));
    const tabs = el('div', 'rv-tabs'); tabs.setAttribute('role', 'tablist');
    for (const [key, label] of [['summary','决策摘要'], ['preview','产物预览'], ['evidence','证据与原文']]) {
      const b = button(label, tab === key ? 'rv-tab-active' : '', () => { tab = key; renderDetail(item); }); b.setAttribute('role', 'tab'); b.setAttribute('aria-selected', String(tab === key)); tabs.append(b);
    }
    detail.append(tabs);
    const body = el('div', 'rv-detail-body'); body.id = 'rv-body'; detail.append(body);
    if (tab === 'preview') renderPreview(body, item, item.preview);
    else if (tab === 'evidence') renderEvidence(body, item);
    else renderSummary(body, item);
    const bottom = el('div', 'rv-decision-bottom');
    if (item.latestReceipt) {
      const receipt = item.latestReceipt;
      const saved = el('div', 'rv-saved'); saved.append(el('strong', '', '✓ 意见已保存到本机'), el('p', '', receipt.decisionLabel + ' · ' + date(receipt.at)), el('small', '', '尚未送达 ZCode；不会将任务标记为执行完成。'));
      saved.append(button('查看这次回执 ↗', 'rv-text-button', () => { selected = 'history'; render(); })); bottom.append(saved);
    }
    if (!item.machine && (!item.latestReceipt || item.latestReceipt.decision === 'defer')) {
      const label = el('label', 'rv-note-label', '补充一句（退回时必填）'); label.htmlFor = 'rv-note';
      const input = el('textarea', 'rv-note'); input.id = 'rv-note'; input.rows = 2; input.maxLength = 2000;
      input.placeholder = '例如：认可计算部分，促销出处补齐后再定稿。'; input.value = notes.get(item.id) || '';
      input.addEventListener('input', () => notes.set(item.id, input.value));
      bottom.append(label, input);
      const actions = el('div', 'rv-actions');
      item.actions.forEach((action, i) => { const b = button(action.label, i === 0 ? 'rv-primary' : i === 1 ? 'rv-secondary' : 'rv-text-button', () => confirm(item, action)); b.dataset.decision = action.id; b.disabled = !item.available; actions.append(b); });
      bottom.append(actions, el('p', 'rv-fineprint', '保存的是本次评阅意见，不是组织授权或正式验收。'));
      if (!item.available) bottom.append(el('p', 'rv-version-warning', '必要材料缺失，决定按钮已停用。'));
    } else if (item.machine) {
      bottom.append(el('strong', '', '这不是一项人工审批'), el('p', 'rv-muted', '请执行方继续修复并提供复测回执；本页不会伪装成已经通知它。'));
    }
    detail.append(bottom);
  }
  function renderSummary(body, item) {
    const advice = el('div', 'rv-advice'); advice.append(el('span', 'rv-advice-icon', '◌'), el('div'));
    advice.lastChild.append(el('strong', '', '判断建议'), el('p', '', item.recommendation)); body.append(advice);
    if (item.summary) {
      const metrics = el('div', 'rv-data-grid');
      item.summary.forEach(row => { const c = el('div', 'rv-data-card'); c.append(el('small', '', row.store), el('strong', '', row.amount.toLocaleString('zh-CN', { maximumFractionDigits: 2 })), el('span', '', row.days === row.expectedDays ? `${row.days}/7 天 · 原始数据合计` : `${row.days}/7 天 · 仅为部分小计`)); metrics.append(c); });
      body.append(metrics, el('p', 'rv-data-caption', '来自本轮合成 CSV 的即时复算，不表示商业结果或整份报告已验收。'));
    } else if (item.id === 'weekly-report') body.append(el('p', 'rv-version-warning', 'CSV 形状或日期范围变化，数值卡已停用。请查看原文。'));
    if (item.comparison) {
      const c = section('变化在哪里'); item.comparison.forEach(row => { const r = el('div', 'rv-change'); const before = el('div'); before.append(el('small', '', '之前'), el('p', '', row.before)); const after = el('div'); after.append(el('small', '', '建议试用'), el('p', '', row.after)); r.append(before, el('span','rv-change-arrow','→'), after); c.append(r); }); body.append(c);
    }
    const risk = section(item.machine ? '需要补齐的验证' : '先看清边界'); risk.classList.add('rv-risk'); risk.append(el('p', '', item.caution)); body.append(risk);
    const effect = section(item.machine ? '后续入口' : '作出决定后，会发生什么'); effect.append(el('p', '', item.consequence)); body.append(effect);
    const checks = section('证据口径'); item.checks.forEach(text => checks.append(el('p', 'rv-check', '· ' + text))); body.append(checks);
    const link = button('打开原始产物预览 ↗', 'rv-preview-link', () => { tab = 'preview'; renderDetail(item); }); body.append(link);
  }
  function inline(parent, text) {
    // Minimal Markdown formatting; HTML, links and images never execute.
    for (const part of text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g)) {
      if (part.startsWith('**') && part.endsWith('**')) parent.append(el('strong', '', part.slice(2, -2)));
      else if (part.startsWith('`') && part.endsWith('`')) parent.append(el('code', '', part.slice(1, -1)));
      else parent.append(document.createTextNode(part));
    }
  }
  function markdown(container, text) {
    const lines = text.split(/\r?\n/); let fenced = false, pre, table;
    for (const line of lines) {
      if (line.startsWith('```')) { fenced = !fenced; if (fenced) { pre = el('pre'); container.append(pre); } table = null; continue; }
      if (fenced) { pre.append(document.createTextNode(line + '\n')); continue; }
      if (/^\|/.test(line.trim())) {
        if (/^\|[\s:|\-]+\|\s*$/.test(line.trim())) continue;
        if (!table) { const wrap = el('div', 'rv-table-scroll'); table = el('table'); wrap.append(table); container.append(wrap); }
        const row = el('tr'); const tag = table.children.length === 0 ? 'th' : 'td';
        line.trim().replace(/^\||\|$/g, '').split('|').forEach(cell => { const n = el(tag); inline(n, cell.trim()); row.append(n); }); table.append(row); continue;
      }
      table = null;
      if (!line.trim() || /^---+$/.test(line.trim())) continue;
      const match = /^(#{1,6})\s+(.*)/.exec(line);
      const n = el(match ? 'h' + Math.min(6, match[1].length + 2) : line.startsWith('>') ? 'blockquote' : 'p');
      inline(n, match ? match[2] : line.replace(/^>\s?/, '')); container.append(n);
    }
  }
  async function renderPreview(body, item, sourceId) {
    const source = item.evidence.find(e => e.id === sourceId);
    const box = el('div', 'rv-preview'); body.append(box);
    if (!source?.available) { box.append(el('p', '', '此材料当前不可读，未替换成示例内容。')); return; }
    const header = el('div', 'rv-preview-head'); header.append(el('strong', '', source.title), el('small', '', '原件 · SHA-256 ' + source.sha256.slice(0, 12))); box.append(header);
    const content = el('article', 'rv-document', '读取真实材料中…'); box.append(content);
    const generation = ++previewGeneration;
    try {
      const result = await api('/api/review/source?id=' + encodeURIComponent(sourceId) + '&sha256=' + source.sha256);
      if (generation !== previewGeneration || !content.isConnected) return;
      content.replaceChildren();
      if (/\.(py|csv)$/.test(result.path)) content.append(el('pre', '', result.text)); else markdown(content, result.text);
    } catch (e) { if (generation === previewGeneration && content.isConnected) { content.textContent = e.message; content.classList.add('rv-version-warning'); } }
  }
  function renderEvidence(body, item) {
    body.append(el('p', 'rv-muted', '以下材料来自当前实验目录的固定白名单。只读预览，不扫描其他目录。'));
    item.evidence.forEach(source => {
      const card = el('div', 'rv-evidence'); card.append(el('strong', '', source.title), el('code', '', source.path));
      card.append(el('small', '', source.available ? '更新：' + date(source.modifiedAt) + '\nSHA-256 ' + source.sha256 : source.error));
      if (source.available) card.append(button('在此预览', 'rv-text-button', () => { body.replaceChildren(button('← 返回材料列表', 'rv-text-button', () => { body.replaceChildren(); renderEvidence(body, item); })); renderPreview(body, item, source.id); }));
      body.append(card);
    });
    body.append(el('small', 'rv-snapshot', '决策快照版本\n' + item.version));
  }
  function renderHistory() {
    previewGeneration++; const detail = $('detail'); detail.replaceChildren();
    const head = el('div', 'rv-detail-heading'); head.append(el('span', 'rv-type', '可回读的记录'), el('h3', '', '本地意见回执'), el('p', 'rv-description', '刷新页面后仍可读取。记录属于当时材料版本，不代表正式授权或 Agent 已收到。')); detail.append(head);
    const body = el('div', 'rv-detail-body');
    if (!state.receipts.length) body.append(el('div', 'rv-empty', '还没有意见回执。你可以先预览产物，再作决定。'));
    state.receipts.forEach(receipt => {
      const card = el('section', 'rv-receipt'); card.append(el('span', 'rv-status rv-status-recorded', '本机已保存 · 未同步执行方'), el('h4', '', receipt.title + ' · ' + receipt.decisionLabel), el('p', '', receipt.note || '未附补充意见'), el('small', '', date(receipt.at)));
      const details = el('details'); details.append(el('summary', '', '查看回执与材料版本'), el('pre', '', JSON.stringify(receipt, null, 2))); card.append(details); body.append(card);
    });
    detail.append(body);
  }
  function confirm(item, action) {
    if (submitting || !state) return;
    const note = (notes.get(item.id) || '').trim();
    if (action.id === 'request-changes' && note.length < 2) { message('请补充一句：需要修改或核查什么？'); $('note')?.focus(); return; }
    activeRequest = { requestId: crypto.randomUUID(), itemId: item.id, version: item.version, decision: action.id, note, expectedReceiptId: item.latestReceipt?.id || null };
    $('confirm-title').textContent = action.label;
    $('confirm-subject').textContent = item.shortTitle + ' · 材料版本 ' + item.version.slice(0, 12);
    $('confirm-effect').textContent = item.consequence;
    $('confirm-submit').disabled = false; $('confirm-submit').textContent = '确认并保存意见';
    $('confirm').showModal(); $('confirm-cancel').focus();
  }
  async function submit() {
    if (!activeRequest || submitting) return;
    submitting = true; $('confirm-submit').disabled = true; $('confirm-submit').textContent = '保存并回读中…';
    try {
      const result = await api('/api/review/decisions', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Review-Token': state.token }, body: JSON.stringify(activeRequest) });
      if (result.receipt?.kind !== 'local-review-opinion' || result.receipt.version !== activeRequest.version || result.receipt.itemId !== activeRequest.itemId) throw new Error('回执与本次决定不匹配，需人工检查本地记录。');
      $('confirm').close(); notes.delete(activeRequest.itemId); activeRequest = null;
      state = await api('/api/review/state'); render(); message('意见已保存到本机。ZCode 尚未接入，不会自动开工。'); toast('已保存评阅意见 · 待执行方读取');
    } catch (e) {
      $('confirm').close();
      message(e.message + (e.status ? '' : '。状态可能未知；请先刷新回执再重试，不要重复创建决定。'), true);
      if (e.status === 409) { state = await api('/api/review/state').catch(() => state); render(); }
    } finally { submitting = false; $('confirm-submit').disabled = false; }
  }
  function highlightScene() {
    document.querySelectorAll('[data-review-pin]').forEach(n => n.removeAttribute('data-review-pin'));
    if (!state) return;
    state.items.filter(i => i.status === 'pending').forEach(item => {
      document.querySelectorAll(`.tower-floor[data-tower="${item.tower}"][data-floor="${item.floor}"]`).forEach(n => { n.dataset.reviewPin = 'true'; n.title = item.shortTitle + ' · 有评阅事项（场景示意）'; });
    });
  }
  $('close').addEventListener('click', closePanel);
  $('refresh').addEventListener('click', () => load());
  $('history').addEventListener('click', () => { selected = 'history'; render(); });
  $('confirm-cancel').addEventListener('click', () => $('confirm').close());
  $('confirm-submit').addEventListener('click', submit);
  document.addEventListener('tower:scene-updated', highlightScene);
  // Capture before the legacy demo's inbox actions; do not allow a second fake approval flow.
  document.getElementById('mascot-btn')?.addEventListener('click', event => { event.preventDefault(); event.stopImmediatePropagation(); openPanel(); $('close').focus(); }, true);
  root.addEventListener('keydown', event => { event.stopPropagation(); if (event.key === 'Escape' && !$('confirm').open && opened) closePanel(); });
  document.addEventListener('keydown', event => {
    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'j') { event.preventDefault(); opened ? closePanel() : openPanel(); }
  });
  window.AgentTowerReview = Object.freeze({ open: openPanel, refresh: load });
  load({ preserve: false });
})();
