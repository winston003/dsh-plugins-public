/* ============================================================================
 * client-src/scene-engine.js — Agent Tower 3D 场景引擎（客户端片段）
 * ----------------------------------------------------------------------------
 * 来源：agent-tower-replica/app.js（547 行，纯 Canvas2D 正交投影）+ styles.css
 *       + index.html 的画布/标签/地图/控件部分。
 * 形态：本文件是"拼接片段"，会被 scripts/build-client.mjs 原样塞进 factory 函数体。
 *       因此：无 import / export / use strict；所有符号统一 SE 前缀；结果挂到 ENV。
 *
 * 导出：
 *   ENV.scene      = { createSceneEngine(canvas, opts) }   ← 命令式引擎
 *   ENV.scenePanel = <React 组件>                          ← 包装（canvas + 标签浮层 + 控件）
 *
 * ----------------------------------------------------------------------------
 * 与 4173 app.js 的差异 / 裁剪项（逐条）
 * ----------------------------------------------------------------------------
 * 【数据源（改）】
 *  1. 删除 bootstrapLive() 的 fetch('/api/tower/state')、内置演示数据与 data-badge
 *     注入；改为 setData({towers, agents, ...}) 注入。数据形状见 CLIENT-CONTRACT.md §3
 *     （view.towers[i].floors[] 含 index/name/path/what/source/registered/
 *      registration/workspaceId/sessionCount/sessionIds/registrationNote，
 *      live.agents[] 含 sessionId/status，camera.defaults）。同时容忍 4173 旧格式
 *     （floors 为字符串数组、tower.desc/status）以便降级展示。
 *  2. 4173 写死的 KPI（30 栋楼 / 141 会话 / 350 交付物 / 运行 0 等）全部删除：
 *     契约没有这些聚合字段，页面不得伪造计数；引擎只渲染数据里真实存在的量。
 *
 * 【视角记忆（改）】
 *  3. 删除 readCameras()/saveCamera() 的 localStorage 直读写，改为注入 memory 适配器
 *     { read(key), write(key, camera) }，key 规则保持 4173 原样：
 *       campus / floor:<towerId>:<floor>。引擎不碰任何宿主存储。
 *     写入合并（160ms debounce），拖动结束/遥控/重置等强制立即写；避免滚轮每次事件
 *     都触发一次宿主 POST。
 *
 * 【DOM / 事件（裁剪）】
 *  4. 删除 $('#...') 全部 DOM 绑定：#app 的 view-campus/view-floor/night class 切换、
 *     floor-heading、floor-pills、activity/artifacts 卡片、modal 弹窗（openModal /
 *     openTower 弹窗 / showSessions / showReport / openDocument / renderArtifacts）、
 *     toast DOM、mascot、reference-layer、data-badge。
 *     这些归 boot.js 与 review-panel.js；引擎只通过回调通知
 *     onOpenTower / onEnterFloor / onToast / onOpenDeliveries。
 *  5. 删除 location.hash 路由读写、document.title 改写、document 上的
 *     'tower:focus' 自定义事件、'tower:scene-updated' 事件、window.AgentTowerScene
 *     单例（改为工厂 API + focus()，由 boot 桥接到评阅面板的 onFocusTower）。
 *  6. 删除键盘快捷键（Esc / r / Backspace）——宿主已有全局键位，片段不抢键。
 *  7. 删除右侧评阅面板联动（root.classList 'review-open' 的 unit 缩放分支）；
 *     canvas 尺寸本来就由面板容器决定，裁剪后 unit 公式与 4173 等价。
 *
 * 【新增（契约要求）】
 *  8. 标签改为"描述符 + React 渲染"：引擎只算屏幕坐标/文案，pushLabels → opts.onLabels
 *     交给 scenePanel 用绝对定位 React 元素渲染，全程无 innerHTML；
 *     另保留 opts.labelsContainer 的 DOM 降级路径（同样只用 createElement/textContent）。
 *  9. 小人状态外观：每个登记会话 = 一个工位小人；live.agents 匹配 sessionId →
 *     running 画脚下绿色脉冲光环 + 头顶绿点；idle 画领口灰点；未匹配为 unknown（无标记，
 *     椅子保留）。座位数 = 13（10+3，沿用 4173 布局），超出座位的会话只在标签里汇总。
 * 10. 引擎 API：setData / setScene / getCamera / setCamera / setNight / setPaused /
 *     resetCamera / focus / resize / destroy；destroy 清理全部监听、rAF、定时器、
 *     ResizeObserver 与降级标签节点。
 * 11. 新增 ResizeObserver（容器变化即重算 W/H/DPR 并重绘），DPR 上限仍为 2（同 4173）。
 *
 * 【保留（逐段移植，算法常数不变）】
 * 12. project 正交投影（campus ox=.56/oy=.365，floor ox=.54/oy=.54，sin(pitch) 压扁）、
 *     settings() 的 unit 公式（campus 55 / floor 70；floor 且 H<850 用 70*max(.66,...)）、
 *     poly / box / rect3 / strokeLine / disc / ball / lighten / cylinder / textAt。
 * 13. 园区：ground 双层渐变 + 云团 + 草地斜带、road（含车道虚线）、tree、lamp、bench、
 *     pond、planters、campusGround 的整片园区布局、towerModel（玻璃幕墙 10 层带、
 *     竖梃、角柱、屋顶机房、正门、天线、A 座屋顶装饰）、hotspots 命中半径 90。
 * 14. 楼层：roomFloor（地面网格、后墙、左短墙、图书馆书脊、交付墙操作面板、门、窗）、
 *     desk、person、meetingArea（健身/器械区、会议室玻璃围合）、floorPeople 两排工位。
 * 15. 昼夜：state.night 控制地景/楼体/水色、最后叠 '#13202a35' 暗角（同 4173 观感）。
 * 16. 交互：指针拖动旋转（yaw ±.0044/px、pitch ±.0030/px）、右键/Shift 拖动改俯仰、
 *     滚轮 (.92 / 1.085)、双指捏合缩放、园区点击楼宇 hotspot 命中、
 *     clamp：campus yaw .13~1.13、floor yaw -.10~.53、pitch .28~.95、zoom .58~1.8。
 * 17. 默认机位：campus {yaw:.62,pitch:.60,zoom:1}，floor {yaw:.22,pitch:.70,zoom:1}。
 *
 * 【降级 / 契约缺口（已在实现中显式处理，未擅改契约）】
 * 18. 契约未给 facilities 的三维坐标：按 4173 园区的休闲设施点位顺序摆放，最多 3 个；
 *     无 facilities 时退回 4173 的固定装饰标牌（乒乓球台 / 电玩城）。
 * 19. 契约未给逐层交付物清单：图书馆书脊文案由 4173 的具体文件名改为类别词
 *     （交付物 / 回执 / 复核 / 交接 / 契约 / 本体），交付墙面板显示登记会话与运行数，
 *     不再显示虚构的交付物数量。
 * 20. 写死文案（'施工中'/'已封顶'/'24 个工作区'等）全部改为按真实数据推导；
 *     无数据时只显示"暂无楼宇数据"标牌，不补 mock。
 * ========================================================================== */

/* ---------------------------------------------------------------------------
 * 0. 片段级常量 / 工具（均为 4173 原常数，逐字保留）
 * ------------------------------------------------------------------------- */
const SE_DEFAULTS_CAMPUS = { yaw: 0.62, pitch: 0.60, zoom: 1 };
const SE_DEFAULTS_FLOOR = { yaw: 0.22, pitch: 0.70, zoom: 1 };
const SE_PITCH_MIN = 0.28;
const SE_PITCH_MAX = 0.95;
const SE_ZOOM_MIN = 0.58;
const SE_ZOOM_MAX = 1.8;
const SE_FLOOR_LIMIT = 10;   // 每楼最多 10 层（契约同）
const SE_SEAT_LIMIT = 13;    // 4173 floorPeople：10 + 3 个工位
const SE_TOWER_LIMIT = 4;    // 园区最多画 4 栋（3 栋个人定义 + 1 栋实时登记派生）
const SE_HOTSPOT_R = 90;     // 4173 towerModel hotspot 命中半径
const SE_CLAMP = (n, min, max) => Math.min(max, Math.max(min, n));
const SE_YAW_RANGE = (scene) => (scene === 'campus' ? [0.13, 1.13] : [-0.10, 0.53]);
const SE_CAMERA_KEY = (scene, towerId, floor) =>
  (scene === 'campus' ? 'campus' : 'floor:' + towerId + ':' + floor);
const SE_CAMERA_DEFAULTS = (scene) =>
  (scene === 'campus' ? SE_DEFAULTS_CAMPUS : SE_DEFAULTS_FLOOR);
const SE_IS_CAM = (c) =>
  !!c && typeof c === 'object' &&
  ['yaw', 'pitch', 'zoom'].every((k) => typeof c[k] === 'number' && Number.isFinite(c[k]));

const SE_TONE = {
  ok: '#11bd53', partial: '#d29b20', warn: '#c96f33',
  muted: '#8b948f', running: '#11bd53', idle: '#8b948f', unknown: '#b58217',
};

/* 宿主主题 token：全部带 fallback，token 名未知时仍可读（DSH 未开放 Theme 查询时的兜底）。 */
const SE_TOKEN = {
  text: 'var(--dsw-alias-text-primary, #1f2326)',
  muted: 'var(--dsw-alias-text-secondary, #66707a)',
  bg: 'var(--dsw-alias-bg, #f5f5ef)',
  raised: 'var(--dsw-alias-bg-raised, #f6f6f0)',
  glass: 'var(--dsw-alias-bg-surface, rgba(255,255,255,0.86))',
  border: 'var(--dsw-alias-border, rgba(121,122,108,0.22))',
  accent: 'var(--dsw-alias-accent, #c79f44)',
};

/* 兼容：ENV.React / ENV.h 是契约规定的入口，factory 形参为兜底。 */
const SE_React = (ENV && ENV.React) || React;
const SE_h = (ENV && ENV.h) || h;

/* 数据容错：取 towers 列表（支持 {view:{towers}} / {towers} / 裸数组 / 4173 旧格式）。 */
function SE_towersOf(data) {
  if (!data) return [];
  if (Array.isArray(data)) return data;
  if (Array.isArray(data.towers)) return data.towers;
  if (data.view && Array.isArray(data.view.towers)) return data.view.towers;
  return [];
}

/* ===========================================================================
 * 1. createSceneEngine(canvas, opts)
 *    opts: {
 *      memory: {read(key), write(key, camera)}       视角记忆适配器（必须有，可为 no-op）
 *      onCameraChange(key, camera)                   机位变化通知（去抖 160ms）
 *      onEnterFloor(towerId, floor)                  进入楼层通知
 *      onOpenTower(towerId)                          点楼体/楼名 → 打开楼的详情（boot 负责）
 *      onToast(str)                                  轻提示（boot 负责渲染）
 *      onOpenDeliveries(towerId, floor)              可选：交付墙入口
 *      onSelectPerson({towerId, floor, index, sessionId})  点击楼层小人（选中会话，联动个人助理）
 *      onLabels(labels[])                            标签描述符变化（scenePanel 用 React 渲染）
 *      labelsContainer                               可选：无 React 时的 DOM 降级容器
 *    }
 * ========================================================================== */
