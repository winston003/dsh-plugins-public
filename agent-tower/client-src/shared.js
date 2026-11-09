// ============================================================================
// shared.js — 通用工具（前缀 Tower）：Host API、主题、格式化、视角记忆适配。
// 片段规则见 CLIENT-CONTRACT.md：这里只定义符号，不产生全局副作用。
// ============================================================================

const TowerTokens = {
  text: 'var(--dsw-alias-text-primary, #1c1f23)',
  textSecondary: 'var(--dsw-alias-text-secondary, #5a6068)',
  textTertiary: 'var(--dsw-alias-text-tertiary, #8a9099)',
  border: 'var(--dsw-alias-border-default, #d8dce3)',
  borderStrong: 'var(--dsw-alias-border-strong, #b6bcc6)',
  surface: 'var(--dsw-alias-bg-surface, #ffffff)',
  surfaceAlt: 'var(--dsw-alias-bg-surface-secondary, #f6f7f9)',
  surfaceSunken: 'var(--dsw-alias-bg-surface-sunken, #eef0f3)',
  accent: 'var(--dsw-alias-accent-primary, #2f6feb)',
  accentSoft: 'var(--dsw-alias-accent-primary-soft, rgba(47,111,235,.10))',
  danger: 'var(--dsw-alias-text-danger, #b42318)',
  success: 'var(--dsw-alias-text-success, #137a4a)',
  warning: 'var(--dsw-alias-text-warning, #8a5a00)',
  radius: 'var(--dsw-alias-radius-md, 8px)',
};

const TowerHost = '/dsh-tower/api';

async function TowerFetch(pathname, init, timeoutMs) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs || 15000);
  try {
    const response = await fetch(TowerHost + pathname, {
      cache: 'no-store',
      signal: controller.signal,
      ...(init || {}),
    });
    let value = null;
    try { value = await response.json(); } catch { value = null; }
    if (!response.ok) {
      const error = new Error((value && value.message) || `HTTP ${response.status}`);
      error.code = (value && value.error) || 'http_error';
      error.status = response.status;
      throw error;
    }
    if (!value || typeof value !== 'object') throw Object.assign(new Error('数据面返回空响应'), { code: 'empty' });
    return value;
  } finally { clearTimeout(timer); }
}

const TowerApi = {
  state: () => TowerFetch('/state'),
  mapping: () => TowerFetch('/mapping'),
  loadSource: (id, sha) => TowerFetch('/review/source?id=' + encodeURIComponent(id) + (sha ? '&sha256=' + encodeURIComponent(sha) : '')),
  camera: () => TowerFetch('/camera'),
  // ---- 3D ↔ 个人助理联动（契约第 4 节）----
  selection: () => TowerFetch('/selection'),
  saveSelection: (patch, token) => TowerFetch('/selection', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-dsh-tower-token': token },
    body: JSON.stringify(patch),
  }, 6000),
  followups: (limit) => TowerFetch('/followups' + (limit ? '?limit=' + encodeURIComponent(String(limit)) : '')),
  saveCamera: (key, camera, token) => TowerFetch('/camera', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-dsh-tower-token': token },
    body: JSON.stringify({ key, camera }),
  }, 6000),
  importCamera: (payload, token, source) => TowerFetch('/camera/import', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-dsh-tower-token': token },
    body: JSON.stringify({ payload, source: source || 'imported-4173', note: '从 4173 页面浏览器 localStorage 导出' }),
  }, 10000),
  exportCamera: () => TowerFetch('/camera/export'),
  resetCamera: (token) => TowerFetch('/camera/reset', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-dsh-tower-token': token },
    body: '{}',
  }, 6000),
};

/** 视角记忆适配器：宿主是唯一持久化，localStorage 只做同源快速缓存。 */
function TowerCreateCameraMemory(opts) {
  const key = 'dsh-agent-tower.camera.v1';
  const local = () => {
    try { const raw = localStorage.getItem(key); return raw ? JSON.parse(raw) : {}; } catch { return {}; }
  };
  let latestToken = null;
  let pending = {};
  let timer = null;
  const flush = () => {
    if (!latestToken) return;
    const entries = Object.entries(pending);
    pending = {};
    for (const [k, cam] of entries) {
      TowerApi.saveCamera(k, cam, latestToken).catch(() => { /* 服务端失败时 localStorage 已在本地写入，下一层交互会重试 */ });
    }
  };
  return {
    setWriteToken(token) { latestToken = token; },
    read(k) {
      if (opts && opts.memories && opts.memories[k]) return opts.memories[k];
      const cached = local();
      return cached[k] && typeof cached[k] === 'object' ? cached[k] : null;
    },
    write(k, camera) {
      try {
        const cached = local();
        cached[k] = camera;
        localStorage.setItem(key, JSON.stringify(cached));
      } catch { /* 浏览器拒绝存储时只依赖服务端 */ }
      // 服务端节流写入：一次交互暴风只在停止后落一次盘
      pending[k] = camera;
      clearTimeout(timer);
      timer = setTimeout(flush, 900);
    },
    flush,
  };
}

