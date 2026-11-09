/**
 * Agent Tower 3D workbench — Host half.
 *
 * 数据面：GET /dsh-tower/api/state（实时 DSH + 三栋楼视图 + 4173 快照 + 评阅 + 视角记忆）
 * 写面：POST /dsh-tower/api/review/decisions（本机意见 append-only）、POST /dsh-tower/api/camera
 * 语义：页面展示不产生权限；本机意见 ≠ 组织审批 ≠ 生产执行授权；不启动 Agent、不运行 worker。
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { buildState, parseAllowedRoots } from './host/state.js';
import { createLinkService } from './host/link.js';

const require = createRequire(import.meta.url);
// 同进程跨插件共享通道的稳定 key：cordis 服务名与 globalThis Symbol 同名，
// 个人助理插件（A）可用 ctx.get('agentTowerLink') 或 Symbol.for 任取其一。
export const AGENT_TOWER_LINK = 'agentTowerLink';
const AGENT_TOWER_LINK_SYMBOL = Symbol.for('dsh.agentTowerLink');
// CJS 模块在 Node 里按路径缓存，插件热重载不会自动刷新它；这里显式清掉，
// 保证 Host 插件被 Plugin Manager 重载时评阅引擎也换到磁盘上的新版本。
const REVIEW_CORE_PATH = require.resolve('./host/review-core.cjs');
try { delete require.cache[REVIEW_CORE_PATH]; } catch { /* 只读缓存不可删时仍用旧模块 */ }
const { createReviewEngine } = require(REVIEW_CORE_PATH);

export const inject = ['webServer'];

const DEFAULTS = {
  sourceRoot: '/Users/whilewon/.zcode/workspace/9f47e72c-d990-4335-a084-2ad3e84ae7af',
  dataRoot: '/Users/whilewon/.zcode/workspace/9f47e72c-d990-4335-a084-2ad3e84ae7af/agent-tower-replica/dsh-plugin/data',
};

const JSON_HEADERS = {
  'content-type': 'application/json; charset=utf-8',
  'cache-control': 'no-store',
  'x-content-type-options': 'nosniff',
};

function json(res, status, body) {
  res.writeHead(status, JSON_HEADERS);
  res.end(JSON.stringify(body));
}

async function readBody(req, limit = 64 * 1024) {
  if (!String(req.headers['content-type'] || '').startsWith('application/json')) {
    throw Object.assign(new Error('需要 JSON 请求'), { code: 'json_required', status: 415 });
  }
  let size = 0;
  const chunks = [];
  for await (const chunk of req) {
    size += chunk.length;
    if (size > limit) throw Object.assign(new Error('请求体过大'), { code: 'too_large', status: 413 });
    chunks.push(chunk);
  }
  try { return JSON.parse(Buffer.concat(chunks).toString('utf8')); }
  catch { throw Object.assign(new Error('请求格式错误'), { code: 'invalid_json', status: 400 }); }
}

function timingSafeEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
  try { return crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b)); } catch { return false; }
}