function SE_createSceneEngine(canvas, opts) {
  if (!canvas || typeof canvas.getContext !== 'function') {
    throw new Error('scene-engine: createSceneEngine 需要一个 canvas 元素');
  }
  const options = opts || {};
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('scene-engine: 无法获取 2D 上下文');

  const g = (typeof window !== 'undefined' && window) ||
    (typeof globalThis !== 'undefined' && globalThis) || {};

  let destroyed = false;
  const listeners = [];
  let ro = null;
  let rafId = 0;
  let animClock = 0;
  let lastAnim = 0;
  let commitTimer = 0;
  let pendingCamera = null;

  // 画布尺寸（CSS 像素）与设备像素比
  let W = 0;
  let H = 0;
  let DPR = 1;
  let unit = 72;
  let hotspots = [];

  // 数据（setData 注入；初始为空，绝不内置演示数据）
  let towers = [];
  let agentStatus = new Map();   // sessionId -> 'running' | 'idle'
  let facilities = [];
  let annex = null;
  let registryCount = null;

  // 视图状态：4173 的 state 收敛到这些字段
  const state = {
    scene: 'campus',
    towerId: null,
    floor: 1,
    yaw: SE_DEFAULTS_CAMPUS.yaw,
    pitch: SE_DEFAULTS_CAMPUS.pitch,
    zoom: SE_DEFAULTS_CAMPUS.zoom,
    night: false,
    paused: false,
    drag: null,
    moved: false,
  };

  // ---- 回调 / 记忆适配器 -----------------------------------------------------
  function notify(name) {
    const fn = options[name];
    if (typeof fn !== 'function') return;
    try {
      const args = Array.prototype.slice.call(arguments, 1);
      fn.apply(null, args);
    } catch (e) {
      // 宿主回调异常不得打断渲染循环
      if (g.console && g.console.warn) g.console.warn('[scene-engine] callback ' + name, e);
    }
  }
  function readMemory(key) {
    const m = options.memory;
    if (!m || typeof m.read !== 'function') return null;
    try { return m.read(key); } catch (e) { return null; }
  }
  function writeMemory(key, cam) {
    const m = options.memory;
    if (!m || typeof m.write !== 'function') return;
    try { m.write(key, { yaw: cam.yaw, pitch: cam.pitch, zoom: cam.zoom }); } catch (e) { /* 忽略 */ }
  }
  function on(target, type, fn, opt) {
    if (!target || typeof target.addEventListener !== 'function') return;
    target.addEventListener(type, fn, opt);
    listeners.push([target, type, fn, opt]);
  }
  const raf = (fn) => (typeof g.requestAnimationFrame === 'function'
    ? g.requestAnimationFrame(fn)
    : setTimeout(function () { fn(Date.now()); }, 33));
  const caf = (id) => (typeof g.cancelAnimationFrame === 'function'
    ? g.cancelAnimationFrame(id)
    : clearTimeout(id));

  // ---- 数据归一化（4173 旧格式 + 契约新格式都可吃） ---------------------------
  function normalizeFloor(raw, i) {
    if (typeof raw === 'string') {
      return {
        index: i + 1, name: raw, path: '—', what: '',
        source: '', registered: false, registration: 'unknown',
        workspaceId: null, sessionCount: null, sessionIds: [],
        registrationNote: '',
      };
    }
    const f = raw && typeof raw === 'object' ? raw : {};
    const name = typeof f.name === 'string' && f.name ? f.name : '（未命名楼层）';
    return {
      index: Number.isInteger(f.index) ? f.index : i + 1,
      name: name,
      path: typeof f.path === 'string' && f.path ? f.path : '—',
      what: typeof f.what === 'string' ? f.what : '',
      source: typeof f.source === 'string' ? f.source : '',
      registered: f.registered === true,
      registration: typeof f.registration === 'string' ? f.registration : 'unknown',
      workspaceId: typeof f.workspaceId === 'string' ? f.workspaceId : null,
      sessionCount: Number.isFinite(f.sessionCount) ? f.sessionCount : null,
      sessionIds: Array.isArray(f.sessionIds)
        ? f.sessionIds.filter((s) => typeof s === 'string' && s.length > 0)
        : [],
      registrationNote: typeof f.registrationNote === 'string' ? f.registrationNote : '',
    };
  }
  function normalizeTower(raw, i) {
    const t = raw && typeof raw === 'object' ? raw : {};
    const fallbackPos = [{ x: -3.2, z: 0.45 }, { x: 0, z: 0.45 }, { x: 3.2, z: 0.45 }, { x: 5.35, z: 0.45 }][i % 4];
    const floorsRaw = Array.isArray(t.floors) ? t.floors.slice(0, SE_FLOOR_LIMIT) : [];
    return {
      id: typeof t.id === 'string' && t.id ? t.id : 'tower-' + i,
      label: typeof t.label === 'string' && t.label ? t.label : '楼 ' + (i + 1),
      name: typeof t.name === 'string' ? t.name : '',
      desc: typeof t.desc === 'string' ? t.desc : '',
      semantic: typeof t.semantic === 'string' ? t.semantic : '',
      accent: typeof t.accent === 'string' ? t.accent : '#a764b0',
      x: Number.isFinite(t.x) ? t.x : fallbackPos.x,
      z: Number.isFinite(t.z) ? t.z : fallbackPos.z,
      floors: floorsRaw.map(normalizeFloor),
      overflow: Array.isArray(t.overflow) ? t.overflow.slice() : [],
      sessions: Number.isFinite(t.sessions) ? t.sessions : null,
    };
  }
  function normalizeData(input) {
    const rawTowers = SE_towersOf(input);
    towers = rawTowers.slice(0, SE_TOWER_LIMIT).map(normalizeTower);   // 默认 3 栋个人定义楼 + 1 栋 3092 实时登记派生楼
    // agents：契约 live.agents = [{sessionId,status}]；也接受 map 形态
    const agentsRaw = (input && (input.agents || (input.live && input.live.agents))) || null;
    agentStatus = new Map();
    if (Array.isArray(agentsRaw)) {
      for (const a of agentsRaw) {
        if (a && typeof a.sessionId === 'string') {
          agentStatus.set(a.sessionId, a.status === 'running' ? 'running' : a.status === 'idle' ? 'idle' : 'unknown');
        }
      }
    } else if (agentsRaw && typeof agentsRaw === 'object') {
      for (const k of Object.keys(agentsRaw)) {
        const v = agentsRaw[k];
        const s = typeof v === 'string' ? v : (v && v.status) || 'unknown';
        agentStatus.set(k, s === 'running' ? 'running' : s === 'idle' ? 'idle' : 'unknown');
      }
    }
    facilities = input && Array.isArray(input.facilities) ? input.facilities : [];
    annex = (input && input.annex && typeof input.annex === 'object') ? input.annex : null;
    const live = input && input.live && input.live.registry;
    registryCount = live && Number.isFinite(live.count) ? live.count : null;
    // 保持当前楼；不存在则退到第一栋
    if (!towers.some((t) => t.id === state.towerId)) {
      state.towerId = towers.length ? towers[0].id : null;
    }
  }

  // ---- 相机 ------------------------------------------------------------------
  function cameraKey() {
    return SE_CAMERA_KEY(state.scene, state.towerId || '', state.floor);
  }
  function cameraSnapshot() {
    return { yaw: state.yaw, pitch: state.pitch, zoom: state.zoom };
  }
  function pushCamera(force) {
    const cam = cameraSnapshot();
    const key = cameraKey();
    if (force) {
      if (commitTimer) { clearTimeout(commitTimer); commitTimer = 0; }
      pendingCamera = null;
      writeMemory(key, cam);
      notify('onCameraChange', key, { yaw: cam.yaw, pitch: cam.pitch, zoom: cam.zoom });
      return;
    }
    pendingCamera = { key: key, cam: cam };
    if (commitTimer) return;
    commitTimer = setTimeout(function () {
      commitTimer = 0;
      const p = pendingCamera;
      pendingCamera = null;
      if (!p || destroyed) return;
      writeMemory(p.key, p.cam);
      notify('onCameraChange', p.key, { yaw: p.cam.yaw, pitch: p.cam.pitch, zoom: p.cam.zoom });
    }, 160);
  }
  function restoreCamera() {
    const defaults = SE_CAMERA_DEFAULTS(state.scene);
    const saved = readMemory(cameraKey());
    const view = SE_IS_CAM(saved) ? saved : defaults;
    const range = SE_YAW_RANGE(state.scene);
    state.yaw = SE_CLAMP(view.yaw, range[0], range[1]);
    state.pitch = SE_CLAMP(view.pitch, SE_PITCH_MIN, SE_PITCH_MAX);
    state.zoom = SE_CLAMP(view.zoom, SE_ZOOM_MIN, SE_ZOOM_MAX);
  }

  // ---- 几何 / 渲染原语（4173 app.js 逐段移植） -------------------------------
  function settings() {
    const minDim = Math.min(W / 1374, H / 1120);
    unit = (state.scene === 'campus' ? 55 : 70) * Math.max(0.62, minDim) * state.zoom;
    if (state.scene === 'floor' && H < 850) {
      unit = 70 * Math.max(0.66, Math.min(W / 1374, H / 1000)) * state.zoom;
    }
  }
  function project(x, y, z) {
    const c = Math.cos(state.yaw), s = Math.sin(state.yaw);
    const rx = x * c - z * s;
    const rd = x * s + z * c;
    const ox = W * (state.scene === 'campus' ? 0.56 : 0.54);
    const oy = H * (state.scene === 'campus' ? 0.365 : 0.54);
    return {
      x: ox + rx * unit,
      y: oy + rd * unit * Math.sin(state.pitch) - y * unit * Math.cos(state.pitch),
      depth: rd,
    };
  }
  const P = (x, y, z) => project(x, y, z);
  function poly(ps, fill, stroke, sw, alpha) {
    ctx.save();
    ctx.globalAlpha = typeof alpha === 'number' ? alpha : 1;
    ctx.beginPath();
    ps.forEach((p, i) => {
      const q = Array.isArray(p) ? P(p[0], p[1], p[2]) : p;
      if (i) ctx.lineTo(q.x, q.y); else ctx.moveTo(q.x, q.y);
    });
    ctx.closePath();
    if (fill) { ctx.fillStyle = fill; ctx.fill(); }
    if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = typeof sw === 'number' ? sw : 1; ctx.stroke(); }
    ctx.restore();
  }
  function strokeLine(pts, color, width, alpha) {
    ctx.save();
    ctx.beginPath();
    pts.forEach((p, i) => {
      const q = Array.isArray(p) ? P(p[0], p[1], p[2]) : p;
      if (i) ctx.lineTo(q.x, q.y); else ctx.moveTo(q.x, q.y);
    });
    ctx.lineWidth = typeof width === 'number' ? width : 1;
    ctx.strokeStyle = color;
    ctx.globalAlpha = typeof alpha === 'number' ? alpha : 1;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.stroke();
    ctx.restore();
  }
  function rect3(x, y, z, w, d, color, stroke, sw) {
    poly([[x - w / 2, y, z - d / 2], [x + w / 2, y, z - d / 2], [x + w / 2, y, z + d / 2], [x - w / 2, y, z + d / 2]], color, stroke, sw);
  }
  function box(x, y, z, w, h, d, colors, stroke) {
    const c = colors || { top: '#f5f0df', front: '#d6cbad', right: '#bdbaa8' };
    const x0 = x - w / 2, x1 = x + w / 2, z0 = z - d / 2, z1 = z + d / 2, y1 = y + h;
    poly([[x0, y, z1], [x1, y, z1], [x1, y1, z1], [x0, y1, z1]], c.front, stroke, 0.7);
    poly([[x1, y, z0], [x1, y, z1], [x1, y1, z1], [x1, y1, z0]], c.right, stroke, 0.7);
    poly([[x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1]], c.top, stroke, 0.7);
  }
  function disc(x, y, z, r, color, stroke, dy) {
    const p = P(x, y, z);
    ctx.save();
    ctx.beginPath();
    ctx.ellipse(p.x, p.y, r * unit * 0.75, r * unit * 0.42 * (typeof dy === 'number' ? dy : 1), -0.11, 0, Math.PI * 2);
    ctx.fillStyle = color;
    ctx.fill();
    if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = 2; ctx.stroke(); }
    ctx.restore();
  }
  function lighten(hex, n) {
    if (typeof hex !== 'string' || !hex.startsWith('#') || hex.length !== 7) return hex;
    const v = hex.slice(1);
    return '#' + [0, 2, 4].map((i) => Math.min(255, parseInt(v.slice(i, i + 2), 16) + n).toString(16).padStart(2, '0')).join('');
  }
  function ball(x, y, z, r, color, shade) {
    const p = P(x, y, z), rr = r * unit;
    ctx.save();
    ctx.beginPath();
    ctx.arc(p.x, p.y, rr, 0, Math.PI * 2);
    if (shade === false) {
      ctx.fillStyle = color;
    } else {
      const grad = ctx.createRadialGradient(p.x - rr * 0.35, p.y - rr * 0.45, rr * 0.05, p.x, p.y, rr);
      grad.addColorStop(0, lighten(color, 25));
      grad.addColorStop(1, color);
      ctx.fillStyle = grad;
    }
    ctx.fill();
    ctx.restore();
  }
  function cylinder(x, y, z, r, h, color) {
    disc(x, y, z, r * 0.95, '#b3a78d');
    strokeLine([[x, y, z], [x, y + h, z]], color, Math.max(2, r * unit * 0.7));
    ball(x, y + h, z, r, color, false);
  }
  function textAt(text, x, y, size, color, bold) {
    ctx.save();
    ctx.font = (bold ? 'bold ' : '') + (size || 12) + 'px ui-monospace,monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = color || '#eee';
    ctx.fillText(text, x, y);
    ctx.restore();
  }

  // ---- 园区环境（4173 ground / road / tree / lamp / bench / pond / planters） --
  function ground() {
    const gr = ctx.createLinearGradient(0, 0, W, H);
    gr.addColorStop(0, state.night ? '#283f46' : '#f8f0d8');
    gr.addColorStop(0.5, state.night ? '#263942' : '#eaf2f7');
    gr.addColorStop(1, state.night ? '#1b2933' : '#edf5fb');
    ctx.fillStyle = gr;
    ctx.fillRect(0, 0, W, H);
    for (let i = 0; i < 6; i++) {
      const x = W * (0.45 + i * 0.09), y = H * (0.12 + (i % 3) * 0.055);
      ctx.fillStyle = state.night ? '#c7d1ca07' : '#ffffff27';
      ctx.beginPath();
      ctx.arc(x, y, unit * (1.3 + (i % 2)), 0, Math.PI * 2);
      ctx.fill();
    }
    const grass = state.night ? '#466e53' : '#8fc171';
    poly([{ x: -100, y: H * 0.03 }, { x: W + 100, y: H * 0.45 }, { x: W + 100, y: H + 100 }, { x: -100, y: H + 100 }], grass);
    if (!state.night) {
      poly([{ x: 0, y: H * 0.05 }, { x: W * 0.31, y: H * 0.31 }, { x: W * 0.12, y: H * 0.55 }, { x: 0, y: H * 0.43 }], '#8fc16e');
    }
  }
  function road(x, z, w, d, orientation) {
    rect3(x, -0.018, z, w, d, state.night ? '#8a8980' : '#ebe9dc');
    rect3(x, 0.006, z, w - 0.22, d - 0.22, state.night ? '#73787a' : '#b4b8b2');
    if (orientation !== 'z') {
      for (let i = -w / 2 + 0.35; i < w / 2 - 0.35; i += 0.85) rect3(x + i, 0.013, z, 0.30, 0.035, '#f9f9e8');
    } else {
      for (let i = -d / 2 + 0.35; i < d / 2 - 0.35; i += 0.85) rect3(x, 0.013, z + i, 0.035, 0.3, '#f9f9e8');
    }
  }
  function tree(x, z, s, alt) {
    const size = typeof s === 'number' ? s : 0.6;
    disc(x, 0.025, z, size * 0.56, '#659d5a54');
    strokeLine([[x, 0.04, z], [x, size * 0.52, z]], '#967d49', Math.max(2, unit * 0.06 * size));
    const cc = alt ? ['#75a75e', '#81bd6b', '#9dcc82'] : ['#6ba968', '#81b96d', '#97cf82'];
    ball(x, size * 0.76, z, size * 0.43, cc[0]);
    ball(x - size * 0.24, size * 0.62, z + size * 0.12, size * 0.31, cc[1]);
    ball(x + size * 0.14, size * 0.90, z - size * 0.06, size * 0.27, cc[2]);
  }
  function lamp(x, z) {
    strokeLine([[x, 0.02, z], [x, 1.05, z]], '#91714d', 2);
    const p = P(x, 1.08, z);
    ctx.save();
    ctx.shadowColor = '#ffc263';
    ctx.shadowBlur = 11;
    ctx.fillStyle = '#f5bc60';
    ctx.fillRect(p.x - 3, p.y - 3, 6, 7);
    ctx.restore();
  }
  function bench(x, z) {
    box(x, 0.08, z, 0.43, 0.09, 0.14, { top: '#b67849', front: '#7b5134', right: '#8b6748' });
    box(x, 0.19, z - 0.08, 0.43, 0.08, 0.07, { top: '#c48d58', front: '#845a3c', right: '#916c4a' });
  }
  function pond(x, z) {
    disc(x, 0.035, z, 1.28, '#fdf7e7');
    disc(x, 0.048, z, 1.14, '#6bb7c7');
    disc(x, 0.057, z, 0.92, '#3899b8');
    disc(x, 0.071, z, 0.20, '#bfe9e8');
    const p = P(x, 0.11, z);
    ctx.save();
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(p.x, p.y, 9, 4, 0, 0, 7);
    ctx.stroke();
    ctx.restore();
    strokeLine([[x, 0.12, z], [x, 0.52, z]], '#e7f9f1', 2);
    ball(x, 0.54, z, 0.06, '#e8f7e5', false);
    bench(x - 0.5, z + 0.9);
  }
  function planters() {
    const trees = [[-5.4, 3.9, 0.42], [-4.1, 4.0, 0.30], [-4.9, 2.7, 0.45], [-3.7, 2.4, 0.42], [-1.4, 3.0, 0.65], [1.3, 3.9, 0.47], [4.3, 3.7, 0.48], [5.6, 1.4, 0.50], [5.8, -2.4, 0.47], [-5.8, -1.8, 0.46], [6.1, -0.5, 0.40]];
    for (const t of trees) tree(t[0], t[1], t[2]);
    const lamps = [[-5.7, 4.5], [-3, 4.8], [-0.2, 5.1], [2.5, 4.7], [5.2, 4.8], [-6.1, 1.2], [6.5, 1.0], [0.7, -3.7]];
    for (const l of lamps) lamp(l[0], l[1]);
  }
  function campusGround() {
    ground();
    road(0, 5.95, 17, 1.55, 'x');
    road(2, 10, 1.2, 10, 'z');
    // 园区外围绿化与通路（4173 原布局）
    rect3(-9, 0.045, 1, 6.5, 7.5, state.night ? '#69885e' : '#a3cc7a', '#f7f6e8', 2);
    road(-8.4, 4.0, 6, 0.6, 'x');
    rect3(-1.5, -0.05, 12.1, 8.4, 5.5, '#d7deba', '#f5f2e3', 1.5);
    rect3(-1.5, 0.0, 12.1, 8.1, 5.2, state.night ? '#8a9d75' : '#cbd3a9');
    for (let i = -5; i <= 5; i += 1.4) strokeLine([[i, 0.05, 9.65], [i, 0.05, 9.45]], '#8a834d', 2);
    for (let i = -5; i <= 2; i += 1.4) strokeLine([[i, 0.05, 14.55], [i, 0.05, 14.4]], '#8a834d', 2);
    box(-2.3, 0.015, 12.0, 0.8, 0.17, 0.35, { top: '#ecb638', front: '#b98627', right: '#bf932d' });
    box(1.15, 0.025, 13.0, 0.62, 0.4, 0.52, { top: '#f6c34d', front: '#bb9035', right: '#9e8d4b' });
    // 中央地块与景观
    rect3(0, -0.10, 0.40, 13.3, 9.4, '#eceee0', '#f7f4e5', 2.2);
    rect3(0, -0.045, 0.4, 12.95, 9.05, state.night ? '#69925f' : '#9eca7b');
    rect3(0, -0.02, 0.55, 12.15, 8.05, state.night ? '#78a36c' : '#98c774');
    rect3(0.1, 0.005, -0.36, 7.55, 4.25, '#e7e0c9');
    rect3(0.15, 0.012, -0.35, 6.7, 3.6, '#efe9d7');
    // 铺装与斑马线
    strokeLine([[-5.9, 0.03, 1.2], [-3.8, 0.03, -1.1], [-2.8, 0.03, -2.9]], '#f5f0d8', 19);
    strokeLine([[1.5, 0.026, 3.7], [3.7, 0.026, 2.6], [4.9, 0.026, 2.0]], '#f0ead5', 20);
    strokeLine([[0.3, 0.025, 3.8], [0.8, 0.025, 4.5], [1.2, 0.025, 4.5]], '#e7d8b6', 14);
    for (let i = 0; i < 4; i++) disc(-0.35 + i * 0.44, 0.028, 4.25, 0.24, i % 2 ? '#d6d7b2' : '#efead3');
    pond(-4.20, 2.6);
    planters();
    // 中央小广场喷泉
    disc(1.6, 0.02, 2.0, 0.49, '#b5bfa1');
    disc(1.6, 0.03, 2, 0.23, '#e6e7da');
    disc(1.6, 0.04, 2, 0.11, '#a2be9d');
    // 停车场
    rect3(5.13, 0.018, 3.62, 2.05, 1.15, '#d9d8c9', '#eae4d5', 2);
    const carTops = ['#e59c82', '#6b97b7', '#dad9d3'];
    for (let i = 0; i < 3; i++) {
      const cx = 4.52 + i * 0.59, cz = 3.69;
      box(cx, 0.02, cz, 0.46, 0.12, 0.75, { top: carTops[i], front: '#697d83', right: '#879a93' });
      box(cx, 0.14, cz - 0.04, 0.3, 0.09, 0.3, { top: '#bfcbd3', front: '#69829c', right: '#a1b0b5' });
    }
    // 长椅与门禁
    bench(-4.9, 1.2); bench(3.3, 4.3); bench(5.0, 0.4); bench(-5, 4.4);
    box(3.1, 0.02, 2.7, 1.65, 0.2, 0.22, { top: '#9e6e49', front: '#6f5035', right: '#9f6a43' });
    for (const dx of [-0.6, 0.6]) box(3.1 + dx, 0.01, 2.7, 0.13, 1.05, 0.13, { top: '#865a35', front: '#77502c', right: '#8c603e' });
    // 侧边休闲角（乒乓球台 / 电玩城隐喻，见标签降级说明）
    box(-10, 0.005, 2.3, 1.8, 0.3, 1.5, { top: '#b27d4d', front: '#7f5637', right: '#a07145' });
    box(-9.4, 0.06, -1, 0.5, 0.04, 0.7, { top: '#fff7d9', front: '#e8e0d7', right: '#d3d6c0' });
    box(-10.7, 0.06, -0.5, 0.5, 0.04, 0.7, { top: '#fff7d9', front: '#e8e0d7', right: '#d3d6c0' });
    tree(-10.5, -2.2, 0.5); tree(-8.3, -2.3, 0.45); tree(-8.5, 3.2, 0.4);
    tree(-0.5, 11.7, 0.34); tree(3.3, 12, 0.4); tree(6.9, 3.0, 0.42);
  }

  // 单栋楼（4173 towerModel 逐段移植：底座 / 10 层玻璃带 / 竖梃 / 角柱 / 屋顶 / 正门 / 天线 / A 座屋顶装饰）
  function towerModel(t) {
    const x = t.x, z = t.z;
    disc(x, -0.02, z, 1.7, '#28362b1c');
    box(x, 0.035, z, 2.35, 0.28, 2.25, { top: '#ddd9cb', front: '#b1b4a6', right: '#acb4ac' });
    box(x, 0.31, z, 1.95, 5.37, 1.95, { top: '#b8c3c8', front: state.night ? '#4b687d' : '#778fa3', right: state.night ? '#517087' : '#96adba' }, '#718692');
    for (let i = 0; i < 10; i++) {
      const y = 0.42 + i * 0.51;
      poly([[x - 1, y + 0.04, z + 1.00], [x + 1, y + 0.04, z + 1.00], [x + 1, y + 0.42, z + 1.00], [x - 1, y + 0.42, z + 1.00]], i % 2 ? '#aac1d0' : '#bfd5de', null, 1, 0.67);
      poly([[x + 0.99, y + 0.05, z - 1], [x + 0.99, y + 0.05, z + 1], [x + 0.99, y + 0.42, z + 1], [x + 0.99, y + 0.42, z - 1]], i % 2 ? '#92adb9' : '#c4cfd3', null, 1, 0.82);
      box(x, y + 0.43, z, 2.12, 0.055, 2.16, { top: '#e7e1d1', front: '#d8d6ce', right: '#c6c5bd' });
      for (let j = -0.53; j <= 0.54; j += 0.53) strokeLine([[x + j, y + 0.05, z + 1.03], [x + j, y + 0.40, z + 1.03]], '#e9e8d6', 1.5);
      strokeLine([[x + 1.01, y + 0.07, z - 0.25], [x + 1.01, y + 0.39, z - 0.25]], '#e6e7e2', 1.2);
    }
    for (const dx of [-0.94, 0.94]) box(x + dx, 0.31, z, 0.11, 5.45, 0.11, { top: '#bdcbd3', front: '#e4e3d8', right: '#d9d7cc' });
    box(x, 5.77, z, 2.33, 0.14, 2.32, { top: '#e9e2cc', front: '#b3afa1', right: '#d2c9b3' });
    box(x + 0.32, 5.91, z - 0.15, 0.68, 0.18, 0.55, { top: '#d2d3cd', front: '#aeb1aa', right: '#c5c7bd' });
    box(x + 0.29, 6.10, z - 0.15, 0.12, 0.08, 0.12, { top: '#adb5b9', front: '#919fa4', right: '#939fa5' });
    // 正门
    box(x - 0.25, 0.29, z + 1.13, 0.55, 0.75, 0.16, { top: '#d7b478', front: '#72543a', right: '#715638' });
    poly([[x - 0.42, 0.32, z + 1.24], [x - 0.11, 0.32, z + 1.24], [x - 0.11, 0.90, z + 1.24], [x - 0.42, 0.90, z + 1.24]], '#47808b');
    // 天线
    strokeLine([[x + 0.66, 5.87, z - 0.6], [x + 0.66, 6.55, z - 0.6]], '#e0a562', 1.4);
    ball(x + 0.66, 6.55, z - 0.6, 0.035, '#e8b273', false);
    // A 座屋顶装饰（4173 原设计，只按 id==='a' 触发）
    if (t.id === 'a') {
      strokeLine([[x - 0.55, 5.85, z - 0.45], [x - 0.55, 7.07, z - 0.45]], '#c39a40', 3);
      strokeLine([[x - 0.55, 7.06, z - 0.45], [x + 0.35, 7.06, z - 0.45]], '#c39a40', 2);
      strokeLine([[x + 0.25, 7.03, z - 0.45], [x + 0.25, 6.30, z - 0.45]], '#b79238', 1.5);
      strokeLine([[x - 0.55, 7.07, z - 0.45], [x + 0.20, 6.15, z - 0.45]], '#c39a40', 1.4);
      strokeLine([[x + 0.28, 6.22, z - 0.45], [x + 0.28, 5.80, z - 0.45]], '#b79238', 1);
      box(x - 0.7, 5.93, z - 0.28, 0.24, 0.16, 0.27, { top: '#d9a538', front: '#b78a2e', right: '#b58d3b' });
    }
    // 点击热点：园区视图点楼 = 打开该楼（4173 用 90px 半径）
    hotspots.push({ kind: 'tower', id: t.id, point: P(x, 2.5, z), r: SE_HOTSPOT_R });
  }
  function campusScene() {
    campusGround();
    towers.forEach(towerModel);
  }

  // ---- 楼层室内（4173 roomFloor / desk / person / meetingArea / floorPeople） --
  function wallPanel(x, y, z, w, h, fill) {
    poly([[x - w / 2, y, z], [x + w / 2, y, z], [x + w / 2, y + h, z], [x - w / 2, y + h, z]], fill);
  }
  function roomFloor(rec, seat) {
    const bg = ctx.createLinearGradient(0, 0, W, H);
    bg.addColorStop(0, '#f5f2e7');
    bg.addColorStop(0.55, '#edf4f6');
    bg.addColorStop(1, '#fffaf0');
    ctx.fillStyle = state.night ? '#273139' : bg;
    ctx.fillRect(0, 0, W, H);
    for (let i = 0; i < 6; i++) {
      ctx.fillStyle = '#ffffff24';
      ctx.beginPath();
      ctx.arc(W * (0.55 + i * 0.07), H * (0.15 + (i % 3) * 0.055), unit * (1.5 + (i % 2)), 0, Math.PI * 2);
      ctx.fill();
    }
    rect3(0, -0.30, 0, 14.1, 10.0, '#f4eedc');
    box(0, -0.20, 0, 14.0, 0.23, 9.6, { top: '#e9e5d8', front: '#b9b2a0', right: '#d6cdb8' });
    rect3(0, 0.055, 0, 13.7, 9.25, '#eee9da', '#fdfaf0', 1);
    for (let x = -6.4; x < 6.4; x += 1.05) strokeLine([[x, 0.058, -4.58], [x, 0.058, 4.58]], '#cfcbbb', 0.75, 0.27);
    for (let z = -4.45; z < 4.45; z += 1.05) strokeLine([[-6.7, 0.059, z], [6.7, 0.059, z]], '#cfcbbb', 0.75, 0.26);
    // 后墙与上层结构
    box(0, 0.0, -4.56, 13.9, 3.65, 0.22, { top: '#fbf8eb', front: '#eae5d9', right: '#ded8cb' });
    box(0, 3.56, -4.58, 14.0, 0.16, 0.42, { top: '#fcf7e8', front: '#eae2d6', right: '#d9d3c3' });
    // 左侧短墙
    box(-6.85, 0.05, -0.10, 0.22, 3.5, 8.95, { top: '#f4efdf', front: '#eae5d7', right: '#d8d2c1' });
    // 图书馆书架（书脊文案：4173 的具体文件名 → 类别词，因为契约无逐层交付物清单）
    box(-2.15, 1.6, -4.36, 7.1, 1.75, 0.20, { top: '#5d4c3d', front: '#4e3d30', right: '#453c30' });
    const bookNames = ['交付物', '回执', '复核', '交接', '契约', '本体'];
    for (let i = 0; i < 6; i++) {
      const x = -5.13 + i * 1.13;
      box(x, 1.81, -4.20, 0.87, 1.27, 0.08, { top: '#a78254', front: '#d8be91', right: '#8b7053' });
      wallPanel(x, 1.9, -4.13, 0.63, 0.88, '#fff7ed');
      wallPanel(x, 2.14, -4.12, 0.25, 0.28, '#e55355');
      const p = P(x, 2.28, -4.10);
      textAt('PDF', p.x, p.y, 9, '#fff', true);
      const p2 = P(x, 1.64, -4.04);
      textAt(bookNames[i], p2.x, p2.y + 3, 9, '#f9efdd');
    }
    // 交付墙面板：只显示真实登记/运行数（不显示虚构交付物数量）
    box(3.34, 1.55, -4.33, 2.0, 1.5, 0.16, { top: '#344a58', front: '#1a3547', right: '#21394b' });
    wallPanel(3.34, 1.6, -4.22, 1.75, 1.18, '#173245');
    for (let i = 0; i < 5; i++) { const y = 1.77 + i * 0.22; strokeLine([[2.62, y, -4.1], [4.07, y, -4.1]], '#426176', 0.7); }
    const k = P(3.30, 2.72, -4.11);
    textAt('交付墙 · 可回源', k.x, k.y, 11, '#c5d9e8', true);
    const running = runningCount(seat);
    const lines = [
      '登记会话 ' + (seat.total == null ? '—' : seat.total),
      '运行 ' + running,
      '工位 ' + seat.count + '/' + SE_SEAT_LIMIT,
      '等登记核对',
    ];
    for (let i = 0; i < 4; i++) {
      const p = P(2.65, 2.43 - i * 0.18, -4.04);
      textAt(lines[i], p.x, p.y, 9, '#d5e2ec');
    }
    // 门与窗
    box(5.55, 0, -4.31, 2.1, 2.58, 0.25, { top: '#f3d3a0', front: '#f7dba8', right: '#e1bb86' });
    strokeLine([[5.55, 0.09, -4.12], [5.55, 2.52, -4.12]], '#c2a37a', 3);
    for (const x of [5.4, 5.71]) disc(x, 1.23, -4.08, 0.04, '#ad8154');
    box(4.8, 3.45, -4.55, 1.6, 0.16, 0.40, { top: '#f3c15b', front: '#db9d24', right: '#b88930' });
    // 楼层名（4173 用 DOM 标题；这里仅画在墙面，避免 DOM 侵入）
    if (rec) {
      const nm = String(rec.name || '').split(' — ')[0].slice(0, 22);
      const p = P(-1.2, 3.3, -4.5);
      textAt(nm, p.x, p.y, 13, '#6d7175', true);
    }
  }
  function desk(x, z, wide) {
    const w = typeof wide === 'number' ? wide : 0.95;
    box(x, 0.55, z, w, 0.11, 0.60, { top: '#d7a875', front: '#b47c50', right: '#ab7248' });
    for (const dx of [-w * 0.35, w * 0.35]) box(x + dx, 0.08, z, 0.10, 0.45, 0.10, { top: '#866a4c', front: '#896b4c', right: '#7a6146' });
    box(x, 0.70, z - 0.10, 0.27, 0.27, 0.09, { top: '#546875', front: '#465b65', right: '#718b99' });
    box(x, 0.62, z + 0.10, 0.28, 0.05, 0.22, { top: '#71818e', front: '#6f8590', right: '#829096' });
  }
  // 小人：4173 person 的椅子/身体/头 + 新增状态外观（running 光环脉冲、idle 领口灰点）
  function person(x, z, i, status) {
    const clothes = ['#7896a0', '#607f8b', '#bf778c', '#cba57d', '#8c9ba3', '#4f6982'];
    box(x, 0.11, z + 0.14, 0.32, 0.31, 0.28, { top: '#69818c', front: '#506977', right: '#758997' });
    box(x, 0.31, z + 0.06, 0.32, 0.37, 0.24, { top: clothes[i % clothes.length], front: clothes[i % clothes.length], right: '#58717c' });
    ball(x, 0.80, z + 0.06, 0.18, ['#dca782', '#e9bc94', '#c49575'][i % 3]);
    ball(x, 0.84, z - 0.045, 0.172, ['#2e4541', '#554b47', '#313a3b'][i % 3], false);
    if (status === 'running') {
      const pulse = state.paused ? 0.35 : (Math.sin(animClock * 0.006) * 0.5 + 0.5);
      const f = P(x, 0.05, z + 0.06);
      ctx.save();
      ctx.beginPath();
      ctx.ellipse(f.x, f.y, unit * (0.24 + 0.07 * pulse), unit * (0.13 + 0.035 * pulse), -0.11, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(17,189,83,' + (0.4 + 0.45 * pulse) + ')';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.restore();
      ball(x, 0.99, z + 0.06, 0.055, '#4fc98a', false);
    } else if (status === 'idle') {
      ball(x, 0.70, z + 0.06, 0.05, '#9aa6a3', false);
    }
  }
  function emptyChair(x, z) {
    box(x, 0.11, z + 0.14, 0.32, 0.31, 0.28, { top: '#8496a1', front: '#6b7f8b', right: '#8b9aa5' });
  }
  function meetingArea() {
    rect3(0, 0.085, 2.8, 11.7, 2.25, '#aaa9a744');
    for (let x = -5.0; x < -1.4; x += 2.1) {
      box(x, 0.12, 2.66, 1.5, 0.25, 0.65, { top: '#9ba6ac', front: '#7d8b92', right: '#8f9ea7' });
      box(x, 0.36, 2.40, 0.47, 0.62, 0.12, { top: '#637883', front: '#536b78', right: '#687d89' });
      strokeLine([[x, 0.25, 2.48], [x, 0.83, 2.45]], '#586f7a', 3);
      disc(x + 0.2, 0.20, 2.98, 0.06, '#ef9953');
    }
    box(2.5, 0.18, 2.45, 1.7, 1.18, 0.68, { top: '#7c8998', front: '#727f89', right: '#606c78' });
    box(2.7, 0.16, 3.31, 1.2, 0.32, 0.54, { top: '#838d98', front: '#6a7985', right: '#6b7885' });
    strokeLine([[1.9, 0.19, 2.45], [1.9, 0.95, 2.45]], '#596d7f', 3);
    strokeLine([[3.10, 0.17, 2.45], [3.10, 1.12, 2.45]], '#596d7f', 3);
    box(4.53, 0.1, 2.88, 1.0, 0.37, 1.3, { top: '#89969b', front: '#657986', right: '#6b7a82' });
    for (const x of [-0.65, 0.0, 0.65]) { disc(x, 0.11, 3.45, 0.14, '#8fa5aa'); ball(x, 0.18, 3.45, 0.07, '#e1a15c', false); }
    box(-2.5, 0.11, 3.78, 0.38, 0.55, 0.55, { top: '#aa90c8', front: '#9477b5', right: '#ad95c5' });
    box(-1.8, 0.11, 3.78, 0.38, 0.66, 0.55, { top: '#d78c9a', front: '#bd697d', right: '#d38b99' });
    // 会议室玻璃围合
    rect3(0.30, 0.08, 0.78, 2.55, 1.55, '#dce9de55');
    box(0.3, 0.28, 0.75, 1.57, 0.22, 0.83, { top: '#c49b71', front: '#a77f58', right: '#b58c61' });
    for (const dx of [-0.85, 0.85]) for (const dz of [-0.55, 0.55]) box(0.3 + dx, 0.1, 0.75 + dz, 0.27, 0.29, 0.25, { top: '#87939a', front: '#73818d', right: '#8597a0' });
    for (const x of [-1.03, 1.67]) strokeLine([[x, 0.15, -0.16], [x, 1.83, -0.16]], '#90a3a5', 1.3);
    for (const x of [-1.03, 1.67]) strokeLine([[x, 0.15, 1.65], [x, 1.83, 1.65]], '#90a3a5', 1.3);
    strokeLine([[-1.03, 1.83, -0.16], [1.67, 1.83, -0.16]], '#a0afb1', 1.4);
    strokeLine([[-1.03, 1.83, 1.65], [1.67, 1.83, 1.65]], '#a0afb1', 1.4);
    poly([[-1.03, 0.12, 1.65], [1.67, 0.12, 1.65], [1.67, 1.83, 1.65], [-1.03, 1.83, 1.65]], '#d4edeb', null, 1, 0.15);
  }
  function floorPeople(seat) {
    // 第一排 10 座 + 第二排 3 座（4173 布局未变）
    for (let i = 0; i < 10; i++) {
      const x = -5.9 + i * 1.23, z = -2.05 + (i % 2) * 0.11;
      desk(x, z, 0.82);
      if (i < seat.count) person(x, z - 0.32, i, seat.statusFor(i));
      else emptyChair(x, z - 0.32);
    }
    for (let i = 0; i < 3; i++) {
      const x = -5.9 + i * 1.5, z = -3.0;
      const idx = 10 + i;
      desk(x, z, 0.8);
      if (idx < seat.count) person(x, z - 0.23, idx, seat.statusFor(idx));
      else emptyChair(x, z - 0.23);
    }
    tree(-6.6, -3.8, 0.34);
    tree(6.3, -2.2, 0.48);
  }
  function floorScene(rec, seat) {
    roomFloor(rec, seat);
    meetingArea();
    floorPeople(seat);
  }

  // ---- 数据查询 --------------------------------------------------------------
  function currentTower() {
    return towers.find((t) => t.id === state.towerId) || towers[0] || null;
  }
  function floorRecord(towerId, idx) {
    const t = towers.find((x) => x.id === towerId);
    if (!t || !t.floors.length) return null;
    return t.floors.find((f) => f.index === idx) || t.floors[idx - 1] || null;
  }
  function seatInfo(rec) {
    const empty = { count: 0, total: 0, ids: [], statusFor: () => 'unknown' };
    if (!rec) return empty;
    const ids = Array.isArray(rec.sessionIds) ? rec.sessionIds.filter((s) => typeof s === 'string' && s) : [];
    const totalRaw = Number.isFinite(rec.sessionCount) ? rec.sessionCount : ids.length;
    const total = Math.max(0, totalRaw);
    const count = Math.min(SE_SEAT_LIMIT, total);
    const statusFor = (i) => {
      const id = ids[i];
      if (!id) return 'unknown';
      const s = agentStatus.get(id);
      return s === 'running' ? 'running' : s === 'idle' ? 'idle' : 'unknown';
    };
    return { count, total, ids, statusFor };
  }
  function runningCount(seat) {
    let n = 0;
    for (let i = 0; i < seat.count; i++) if (seat.statusFor(i) === 'running') n++;
    return n;
  }
  function towerRunning(t) {
    let n = 0;
    for (const f of t.floors) {
      for (const id of f.sessionIds) if (agentStatus.get(id) === 'running') n++;
    }
    return n;
  }
  function hasRunningSeat() {
    const rec = floorRecord(state.towerId, state.floor);
    const seat = seatInfo(rec);
    return runningCount(seat) > 0;
  }
  function floorTone(f) {
    if (f.registration === 'exact' || f.registered === true) return 'ok';
    if (f.registration === 'snapshot-only' || f.registration === 'unknown' || !f.registration) return 'muted';
    return 'warn';
  }

  // ---- 标签（描述符；DOM 由 scenePanel / labelsContainer 渲染，禁止 innerHTML） --
  function truncate(str, len) {
    const s = String(str || '');
    const n = typeof len === 'number' ? len : 7;
    return s.length > n ? s.slice(0, n - 1) + '…' : s;
  }
  function shortSessionId(id) {
    const s = String(id || '');
    return s.length > 10 ? '…' + s.slice(-8) : s;
  }
  function sessionStatusText(status) {
    if (status === 'running') return '运行中';
    if (status === 'idle') return '空闲';
    return '状态未知';
  }
  function buildLabels() {
    if (!W || !H) return [];
    settings();
    const out = [];
    const push = (label) => out.push(label);
    if (state.scene === 'campus') {
      if (!towers.length) {
        // 诚实空态：不补 mock 楼宇
        push({ key: 'empty', kind: 'sign', x: W * 0.5, y: H * 0.42, text: '暂无楼宇数据', sub: '等待 /dsh-tower/api/state', tone: 'muted', title: '数据桥尚未提供 view.towers', onClick: () => notify('onToast', '暂无楼宇数据：等待 Host 提供 /dsh-tower/api/state') });
        return out;
      }
      towers.forEach((t) => {
        const total = t.floors.length;
        const okCount = t.floors.filter((f) => f.registration === 'exact' || f.registered === true).length;
        let text;
        let tone;
        if (!total) { text = '无楼层'; tone = 'muted'; }
        else if (okCount === total) { text = total + ' 层已核对'; tone = 'ok'; }
        else if (okCount > 0) { text = okCount + '/' + total + ' 层已核对'; tone = 'partial'; }
        else { text = total + ' 层待核对'; tone = 'warn'; }
        const running = towerRunning(t);
        if (running) text += ' · 运行 ' + running;
        const top = P(t.x, 6.05, t.z);
        push({
          key: 'tower-status:' + t.id, kind: 'towerStatus',
          x: top.x + 25, y: top.y - 14, text: text, tone: tone,
          title: t.label + (t.semantic ? ' · ' + t.semantic : '') + '：' + text,
          onClick: () => openTower(t.id),
        });
        const footer = P(t.x, 0.18, t.z + 1.15);
        push({
          key: 'tower-footer:' + t.id, kind: 'towerFooter',
          x: footer.x, y: footer.y - 3,
          text: t.label + ' │ ' + total + ' 个入口' + (t.sessions != null ? ' · ' + t.sessions + ' 会话' : ''),
          title: '进入 ' + t.label,
          onClick: () => openTower(t.id),
        });
        t.floors.forEach((f, j) => {
          const idx = Number.isInteger(f.index) ? f.index : j + 1;
          if (idx < 1 || idx > SE_FLOOR_LIMIT) return;
          const p = P(t.x, 0.64 + (idx - 1) * 0.51, t.z + 1.12);
          push({
            key: 'floor-entry:' + t.id + ':' + idx, kind: 'towerFloor',
            x: p.x - 20, y: p.y - 2,
            floorNo: String(idx).padStart(2, '0'),
            text: truncate(f.name, 7),
            tone: floorTone(f),
            title: t.label + ' F' + idx + '：' + f.name + (f.registrationNote ? '（' + f.registrationNote + '）' : ''),
            onClick: () => enterFloor(t.id, idx),
          });
        });
      });
      // 设施标牌：契约的 facilities（无坐标 → 按 4173 休闲设施点位顺序摆放）
      const facilitySlots = [
        { x: -9.85, y: 0.45, z: -1.35, dx: 0, dy: -18 },
        { x: -10, y: 1.0, z: 2.3, dx: -9, dy: 3 },
        { x: -1.2, y: 0.45, z: 11, dx: 0, dy: -15 },
      ];
      const facilitySpecs = facilities.length
        ? facilities.slice(0, 3).map((f, i) => ({
          key: 'facility:' + (f && f.id ? f.id : i),
          text: (f && f.label) || '设施',
          sub: (f && f.realSemantics) || '',
          title: [f && f.label, f && f.realSemantics, f && f.boundary].filter(Boolean).join(' · '),
          toast: ((f && f.label) || '设施') + '：' + ((f && f.realSemantics) || '表现隐喻') + (f && f.boundary ? '（边界：' + f.boundary + '）' : ''),
        }))
        : [
          { key: 'facility:pingpong', text: '乒乓球台', sub: '休闲设施 · 表现隐喻', title: '乒乓球台：园区休闲设施（表现隐喻），对打玩法待实装', toast: '乒乓球台：园区休闲设施（表现隐喻），对打玩法待实装' },
          { key: 'facility:arcade', text: '电玩城', sub: '休闲设施 · 表现隐喻', title: '电玩城：互动设施（表现隐喻），小游戏待实装', toast: '电玩城：互动设施（表现隐喻），小游戏待实装' },
        ];
      facilitySpecs.forEach((spec, i) => {
        const s = facilitySlots[i] || facilitySlots[0];
        const p = P(s.x, s.y, s.z);
        push({
          key: spec.key, kind: 'sign',
          x: p.x + s.dx, y: p.y + s.dy,
          text: spec.text, sub: spec.sub, tone: 'muted',
          title: spec.title, onClick: () => notify('onToast', spec.toast),
        });
      });
      // 预留地块（园区几何里有；annex 有数据则用数据）
      // 预留地块：若 facilities 已占满 3 个点位，annex 标牌上移 34px 避免重叠
      const annexSlot = facilitySlots[2];
      const annexDy = facilities.length >= 3 ? -34 : -15;
      const ap = P(annexSlot.x, annexSlot.y, annexSlot.z);
      push({
        key: 'annex', kind: 'sign', x: ap.x, y: ap.y + annexDy,
        text: annex && annex.label ? annex.label : '预留视图',
        sub: annex && annex.note ? annex.note : '待平台授权',
        tone: 'muted',
        title: (annex && annex.label ? annex.label : '预留视图') + '：' + (annex && annex.note ? annex.note : '数据待授权，不预填'),
        onClick: () => notify('onToast', (annex && annex.label ? annex.label : '预留视图') + '：' + (annex && annex.note ? annex.note : '数据待授权，不预填')),
      });
      const overflowTotal = towers.reduce((a, t) => a + t.overflow.length, 0);
      if (overflowTotal > 0) {
        const p = P(8.0, 0.5, 1.8);
        push({
          key: 'overflow', kind: 'sign', x: p.x, y: p.y + 1,
          text: '溢出工作区 ×' + overflowTotal, sub: '登记在册 · 不进楼层',
          tone: 'muted',
          title: overflowTotal + ' 个工作区在溢出清单（完整在册，楼层上限内不堆 3D）',
          onClick: () => notify('onToast', overflowTotal + ' 个工作区在溢出清单（完整在册，不堆 3D）'),
        });
      }
      if (registryCount != null) {
        const p = P(8.25, 0.2, 3.6);
        push({
          key: 'registry', kind: 'sign', x: p.x, y: p.y + 3,
          text: '本机登记', sub: '工作区 · ' + registryCount + ' 个',
          tone: 'muted',
          title: '本机 workspaceRegistry 实测 ' + registryCount + ' 个登记工作区',
          onClick: () => notify('onToast', '本机 workspaceRegistry 实测 ' + registryCount + ' 个登记工作区'),
        });
      }
      return out;
    }
    // ---- 楼层视图 ----
    const rec = floorRecord(state.towerId, state.floor);
    const seat = seatInfo(rec);
    const slots = [
      [-5.7, 0.9, -2.1], [-3.2, 1.05, -1.9], [-4.7, 0.48, -0.3], [-0.7, 0.4, -1.9],
      [-2.2, 0.72, -0.2], [-1.2, 0.55, 0.4], [-3.9, 0.3, 0.5], [-0.2, 0.9, -2.5],
    ];
    const shown = Math.min(seat.count, slots.length);
    for (let i = 0; i < shown; i++) {
      const s = slots[i];
      const p = P(s[0], s[1], s[2]);
      const id = seat.ids[i];
      const status = seat.statusFor(i);
      push({
        key: 'session:' + i, kind: 'session',
        x: p.x, y: p.y,
        text: id ? shortSessionId(id) : '待登记',
        tone: status,
        title: (id ? '会话 ' + id : '本层有登记会话但未提供 sessionId') + ' · ' + sessionStatusText(status),
        onClick: () => {
          // 3D ↔ 助理联动：点击小人 = 选中该会话（boot 侧 debounce 上报 selection，不阻塞场景）。
          notify('onSelectPerson', { towerId: state.towerId, floor: state.floor, index: i, sessionId: id || null });
          notify('onToast', (id || '未提供 sessionId') + ' · ' + sessionStatusText(status) + '（本地意见/执行由评阅面板处理）');
        },
      });
    }
    if (seat.total > slots.length) {
      const p = P(-4.9, 1.55, -1.5);
      push({
        key: 'session-more', kind: 'session', x: p.x, y: p.y,
        text: '另有 ' + (seat.total - slots.length) + ' 个登记会话', tone: 'muted',
        title: '本层共 ' + seat.total + ' 个登记会话，3D 只画前 ' + slots.length + ' 个；' + (runningCount(seat) + ' 个运行中'),
        onClick: () => notify('onToast', '本层共 ' + seat.total + ' 个登记会话，' + runningCount(seat) + ' 个运行中'),
      });
    }
    if (!seat.total) {
      const p = P(-4.2, 1.25, -2.2);
      push({
        key: 'session-empty', kind: 'sign', x: p.x, y: p.y,
        text: '本层暂无登记会话', sub: (rec && rec.registrationNote) || '未登记',
        tone: 'muted', title: (rec && rec.registrationNote) || '未登记',
        onClick: () => notify('onToast', '本层暂无登记会话' + (rec && rec.registrationNote ? '：' + rec.registrationNote : '')),
      });
    }
    // 交付墙入口
    const dp = P(5.3, 2.72, -4.3);
    push({
      key: 'delivery', kind: 'delivery', x: dp.x + 28, y: dp.y - 30,
      text: '交付墙 · 可回源', tone: 'partial',
      title: '本层交付物入口（材料读取白名单由 Host 提供）',
      onClick: () => {
        if (typeof options.onOpenDeliveries === 'function') notify('onOpenDeliveries', state.towerId, state.floor);
        else notify('onToast', '交付墙：材料读取由 Host /dsh-tower/api/review/source 提供（白名单）');
      },
    });
    return out;
  }
  // 兼容：无 React 时的 DOM 降级标签容器（同样不使用 innerHTML）
  function renderLabelsFallback(list) {
    const container = options.labelsContainer;
    if (!container || typeof container.appendChild !== 'function' || typeof document === 'undefined') return;
    if (!container.__seNodes) container.__seNodes = [];
    while (container.__seNodes.length) {
      const el = container.__seNodes.pop();
      if (el && el.parentNode) el.parentNode.removeChild(el);
    }
    list.forEach((label) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.title = label.title || label.text || '';
      btn.style.position = 'absolute';
      btn.style.left = Math.round(label.x) + 'px';
      btn.style.top = Math.round(label.y) + 'px';
      btn.style.transform = 'translate(-50%,-50%)';
      btn.style.pointerEvents = 'auto';
      btn.style.font = '11px/1.35 ui-monospace,monospace';
      btn.style.padding = '3px 7px';
      btn.style.borderRadius = '7px';
      btn.style.border = '1px solid ' + (state.night ? 'rgba(237,240,226,0.18)' : 'rgba(121,122,108,0.22)');
      btn.style.background = state.night ? 'rgba(32,43,52,0.86)' : 'rgba(253,251,244,0.9)';
      btn.style.color = state.night ? '#eaf1ee' : '#394148';
      btn.style.whiteSpace = 'nowrap';
      btn.style.maxWidth = '170px';
      btn.style.overflow = 'hidden';
      btn.style.textOverflow = 'ellipsis';
      btn.style.cursor = 'pointer';
      if (label.sub) {
        const line1 = document.createElement('div');
        line1.textContent = label.text || '';
        line1.style.fontWeight = '600';
        const line2 = document.createElement('div');
        line2.textContent = label.sub;
        line2.style.fontSize = '9px';
        line2.style.opacity = '0.8';
        btn.appendChild(line1);
        btn.appendChild(line2);
      } else {
        btn.textContent = (label.floorNo ? label.floorNo + ' ' : '') + (label.text || '');
      }
      btn.addEventListener('click', function (ev) {
        ev.stopPropagation();
        try { if (typeof label.onClick === 'function') label.onClick(); } catch (e) { /* 忽略 */ }
      });
      container.appendChild(btn);
      container.__seNodes.push(btn);
    });
  }
  function cleanupFallbackLabels() {
    const container = options.labelsContainer;
    if (!container || !container.__seNodes) return;
    while (container.__seNodes.length) {
      const el = container.__seNodes.pop();
      if (el && el.parentNode) el.parentNode.removeChild(el);
    }
  }
  function pushLabels() {
    const list = buildLabels();
    if (typeof options.onLabels === 'function') notify('onLabels', list);
    else if (options.labelsContainer) renderLabelsFallback(list);
  }

  // ---- 绘制主循环 ------------------------------------------------------------
  function draw() {
    if (destroyed || !W || !H) return;
    settings();
    ctx.clearRect(0, 0, W, H);
    hotspots = [];
    if (state.scene === 'campus') {
      campusScene();
    } else {
      const rec = floorRecord(state.towerId, state.floor);
      floorScene(rec, seatInfo(rec));
    }
    if (state.night) {
      ctx.fillStyle = '#13202a35';
      ctx.fillRect(0, 0, W, H);
    }
  }
  function resize() {
    if (destroyed) return;
    const rect = typeof canvas.getBoundingClientRect === 'function'
      ? canvas.getBoundingClientRect()
      : { width: canvas.clientWidth || 0, height: canvas.clientHeight || 0 };
    W = Math.round(rect.width || 0);
    H = Math.round(rect.height || 0);
    if (!W || !H) return;
    DPR = Math.min((g.devicePixelRatio || 1), 2);
    canvas.width = Math.round(W * DPR);
    canvas.height = Math.round(H * DPR);
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    draw();
    pushLabels();
  }
  function tick(ts) {
    if (destroyed) return;
    rafId = raf(tick);
    const t = typeof ts === 'number' ? ts : Date.now();
    animClock = t;
    if (state.paused || state.scene !== 'floor') return;
    if (!hasRunningSeat()) return;
    if (t - lastAnim < 170) return;
    lastAnim = t;
    draw();
  }

  // ---- 视图切换 --------------------------------------------------------------
  function findTower(id) {
    return towers.find((t) => t.id === id) || null;
  }
  function enterFloor(towerId, floor, silent, preserveView) {
    // 4173 enterFloor 在 id 未知时会退回 towers[0]（hash 路由的容错）；
    // 这里更严格：显式传入未知 id 一律拒绝，只有"省略 id"才退回第一栋，
    // 避免 focus()/setScene() 把不存在的楼静默定位到 A 座。
    const t = findTower(towerId) ||
      ((towerId == null || towerId === '') ? (towers[0] || null) : null);
    if (!t) return false;
    const f = Number.isInteger(floor) ? floor : parseInt(floor, 10);
    if (!Number.isInteger(f) || f < 1 || f > SE_FLOOR_LIMIT) return false;
    const sameKey = state.scene === 'floor' && state.towerId === t.id && state.floor === f;
    state.scene = 'floor';
    state.towerId = t.id;
    state.floor = f;
    if (!sameKey && !preserveView) restoreCamera();
    draw();
    pushLabels();
    if (!silent) notify('onEnterFloor', t.id, f);
    return true;
  }
  function goCampus(silent, preserveView) {
    const sameKey = state.scene === 'campus';
    state.scene = 'campus';
    if (!sameKey && !preserveView) restoreCamera();
    draw();
    pushLabels();
    if (!silent) notify('onEnterFloor', null, 0);
    return true;
  }
  function openTower(id) {
    if (!findTower(id)) { notify('onToast', '未知楼宇：' + id); return; }
    notify('onOpenTower', id);
  }

  // ---- 指针 / 滚轮 / 触摸（4173 bind() 中画布部分，常数未改） -------------------
  function localPoint(ev) {
    const rect = typeof canvas.getBoundingClientRect === 'function'
      ? canvas.getBoundingClientRect()
      : { left: 0, top: 0 };
    return { x: (ev.clientX || 0) - (rect.left || 0), y: (ev.clientY || 0) - (rect.top || 0) };
  }
  function applyYawPitch() {
    draw();
    pushLabels();
  }
  on(canvas, 'pointerdown', (ev) => {
    if (ev.button !== 0 && ev.button !== 2) return;
    state.drag = { x: ev.clientX, y: ev.clientY, yaw: state.yaw, pitch: state.pitch, right: ev.button === 2 };
    state.moved = false;
    if (typeof canvas.setPointerCapture === 'function' && ev.pointerId != null) {
      try { canvas.setPointerCapture(ev.pointerId); } catch (e) { /* 忽略 */ }
    }
    if (canvas.style) canvas.style.cursor = 'grabbing';
  });
  on(canvas, 'contextmenu', (ev) => { if (ev.preventDefault) ev.preventDefault(); });
  on(canvas, 'pointermove', (ev) => {
    const drag = state.drag;
    if (!drag) return;
    const dx = ev.clientX - drag.x, dy = ev.clientY - drag.y;
    if (Math.hypot(dx, dy) > 3) state.moved = true;
    if (drag.right || ev.shiftKey) {
      // 右键 / Shift 拖动：改俯仰（4173 原行为）
      state.pitch = Math.min(0.95, Math.max(0.28, drag.pitch - dy * 0.0016));
    } else {
      const range = SE_YAW_RANGE(state.scene);
      state.yaw = Math.max(range[0], Math.min(range[1], drag.yaw + dx * 0.0044));
      state.pitch = Math.max(0.34, Math.min(0.91, drag.pitch + dy * 0.0030));
    }
    applyYawPitch();
  });
  on(canvas, 'pointerup', (ev) => {
    const drag = state.drag;
    if (!drag) return;
    const wasMoved = state.moved;
    state.drag = null;
    state.moved = false;
    if (canvas.style) canvas.style.cursor = 'grab';
    if (wasMoved) {
      pushCamera(true);
      return;
    }
    if (state.scene === 'campus') {
      // 点击楼宇：投影点命中测试（4173 半径 90）
      const local = localPoint(ev);
      const hit = hotspots
        .map((x) => ({ h: x, dist: Math.hypot(local.x - x.point.x, local.y - x.point.y) }))
        .sort((a, b) => a.dist - b.dist)[0];
      if (hit && hit.dist < hit.h.r) openTower(hit.h.id);
    }
  });
  on(canvas, 'pointercancel', () => {
    if (state.drag) {
      state.drag = null;
      state.moved = false;
      if (canvas.style) canvas.style.cursor = 'grab';
      pushCamera(true);
    }
  });
  on(canvas, 'wheel', (ev) => {
    if (ev.preventDefault) ev.preventDefault();
    const factor = ev.deltaY > 0 ? 0.92 : 1.085;
    state.zoom = Math.min(SE_ZOOM_MAX, Math.max(SE_ZOOM_MIN, state.zoom * factor));
    draw();
    pushLabels();
    pushCamera(false);
  }, { passive: false });
  let pinch = 0;
  on(canvas, 'touchmove', (ev) => {
    if (!ev.touches || ev.touches.length !== 2) return;
    const a = ev.touches[0], b = ev.touches[1];
    const dist = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
    if (pinch) {
      state.zoom = Math.min(SE_ZOOM_MAX, Math.max(SE_ZOOM_MIN, state.zoom * dist / pinch));
      draw();
      pushLabels();
      pushCamera(false);
    }
    pinch = dist;
  }, { passive: false });
  on(canvas, 'touchend', () => { pinch = 0; });
  on(g, 'resize', resize);
  on(g, 'pagehide', () => { if (state.drag) pushCamera(true); });

  // ---- 初始化 ----------------------------------------------------------------
  if (typeof g.ResizeObserver === 'function' && canvas.parentElement) {
    try {
      ro = new g.ResizeObserver(function () { resize(); });
      ro.observe(canvas.parentElement);
    } catch (e) { ro = null; }
  }
  state.towerId = towers.length ? towers[0].id : null;
  restoreCamera();
  draw();
  pushLabels();
  rafId = raf(tick);

  // ---- 对外 API（契约 §任务：createSceneEngine 返回值） -----------------------
  return {
    setData(data) {
      if (destroyed) return;
      normalizeData(data);
      draw();
      pushLabels();
    },
    setScene(scene, towerId, floor) {
      if (destroyed) return false;
      if (scene === 'floor') return enterFloor(towerId, floor, true, false);
      return goCampus(true, false);
    },
    getCamera() {
      return {
        key: cameraKey(),
        scene: state.scene,
        towerId: state.towerId,
        floor: state.floor,
        yaw: state.yaw,
        pitch: state.pitch,
        zoom: state.zoom,
      };
    },
    setCamera(cam) {
      if (destroyed || !SE_IS_CAM(cam)) return false;
      const range = SE_YAW_RANGE(state.scene);
      state.yaw = SE_CLAMP(cam.yaw, range[0], range[1]);
      state.pitch = SE_CLAMP(cam.pitch, SE_PITCH_MIN, SE_PITCH_MAX);
      state.zoom = SE_CLAMP(cam.zoom, SE_ZOOM_MIN, SE_ZOOM_MAX);
      draw();
      pushLabels();
      pushCamera(true);
      return true;
    },
    setNight(v) {
      if (destroyed) return;
      const next = v === true;
      if (next === state.night) return;
      state.night = next;
      draw();
      pushLabels();
    },
    setPaused(v) {
      if (destroyed) return;
      state.paused = v === true;
      if (!state.paused) { lastAnim = 0; draw(); }   // 恢复后立刻刷新一帧
    },
    resetCamera() {
      if (destroyed) return;
      const defaults = SE_CAMERA_DEFAULTS(state.scene);
      Object.assign(state, defaults);
      draw();
      pushLabels();
      pushCamera(true);
      notify('onToast', '当前视角已恢复默认');
    },
    focus(towerId, floor) {
      // 评阅面板"页内定位"入口：与 4173 window.AgentTowerScene.focus 语义一致
      // （必须 tower 存在 + floor 为 1..10 的整数，否则返回 false，不静默降级到 A 座）
      if (destroyed) return false;
      const f = Number.isInteger(floor) ? floor : parseInt(floor, 10);
      if (!findTower(towerId) || !Number.isInteger(f) || f < 1 || f > SE_FLOOR_LIMIT) return false;
      return enterFloor(towerId, f, false, false);
    },
    resize,
    destroy() {
      if (destroyed) return;
      destroyed = true;
      if (rafId) { caf(rafId); rafId = 0; }
      if (commitTimer) { clearTimeout(commitTimer); commitTimer = 0; pendingCamera = null; }
      for (const item of listeners) {
        const target = item[0], type = item[1], fn = item[2], opt = item[3];
        try { target.removeEventListener(type, fn, opt); } catch (e) { /* 忽略 */ }
      }
      listeners.length = 0;
      if (ro && typeof ro.disconnect === 'function') {
        try { ro.disconnect(); } catch (e) { /* 忽略 */ }
        ro = null;
      }
      cleanupFallbackLabels();
      notify('onLabels', []);
      hotspots = [];
    },
  };
}

