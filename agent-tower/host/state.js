/**
 * Host state assembly: live DSH facts (3092 registry/agents) + the view definition
 * (views.json, owner's three towers) + dated snapshots (4173 material) + review + camera.
 *
 * 数据分层是本插件的第一原则：
 *   live      = 3092 实例当前真实服务读数（workspaceRegistry / agents）
 *   view      = owner 的三栋楼个人定义（views.json 只读引用，不产生权限）
 *   snapshot  = 4173 对照项目的历史材料（文件内自带时间，不冒充实时）
 *   unknown   = 无法确认的字段显式标注，绝不补 mock
 */
import { promises as fs } from 'node:fs';
import { existsSync, readFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const BUNDLED_DIR = path.join(__dirname, '..', 'bundled-data');

function resolveSnapshotFile(sourceRoot, relative) {
  const candidates = [
    path.join(sourceRoot, 'agent-tower-replica', relative),
    path.join(sourceRoot, relative),
    path.join(BUNDLED_DIR, relative),
    path.join(BUNDLED_DIR, 'agent-tower-replica', relative),
  ];
  for (const c of candidates) {
    if (existsSync(c)) return c;
  }
  return candidates[0];
}

function resolveWorldFile(sourceRoot, name) {
  const candidates = [
    path.join(sourceRoot, 'world', name),
    path.join(sourceRoot, name),
    path.join(BUNDLED_DIR, 'world', name),
  ];
  for (const c of candidates) {
    if (existsSync(c)) return c;
  }
  return candidates[0];
}


const TOWER_ACCENTS = ['#a764d5', '#ddaa25', '#91b94a'];
const TOWER_X = [-3.2, 0, 3.2];

function readJson(file, fallback = null) {
  try { return JSON.parse(readFileSync(file, 'utf8')); } catch { return fallback; }
}

const norm = (p) => String(p || '').replace(/\\/g, '/').replace(/\/+$/, '');

/** 展开 `~/`；`…` 省略号只在能唯一解析时解析，否则保留不可解析（不猜）。 */
async function expandPath(raw) {
  const text = String(raw || '');
  if (!text) return { ok: false, value: null, reason: '未声明路径' };
  const home = text.startsWith('~/') ? path.join(os.homedir(), text.slice(2)) : text;
  if (!home.includes('…')) {
    if (home.startsWith('/')) return { ok: true, value: home };
    return { ok: false, value: null, reason: '相对路径未声明基准目录' };
  }
  // `…` 解析：取省略号前的目录前缀，枚举其子目录，要求 (子目录 + 省略号后的片段) 唯一存在。
  const markerIndex = home.indexOf('…');
  const prefix = home.slice(0, markerIndex).replace(/^~/g, os.homedir()).replace(/\/+$/, '');
  const suffix = home.slice(markerIndex + 1).replace(/^\/+/, '');
  const anchor = prefix.startsWith('/') ? prefix : path.join(os.homedir(), prefix);
  let entries;
  try { entries = await fs.readdir(anchor, { withFileTypes: true }); } catch {
    return { ok: false, value: null, reason: `省略号前缀目录不可读：${anchor}` };
  }
  const candidates = [];
  for (const entry of entries) {
    if (!entry.isDirectory() || entry.name.startsWith('.')) continue;
    const candidate = path.join(anchor, entry.name, suffix);
    try { const stat = await fs.stat(candidate); if (stat.isDirectory()) candidates.push(candidate); } catch { /* 不是候选 */ }
  }
  if (candidates.length === 1) return { ok: true, value: candidates[0], resolvedFromEllipsis: true, reason: `省略号路径在 ${path.relative(anchor, path.dirname(candidates[0])) || anchor} 下唯一解析（候选 1 个）` };
  return { ok: false, value: null, reason: candidates.length ? `省略号路径有 ${candidates.length} 个候选目录，无法唯一确定` : '省略号路径没有任何候选目录' };
}

async function dirState(p) {
  if (!p) return 'unresolved';
  try { const stat = await fs.stat(p); return stat.isDirectory() ? 'exists' : 'not-directory'; }
  catch { return 'missing'; }
}

async function liveWorkspaces(ctx, allowedRoots) {
  const registry = ctx.get ? ctx.get('workspaceRegistry') : ctx.workspaceRegistry;
  if (!registry || typeof registry.list !== 'function') {
    return { status: 'unavailable', count: 0, outOfScopeCount: 0, workspaces: [], note: '本 profile 没有 workspaceRegistry 服务' };
  }
  const list = registry.list();
  if (!allowedRoots) {
    // Fail-Closed：未配置范围时拒绝全量暴露工作区与会话元数据（多租户越权防护）
    return {
      status: 'scope_unconfigured',
      error: 'scope_unconfigured',
      count: 0,
      outOfScopeCount: list.length,
      workspaces: [],
      note: '未配置授权范围 (allowedRoots)；按多租户安全策略拒绝全量暴露工作区元数据。请在 cordis.patch.yml 或环境变量 DSH_TOWER_ALLOWED_ROOTS 中配置允许的路径前缀。',
    };
  }

  const workspaces = [];
  let outOfScopeCount = 0;
  for (const ws of list) {
    const wsPath = path.resolve(ws.path || '');
    const inScope = allowedRoots.some((r) => wsPath === r || wsPath.startsWith(r + path.sep));
    if (!inScope) {
      outOfScopeCount += 1;
      continue;
    }
    let status = 'unknown';
    try { status = await ws.status(); } catch { status = 'unknown'; }
    workspaces.push({
      workspaceId: ws.id,
      path: ws.path,
      title: ws.title,
      createdAt: ws.createdAt,
      updatedAt: ws.updatedAt,
      sessionCount: (ws.sessionIds || []).length,
      sessionIds: (ws.sessionIds || []).slice(0, 50),
      status,
    });
  }
  return {
    status: 'ok',
    count: workspaces.length,
    outOfScopeCount,
    workspaces,
    note: outOfScopeCount > 0
      ? `已按 allowedRoots 白名单过滤：${workspaces.length} 个工作区在授权范围内；${outOfScopeCount} 个其他账号/范围外工作区不展示（仅计数）`
      : '来自 3092 实例 workspaceRegistry 实时服务',
  };
}

function liveAgents(ctx, allowedSessionIds, isScopeConfigured) {
  const agents = ctx.get ? ctx.get('agents') : ctx.agents;
  if (!agents || typeof agents.list !== 'function') return { status: 'unavailable', count: 0, outOfScopeCount: 0, agents: [], note: '本 profile 没有 agents 服务' };
  const allAgents = agents.list();
  if (!isScopeConfigured) {
    return {
      status: 'scope_unconfigured',
      error: 'scope_unconfigured',
      count: 0,
      outOfScopeCount: allAgents.length,
      agents: [],
      note: '未配置授权范围 (allowedRoots)；会话列表已阻断。',
    };
  }

  const inScopeAgents = [];
  let outOfScopeCount = 0;
  for (const agent of allAgents) {
    if (allowedSessionIds && !allowedSessionIds.has(agent.id)) {
      outOfScopeCount += 1;
      continue;
    }
    inScopeAgents.push({
      sessionId: agent.id,
      live: true,
      status: 'live-instance',
    });
  }

  return {
    status: 'ok',
    count: inScopeAgents.length,
    outOfScopeCount,
    agents: inScopeAgents,
    note: outOfScopeCount > 0
      ? `当前授权范围内 ${inScopeAgents.length} 个活动会话；${outOfScopeCount} 个范围外活动会话不展示`
      : 'ctx.agents.list()：当前有活动 Agent 实例的会话',
  };
}

/** 读取 views.json 的 active 视图，并把每个声明楼层映射到登记工作区。 */
async function mapFloors(ctx, live, dailyRegistry, viewsFile) {
  const views = readJson(viewsFile, { views: [], invariants: [], principles: [], loadError: `无法读取 ${viewsFile}` });
  const active = (views.views || []).find((v) => v.active) || (views.views || [])[0] || null;
  if (!active) {
    return { view: null, viewsMeta: { updatedAt: views.updatedAt || null, activeViewId: null, loadError: views.loadError || '没有 active 视图' }, mapping: null };
  }
  const liveByPath = new Map((live.workspaces || []).map((w) => [norm(w.path), w]));
  const dailyByPath = new Map(((dailyRegistry && dailyRegistry.workspaces) || []).map((w) => [norm(w.path), w]));

  const towers = [];
  for (let i = 0; i < (active.towers || []).length; i += 1) {
    const tower = active.towers[i];
    const declared = Array.isArray(tower.floorsActive) ? tower.floorsActive : [];
    const floors = [];
    let exactSessions = 0;
    for (let index = 0; index < Math.min(declared.length, 10); index += 1) {
      const floor = declared[index];
      const expanded = await expandPath(floor.path);
      let registration = 'unresolved';
      let workspaceId = null;
      let sessionCount = null;
      let sessionIds = [];
      let registrationNote = expanded.reason || '';
      let ancestor = null;
      if (expanded.ok) {
        const liveMatch = liveByPath.get(norm(expanded.value));
        const dailyMatch = dailyByPath.get(norm(expanded.value));
        const dir = await dirState(expanded.value);
        const baseName = String(expanded.value || '').split('/').filter(Boolean).pop();
        // 父级登记：目录位于某个已登记工作区的目录树内。这是路径关系，不把该目录升格为一层。
        ancestor = (live.workspaces || [])
          .filter((w) => w.path && norm(expanded.value).startsWith(norm(w.path) + '/'))
          .sort((a, b) => norm(b.path).length - norm(a.path).length)[0] || null;
        const sameNameLive = (live.workspaces || []).find((w) => norm(w.path) !== norm(expanded.value) && String(w.path || '').split('/').filter(Boolean).pop() === baseName);
        const sameNameDaily = ((dailyRegistry && dailyRegistry.workspaces) || []).find((w) => norm(w.path) !== norm(expanded.value) && String(w.path || '').split('/').filter(Boolean).pop() === baseName);
        if (liveMatch) {
          registration = 'exact';
          workspaceId = liveMatch.workspaceId;
          sessionCount = liveMatch.sessionCount;
          sessionIds = liveMatch.sessionIds || [];
          exactSessions += sessionCount || 0;
          registrationNote = `与 3092 登记工作区精确匹配${liveMatch.status === 'missing-dir' ? '（目录当前缺失）' : ''}` + (expanded.resolvedFromEllipsis ? '；' + expanded.reason : '');
        } else if (dailyMatch) {
          registration = 'daily-snapshot';
          workspaceId = dailyMatch.workspaceId;
          sessionCount = dailyMatch.sessionCount;
          registrationNote = '只在 4173 快照（日常实例 ~/.dsh）里登记过，3092 play 实例未登记' + (expanded.resolvedFromEllipsis ? '；' + expanded.reason : '');
        } else if (dir === 'exists') {
          registration = 'unregistered';
          registrationNote = '目录真实存在，但不是任何 DSH 实例的登记工作区（目录 ≠ 楼层）'
            + (sameNameLive ? `；同名工作区在 3092 登记为 ${sameNameLive.path}（路径不同）` : '')
            + (sameNameDaily ? `；同名工作区在 4173 快照登记为 ${sameNameDaily.path}（路径不同）` : '')
            + (expanded.resolvedFromEllipsis ? '；' + expanded.reason : '');
        } else if (dir === 'missing') {
          registration = 'missing-dir';
          registrationNote = '目录在当前磁盘上不存在（定义早于实际目录或路径已变）';
        } else if (dir === 'not-directory') {
          registration = 'not-directory';
          registrationNote = '该路径存在但不是目录';
        }
        registrationNote += `（展开：${expanded.value}）`;
      }
      const base = String(expanded.value || floor.path || '').split('/').filter(Boolean).pop() || '未命名';
      const sameNameMatch = (live.workspaces || []).find((w) => norm(w.path) !== norm(expanded.value) && String(w.path || '').split('/').filter(Boolean).pop() === base)
        || ((dailyRegistry && dailyRegistry.workspaces) || []).find((w) => norm(w.path) !== norm(expanded.value) && String(w.path || '').split('/').filter(Boolean).pop() === base)
        || null;
      floors.push({
        index: index + 1,
        name: base,
        title: floor.path,
        path: floor.path,
        expandedPath: expanded.value,
        what: floor.what || '',
        source: floor.source || '',
        registered: registration === 'exact',
        registration,
        workspaceId,
        sessionCount,
        sessionIds: sessionIds.slice(0, 20),
        registrationNote: registrationNote + (ancestor ? `；目录位于已登记工作区 ${ancestor.path} 的目录树内（不因此成为该工作区的一层）` : ''),
        nameMatchPath: sameNameMatch ? sameNameMatch.path : null,
        parentRegisteredUnder: ancestor ? { workspaceId: ancestor.workspaceId, path: ancestor.path, sessionCount: ancestor.sessionCount } : null,
      });
    }
    towers.push({
      id: (tower.id || '').replace(/^tower-/, '') || String.fromCharCode(97 + i),
      label: String(tower.label || '').replace('楼', '座') || `${String.fromCharCode(65 + i)} 座`,
      name: tower.id,
      semantic: tower.semantic || '',
      accent: TOWER_ACCENTS[i] || '#888',
      x: TOWER_X[i] ?? i * 3 - 3,
      z: 0.45,
      floors,
      overflow: tower.floorsOverflow || [],
      overflowNote: tower.overflowNote || '',
      sessions: exactSessions,
      declaredFloorCount: declared.length,
    });
  }

  // 登记了但没有出现在任何楼层的真实工作区 → 园区登记清单（不硬塞进楼层）
  const declaredPaths = new Set();
  for (const tower of active.towers || []) for (const f of tower.floorsActive || []) {
    const e = await expandPath(f.path);
    if (e.ok) declaredPaths.add(norm(e.value));
  }
  const orphanWorkspaces = (live.workspaces || []).filter((w) => !declaredPaths.has(norm(w.path)));

  // 汇总：为什么 4173 接口显示 0 匹配
  const reasons = floorsReasons(towers);
  const mapping = {
    generatedAt: new Date().toISOString(),
    viewId: active.id,
    declaredFloorCount: towers.reduce((a, t) => a + t.declaredFloorCount, 0),
    shownFloorCount: towers.reduce((a, t) => a + t.floors.length, 0),
    exactCount: reasons.exact.length,
    parentRegisteredCount: towers.reduce((a, t) => a + t.floors.filter((f) => f.parentRegisteredUnder).length, 0),
    dailySnapshotCount: reasons.daily.length,
    unregisteredCount: reasons.unregistered.length,
    unresolvedCount: reasons.unresolved.length,
    missingCount: reasons.missing.length,
    liveRegistryCount: live.count,
    orphanWorkspaces,
    summary: {
      '4173接口0匹配根因': [
        'views.json 的楼层路径是 owner 个人定义（部分来自 OpenViking 记忆归纳），不是从 workspaceRegistry 派生；',
        '其中两条用了 Unicode 省略号（…），4173 review-server 的 expand() 对含 … 的路径直接返回 null；',
        '其余路径在 4173 读取的 world/cloudspace-registry.json（日常实例 17 条登记）里没有精确匹配：dsh-personal-agent 实际登记在 /Users/whilewon/dsh-personal-agent，而视图写的是 ~/workspace/dsh-personal-agent；guomao-ppt-pack 只登记了其子目录；',
        '真实登记里 11/17 条在 /Users/whilewon/src/*（自动化 worker 临时工作区），与视图的 17 个楼层完全不相交；',
        '目标 3092 play 实例的登记只有 2 条（Documents/deepseek-harness/default-workspace 与 /Users/whilewon），与日常实例 17 条、视图 17 层都不同——这是三个不同的事实层。',
      ],
      viewsRegisteredFlags: 'views.json 里 floorsActive[].registered 是上一轮会话写入的旧派生字段（全 false）；本插件不采用它，每次都用 3092 实时 registry 重新判定，避免陈旧的 false 被当成事实。',
      live: '3092 workspaceRegistry 实时读数',
      snapshot: 'world/cloudspace-registry.json（2026-11-09 02:40 生成，日常实例快照）',
    },
  };
  return {
    view: {
      id: active.id,
      label: active.label,
      note: active.note,
      memoryRefs: active.memoryRefs || [],
      towers,
      facilities: active.facilities || [],
      annex: active.annex || null,
      projection: active.projection || null,
    },
    viewsMeta: {
      updatedAt: views.updatedAt || null,
      activeViewId: active.id,
      path: viewsFile,
      principles: views.principles || [],
      invariants: views.invariants || [],
    },
    mapping,
  };
}

function floorsReasons(towers) {
  const exact = [], daily = [], unregistered = [], unresolved = [], missing = [];
  for (const t of towers) for (const f of t.floors) {
    const row = { towerId: t.id, floor: f.index, name: f.name, path: f.path, expandedPath: f.expandedPath, registration: f.registration, note: f.registrationNote };
    if (f.registration === 'exact') exact.push(row);
    else if (f.registration === 'daily-snapshot') daily.push(row);
    else if (f.registration === 'unregistered') unregistered.push(row);
    else if (f.registration === 'unresolved') unresolved.push(row);
    else missing.push(row);
  }
  return { exact, daily, unregistered, unresolved, missing };
}

function snapshotLayer(sourceRoot) {
  const cloudspaceFile = resolveWorldFile(sourceRoot, 'cloudspace-registry.json');
  const towersRealFile = resolveWorldFile(sourceRoot, 'towers.real.json');
  const currentWorldFile = resolveWorldFile(sourceRoot, 'current-world.json');
  const viewsFile = resolveSnapshotFile(sourceRoot, 'views.json');

  const cloudspace = readJson(cloudspaceFile, null);
  const towersReal = readJson(towersRealFile, null);
  const currentWorld = readJson(currentWorldFile, null);
  const files = [
    ['world/cloudspace-registry.json', cloudspaceFile],
    ['world/towers.real.json', towersRealFile],
    ['world/current-world.json', currentWorldFile],
    ['agent-tower-replica/views.json', viewsFile],
  ].map(([label, file]) => {
    let stat = null;
    try { stat = { exists: true, mtime: null }; } catch { stat = { exists: false }; }
    return { label, path: file, exists: existsSync(file) };
  });
  return {
    source: '4173 对照项目（只读快照层）',
    note: '这些是 2026-11-08/09 实验会话留下的材料，不是 3092 实例的实时状态；面板逐项标注来源。',
    cloudspaceRegistry: cloudspace,
    towersReal,
    currentWorld,
    generatedAt: (cloudspace && cloudspace.generatedAt) || null,
    files,
  };
}

function safeCount(value) {
  return Number.isSafeInteger(value) && value >= 0 ? value : 0;
}

/** 未配置 scope 时只保留固定字段与聚合计数，绝不原样转发私有数据层。 */
function scopeUnconfiguredLayers(rawReview) {
  const status = 'scope_unconfigured';
  const note = '未配置授权范围 (allowedRoots)；私有数据层已安全降级，仅保留状态与聚合计数。';
  return {
    instance: {
      status,
      profile: null,
      home: null,
      origin: null,
      pid: process.pid,
    },
    view: {
      status,
      error: status,
      id: null,
      label: null,
      note,
      towers: [],
      facilities: [],
      annex: null,
      projection: null,
    },
    viewsMeta: {
      status,
      error: status,
      updatedAt: null,
      activeViewId: null,
      path: null,
      principles: [],
      invariants: [],
    },
    mapping: {
      status,
      error: status,
      generatedAt: new Date().toISOString(),
      viewId: null,
      declaredFloorCount: 0,
      shownFloorCount: 0,
      exactCount: 0,
      parentRegisteredCount: 0,
      dailySnapshotCount: 0,
      unregisteredCount: 0,
      unresolvedCount: 0,
      missingCount: 0,
      liveRegistryCount: 0,
      orphanWorkspaces: [],
      summary: {},
      note,
    },
    snapshot: {
      status,
      error: status,
      source: '4173 对照项目（只读快照层）',
      note,
      cloudspaceRegistry: null,
      towersReal: null,
      currentWorld: null,
      generatedAt: null,
      files: [],
    },
    review: {
      status,
      error: status,
      mode: 'local-review',
      itemCount: Array.isArray(rawReview?.items) ? rawReview.items.length : 0,
      items: [],
      receipts: [],
      receiptCount: safeCount(rawReview?.receiptCount),
      legacyReceiptCount: safeCount(rawReview?.legacyReceiptCount),
      dshReceiptCount: safeCount(rawReview?.dshReceiptCount),
      worker: { autoRun: rawReview?.worker?.autoRun === true },
      executionAuthorized: false,
      note,
    },
  };
}

export async function buildState(ctx, deps) {
  const { sourceRoot, reviewEngine, allowedRoots } = deps;
  const isScopeConfigured = Array.isArray(allowedRoots) ? allowedRoots.length > 0 : Boolean(allowedRoots);
  const liveReg = await liveWorkspaces(ctx, isScopeConfigured ? allowedRoots : null);
  const allowedSessionIds = new Set();
  for (const ws of liveReg.workspaces) {
    for (const sid of ws.sessionIds || []) allowedSessionIds.add(sid);
  }
  const liveAgt = liveAgents(ctx, allowedSessionIds, isScopeConfigured);

  const live = {
    registry: liveReg,
    agents: liveAgt,
    scope: {
      configured: isScopeConfigured,
      allowedRoots: isScopeConfigured ? allowedRoots : [],
    },
    note: isScopeConfigured
      ? '3092 实例实时数据（已通过 allowedRoots 范围过滤）'
      : '未配置授权范围 (allowedRoots)；工作区与会话数据已安全阻断',
  };
  const permissions = {
    pageGrantsNothing: true,
    localOpinionIsNotApproval: true,
    executionAuthorized: false,
    note: '页面展示与评阅不产生权限；本机意见不自动等同组织审批或生产执行授权。',
  };

  if (!isScopeConfigured) {
    let rawReview = null;
    try { rawReview = await reviewEngine.snapshot(); } catch { /* 降级结构不因私有材料不可读而失败 */ }
    return {
      mark: 'dsh-agent-tower-host-v1',
      generatedAt: new Date().toISOString(),
      ...scopeUnconfiguredLayers(rawReview),
      live,
      deliverables: {
        status: 'scope_unconfigured',
        note: '未配置授权范围 (allowedRoots)；不读取或展示交付物材料。',
      },
      permissions,
    };
  }

  const viewsFile = resolveSnapshotFile(sourceRoot, 'views.json');
  const dailyRegistry = readJson(resolveWorldFile(sourceRoot, 'cloudspace-registry.json'), null);
  const { view, viewsMeta, mapping } = await mapFloors(ctx, live.registry, dailyRegistry, viewsFile);
  const snapshot = snapshotLayer(sourceRoot);
  const review = await reviewEngine.snapshot();
  return {
    mark: 'dsh-agent-tower-host-v1',
    generatedAt: new Date().toISOString(),
    instance: {
      profile: process.env.DSH_PROFILE || 'unknown',
      home: process.env.DSH_HOME || null,
      origin: deps.origin || null,
      pid: process.pid,
    },
    live,
    view,
    viewsMeta,
    mapping,
    snapshot,
    review,
    deliverables: {
      status: 'unknown',
      note: '本机 DSH 实例没有 session→deliverables 的平台字段（4173 亦然）；不补 mock，可回源材料见 review.evidence。',
    },
    permissions,
  };
}

export { expandPath, floorsReasons };
export function parseAllowedRoots(input) {
  if (!input) return null;
  const rawList = Array.isArray(input) ? input : String(input).split(/[,:]/);
  const roots = rawList
    .map((r) => String(r || '').trim())
    .filter(Boolean)
    .map((r) => (r.startsWith('~/') ? path.join(os.homedir(), r.slice(2)) : path.resolve(r)));
  return roots.length ? roots : null;
}