export async function apply(ctx, config = {}) {
  const opts = { ...DEFAULTS, ...config };
  const pkgDir = path.dirname(fileURLToPath(import.meta.url));
  const bundledDir = path.join(pkgDir, 'bundled-data');
  const sourceRoot = (opts.sourceRoot && fs.existsSync(opts.sourceRoot))
    ? path.resolve(opts.sourceRoot)
    : bundledDir;
  const allowedRoots = parseAllowedRoots(opts.allowedRoots ?? process.env.DSH_TOWER_ALLOWED_ROOTS);
  const defaultDataRoot = (() => {
    const dshHome = process.env.DSH_HOME || (ctx.get?.('harness')?.homePath);
    if (dshHome && fs.existsSync(dshHome)) {
      return path.join(dshHome, 'state', 'agent-tower', 'data');
    }
    return path.join(pkgDir, 'data');
  })();
  const dataRoot = path.resolve(opts.dataRoot || process.env.DSH_TOWER_DATA_ROOT || defaultDataRoot);
  const writeToken = crypto.randomBytes(32).toString('base64url');
  const bootedAt = new Date().toISOString();

  fs.mkdirSync(dataRoot, { recursive: true, mode: 0o700 });

  // 灵活解析 viewsFile 与 legacyDataRoot：支持主工作区、自定义目录与插件内置快照回退
  const viewsCandidates = [
    path.join(sourceRoot, 'agent-tower-replica', 'views.json'),
    path.join(sourceRoot, 'views.json'),
    path.join(bundledDir, 'views.json'),
  ];
  const viewsFile = viewsCandidates.find(f => fs.existsSync(f)) || viewsCandidates[2];

  const legacyCandidates = [
    path.join(sourceRoot, 'agent-tower-replica', '.review-data'),
    path.join(sourceRoot, '.review-data'),
    path.join(bundledDir, 'review-data'),
  ];
  const legacyDataRoot = legacyCandidates.find(d => fs.existsSync(d)) || legacyCandidates[2];

  const reviewEngine = await createReviewEngine({
    evidenceRoot: sourceRoot,
    viewsFile,
    dataRoot,
    legacyDataRoot,
  });


  // 3092 实时 registry 核验：selection.registered=true 必须能被这里证实，否则按未登记处理。
  // 只读 workspaceRegistry，不产生任何权限；服务不可用时返回 null（宁可不记，不冒充）。
  function findRegisteredWorkspace(workspaceId) {
    let registry = null;
    try { registry = ctx.get('workspaceRegistry'); } catch { registry = null; }
    if (!registry || typeof registry.list !== 'function') return null;
    try {
      const found = registry.list().find((ws) => ws && String(ws.id) === String(workspaceId));
      if (!found) return null;
      return {
        workspaceId: String(found.id),
        path: found.path || null,
        title: found.title || null,
        sessionIds: Array.isArray(found.sessionIds) ? found.sessionIds.slice(0, 500) : [],
      };
    } catch { return null; }
  }

  const linkService = createLinkService({ dataRoot, verifyWorkspace: findRegisteredWorkspace });

  // 同进程共享给个人助理插件：cordis 服务（插件卸载/HMR 重载自动注销）+ globalThis Symbol 兼容通道。
  ctx.provide(AGENT_TOWER_LINK, linkService);
  ctx.effect(() => {
    globalThis[AGENT_TOWER_LINK_SYMBOL] = linkService;
    return () => {
      if (globalThis[AGENT_TOWER_LINK_SYMBOL] === linkService) delete globalThis[AGENT_TOWER_LINK_SYMBOL];
    };
  }, 'agent-tower:link-global');


  let origin = null;
  try { origin = ctx.get('webServer')?.getOrigin?.() || null; } catch { origin = null; }

  const state = async () => {
    const body = await buildState(ctx, { sourceRoot, reviewEngine, allowedRoots, origin });
    // 联动层（只读回显，不产生权限）：selection 是页面选中线索，followups 是助理回执真值。
    const [selectionDoc, followupsDoc] = await Promise.all([
      linkService.readSelectionDoc(),
      linkService.readFollowupsDoc(30),
    ]);
    body.selection = {
      ...selectionDoc.selection,
      storage: selectionDoc.storage,
      file: selectionDoc.file,
      provenance: selectionDoc.provenance,
      history: selectionDoc.history,
      note: selectionDoc.note,
    };
    body.followups = { ...followupsDoc, entries: followupsDoc.entries.slice(0, 30) };
    return body;
  };

  const handler = async (req, res) => {
    try {
      const method = req.method || 'GET';
      const url = new URL(req.url, 'http://127.0.0.1');
      const p = url.pathname.replace(/^\/dsh-tower/, '');

      // 跨站请求一律拒绝；本机入口只服务同源页面。
      if (req.headers['sec-fetch-site'] === 'cross-site') {
        throw Object.assign(new Error('拒绝跨站请求'), { code: 'cross_site_refused', status: 403 });
      }

      // 1. DSH 登录门鉴权检查（与 orgdev-arch-lens 完全一致）
      // 保护同源/回环路由不被未登录的本机进程或外部脚本绕过鉴权。
      const rejection = ctx.get?.('connection')?.requestRejection?.({ headers: req.headers });
      if (rejection) {
        return json(res, rejection, { ok: false, error: rejection === 401 ? 'unauthenticated' : 'untrusted_origin' });
      }


      if (method === 'GET' && (p === '/api/ping' || p === '/ping')) {
        return json(res, 200, { ok: true, mark: 'dsh-agent-tower-host-v1', bootedAt, sourceRoot, dataRoot, link: { selection: linkService.files.selection, followups: linkService.files.followups } });
      }

      if (method === 'GET' && p === '/api/state') {
        const body = await state();
        body.writeToken = writeToken;
        return json(res, 200, body);
      }

      if (method === 'GET' && (p === '/api/tower/state' || p === '/tower/state')) {
        const full = await state();
        const towers = (full.view?.towers || []).map((t, i) => ({
          id: t.id,
          label: t.label,
          name: t.name || t.id,
          desc: t.semantic?.split(/[(:]/)[0]?.slice(0, 30) || t.desc || '',
          status: full.live?.registry ? '实时' : '快照缺失',
          x: t.x,
          z: t.z,
          accent: t.accent,
          items: t.floors?.length || 0,
          sessions: t.sessions,
          sessionsNote: '登记会话按目录全路径精确匹配;未登记目录不计数,不推算',
          files: null,
          path: t.floors?.[0]?.path || '',
          floors: (t.floors || []).map(f => f.name),
          floorMeta: t.floors || [],
          overflow: t.overflow || [],
          overflowNote: t.overflowNote || ''
        }));
        const sessions = [];
        for (const r of (full.review?.receipts || []).slice(0, 3)) {
          sessions.push({ title: `页面决定 · ${r.decisionLabel || r.decision}`, date: (r.at || '').slice(5, 16).replace('T', ' '), status: '已回执', avatar: 'owner' });
        }
        for (const w of (full.review?.workerLedger || []).slice(0, 2)) {
          sessions.push({ title: w.rejected ? `决策消费器拒绝(${w.rejected})` : `决策消费器执行(${(w.actions || []).length} 动作)`, date: (w.at || '').slice(5, 16).replace('T', ' '), status: w.rejected ? '已拒绝' : '真实执行', avatar: 'worker' });
        }
        for (const ws of (full.live?.registry?.workspaces || []).slice(0, 4)) {
          sessions.push({ title: `${ws.title || ws.workspaceId?.slice(0, 8)}(登记会话 ${ws.sessionCount})`, date: 'registry', status: '已登记·状态未知', avatar: 'dsh', sessionId: ws.workspaceId });
        }
        const documents = [
          { name: 'run-E/report.md(owner 已验收)', sid: 'reportE', size: '1.8 KB', time: '2026-11-09', summary: '促销效果敏感性分析。最新页面决定: 认可已核对部分。' },
          { name: 'results.json(结构化计算)', sid: 'resultsE', size: '0.6 KB', time: '2026-11-09', summary: '结构化计算结果; 冻结基线核验以 verify4 实际退出码为准。' },
          { name: 'review-e.md(复核记录)', sid: 'reviewE', size: '6.5 KB', time: '2026-11-09', summary: 'Agent B 复核记录; 实时读取自磁盘。' },
          { name: 'worker-ledger.jsonl', sid: 'workerLedger', size: '1.2 KB', time: '2026-11-09', summary: '决策消费器执行回执(实时读取自磁盘)。' },
          { name: 'OWNER-ACCEPTANCE / views.json / TOWER-ONTOLOGY', size: '—', time: '2026-11-09', summary: '验收单(历史)+ 三栋楼视图 + 本体规范。' }
        ];
        return json(res, 200, {
          generatedAt: full.generatedAt,
          live: true,
          source: 'views.json(my-world-v1) + 3092 workspaceRegistry + .review-data 回执',
          towers,
          sessions,
          documents,
          deliverableCount: documents.length,
          opinionCount: full.review?.receiptCount || 0,
          workerReceiptCount: full.review?.workerLedger?.length || 0,
          deliverablesStatus: 'unknown',
          deliverablesNote: 'UNKNOWN: 本机无平台产物链路数据'
        });
      }

      if (method === 'GET' && (p === '/api/review/state' || p === '/review/state')) {
        const snap = await reviewEngine.snapshot();
        snap.token = writeToken;
        return json(res, 200, snap);
      }

      if (method === 'GET' && (p.startsWith('/assets/') || p.startsWith('/api/asset'))) {
        let name = url.searchParams.get('name') || '';
        if (p.includes('reference-floor') || name === 'reference-floor') {
          name = 'reference-floor.png';
        } else {
          name = 'reference-campus.png';
        }
        const filePath = path.join(sourceRoot, 'agent-tower-replica/assets', name);
        try {
          const bytes = await fs.promises.readFile(filePath);
          res.writeHead(200, { 'content-type': 'image/png', 'cache-control': 'no-store' });
          return res.end(bytes);
        } catch {
          throw Object.assign(new Error('图片未找到'), { code: 'not_found', status: 404 });
        }
      }

      // ---- 3D ↔ 个人助理联动（契约第 4 节）：selection 页面写、followups 助理回执 ----
      if (method === 'GET' && p === '/api/selection') {
        return json(res, 200, await linkService.readSelectionDoc());
      }

      if (method === 'POST' && p === '/api/selection') {
        const givenToken = req.headers['x-review-token'] || req.headers['x-dsh-tower-token'];
        if (!timingSafeEqual(String(givenToken || ''), writeToken)) {
          throw Object.assign(new Error('页面会话已失效，请刷新'), { code: 'token_refused', status: 403 });
        }
        const input = await readBody(req, 16 * 1024);
        const saved = await linkService.setSelection(input);
        return json(res, 200, saved);
      }

      if (method === 'GET' && p === '/api/followups') {
        const limit = url.searchParams.has('limit') ? url.searchParams.get('limit') : undefined;
        return json(res, 200, await linkService.readFollowupsDoc(limit));
      }

      if (method === 'POST' && p === '/api/followups') {
        const givenToken = req.headers['x-review-token'] || req.headers['x-dsh-tower-token'];
        if (!timingSafeEqual(String(givenToken || ''), writeToken)) {
          throw Object.assign(new Error('页面会话已失效，请刷新'), { code: 'token_refused', status: 403 });
        }
        const input = await readBody(req, 32 * 1024);
        // 回执来源必须是个人助理；页面自身或其它来源一律拒绝（不伪造执行方）。
        linkService.assertFollowupOrigin(input && input.origin);
        const saved = await linkService.recordFollowup(input);
        return json(res, 200, saved);
      }

      if (method === 'GET' && p === '/api/mapping') {
        const body = await state();
        return json(res, 200, { generatedAt: body.generatedAt, mapping: body.mapping, viewsMeta: body.viewsMeta, live: body.live.registry });
      }

      if (method === 'GET' && p === '/api/review/source') {
        const id = url.searchParams.get('id');
        const wantSha = url.searchParams.get('sha256');
        const value = await reviewEngine.readSource(id, wantSha);
        return json(res, 200, { ...value, truncated: value.text.length > 12000 });
      }

      if (method === 'POST' && p === '/api/review/decisions') {
        const givenToken = req.headers['x-review-token'] || req.headers['x-dsh-tower-token'];
        if (!timingSafeEqual(String(givenToken || ''), writeToken)) {
          throw Object.assign(new Error('页面会话已失效，请刷新'), { code: 'token_refused', status: 403 });
        }
        const input = await readBody(req, 16 * 1024);
        const result = await reviewEngine.decide(input);
        return json(res, 200, result);
      }

      throw Object.assign(new Error('此入口不存在'), { code: 'not_found', status: 404 });
    } catch (error) {
      if (res.headersSent) return res.end();
      const status = error.status || (error.code === 'ENOENT' ? 404 : 500);
      return json(res, status, { error: error.code || 'unavailable', message: error.message || '本机数据面当前不可用' });
    }
  };

  ctx.effect(() => ctx.webServer.register({ kind: 'prefix', path: '/dsh-tower', handler }), 'agent-tower:routes');

  // 给 Agent 的自查工具（不是执行入口）。读不到 tools 服务时不注册，插件仍可工作。
  const tools = ctx.get ? ctx.get('tools') : ctx.tools;
  if (tools && typeof tools.register === 'function') {
    ctx.effect(() => tools.register({
      name: 'agent_tower_state',
      description: '读取 Agent 大楼 3D 工作台的数据面：3092 实例真实登记工作区与会话、三栋楼个人定义楼层与逐条登记映射、4173 快照层、待我决定评阅项与回执、每层视角记忆。只读，不产生权限。',
      parameters: { type: 'object', properties: { section: { type: 'string', enum: ['summary', 'mapping', 'review', 'camera'], description: '只取某一段；省略返回摘要' } }, additionalProperties: false },
      output: {
        schema: { type: 'object', additionalProperties: true },
        render(args, value) {
          return [{ type: 'text', text: JSON.stringify(value) }];
        },
      },
      async execute(args) {
        const full = await state();
        if (!full.live?.scope?.configured) {
          return {
            ok: false,
            error: 'scope_unconfigured',
            message: '未配置授权范围 (allowedRoots)。按多租户安全边界策略，禁止全量读取宿主工作区与会话元数据。请在插件配置中指定 allowedRoots。',
            scope: { configured: false, allowedRoots: [] },
            instance: full.instance,
            permissions: full.permissions,
          };
        }
        const section = args && args.section;
        let result;
        if (section === 'mapping') result = { mapping: full.mapping, viewsMeta: full.viewsMeta };
        else if (section === 'review') result = { review: full.review };
        else if (section === 'camera') result = { camera: { storage: 'localStorage', key: 'agent-tower.camera.v1', note: '每层机位由浏览器 localStorage 持久化（与 4173 原版同键同结构）' } };
        else {
          result = {
            generatedAt: full.generatedAt || new Date().toISOString(),
            instance: full.instance || {},
            live: full.live || {},
            view: full.view ? {
              id: full.view.id || null,
              label: full.view.label || null,
              towers: (full.view.towers || []).map((t) => ({
                id: t.id || null,
                label: t.label || null,
                sessions: typeof t.sessions === 'number' ? t.sessions : null,
                floors: (t.floors || []).map((f) => ({
                  index: f.index || 0,
                  name: f.name || null,
                  registration: f.registration || null,
                  workspaceId: f.workspaceId || null,
                  sessionCount: typeof f.sessionCount === 'number' ? f.sessionCount : null,
                })),
                overflow: (t.overflow || []).length,
              })),
            } : null,
            mappingSummary: {
              exact: full.mapping?.exactCount ?? 0,
              dailySnapshot: full.mapping?.dailySnapshotCount ?? 0,
              unregistered: full.mapping?.unregisteredCount ?? 0,
              unresolved: full.mapping?.unresolvedCount ?? 0,
              missing: full.mapping?.missingCount ?? 0,
              liveRegistry: full.mapping?.liveRegistryCount ?? 0,
              orphan: full.mapping?.orphanWorkspaces ?? [],
            },
            review: {
              items: (full.review?.items || []).map((i) => ({
                id: i.id || null,
                status: i.status || null,
                machine: !!i.machine,
                latest: i.latestReceipt ? {
                  decision: i.latestReceipt.decision || null,
                  origin: i.latestReceipt.origin || null,
                  at: i.latestReceipt.at || null,
                } : null,
              })),
              receiptCount: full.review?.receiptCount ?? 0,
              legacyReceiptCount: full.review?.legacyReceiptCount ?? 0,
              dshReceiptCount: full.review?.dshReceiptCount ?? 0,
              worker: full.review?.worker || null,
            },
            camera: { storage: 'localStorage', key: 'agent-tower.camera.v1' },
            selection: {
              towerId: full.selection?.towerId ?? null,
              floorIndex: full.selection?.floorIndex ?? null,
              floorName: full.selection?.floorName ?? null,
              workspaceId: full.selection?.workspaceId ?? null,
              sessionId: full.selection?.sessionId ?? null,
              registered: !!full.selection?.registered,
              updatedAt: full.selection?.updatedAt ?? null,
              empty: !full.selection?.towerId,
            },
            followups: {
              count: full.followups?.count ?? 0,
              latest: (full.followups?.entries || []).slice(0, 5).map((f) => ({
                requestId: f.requestId || null,
                status: f.status || null,
                summary: f.summary || null,
                at: f.at || null,
              })),
              note: full.followups?.note ?? null,
            },
            permissions: full.permissions || {},
          };
        }
        // 关键保证：严格无损 JSON 序列化，将所有可能的 undefined 清理为 null，防止 DSH tool-runner 校验失败
        return JSON.parse(JSON.stringify(result, (k, v) => (v === undefined ? null : v)));
      },
    }), 'agent-tower:tool');
  }

  console.log(`[dsh-agent-tower] host ready; sourceRoot=${sourceRoot} dataRoot=${dataRoot}`);
}
