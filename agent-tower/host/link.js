/**
 * Agent Tower ↔ 个人助理 联动数据面（Host 侧，同进程服务 agentTowerLink）。
 *
 * 两条通道各自独立持久化，都只写本插件自己的 dataRoot 新文件：
 *   - selection.json   页面当前选中项（last-write-wins；只记 provenance，不构成 ACL）
 *   - followups.jsonl  个人助理回执（append-only；requestId 幂等；只记录，不执行、不宣布完成）
 *
 * 诚实边界（与 CONTRACT 第 4 节一致）：
 *   - registered=false 时 workspaceId/sessionId 一律写 null：个人定义楼层不得冒充登记工作区；
 *   - registered=true 必须能在 3092 实时 workspaceRegistry 里核验到 workspaceId，核验不了就降级为未登记；
 *   - 回执里的 status 是调用方（个人助理）自己报的真实状态，本插件不改写、不推断、不宣判完成。
 */
import crypto from 'node:crypto';
import { promises as fs } from 'node:fs';
import path from 'node:path';

export const FOLLOWUP_STATUSES = Object.freeze(['queued', 'running', 'completed', 'failed', 'cancelled', 'note']);
export const FOLLOWUP_ORIGIN = 'personal-agent';

const LIMITS = {
  limitDefault: 50,
  limitMax: 200,
  towerId: 64,
  floorName: 120,
  idText: 200,
  summary: 2000,
  artifactPath: 2048,
  requestId: 128,
};
const HISTORY_KEPT = 10;
const MAX_FLOOR = 99;

function fail(code, message, status) {
  return Object.assign(new Error(message), { code, status: status || 400 });
}