/* ===========================================================================
 * 2. scenePanel：React 包装组件
 *    props（契约 §4 + 本片段的显式扩展，全部可选，只有 data/scene 需要）：
 *      data            契约 state（含 view.towers / live.agents）或 {towers, agents}
 *      scene           'campus' | 'floor'
 *      towerId, floor  楼层视图的目标
 *      night, paused   受控主题/动画状态（不传则组件内部管理，便于单独预览）
 *      onToggleNight(next) / onNightChange(next)
 *      onTogglePause(next) / onPauseChange(next)
 *      onCameraChange(key, camera)
 *      onEnterFloor(towerId, floor)
 *      onOpenTower(towerId)
 *      onToast(str)
 *      onOpenDeliveries(towerId, floor)   可选
 *      onSelectPerson({towerId, floor, index, sessionId})  可选：点击小人（会话选中）
 *      memory          { read(key), write(key, camera) } 视角记忆适配器
 *      showChrome      默认 true；false 时只留 canvas + 标签（boot 自带工具条时用）
 *      onEngine(engine|null)  可选：把引擎实例交给 boot（评阅面板定位可直接调 engine.focus）
 *   样式：容器/控件用主题 token var(--dsw-alias-*)，canvas 内为字面色（与 4173 观感一致）。
 * ========================================================================== */