const TowerFmt = {
  time(value) {
    if (!value) return '—';
    const d = new Date(value);
    if (Number.isNaN(d.getTime())) return String(value).slice(0, 16);
    return d.toLocaleString('zh-CN', { hour12: false, month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' });
  },
  date(value) {
    if (!value) return '—';
    const d = new Date(value);
    if (Number.isNaN(d.getTime())) return String(value).slice(0, 10);
    return d.toLocaleDateString('zh-CN', { year: 'numeric', month: '2-digit', day: '2-digit' });
  },
  bytes(n) {
    if (n === null || n === undefined) return '—';
    if (n < 1024) return `${n} B`;
    if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
    return `${(n / 1024 / 1024).toFixed(2)} MB`;
  },
  short(value, n) {
    const text = String(value || '');
    return text.length > n ? text.slice(0, Math.max(0, n - 1)) + '…' : text;
  },
};

/** 楼层登记状态 → 徽标（这是本插件诚实层的核心：目录 ≠ 楼层）。 */
const TowerRegistration = {
  exact(registration) { return registration === 'exact'; },
  badge(registration) {
    switch (registration) {
      case 'exact': return { text: '真实登记', tone: 'live', note: '3092 实例 workspaceRegistry 登记工作区（实时）' };
      case 'daily-snapshot': return { text: '仅日常快照', tone: 'snapshot', note: '只在 4173 快照（日常实例 ~/.dsh）登记过，3092 未登记' };
      case 'unregistered': return { text: '未登记目录', tone: 'unknown', note: '目录真实存在，但不是任何 DSH 实例的登记工作区——不冒充楼层' };
      case 'missing-dir': return { text: '目录缺失', tone: 'unknown', note: '定义里的目录在当前磁盘上不存在' };
      case 'not-directory': return { text: '非目录', tone: 'unknown', note: '该路径存在但不是目录' };
      case 'unresolved': return { text: '路径不可解析', tone: 'unknown', note: '视图路径含省略号或缺少基准目录，无法精确关联' };
      default: return { text: '未知', tone: 'unknown', note: '没有可确认的登记信息' };
    }
  },
  toneColor(tone) {
    if (tone === 'live') return TowerTokens.success;
    if (tone === 'snapshot') return TowerTokens.warning;
    return TowerTokens.textTertiary;
  },
};

/** 助理跟进回执的真值文案：status 由 Host 原样记录，这里只做中文映射，不改写状态。 */
const TowerFollowup = {
  statuses: ['queued', 'running', 'completed', 'failed', 'cancelled', 'note'],
  statusText(status) {
    switch (status) {
      case 'queued': return '排队';
      case 'running': return '进行';
      case 'completed': return '完成';
      case 'failed': return '失败';
      case 'cancelled': return '已取消';
      case 'note': return '记录';
      default: return '未知状态';
    }
  },
  tone(status) {
    if (status === 'completed') return 'live';
    if (status === 'failed') return 'danger';
    if (status === 'running') return 'partial';
    return 'unknown';
  },
  /** 回执语义始终随列表展示，避免被读成任务完成/审批。 */
  disclaimer: '本机回执，不代表组织审批或任务完成/执行授权；只记录个人助理上报的真实状态。',
  emptyText: '本层暂无助理跟进回执。',
  statusAttr(status) { return typeof status === 'string' && status ? status : 'unknown'; },
};

/** 选中项指示文案（工具栏 + data-tower-selection 钩子用它）。 */
const TowerSelection = {
  /** 契约 §8：值形如 `towerId:floor:registered`；没有选中时为 none。 */
  attr(selection, scene) {
    if (!scene || scene !== 'floor' || !selection || !selection.towerId) return 'none';
    return String(selection.towerId) + ':' + String(selection.floorIndex) + ':' + (selection.registered === true ? 'true' : 'false');
  },
  label(selection) {
    if (!selection || !selection.towerId) return '未选中楼层';
    return '选中 F' + selection.floorIndex + (selection.floorName ? ' · ' + TowerFmt.short(selection.floorName, 18) : '');
  },
  badge(selection) {
    return selection && selection.registered === true
      ? { text: '真实登记', tone: 'live' }
      : { text: '未登记', tone: 'unknown' };
  },
};

const TowerStyles = {
  panel: {
    display: 'flex', flexDirection: 'column', height: '100%', minHeight: 0,
    background: TowerTokens.surface, color: TowerTokens.text,
    fontFamily: 'var(--dsw-font-family-sans, system-ui, -apple-system, "Segoe UI", sans-serif)',
    fontSize: 13, overflow: 'hidden',
  },
  toolbar: {
    display: 'flex', alignItems: 'center', gap: 8, padding: '8px 12px',
    borderBottom: `1px solid ${TowerTokens.border}`, background: TowerTokens.surfaceAlt,
    flexWrap: 'wrap', flex: '0 0 auto',
  },
  button(active, tone) {
    return {
      appearance: 'none', cursor: 'pointer', fontSize: 12, lineHeight: '18px',
      padding: '3px 9px', borderRadius: 6,
      border: `1px solid ${active ? TowerTokens.accent : TowerTokens.border}`,
      background: active ? TowerTokens.accentSoft : (tone === 'ghost' ? 'transparent' : TowerTokens.surface),
      color: active ? TowerTokens.accent : (tone === 'danger' ? TowerTokens.danger : TowerTokens.textSecondary),
    };
  },
  chip(tone) {
    return {
      display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 11, lineHeight: '16px',
      padding: '1px 7px', borderRadius: 999, whiteSpace: 'nowrap',
      border: `1px solid ${tone === 'live' ? 'rgba(19,122,74,.35)' : tone === 'snapshot' ? 'rgba(138,90,0,.35)' : TowerTokens.border}`,
      color: TowerRegistration.toneColor(tone),
      background: tone === 'live' ? 'rgba(19,122,74,.08)' : tone === 'snapshot' ? 'rgba(138,90,0,.08)' : TowerTokens.surfaceSunken,
    };
  },
  card: {
    border: `1px solid ${TowerTokens.border}`, borderRadius: TowerTokens.radius,
    background: TowerTokens.surface, padding: 10,
  },
  muted: { color: TowerTokens.textSecondary, fontSize: 12, lineHeight: '18px' },
  fine: { color: TowerTokens.textTertiary, fontSize: 11, lineHeight: '16px' },
};

/** 面板内的一次性 <style>：动画、滚动条、焦点环。 */
const TowerCss = `
.dsh-at-root { display:flex; flex-direction:column; height:100%; min-height:0; }
.dsh-at-stage { position:relative; flex:1 1 auto; min-height:0; display:flex; }
.dsh-at-canvas-wrap { position:relative; flex:1 1 auto; min-width:0; min-height:0; overflow:hidden; }
.dsh-at-review { flex:0 0 380px; min-width:300px; max-width:46%; border-left:1px solid ${TowerTokens.border}; overflow:hidden; display:flex; flex-direction:column; background:${TowerTokens.surfaceAlt}; }
.dsh-at-review[data-collapsed="true"] { flex-basis:44px; min-width:44px; max-width:44px; }
.dsh-at-footer { flex:0 0 auto; border-top:1px solid ${TowerTokens.border}; padding:6px 12px; display:flex; gap:12px; flex-wrap:wrap; align-items:center; background:${TowerTokens.surfaceAlt}; }
.dsh-at-scroll { overflow:auto; scrollbar-width:thin; }
.dsh-at-scroll::-webkit-scrollbar { width:8px; height:8px; }
.dsh-at-scroll::-webkit-scrollbar-thumb { background:${TowerTokens.borderStrong}; border-radius:4px; }
.dsh-at-btn:focus-visible { outline:2px solid ${TowerTokens.accent}; outline-offset:2px; }
.dsh-at-btn { transition: background-color .12s ease, border-color .12s ease; }
.dsh-at-btn:hover { border-color:${TowerTokens.borderStrong}; }
.dsh-at-fade { animation: dshAtFade .18s ease-out; }
@keyframes dshAtFade { from { opacity:0 } to { opacity:1 } }
.dsh-at-night-canvas { filter: saturate(.85) brightness(.9); }
@media (max-width: 900px) { .dsh-at-review { flex-basis: 300px; min-width:260px; } }
`;

ENV.Tower = {
  Tokens: TowerTokens,
  Api: TowerApi,
  Fmt: TowerFmt,
  Registration: TowerRegistration,
  Followup: TowerFollowup,
  Selection: TowerSelection,
  Styles: TowerStyles,
  Css: TowerCss,
  CreateCameraMemory: TowerCreateCameraMemory,
};
