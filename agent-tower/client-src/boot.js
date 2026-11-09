// ============================================================================
// boot.js — 4173 页面（index.html + app.js + review.js）的 DSH 面板化装配。
//
// 原则：copy → 改。布局、按钮、文案尽量沿用原页面；只把数据源换成真实 DSH 数据
// （/dsh-tower/api/state）。不新增原页面没有的面板/弹窗/文案。
//
// 依赖片段：ENV.scenePanel（scene-engine.js）、ENV.review.ReviewPanel（review-panel.js）、
//           ENV.AT_CSS（build 时把 4173 styles.css 作用域化后注入）。
// ============================================================================

function TowerLocalCameraMemory() {
  // 与 4173 app.js 完全相同的存储键与键名规则：campus / floor:<tower>:<floor>
  const STORAGE_KEY = 'agent-tower.camera.v1';
  function readAll() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      const value = raw ? JSON.parse(raw) : {};
      return value && typeof value === 'object' && !Array.isArray(value) ? value : {};
    } catch { return {}; }
  }
  return {
    read(key) {
      const saved = readAll()[key];
      const valid = saved && ['yaw', 'pitch', 'zoom'].every((k) => typeof saved[k] === 'number' && Number.isFinite(saved[k]));
      return valid ? saved : null;
    },
    write(key, camera) {
      try {
        const all = readAll();
        all[key] = { yaw: camera.yaw, pitch: camera.pitch, zoom: camera.zoom };
        localStorage.setItem(STORAGE_KEY, JSON.stringify(all));
        return true;
      } catch { return false; }
    },
  };
}

const TowerCameraDefaults = { campus: { yaw: 0.62, pitch: 0.6, zoom: 1 }, floor: { yaw: 0.22, pitch: 0.7, zoom: 1 } };
const TowerClamp = (n, min, max) => Math.min(max, Math.max(min, n));
const TowerCameraRange = (scene) => (scene === 'campus' ? { yaw: [0.13, 1.13] } : { yaw: [-0.1, 0.53] });