function SE_labelStyle(kind, night) {
  const base = {
    position: 'absolute',
    transform: 'translate(-50%,-50%)',
    pointerEvents: 'auto',
    font: '11px/1.35 ui-monospace,SFMono-Regular,Consolas,monospace',
    border: '1px solid ' + (night ? 'rgba(237,240,226,0.18)' : 'rgba(121,122,108,0.22)'),
    borderRadius: 7,
    padding: '3px 7px',
    background: night ? 'rgba(32,43,52,0.86)' : 'rgba(253,251,244,0.9)',
    color: night ? '#eaf1ee' : '#394148',
    whiteSpace: 'nowrap',
    cursor: 'pointer',
    boxShadow: '0 2px 8px rgba(30,40,40,0.12)',
    maxWidth: 176,
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    textAlign: 'left',
  };
  if (kind === 'towerStatus') return Object.assign({}, base, { borderRadius: 999, fontSize: 10, padding: '2px 8px' });
  if (kind === 'towerFooter') return Object.assign({}, base, { fontSize: 12, fontWeight: 700 });
  if (kind === 'towerFloor') return Object.assign({}, base, { fontSize: 10, padding: '2px 6px', whiteSpace: 'nowrap' });
  if (kind === 'sign') return Object.assign({}, base, { fontSize: 10, textAlign: 'center', whiteSpace: 'normal', maxWidth: 150, lineHeight: 1.3 });
  if (kind === 'session') return Object.assign({}, base, { fontSize: 10, padding: '2px 7px', maxWidth: 150 });
  if (kind === 'delivery') return Object.assign({}, base, { fontSize: 10 });
  return base;
}