function isPlainObject(value) {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

function optionalText(value, field, max) {
  if (value === undefined || value === null) return null;
  if (typeof value !== 'string') throw fail('invalid_selection', `selection.${field} 必须是字符串或 null`);
  const trimmed = value.trim();
  if (trimmed.length > max) throw fail('invalid_selection', `selection.${field} 过长（上限 ${max}）`);
  return trimmed || null;
}

function shortId(value) {
  const text = String(value || '');
  return text.length > 12 ? text.slice(0, 8) + '…' : text;
}

const EMPTY_SELECTION = Object.freeze({
  towerId: null,
  floorIndex: null,
  floorName: null,
  workspaceId: null,
  sessionId: null,
  artifactPath: null,
  registered: false,
  updatedAt: null,
});

/** 纯结构校验（不访问磁盘）：把页面 POST 的 patch 归一成候选 selection 字段。 */
export function normalizeSelectionPatch(patch) {
  if (!isPlainObject(patch)) throw fail('invalid_selection', 'selection 必须是 JSON 对象');
  const towerId = typeof patch.towerId === 'string' ? patch.towerId.trim() : '';
  if (!towerId) throw fail('invalid_selection', 'selection.towerId 必须是非空字符串');
  if (towerId.length > LIMITS.towerId) throw fail('invalid_selection', `selection.towerId 过长（上限 ${LIMITS.towerId}）`);
  const floorIndexNum = Number(patch.floorIndex);
  if (!Number.isInteger(floorIndexNum) || floorIndexNum < 1 || floorIndexNum > MAX_FLOOR) {
    throw fail('invalid_selection', `selection.floorIndex 必须是 1..${MAX_FLOOR} 的整数`);
  }
  const floorNameRaw = patch.floorName === undefined || patch.floorName === null ? '' : patch.floorName;
  if (typeof floorNameRaw !== 'string') throw fail('invalid_selection', 'selection.floorName 必须是字符串');
  if (floorNameRaw.trim().length > LIMITS.floorName) throw fail('invalid_selection', `selection.floorName 过长（上限 ${LIMITS.floorName}）`);
  return {
    towerId,
    floorIndex: floorIndexNum,
    floorName: floorNameRaw.trim() || null,
    workspaceId: optionalText(patch.workspaceId, 'workspaceId', LIMITS.idText),
    sessionId: optionalText(patch.sessionId, 'sessionId', LIMITS.idText),
    artifactPath: optionalText(patch.artifactPath, 'artifactPath', LIMITS.artifactPath),
    registered: patch.registered === true,
    source: typeof patch.source === 'string' && patch.source.trim() ? patch.source.trim().slice(0, 64) : 'page',
  };
}

/**
 * 综合核验：输入是 normalizeSelectionPatch 的候选值，返回最终写入的 selection。
 * verifyWorkspace(workspaceId) → { workspaceId, path?, title?, sessionIds? } | null；
 * 为 null/不可用时一律按“未登记”处理（宁可不记，也不冒充）。
 */
export async function verifySelection(candidate, verifyWorkspace) {
  const adjustments = [];
  let registered = candidate.registered === true;
  let workspaceId = candidate.workspaceId;
  let sessionId = candidate.sessionId;

  if (!registered) {
    if (workspaceId || sessionId) adjustments.push('registered=false：已清空 workspaceId/sessionId（个人定义楼层不得冒充登记工作区）');
    workspaceId = null;
    sessionId = null;
  } else if (!workspaceId) {
    registered = false;
    sessionId = null;
    adjustments.push('registered=true 但缺少 workspaceId：无法核验，按未登记处理');
  } else {
    let found = null;
    if (typeof verifyWorkspace === 'function') {
      try { found = await verifyWorkspace(workspaceId); } catch { found = null; }
    }
    if (!found) {
      registered = false;
      workspaceId = null;
      sessionId = null;
      adjustments.push(`workspaceId ${shortId(candidate.workspaceId)} 不在 3092 实时 workspaceRegistry 中（或服务不可用）：降级为未登记`);
    } else {
      const knownSessions = Array.isArray(found.sessionIds) ? found.sessionIds : null;
      if (sessionId && knownSessions && !knownSessions.includes(sessionId)) {
        adjustments.push('sessionId 不在该登记工作区的会话列表中：已置 null，避免把未知会话冒充成登记会话');
        sessionId = null;
      }
      if (found.workspaceId && found.workspaceId !== workspaceId) workspaceId = String(found.workspaceId);
    }
  }

  return {
    selection: {
      towerId: candidate.towerId,
      floorIndex: candidate.floorIndex,
      floorName: candidate.floorName,
      workspaceId,
      sessionId,
      artifactPath: candidate.artifactPath,
      registered,
      updatedAt: new Date().toISOString(),
    },
    adjustments,
    source: candidate.source,
  };
}

/** followups 单条结构校验（origin 由通道层决定；这里校验其余字段）。 */
export function normalizeFollowupInput(input, now) {
  if (!isPlainObject(input)) throw fail('invalid_followup', 'followup 必须是 JSON 对象');
  const status = typeof input.status === 'string' ? input.status.trim() : '';
  if (!FOLLOWUP_STATUSES.includes(status)) {
    throw fail('invalid_status', `status 必须是 ${FOLLOWUP_STATUSES.join(' | ')} 之一`);
  }
  const summary = typeof input.summary === 'string' ? input.summary.trim() : '';
  if (!summary) throw fail('invalid_followup', 'summary 必须是非空字符串（真实状态说明，不补默认值）');
  if (summary.length > LIMITS.summary) throw fail('invalid_followup', `summary 过长（上限 ${LIMITS.summary}）`);
  let requestId = input.requestId;
  if (requestId === undefined || requestId === null) requestId = 'fu-' + crypto.randomUUID();
  if (typeof requestId !== 'string') throw fail('invalid_followup', 'requestId 必须是字符串');
  requestId = requestId.trim();
  if (!requestId) throw fail('invalid_followup', 'requestId 不能为空字符串');
  if (requestId.length > LIMITS.requestId) throw fail('invalid_followup', `requestId 过长（上限 ${LIMITS.requestId}）`);
  if (input.origin !== undefined && input.origin !== null && input.origin !== FOLLOWUP_ORIGIN) {
    throw fail('invalid_origin', `回执 origin 只能是 ${FOLLOWUP_ORIGIN}`, 403);
  }
  const taskId = optionalText(input.taskId, 'taskId', LIMITS.idText);
  const workspaceId = optionalText(input.workspaceId, 'workspaceId', LIMITS.idText);
  const sessionId = optionalText(input.sessionId, 'sessionId', LIMITS.idText);
  return {
    requestId,
    taskId,
    workspaceId,
    sessionId,
    status,
    summary,
    origin: FOLLOWUP_ORIGIN,
    at: now,
  };
}

function followupReceipt(entry) {
  return {
    ...entry,
    scope: 'local-receipt-only',
    executionAuthorized: false,
    note: '本机回执：只记录个人助理上报的真实状态，不代表任务完成、组织审批或生产执行授权。',
  };
}

export function createLinkService(opts) {
  const options = opts || {};
  const dataRoot = path.resolve(options.dataRoot || '');
  if (!options.dataRoot) throw new Error('createLinkService 需要 dataRoot');
  const verifyWorkspace = typeof options.verifyWorkspace === 'function' ? options.verifyWorkspace : null;
  const selectionFile = path.join(dataRoot, 'selection.json');
  const followupsFile = path.join(dataRoot, 'followups.jsonl');

  // ---------------------------------------------------------------- 写盘护栏
  let rootChecked = false;
  let rootReal = null;
  async function guardRoot() {
    if (rootChecked && rootReal) return;
    await fs.mkdir(dataRoot, { recursive: true, mode: 0o700 });
    const real = await fs.realpath(dataRoot);
    if (real !== dataRoot) throw new Error('数据目录被链接替换，拒绝写入');
    rootReal = real;
    rootChecked = true;
  }

  // ----------------------------------------------------------------- selection
  let selectionCache = null;
  let selectionWriting = Promise.resolve();

  async function loadSelectionDoc() {
    if (selectionCache) return selectionCache;
    let parsed = null;
    try { parsed = JSON.parse(await fs.readFile(selectionFile, 'utf8')); }
    catch (error) {
      if (error.code !== 'ENOENT') throw error;
    }
    if (parsed && parsed.unit === 'agent-tower-selection' && isPlainObject(parsed.selection)) {
      selectionCache = parsed;
    } else {
      selectionCache = {
        unit: 'agent-tower-selection', version: 1, updatedAt: null,
        selection: { ...EMPTY_SELECTION }, provenance: null, history: [],
      };
    }
    return selectionCache;
  }

  async function persistSelection(next) {
    selectionWriting = selectionWriting.then(async () => {
      await guardRoot();
      const tmp = `${selectionFile}.tmp-${process.pid}`;
      await fs.writeFile(tmp, JSON.stringify(next, null, 2), { mode: 0o600 });
      await fs.rename(tmp, selectionFile);
    });
    await selectionWriting;
  }

  async function readSelectionDoc() {
    const doc = await loadSelectionDoc();
    return {
      unit: doc.unit,
      storage: 'host-json',
      file: selectionFile,
      selection: { ...EMPTY_SELECTION, ...(doc.selection || {}) },
      provenance: doc.provenance || null,
      history: Array.isArray(doc.history) ? doc.history : [],
      updatedAt: doc.updatedAt || null,
      note: '页面选中项只做上下文线索，不产生权限、不构成 ACL；registered=false 时 workspaceId/sessionId 恒为 null。',
    };
  }

  /** 契约方法 selection()：只返回选中项本身。 */
  async function selection() {
    const doc = await readSelectionDoc();
    const value = doc.selection;
    const empty = !value.towerId;
    return { ...value, empty };
  }

  /** 契约方法 setSelection(patch)：页面 POST；last-write-wins，保留 provenance 与最近历史。 */
  async function setSelection(patch, meta) {
    const candidate = normalizeSelectionPatch(patch);
    const verified = await verifySelection(candidate, verifyWorkspace);
    const now = verified.selection.updatedAt;
    const doc = await loadSelectionDoc();
    const previous = doc.selection && doc.selection.towerId ? { ...doc.selection } : null;
    const history = Array.isArray(doc.history) ? doc.history.slice() : [];
    if (previous) history.unshift(previous);
    const provenance = {
      source: verified.source,
      receivedAt: now,
      requested: {
        registered: candidate.registered === true,
        workspaceId: candidate.workspaceId,
        sessionId: candidate.sessionId,
      },
      adjustments: verified.adjustments,
      verifier: verifyWorkspace ? '3092-live-workspace-registry' : 'unavailable',
      note: 'provenance 只说明数据从哪里来、被改写了什么，不构成权限。',
    };
    const next = {
      unit: 'agent-tower-selection', version: 1, updatedAt: now,
      selection: verified.selection,
      provenance,
      history: history.slice(0, HISTORY_KEPT),
    };
    selectionCache = next;
    await persistSelection(next);
    return {
      selection: verified.selection,
      provenance,
      adjustments: verified.adjustments,
      written: true,
      historyCleared: history.length > HISTORY_KEPT + 1,
    };
  }

  // ----------------------------------------------------------------- followups
  let followupEntries = null;
  let followupByRequestId = new Map();
  let followupMalformed = 0;
  let followupWriting = Promise.resolve();

  async function loadFollowups() {
    if (followupEntries) return;
    const entries = [];
    const byId = new Map();
    let malformed = 0;
    try {
      const raw = await fs.readFile(followupsFile, 'utf8');
      for (const line of raw.split('\n')) {
        if (!line.trim()) continue;
        let entry = null;
        try { entry = JSON.parse(line); } catch { entry = null; }
        if (!entry || typeof entry !== 'object' || typeof entry.requestId !== 'string') { malformed += 1; continue; }
        entries.push(entry);
        if (!byId.has(entry.requestId)) byId.set(entry.requestId, entry);
      }
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
    }
    followupEntries = entries;
    followupByRequestId = byId;
    followupMalformed = malformed;
  }

  async function recordFollowup(input) {
    await loadFollowups();
    const entry = normalizeFollowupInput(input, new Date().toISOString());
    const existing = followupByRequestId.get(entry.requestId);
    if (existing) {
      return { receipt: followupReceipt(existing), duplicate: true, written: false, note: 'requestId 幂等：返回既有回执，未追加第二条。' };
    }
    const receipt = followupReceipt(entry);
    const line = JSON.stringify(entry) + '\n';
    followupWriting = followupWriting.then(async () => {
      await guardRoot();
      await fs.appendFile(followupsFile, line, { mode: 0o600 });
    });
    await followupWriting;
    followupEntries.push(entry);
    followupByRequestId.set(entry.requestId, entry);
    return { receipt, duplicate: false, written: true, note: '回执只记录：不执行、不宣布任务完成、不构成组织审批。' };
  }

  function clampLimit(limit) {
    const n = Number(limit);
    if (!Number.isFinite(n) || n <= 0) return LIMITS.limitDefault;
    return Math.min(LIMITS.limitMax, Math.floor(n));
  }

  /** 契约方法 listFollowups(limit)：最近 N 条（新→旧）。 */
  async function listFollowups(limit) {
    const doc = await readFollowupsDoc(limit);
    return doc.entries;
  }

  async function readFollowupsDoc(limit) {
    await loadFollowups();
    const size = clampLimit(limit);
    const entries = followupEntries.slice(-size).reverse().map(followupReceipt);
    return {
      storage: 'host-jsonl',
      file: followupsFile,
      count: followupEntries.length,
      malformedLines: followupMalformed,
      limit: size,
      limitMax: LIMITS.limitMax,
      entries,
      statuses: FOLLOWUP_STATUSES.slice(),
      origin: FOLLOWUP_ORIGIN,
      note: '助理回执只记录真实状态（append-only，requestId 幂等）；不代表任务完成或组织审批。',
    };
  }

  /** HTTP 通道专用：origin 必须显式 personal-agent（服务通道由 bridge 保证）。 */
  function assertFollowupOrigin(origin) {
    if (origin !== FOLLOWUP_ORIGIN) throw fail('origin_refused', `回执 origin 必须是 ${FOLLOWUP_ORIGIN}`, 403);
  }

  return {
    dataRoot,
    files: { selection: selectionFile, followups: followupsFile },
    selection,
    setSelection,
    recordFollowup,
    listFollowups,
    readSelectionDoc,
    readFollowupsDoc,
    assertFollowupOrigin,
  };
}

export { LIMITS, EMPTY_SELECTION };