function TowerPanel() {
  const T = ENV.Tower;
  const React = ENV.React;
  const h = ENV.h;

  const [data, setData] = React.useState(null);
  const [error, setError] = React.useState(null);
  const [loading, setLoading] = React.useState(true);
  const [scene, setScene] = React.useState('campus'); // campus | floor
  const [towerId, setTowerId] = React.useState('a');
  const [floorIndex, setFloorIndex] = React.useState(1);
  const [night, setNight] = React.useState(false);
  const [paused, setPaused] = React.useState(false);
  const [cameraNote, setCameraNote] = React.useState('自动记住视角');
  const [miniOpen, setMiniOpen] = React.useState(true);
  const [reviewOpen, setReviewOpen] = React.useState(false);
  const [artifactsExpanded, setArtifactsExpanded] = React.useState(false);
  const [artifactFilter, setArtifactFilter] = React.useState('');
  const [modal, setModal] = React.useState(null); // { eyebrow, title, body }
  const [toast, setToast] = React.useState('');
  const sceneApi = React.useRef(null);
  const memoryRef = React.useRef(null);
  const toastTimer = React.useRef(null);

  if (!memoryRef.current) memoryRef.current = TowerLocalCameraMemory();

  const showToast = React.useCallback((text) => {
    setToast(String(text));
    clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(''), 2600);
  }, []);

  const openModal = React.useCallback((eyebrow, title, body) => setModal({ eyebrow, title, body }), []);
  const closeModal = React.useCallback(() => setModal(null), []);

  const load = React.useCallback(async () => {
    setLoading(true);
    try {
      const next = await fetch('/dsh-tower/api/state', { cache: 'no-store' }).then((r) => (r.ok ? r.json() : Promise.reject(new Error('HTTP ' + r.status))));
      setData(next);
      setError(null);
    } catch (e) { setError(e); }
    finally { setLoading(false); }
  }, []);

  React.useEffect(() => { load(); }, [load]);

  const towers = (data && data.view && data.view.towers) || [];
  const activeTower = towers.find((t) => t.id === towerId) || towers[0] || null;
  const activeFloor = activeTower ? (activeTower.floors.find((f) => f.index === floorIndex) || activeTower.floors[0] || null) : null;

  // 3D 选中项上报（与契约第 4 节对齐）：进入楼层后 debounce 300ms 上报给 Host。
  // registered=false 时 workspaceId/sessionId 强制为 null，个人定义楼层不冒充登记工作区。
  const selectionTimer = React.useRef(null);
  React.useEffect(() => {
    if (scene !== 'floor' || !activeFloor) return;
    const isReg = activeFloor.registration === 'registered' || activeFloor.registered === true;
    const patch = {
      towerId,
      floorIndex,
      floorName: activeFloor.name || '',
      workspaceId: isReg ? (activeFloor.workspaceId || null) : null,
      sessionId: isReg ? (activeFloor.sessionIds?.[0] || null) : null,
      registered: isReg,
    };
    clearTimeout(selectionTimer.current);
    selectionTimer.current = setTimeout(() => {
      if (data && data.writeToken) {
        ENV.Tower.Api.saveSelection(patch, data.writeToken).catch(() => {});
      }
    }, 300);
    return () => clearTimeout(selectionTimer.current);
  }, [scene, towerId, floorIndex, activeFloor, data]);
  const documents = React.useMemo(() => {
    const sources = (data && data.review && data.review.sources) || [];
    return sources.filter((s) => s.available).map((s) => ({
      id: s.id,
      name: String(s.path || s.label || '').split('/').filter(Boolean).pop() || s.label || s.id,
      label: s.label,
      size: s.bytes,
      time: s.modifiedAt,
    }));
  }, [data]);
  const visibleDocuments = documents.filter((d) => d.name.toLowerCase().includes(artifactFilter.trim().toLowerCase()));

  const enterFloor = React.useCallback((tid, f) => {
    setScene('floor');
    setTowerId(tid);
    setFloorIndex(f || 1);
    setArtifactsExpanded(false);
    setArtifactFilter('');
  }, []);
  const goCampus = React.useCallback(() => setScene('campus'), []);

  // ---- 相机控制（原版 camera-control 面板） ----
  const nudge = (action) => {
    const api = sceneApi.current;
    if (!api || !api.getCamera) return;
    const cam = api.getCamera();
    const range = TowerCameraRange(cam.scene || scene);
    const next = { yaw: cam.yaw, pitch: cam.pitch, zoom: cam.zoom };
    if (action === 'left') next.yaw = TowerClamp(next.yaw - 0.08, range.yaw[0], range.yaw[1]);
    if (action === 'right') next.yaw = TowerClamp(next.yaw + 0.08, range.yaw[0], range.yaw[1]);
    if (action === 'up') next.pitch = TowerClamp(next.pitch - 0.06, 0.28, 0.95);
    if (action === 'down') next.pitch = TowerClamp(next.pitch + 0.06, 0.28, 0.95);
    if (action === 'in') next.zoom = TowerClamp(next.zoom * 1.1, 0.58, 1.8);
    if (action === 'out') next.zoom = TowerClamp(next.zoom / 1.1, 0.58, 1.8);
    api.setCamera(next);
    setCameraNote('视角已记住');
  };
  const resetCamera = () => {
    const api = sceneApi.current;
    if (api && api.resetCamera) { api.resetCamera(); setCameraNote('自动记住视角'); }
  };

  // ---- 弹窗内容：与 4173 app.js 对应 ----
  const showReport = () => {
    if (!data) return;
    const sessionTotal = (data.live.registry.workspaces || []).reduce((a, w) => a + (w.sessionCount || 0), 0);
    const rows = towers.map((t) => h('button', {
      key: 'report-' + t.id, className: 'modal-row',
      onClick: () => { closeModal(); openTower(t.id); },
    }, h('strong', {}, t.label), ' · ' + (t.name || ''), h('span', { className: 'right' }, (t.sessions === null ? '未知' : t.sessions) + ' 会话 →')));
    openModal('园区日报', 'Agent 大楼 · 今日运行简报', h('div', null,
      h('p', null, (data.generatedAt || '').slice(0, 10) + ' · views.json(my-world-v1) + 3092 workspaceRegistry + 4173 材料'),
      h('div', { className: 'modal-grid' },
        [['大楼', towers.length], ['活跃层', towers.reduce((a, t) => a + t.floors.length, 0)], ['登记会话', sessionTotal], ['待评阅', data.review.items.filter((i) => !i.machine && i.status === 'pending').length], ['交付物', documents.length]]
          .map(([label, value]) => h('div', { className: 'modal-kpi', key: label }, h('small', {}, label), h('strong', {}, String(value))))),
      h('div', { className: 'modal-section' }, '三栋楼'), rows,
      h('p', { className: 'plan-note' }, '数据来源：views.json(my-world-v1) + 3092 workspaceRegistry + 评阅回执；产物链路本机 UNKNOWN，诚实显示。')
    ));
  };

  const openTower = (tid) => {
    const tower = towers.find((t) => t.id === tid) || towers[0];
    if (!tower) return;
    const rows = tower.floors.map((f) => h('button', {
      key: 'floor-' + f.index, className: 'modal-row',
      onClick: () => { closeModal(); enterFloor(tower.id, f.index); },
    }, h('span', { className: 'session-status' }, 'F' + f.index), h('strong', {}, f.name), h('span', { className: 'right' }, '进入楼层 ›')));
    openModal('建筑', tower.label + ' · ' + (tower.name || ''), h('div', null,
      h('p', null, tower.floors.length + ' 个项目楼层，点击任意楼层进入。登记会话按目录全路径精确匹配，未登记目录不计数。'),
      h('div', { className: 'modal-grid' },
        h('div', { className: 'modal-kpi' }, h('small', {}, '项目楼层'), h('strong', {}, String(tower.floors.length))),
        h('div', { className: 'modal-kpi' }, h('small', {}, '登记会话'), h('strong', {}, tower.sessions === null ? '未知' : String(tower.sessions))),
        h('div', { className: 'modal-kpi' }, h('small', {}, '可回源交付物'), h('strong', {}, String(documents.length)))),
      tower.overflow.length ? h('p', { className: 'plan-note' }, '另有 ' + tower.overflow.length + ' 个工作区在溢出清单（完整在册，不堆进 3D）。') : null,
      h('div', { className: 'modal-section' }, '选择楼层'), rows));
  };

  const showSessions = () => {
    if (!activeFloor) return;
    const ids = activeFloor.sessionIds || [];
    const rows = ids.length ? ids.map((id) => h('button', {
      key: 'session-' + id, className: 'modal-row',
      onClick: () => openModal('楼层会话', '会话 ' + id, h('div', null,
        h('div', { className: 'modal-grid' },
          h('div', { className: 'modal-kpi' }, h('small', {}, '状态'), h('strong', { style: { fontSize: 16 } }, '未知')),
          h('div', { className: 'modal-kpi' }, h('small', {}, '所属层'), h('strong', { style: { fontSize: 16 } }, 'F' + activeFloor.index)),
          h('div', { className: 'modal-kpi' }, h('small', {}, '来源'), h('strong', { style: { fontSize: 14 } }, 'workspaceRegistry'))),
        h('p', null, '这个会话在 DSH 底座登记，但本页没有它的运行数据；状态显示「未知」而不是编造。'),
        h('p', { className: 'plan-note' }, '该会话在 3092 workspaceRegistry 中登记；评阅与执行授权在「待我决定」面板。'))),
    }, h('span', { className: 'session-status' }, 'F' + activeFloor.index), h('strong', {}, String(id).replace('session-', '').slice(0, 14)), h('span', { className: 'right' }, '查看 ›'))) : [h('p', { className: 'plan-note', key: 'none' }, '本层暂无登记会话（该目录不是 DSH 登记工作区）。')];
    openModal('楼层会话', 'F' + (activeFloor.index || 1) + ' · 楼层会话', h('div', null,
      h('p', null, (activeTower ? activeTower.name : '') + ' 层的会话（登记会话来自 workspaceRegistry）。点击查看。'), rows));
  };

  const showGym = () => openModal('环境状态', '健身房', h('p', null, '此层的会话当前没有运行中的任务(空闲待命)。这是表现隐喻:接入会话心跳后,这里显示真实运行健康状态。'));

  const showAssistant = () => {
    const pending = data ? data.review.items.filter((i) => !i.machine && i.status === 'pending').length : 0;
    openModal('园区导航', 'Agent 助手 · 小星', h('div', null,
      h('p', null, '欢迎回来。三栋楼是你的真实工作世界：点楼层进入项目，交付墙与评阅面板都是真物。'),
      h('div', { className: 'modal-section' }, '你可以试试'),
      h('button', { className: 'modal-row', onClick: () => { closeModal(); enterFloor('a', 1); } }, '进入 A 座 F1', h('span', { className: 'right' }, '›')),
      h('button', { className: 'modal-row', onClick: () => { closeModal(); showReport(); } }, '查看今日运行简报', h('span', { className: 'right' }, '›')),
      h('button', { className: 'modal-row', onClick: () => { closeModal(); goCampus(); } }, '回到园区全景', h('span', { className: 'right' }, '›')),
      h('p', { className: 'plan-note' }, '需要你决定的事项在右侧评阅面板（点右下角猫）;本页不做审批,动作走真实决策通道。待评阅 ' + pending + ' 项。')));
  };

  const openDocument = (doc) => {
    openModal('交付物', doc.name, h('p', null, '读取中…'));
    ENV.Tower.Api.loadSource(doc.id).then((source) => {
      openModal('交付物', doc.name, h('div', null,
        h('p', { className: 'plan-note' }, 'sha256:' + String(source.sha256 || '').slice(0, 20) + '… · ' + (source.bytes || 0) + ' 字节 · 实时读取自磁盘'),
        h('pre', { style: { whiteSpace: 'pre-wrap', background: '#f7f7f2', border: '1px solid #e4e4dc', borderRadius: 8, padding: 12, maxHeight: '52vh', overflow: 'auto', fontSize: 12 } }, String(source.text || '').slice(0, 6000))));
    }).catch((e) => openModal('交付物', doc.name, h('p', null, '读取失败：' + (e.message || e))));
  };

  // ---- 场景 ----
  const sceneNode = React.useMemo(() => {
    if (!ENV.scenePanel) return h('div', { style: { padding: 24 } }, '场景引擎未装载');
    return h(ENV.scenePanel, {
      data, scene, towerId, floor: floorIndex, night, paused,
      showChrome: false,
      memory: memoryRef.current,
      onEngine: (api) => { sceneApi.current = api; },
      onEnterFloor: (tid, f) => enterFloor(tid, f),
      onOpenTower: (tid) => openTower(tid),
      onCameraChange: () => setCameraNote('视角已记住'),
      onToast: (text) => showToast(text),
      onOpenDeliveries: () => setArtifactsExpanded(true),
      onSelectPerson: (person) => {
        if (person && person.sessionId) {
          showToast(`会话 ${person.sessionId.slice(0, 10)}… 已设为焦点`);
          if (data && data.writeToken && activeFloor) {
            const isReg = activeFloor.registration === 'registered' || activeFloor.registered === true;
            ENV.Tower.Api.saveSelection({
              towerId, floorIndex, floorName: activeFloor.name || '',
              workspaceId: isReg ? (activeFloor.workspaceId || null) : null,
              sessionId: isReg ? (person.sessionId || null) : null,
              registered: isReg,
            }, data.writeToken).catch(() => {});
          }
        }
      },
    });
  }, [data, scene, towerId, floorIndex, night, paused, enterFloor]);

  // ---- 工具条/面板（原版 DOM） ----
  const campusView = scene === 'campus';
  const rootClass = 'dsh-at-root app ' + (campusView ? 'view-campus' : 'view-floor') + (night ? ' night' : '');
  const pendingCount = data ? data.review.items.filter((i) => !i.machine && i.status === 'pending').length : 0;
  const isFloorRegistered = activeFloor ? (activeFloor.registration === 'registered' || activeFloor.registered === true) : false;
  const selectionValue = activeFloor
    ? `${towerId}:${floorIndex}:${isFloorRegistered}`
    : `${towerId}:${floorIndex}:false`;

  const dataBadge = data ? h('div', { className: 'data-badge' },
    '实时数据 · ' + ('views.json(my-world-v1) + 3092 workspaceRegistry + 4173 材料').slice(0, 46) + '… · 产物链路:本机 UNKNOWN(不补模拟)') : null;

  const brand = h('header', { className: 'brand glass' },
    h('div', { className: 'brand-mark' }, '⌑'),
    h('div', { className: 'brand-name' },
      h('strong', {}, '我的 Agent 工作台'),
      h('span', {}, 'AGENT TOWER · 工作现场与评阅入口')));

  const campusKpis = data ? h('section', { className: 'campus-kpis glass', 'aria-label': '园区运行数据' },
    [['大楼', towers.length],
      ['会话', (data.live.registry.workspaces || []).reduce((a, w) => a + (w.sessionCount || 0), 0)],
      ['运行', data.live.agents.count],
      ['工具', '—'],
      ['交付物', documents.length],
      ['错误', '—']].map(([label, value]) => h('div', { key: label }, h('small', {}, label), h('b', { className: typeof value === 'number' && label === '运行' ? 'good' : undefined }, String(value))))) : null;

  const toolbar = h('nav', { className: 'toolbar glass', 'aria-label': '园区控制', 'data-tower-selection': selectionValue },
    h('button', { key: 'theme', type: 'button', title: '切换昼夜主题', onClick: () => setNight(!night) }, h('span', { className: 'sun-dot' }), h('span', {}, night ? '夜间' : '浅色')),
    h('button', { key: 'report', type: 'button', title: '查看日报', onClick: showReport }, '日报'),
    h('button', { key: 'pause', type: 'button', title: '暂停或恢复场景动画', onClick: () => setPaused(!paused) }, paused ? '▶' : 'Ⅱ'));

  const cameraControl = h('section', { className: 'camera-control glass', 'aria-label': '视角控制' },
    h('div', { className: 'camera-head' }, h('strong', {}, '视角'), h('button', { type: 'button', title: '收起视角控制', 'aria-expanded': true, onClick: () => setMiniOpen((v) => v) }, '⌄')),
    h('div', null,
      h('div', { className: 'camera-pad', role: 'group', 'aria-label': '旋转视角' },
        h('button', { className: 'camera-up', type: 'button', 'aria-label': '视角向上倾斜', title: '向上倾斜', onClick: () => nudge('up') }, '▲'),
        h('button', { className: 'camera-left', type: 'button', 'aria-label': '视角向左旋转', title: '向左旋转', onClick: () => nudge('left') }, '◀'),
        h('button', { className: 'camera-reset', type: 'button', 'aria-label': '恢复当前视图的默认视角', title: '恢复默认视角', onClick: resetCamera }, '↺'),
        h('button', { className: 'camera-right', type: 'button', 'aria-label': '视角向右旋转', title: '向右旋转', onClick: () => nudge('right') }, '▶'),
        h('button', { className: 'camera-down', type: 'button', 'aria-label': '视角向下倾斜', title: '向下倾斜', onClick: () => nudge('down') }, '▼')),
      h('div', { className: 'camera-zoom' },
        h('button', { type: 'button', 'aria-label': '缩小', title: '缩小', onClick: () => nudge('out') }, '−'),
        h('span', {}, '缩放'),
        h('button', { type: 'button', 'aria-label': '放大', title: '放大', onClick: () => nudge('in') }, '＋')),
      h('div', { className: 'camera-note', role: 'status' }, cameraNote)));

  const floorHeading = (scene === 'floor' && activeFloor) ? h('div', { className: 'floor-heading glass', 'data-tower-selection': selectionValue },
    h('div', { className: 'floor-h-row' },
      h('button', { className: 'back-link', type: 'button', onClick: goCampus }, '← 返回大楼'),
      h('span', { className: 'subdued' }, '● 空闲'),
      h('span', { className: 'floor-index' }, 'F' + activeFloor.index),
      h('button', { className: 'floor-health', type: 'button', onClick: showGym }, '● 健身房')),
    h('h1', null, h('span', { className: 'crown' }, '♛'), ' ', h('span', {}, activeFloor.name)),
    h('details', { className: 'floor-details' },
      h('summary', null, '楼层详情'),
      h('p', { className: 'floor-path' }, activeFloor.path),
      h('p', { className: 'floor-meta' }, h('span', { className: 'vertical-stick' }), ' 会话工位 · 点小人看身份与边界 · 散座 ', h('span', {}, '—')),
      h('div', { className: 'floor-kpis' },
        [['登记会话', activeFloor.sessionCount === null ? '—' : activeFloor.sessionCount],
          ['运行', '—'], ['工具', '—'], ['错误', '—'], ['TOKEN', '—'],
          ['交付物', documents.length], ['平均耗时', '—'], ['最近活跃', '—']]
          .map(([label, value]) => h('div', { key: label }, h('small', {}, label), h('strong', {}, String(value))))))) : null;

  const sessionsBtn = (scene === 'floor' && activeFloor) ? h('button', { className: 'floors-session glass', type: 'button', onClick: showSessions }, '楼层会话 ›') : null;

  const followupsList = (data && data.followups && (data.followups.items || data.followups.followups)) || [];
  const followupsSection = h('div', {
    className: 'activity-followups',
    'data-tower-followups': 'true',
    style: { marginTop: 10, borderTop: '1px solid var(--border, #ddd)', paddingTop: 6 },
  },
    h('div', { style: { fontSize: 11, color: 'var(--muted, #888)', marginBottom: 4 } },
      '助理跟进回执（本机回执，不代表组织审批或任务完成）'),
    followupsList.length ? followupsList.slice(0, 5).map((fu) => h('div', {
      key: fu.requestId || fu.taskId,
      className: 'activity-row',
      'data-followup-id': fu.requestId || fu.taskId,
      'data-followup-status': fu.status || 'unknown',
    },
      h('span', { className: 'floor-pill-tag' }, ENV.Tower.Followup ? ENV.Tower.Followup.statusText(fu.status) : fu.status),
      h('span', null, String(fu.summary || fu.taskId || '跟进记录').slice(0, 40))
    )) : h('p', { className: 'plan-note', style: { margin: '2px 0' } }, '暂无跟进回执'));

  const activity = scene === 'floor' ? h('aside', { className: 'activity glass' },
    h('div', { className: 'section-head' }, h('strong', null, h('i', { className: 'green-dot' }), ' 实时动态'), h('span', {}, '真实回执 ⌄')),
    h('div', { className: 'activity-row' },
      h('span', {}, data && data.review.receipts[0] ? String(data.review.receipts[0].at || '').slice(5, 16).replace('T', ' ') : '—'),
      h('span', { className: 'floor-pill-tag' }, 'F' + (activeFloor ? activeFloor.index : 1)),
      h('span', { className: 'small-pill' }, '● 其他'),
      h('span', null, data && data.review.receipts[0] ? (data.review.receipts[0].decisionLabel + ' · ' + data.review.receipts[0].title) : '进入楼层后显示最新真实动态')),
    followupsSection) : null;

  const artifacts = scene === 'floor' ? h('aside', { className: 'artifacts glass' + (artifactsExpanded ? ' expanded' : '') },
    h('div', { className: 'section-head' }, h('strong', null, h('i', { className: 'green-dot' }), ' 交付物 ', h('span', {}, documents.length + ' 个')), h('button', { className: 'small-outline', type: 'button', onClick: () => setArtifactsExpanded((v) => !v) }, '图书馆 ›')),
    h('div', { className: 'artifact-search' }, h('input', { type: 'search', placeholder: '搜索交付物 / PDF 文件…', 'aria-label': '搜索交付物', value: artifactFilter, onChange: (e) => setArtifactFilter(e.target.value) })),
    h('div', { className: 'artifact-list' },
      visibleDocuments.map((doc) => h('button', {
        key: doc.id, className: 'artifact-row', type: 'button', onClick: () => openDocument(doc),
      },
        h('span', { className: 'pdf-icon' }, String(doc.name).endsWith('.json') ? 'JSON' : String(doc.name).includes('ledger') ? 'LOG' : String(doc.name).endsWith('.png') ? 'PNG' : 'MD'),
        h('span', { className: 'artifact-meta' }, h('strong', {}, doc.name), h('small', {}, ENV.Tower.Fmt.bytes(doc.size) + ' · ' + String(doc.time || '').slice(0, 10))),
        h('span', { className: 'artifact-open' }, '打开'))),
      visibleDocuments.length ? null : h('p', { className: 'plan-note' }, '没有匹配的交付物'))) : null;

  const minimap = campusView ? h('aside', { className: 'minimap glass' },
    h('div', { className: 'mini-head' }, h('strong', {}, '小区地图'), h('button', { type: 'button', title: '收起/展开小地图', onClick: () => setMiniOpen((v) => !v) }, miniOpen ? '⌄' : '⌃')),
    miniOpen ? h('div', { className: 'mini-map-body' },
      h('div', { className: 'mini-park' }, h('span', {}, '●')),
      h('div', { className: 'mini-campus' }, h('span', {}, '园区'),
        h('div', { className: 'mini-buildings' },
          towers.map((t, i) => h('button', { key: 'mini-' + t.id, type: 'button', 'aria-label': '查看 ' + t.label, onClick: () => openTower(t.id) }, String.fromCharCode(65 + i))))),
      h('div', { className: 'mini-leisure' }, h('span', {}, '☼')),
      h('div', { className: 'mini-road-x' }), h('div', { className: 'mini-road-y' })) : null,
    h('div', { className: 'mini-tip' }, '点击 A、B、C 查看楼宇')) : null;

  const controlTip = campusView ? h('div', { className: 'control-tip' }, '小区全图 · 拖动旋转 · 滚轮缩放 · 点击楼宇或设施查看') : null;

  const mascot = h('div', { className: 'bottom-right' },
    h('button', {
      className: 'mascot', type: 'button', 'aria-label': '打开待评阅事项', 'aria-expanded': reviewOpen, title: '待评阅事项',
      onClick: () => setReviewOpen((v) => !v),
    }, '🐱', h('span', {}, String(pendingCount))));

  const reviewDrawer = reviewOpen ? h('div', {
    className: 'dsh-at-review-drawer',
    style: { position: 'absolute', top: 0, right: 0, bottom: 0, width: 'min(430px, 92%)', zIndex: 20, background: 'var(--glass, #fffffff2)', borderLeft: '1px solid var(--border, #ddd)', boxShadow: '-12px 0 30px #0002', display: 'flex', flexDirection: 'column', overflow: 'hidden' },
  }, ENV.review && ENV.review.ReviewPanel ? h(ENV.review.ReviewPanel, {
    state: data ? data.review : null,
    loading: loading && !data,
    error: error ? (error.message || String(error)) : null,
    onRefresh: load,
    onDecide: async (itemId, decisionId, note, version, requestId, expectedReceiptId) => {
      if (!data || !data.writeToken) throw new Error('数据面未就绪，请先刷新');
      const item = data.review.items.find((i) => i.id === itemId);
      const body = { itemId, decision: decisionId, note: note || '', version, requestId, expectedReceiptId: expectedReceiptId !== undefined ? expectedReceiptId : (item && item.latestReceipt ? item.latestReceipt.id : null) };
      const response = await fetch('/dsh-tower/api/review/decisions', { method: 'POST', headers: { 'content-type': 'application/json', 'x-dsh-tower-token': data.writeToken }, body: JSON.stringify(body) });
      let value = null; try { value = await response.json(); } catch { value = null; }
      if (!response.ok) throw Object.assign(new Error((value && value.message) || 'HTTP ' + response.status), { code: value && value.error, status: response.status });
      await load();
      return value;
    },
    onLoadSource: (id) => ENV.Tower.Api.loadSource(id),
    onFocusTower: (tid, f) => enterFloor(tid, f),
    onClose: () => setReviewOpen(false),
  }) : h('div', { style: { padding: 16 } }, '评阅面板未装载')) : null;

  const modalOverlay = modal ? h('div', { className: 'overlay', role: 'presentation', onClick: (e) => { if (e.target === e.currentTarget) closeModal(); } },
    h('div', { className: 'modal glass', role: 'dialog', 'aria-modal': true, 'aria-labelledby': 'at-modal-title', onKeyDown: (e) => { if (e.key === 'Escape') closeModal(); } },
      h('header', { className: 'modal-head' },
        h('div', null, h('span', { className: 'modal-overline' }, modal.eyebrow || 'AGENT TOWER'), h('h2', { id: 'at-modal-title' }, modal.title || '详情')),
        h('button', { className: 'modal-close', type: 'button', title: '关闭弹窗', onClick: closeModal }, '✕')),
      h('div', { className: 'modal-body' }, modal.body))) : null;

  return h('div', { className: rootClass, style: { position: 'relative', width: '100%', height: '100%', minHeight: 0, overflow: 'hidden' } },
    h('style', null, ENV.AT_CSS),
    error ? h('div', { className: 'data-badge data-badge-offline' }, '演示数据 · 真实数据桥不可用(' + (error.message || error) + ')') : dataBadge,
    sceneNode,
    brand,
    campusKpis,
    toolbar,
    cameraControl,
    floorHeading,
    sessionsBtn,
    activity,
    artifacts,
    minimap,
    controlTip,
    mascot,
    loading && !data ? h('div', { style: { position: 'absolute', inset: 0, display: 'grid', placeItems: 'center', color: 'var(--muted)' } }, '正在读取真实数据…') : null,
    reviewDrawer,
    modalOverlay,
    h('div', { className: 'toast' + (toast ? ' show' : ''), role: 'status' }, toast)
  );
}