function SE_scenePanel(props) {
  props = props || {};
  const R = SE_React;
  const hh = SE_h;
  const propsRef = R.useRef(props);
  propsRef.current = props;

  const canvasRef = R.useRef(null);
  const engineRef = R.useRef(null);
  const [labels, setLabels] = R.useState([]);
  const [localNight, setLocalNight] = R.useState(false);
  const [localPaused, setLocalPaused] = R.useState(false);
  const [remoteOpen, setRemoteOpen] = R.useState(true);
  const [cameraNote, setCameraNote] = R.useState(props.memory ? '视角自动记住' : '未接入视角记忆');

  const night = props.night === undefined ? localNight : props.night === true;
  const paused = props.paused === undefined ? localPaused : props.paused === true;

  // ---- 引擎生命周期：仅在挂载时创建一次，卸载必须清理 ------------------------
  R.useEffect(function () {
    const canvas = canvasRef.current;
    if (!canvas) return undefined;
    const engine = SE_createSceneEngine(canvas, {
      memory: {
        read(key) {
          const m = propsRef.current.memory;
          return m && typeof m.read === 'function' ? m.read(key) : null;
        },
        write(key, cam) {
          const m = propsRef.current.memory;
          if (m && typeof m.write === 'function') m.write(key, cam);
        },
      },
      onCameraChange(key, cam) {
        setCameraNote('视角已记住');
        const cb = propsRef.current.onCameraChange;
        if (typeof cb === 'function') cb(key, cam);
      },
      onEnterFloor(towerId, floor) {
        const cb = propsRef.current.onEnterFloor;
        if (typeof cb === 'function') cb(towerId, floor);
      },
      onOpenTower(towerId) {
        const cb = propsRef.current.onOpenTower;
        if (typeof cb === 'function') cb(towerId);
      },
      onToast(msg) {
        const cb = propsRef.current.onToast;
        if (typeof cb === 'function') cb(msg);
      },
      onOpenDeliveries(towerId, floor) {
        const cb = propsRef.current.onOpenDeliveries;
        if (typeof cb === 'function') cb(towerId, floor);
      },
      onSelectPerson(info) {
        const cb = propsRef.current.onSelectPerson;
        if (typeof cb === 'function') cb(info);
      },
      onLabels(next) {
        setLabels(next || []);
      },
    });
    engineRef.current = engine;
    const onEngine = propsRef.current.onEngine;
    if (typeof onEngine === 'function') onEngine(engine);
    engine.setData(propsRef.current.data);
    engine.setNight(propsRef.current.night === true);
    engine.setPaused(propsRef.current.paused === true);
    const scene = propsRef.current.scene === 'floor' ? 'floor' : 'campus';
    engine.setScene(scene, propsRef.current.towerId, propsRef.current.floor);
    engine.resize();
    return function () {
      engine.destroy();
      engineRef.current = null;
      const onEngineCb = propsRef.current.onEngine;
      if (typeof onEngineCb === 'function') { try { onEngineCb(null); } catch (e) { /* 忽略 */ } }
    };
  }, []);

  // ---- props → 引擎 同步 ------------------------------------------------------
  R.useEffect(function () {
    const e = engineRef.current;
    if (!e || props.data === undefined) return;
    e.setData(props.data);
    // 首屏可能"先有 scene 后有 data"：数据到达后补一次场景定位，避免停在园区空态
    if (propsRef.current.scene === 'floor') e.setScene('floor', propsRef.current.towerId, propsRef.current.floor);
    else e.setScene('campus');
  }, [props.data]);
  R.useEffect(function () {
    const e = engineRef.current;
    if (!e) return;
    if (props.scene === 'floor') e.setScene('floor', props.towerId, props.floor);
    else e.setScene('campus');
  }, [props.scene, props.towerId, props.floor]);
  R.useEffect(function () {
    const e = engineRef.current;
    if (e) e.setNight(night);
  }, [night]);
  R.useEffect(function () {
    const e = engineRef.current;
    if (e) e.setPaused(paused);
  }, [paused]);

  // ---- 控件行为 --------------------------------------------------------------
  function toggleNight() {
    const next = !night;
    const cb = propsRef.current.onToggleNight;
    if (typeof cb === 'function') { cb(next); return; }
    const cb2 = propsRef.current.onNightChange;
    if (typeof cb2 === 'function') { cb2(next); return; }
    setLocalNight(next);
  }
  function togglePause() {
    const next = !paused;
    const cb = propsRef.current.onTogglePause;
    if (typeof cb === 'function') { cb(next); return; }
    const cb2 = propsRef.current.onPauseChange;
    if (typeof cb2 === 'function') { cb2(next); return; }
    setLocalPaused(next);
  }
  function nudge(action) {
    // 视角遥控：clamp 与 4173 bind() 中的 data-camera 完全一致
    const e = engineRef.current;
    if (!e) return;
    const cam = e.getCamera();
    const range = SE_YAW_RANGE(cam.scene);
    const next = { yaw: cam.yaw, pitch: cam.pitch, zoom: cam.zoom };
    if (action === 'left') next.yaw = SE_CLAMP(next.yaw - 0.08, range[0], range[1]);
    if (action === 'right') next.yaw = SE_CLAMP(next.yaw + 0.08, range[0], range[1]);
    if (action === 'up') next.pitch = SE_CLAMP(next.pitch - 0.06, SE_PITCH_MIN, SE_PITCH_MAX);
    if (action === 'down') next.pitch = SE_CLAMP(next.pitch + 0.06, SE_PITCH_MIN, SE_PITCH_MAX);
    if (action === 'in') next.zoom = SE_CLAMP(next.zoom * 1.1, SE_ZOOM_MIN, SE_ZOOM_MAX);
    if (action === 'out') next.zoom = SE_CLAMP(next.zoom / 1.1, SE_ZOOM_MIN, SE_ZOOM_MAX);
    e.setCamera(next);
  }
  function resetCamera() {
    const e = engineRef.current;
    if (e) e.resetCamera();
  }
  function openTowerFromMap(id) {
    const cb = propsRef.current.onOpenTower;
    if (typeof cb === 'function') cb(id);
    else if (engineRef.current) engineRef.current.focus(id, 1);
  }

  // ---- 渲染：标签 ------------------------------------------------------------
  const towers = SE_towersOf(props.data) || [];
  function renderLabel(label) {
    const base = SE_labelStyle(label.kind, night);
    const children = [];
    if (label.kind === 'towerStatus') {
      children.push(hh('span', {
        key: 'dot',
        style: {
          display: 'inline-block', width: 7, height: 7, borderRadius: '50%',
          marginRight: 5, verticalAlign: 'middle', background: SE_TONE[label.tone] || SE_TONE.muted,
        },
      }, null));
      children.push(hh('span', { key: 'txt' }, label.text || ''));
    } else if (label.kind === 'towerFloor') {
      children.push(hh('span', { key: 'num', style: { color: night ? '#f0c86a' : '#b58217', fontFamily: 'ui-monospace,monospace' } }, label.floorNo || ''));
      children.push(hh('span', { key: 'txt', style: { marginLeft: 4 } }, label.text || ''));
    } else if (label.kind === 'session') {
      children.push(hh('span', {
        key: 'dot',
        style: {
          display: 'inline-block', width: 8, height: 8, borderRadius: '50%',
          marginRight: 5, verticalAlign: 'middle', background: SE_TONE[label.tone] || SE_TONE.muted,
        },
      }, null));
      children.push(hh('span', { key: 'txt' }, label.text || ''));
    } else if (label.kind === 'sign' && label.sub) {
      children.push(hh('div', { key: 't', style: { fontWeight: 600 } }, label.text || ''));
      children.push(hh('div', { key: 's', style: { fontSize: 9, opacity: 0.8, marginTop: 1 } }, label.sub));
    } else {
      children.push(hh('span', { key: 'txt' }, label.text || ''));
    }
    const extraStyle = label.kind === 'towerFooter'
      ? { fontWeight: 700 }
      : (label.kind === 'towerFloor' ? { display: 'flex', alignItems: 'center' } : null);
    const style = Object.assign({}, base, extraStyle,
      label.disabled ? { cursor: 'default', opacity: 0.55 } : null,
      // 关键：绝对定位标签必须带上左/上坐标；只有 transform(-50%,-50%) 会把所有标签叠在容器左上角。
      { left: Math.round(label.x) + 'px', top: Math.round(label.y) + 'px' });
    const hoverIn = label.disabled ? undefined : function (ev) {
      if (!ev || !ev.currentTarget) return;
      ev.currentTarget.style.background = night ? 'rgba(52,72,82,0.95)' : 'rgba(255,244,206,0.96)';
    };
    const hoverOut = label.disabled ? undefined : function (ev) {
      if (!ev || !ev.currentTarget) return;
      ev.currentTarget.style.background = night ? 'rgba(32,43,52,0.86)' : 'rgba(253,251,244,0.9)';
    };
    return hh('button', {
      key: label.key || (label.text + ':' + Math.round(label.x) + ':' + Math.round(label.y)),
      type: 'button',
      title: label.title || label.text || '',
      'aria-label': label.title || label.text || '',
      disabled: label.disabled === true,
      style: style,
      onClick: function () {
        try { if (typeof label.onClick === 'function') label.onClick(); } catch (e) { /* 忽略 */ }
      },
      onMouseEnter: hoverIn,
      onMouseLeave: hoverOut,
      onFocus: hoverIn,
      onBlur: hoverOut,
    }, children);
  }

  // ---- 渲染：工具条 / 遥控 / 小地图 -----------------------------------------
  const btnStyle = {
    border: '1px solid ' + SE_TOKEN.border,
    background: SE_TOKEN.raised,
    color: SE_TOKEN.text,
    borderRadius: 7,
    width: 28,
    height: 25,
    fontSize: 12,
    lineHeight: 1,
    cursor: 'pointer',
    padding: 0,
  };
  const wideBtnStyle = Object.assign({}, btnStyle, { width: 'auto', minWidth: 42, padding: '0 6px' });

  function renderTopStrip() {
    return hh('div', {
      key: 'topstrip',
      style: {
        position: 'absolute', top: 10, right: 10, zIndex: 3, display: 'flex', gap: 6,
        padding: 5, borderRadius: 10, background: SE_TOKEN.glass,
        border: '1px solid ' + SE_TOKEN.border, boxShadow: '0 4px 14px rgba(30,40,40,0.08)',
      },
    }, [
      hh('button', {
        key: 'night', type: 'button', style: wideBtnStyle, title: night ? '切换为浅色主题' : '切换为夜间主题',
        onClick: toggleNight,
      }, night ? '夜间' : '浅色'),
      hh('button', {
        key: 'pause', type: 'button', style: wideBtnStyle, title: paused ? '恢复场景动画' : '暂停场景动画',
        onClick: togglePause,
      }, paused ? '▶' : 'Ⅱ'),
      hh('button', {
        key: 'reset', type: 'button', style: wideBtnStyle, title: '恢复当前视图默认视角',
        onClick: resetCamera,
      }, '↺'),
    ]);
  }

  function renderRemote() {
    const padBtn = (action, label, title) => hh('button', {
      key: action, type: 'button', style: btnStyle, title: title,
      'aria-label': title, onClick: function () { nudge(action); },
    }, label);
    return hh('div', {
      key: 'remote',
      style: {
        position: 'absolute', left: 10, bottom: 34, zIndex: 3, width: remoteOpen ? 128 : 96,
        padding: remoteOpen ? '8px 9px' : '5px 8px', borderRadius: 12,
        background: SE_TOKEN.glass, border: '1px solid ' + SE_TOKEN.border,
        boxShadow: '0 6px 18px rgba(30,40,40,0.10)', color: SE_TOKEN.text,
      },
    }, [
      hh('div', {
        key: 'head',
        style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: 11, marginBottom: remoteOpen ? 4 : 0, color: SE_TOKEN.muted },
      }, [
        hh('strong', { key: 't', style: { fontSize: 11, color: SE_TOKEN.text } }, '视角'),
        hh('button', {
          key: 'toggle', type: 'button', title: remoteOpen ? '收起视角控制' : '展开视角控制',
          'aria-expanded': remoteOpen ? 'true' : 'false',
          style: Object.assign({}, btnStyle, { width: 26, height: 22, fontSize: 13 }),
          onClick: function () { setRemoteOpen(!remoteOpen); },
        }, remoteOpen ? '⌄' : '⌃'),
      ]),
      remoteOpen ? hh('div', { key: 'pad', style: { display: 'grid', gridTemplateColumns: 'repeat(3,28px)', gridTemplateRows: 'repeat(3,25px)', justifyContent: 'center', gap: 3 } }, [
        hh('div', { key: 'c1' }, null),
        padBtn('up', '▲', '视角向上倾斜'),
        hh('div', { key: 'c3' }, null),
        padBtn('left', '◀', '视角向左旋转'),
        hh('button', {
          key: 'reset2', type: 'button', style: Object.assign({}, btnStyle, { fontSize: 15 }), title: '恢复默认视角',
          onClick: resetCamera,
        }, '↺'),
        padBtn('right', '▶', '视角向右旋转'),
        hh('div', { key: 'c7' }, null),
        padBtn('down', '▼', '视角向下倾斜'),
        hh('div', { key: 'c9' }, null),
      ]) : null,
      remoteOpen ? hh('div', {
        key: 'zoom',
        style: { display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, marginTop: 6, fontSize: 10, color: SE_TOKEN.muted },
      }, [
        hh('button', { key: 'out', type: 'button', style: btnStyle, title: '缩小', 'aria-label': '缩小', onClick: function () { nudge('out'); } }, '−'),
        hh('span', { key: 'lbl' }, '缩放'),
        hh('button', { key: 'in', type: 'button', style: btnStyle, title: '放大', 'aria-label': '放大', onClick: function () { nudge('in'); } }, '＋'),
      ]) : null,
      remoteOpen ? hh('div', {
        key: 'note',
        role: 'status',
        style: { textAlign: 'center', marginTop: 6, fontSize: 9, color: SE_TOKEN.muted, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' },
      }, cameraNote) : null,
    ]);
  }

  function renderMinimap() {
    const shortLabel = (t, i) => {
      const l = String((t && (t.label || t.id)) || '');
      const letter = l.replace(/[^A-Za-z0-9]/g, '').slice(0, 1);
      return letter || String(i + 1);
    };
    return hh('div', {
      key: 'minimap',
      style: {
        position: 'absolute', right: 10, bottom: 34, zIndex: 3, width: 150,
        padding: '7px 8px', borderRadius: 12, background: SE_TOKEN.glass,
        border: '1px solid ' + SE_TOKEN.border, boxShadow: '0 6px 18px rgba(30,40,40,0.10)',
        color: SE_TOKEN.text,
      },
    }, [
      hh('div', {
        key: 'head',
        style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: 10, color: SE_TOKEN.muted, marginBottom: 5 },
      }, [
        hh('strong', { key: 't', style: { fontSize: 10, color: SE_TOKEN.text } }, '小区地图'),
        hh('span', { key: 'n' }, '点击楼宇查看'),
      ]),
      hh('div', {
        key: 'body',
        style: { position: 'relative', height: 64, borderRadius: 8, background: SE_TOKEN.raised, border: '1px solid ' + SE_TOKEN.border, overflow: 'hidden' },
      }, [
        hh('div', {
          key: 'center',
          style: { position: 'absolute', left: 8, right: 8, top: 8, bottom: 8, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 5 },
        }, towers.length ? towers.map(function (t, i) {
          return hh('button', {
            key: t.id || i,
            type: 'button',
            title: '查看 ' + ((t && t.label) || t.id || '楼宇'),
            'aria-label': '查看 ' + ((t && t.label) || t.id || '楼宇'),
            onClick: function () { openTowerFromMap(t && t.id ? t.id : 'tower-' + i); },
            style: Object.assign({}, btnStyle, {
              width: 28, height: 24, fontSize: 11, fontWeight: 700,
              background: SE_TOKEN.glass, color: SE_TOKEN.text,
            }),
          }, shortLabel(t, i));
        }) : [
          hh('span', { key: 'none', style: { fontSize: 10, color: SE_TOKEN.muted } }, '暂无楼宇'),
        ]),
      ]),
    ]);
  }

  // ---- 渲染：根 --------------------------------------------------------------
  const chrome = props.showChrome !== false;
  const rootStyle = {
    position: 'relative',
    width: '100%',
    height: '100%',
    minHeight: 320,
    overflow: 'hidden',
    borderRadius: 14,
    border: '1px solid ' + SE_TOKEN.border,
    background: SE_TOKEN.bg,
  };
  return hh('div', { style: rootStyle, 'data-agent-tower-scene': (props.scene === 'floor' ? 'floor:' + props.towerId + ':' + props.floor : 'campus') }, [
    hh('canvas', {
      key: 'canvas',
      ref: canvasRef,
      'aria-label': '可交互的 Agent 3D 园区（拖动旋转，滚轮缩放）',
      style: {
        position: 'absolute', top: 0, left: 0, width: '100%', height: '100%',
        display: 'block', touchAction: 'none', cursor: 'grab', background: 'transparent',
      },
    }),
    hh('div', {
      key: 'labels',
      style: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, pointerEvents: 'none', zIndex: 2 },
    }, labels.map(renderLabel)),
    chrome ? hh('div', {
      key: 'hint',
      style: {
        position: 'absolute', left: 0, right: 0, bottom: 8, zIndex: 1, textAlign: 'center',
        fontSize: 10, color: SE_TOKEN.muted, pointerEvents: 'none',
        textShadow: night ? '0 1px 2px rgba(0,0,0,0.5)' : '0 1px 2px rgba(255,255,255,0.7)',
      },
    }, '拖动旋转 · 滚轮缩放 · 点击楼宇或设施查看') : null,
    chrome ? renderTopStrip() : null,
    chrome ? renderRemote() : null,
    chrome ? renderMinimap() : null,
  ]);
}

/* ===========================================================================
 * 3. 导出到 ENV（boot.js 只读 ENV）
 *    ENV.scene      = { createSceneEngine }
 *    ENV.scenePanel = React 组件
 *    ENV.sceneEngine = ENV.scene（兼容别名：评阅片段可能用 ENV.sceneEngine.focus 语义）
 * ========================================================================== */
// ENV.scene 同时可调用（兼容 CLIENT-CONTRACT.md §2 的 `ENV.scene = createSceneEngine` 写法）
// 且带 createSceneEngine 属性（本任务规定的 ENV.scene = { createSceneEngine } 形态）。
function SE_sceneFactory(canvas, opts) {
  return SE_createSceneEngine(canvas, opts);
}
SE_sceneFactory.createSceneEngine = SE_createSceneEngine;
ENV.scene = SE_sceneFactory;
ENV.scenePanel = SE_scenePanel;
ENV.sceneEngine = ENV.scene;