function TowerBoot(env) {
  if (!env || !env.React) throw new Error('dsh-agent-tower: React missing');
  if (!env.Tower) throw new Error('dsh-agent-tower: shared fragment missing');
  const h = env.h;
  function TowerIcon(props) {
    const size = props && typeof props.size === 'number' ? props.size : 20;
    return h('svg', {
      viewBox: '0 0 64 64', width: size, height: size, 'aria-hidden': true,
      style: { display: 'block', pointerEvents: 'none' },
    },
      h('ellipse', { cx: 32, cy: 54, rx: 26, ry: 5, fill: 'currentColor', opacity: .16 }),
      h('rect', { x: 7, y: 24, width: 12, height: 28, rx: 1.5, fill: props && props.active ? '#8b6cf0' : '#a58ff2' }),
      h('rect', { x: 26, y: 14, width: 12, height: 38, rx: 1.5, fill: props && props.active ? '#e2b13c' : '#eec568' }),
      h('rect', { x: 45, y: 30, width: 12, height: 22, rx: 1.5, fill: props && props.active ? '#7eab4a' : '#9cc466' }),
      h('path', { d: 'M26 14 L32 6 L38 14 Z', fill: 'currentColor', opacity: .85 }),
      h('circle', { cx: 32, cy: 52.5, r: 1.6, fill: '#6cf0c2' })
    );
  }

  return {
    inject: ['slots'],
    apply(ctx) {
      ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
        name: 'sidebar.panellist', id: 'agent-tower', order: 20, label: () => 'Agent 大楼 3D',
      }, TowerIcon));
      ctx.slots.inject('main', () => ctx.slots.register({ name: 'main', key: 'agent-tower' }, TowerPanel));
    },
  };
}

ENV.boot = TowerBoot;
