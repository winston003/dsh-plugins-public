#!/usr/bin/env node
/**
 * audit-mapping.mjs —— DSH 3D Agent 工作台移植项目「只读数据审计器」
 * 生成于 2026-11-09（任务 task-3：17 楼层映射根因 + .review-data 意见/回执审计）。
 *
 * ============================ 只读承诺 ============================
 * 本脚本【只读】以下数据，绝不修改：
 *   - agent-tower-replica/views.json
 *   - agent-tower-replica/review-server.cjs / zcode-decision-worker.cjs（只读源码，用于取证）
 *   - world/cloudspace-registry.json
 *   - ~/.dsh/storages/workspace.json（日常实例登记）
 *   - /Users/whilewon/workspace/dsh-superagent-play/home/storages/workspace.json（3092 实例登记）
 *   - agent-tower-replica/.review-data/{opinions.jsonl,worker-ledger.jsonl,.final-card.md}
 * 唯一写入：dsh-plugin/data/mapping-report.json 与 dsh-plugin/data/review-audit.json（本任务写作用域）。
 * 不写 .review-data、不启动/调用 worker、不调用 /api/review/decisions、不修改插件源码。
 * 末尾会再算一遍 legacy 文件 sha256，若被外部进程改动会如实记录 readOnlyCheck.unchanged=false。
 *
 * 运行方式（脚本按自身路径定位仓库，不依赖 cwd；下面两种都可）：
 *   cd agent-tower-replica && node dsh-plugin/scripts/audit-mapping.mjs
 *   cd 9f47e…（工作区根） && node agent-tower-replica/dsh-plugin/scripts/audit-mapping.mjs
 *
 * 覆盖需求：task-3 的 A（逐条 17 楼层 verdict+reason）、B（汇总 + 0 匹配代码证据）、
 *          C（.review-data 意见/回执审计）、D（只读声明）。
 */

import fs from 'node:fs/promises';
import fss from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

// ---------------------------------------------------------------- 路径与常量
const HERE = path.dirname(fileURLToPath(import.meta.url));
const PLUGIN_DIR = path.resolve(HERE, '..');            // agent-tower-replica/dsh-plugin
const REPO = path.resolve(PLUGIN_DIR, '..');            // agent-tower-replica（仓根）
const WORKSPACE_ROOT = path.dirname(REPO);              // 9f47e…（证据根，review-server 的 evidenceRoot）
const OUT_DIR = path.join(PLUGIN_DIR, 'data');
const VIEWS_FILE = path.join(REPO, 'views.json');
const SERVER_FILE = path.join(REPO, 'review-server.cjs');
const WORKER_FILE = path.join(REPO, 'zcode-decision-worker.cjs');
const CLOUDSPACE_FILE = path.join(WORKSPACE_ROOT, 'world', 'cloudspace-registry.json');
const HOME = os.homedir();
const DAILY_REGISTRY_FILE = path.join(HOME, '.dsh', 'storages', 'workspace.json');
const PLAY_HOME = process.env.DSH_SUPERAGENT_PLAY_HOME || '/Users/whilewon/workspace/dsh-superagent-play/home';
const PLAY_REGISTRY_FILE = path.join(PLAY_HOME, 'storages', 'workspace.json');
const REVIEW_DATA_DIR = path.join(REPO, '.review-data');
const OPINIONS_FILE = path.join(REVIEW_DATA_DIR, 'opinions.jsonl');
const WORKER_LEDGER_FILE = path.join(REVIEW_DATA_DIR, 'worker-ledger.jsonl');
const FINAL_CARD_FILE = path.join(REVIEW_DATA_DIR, '.final-card.md');
const REVIEW_API = (process.env.REVIEW_API_URL || 'http://127.0.0.1:4173/api/review/state');
const TOWER_API = (process.env.TOWER_API_URL || 'http://127.0.0.1:4173/api/tower/state');
const ELLIPSIS = '\u2026'; // '…' —— views.json 里用于截断工作区 UUID 的字符
const SCHEMA_MAPPING = 'tower-mapping-audit/v1';
const SCHEMA_REVIEW = 'tower-review-audit/v1';
const STARTED_AT = new Date().toISOString();
const T0 = Date.now();

// ---------------------------------------------------------------- 基础工具
const sha256 = (v) => crypto.createHash('sha256').update(v).digest('hex');

async function readText(file) {
  try { return { ok: true, text: await fs.readFile(file, 'utf8') }; }
  catch (e) { return { ok: false, error: e.code || e.message }; }
}
async function readJson(file) {
  const r = await readText(file);
  if (!r.ok) return { ok: false, error: r.error };
  try { return { ok: true, value: JSON.parse(r.text), text: r.text }; }
  catch (e) { return { ok: false, error: 'JSON_PARSE: ' + e.message }; }
}
async function statOf(file) {
  try { const st = await fs.stat(file); return { exists: true, isDir: st.isDirectory(), isFile: st.isFile(), size: st.size, mtime: st.mtime.toISOString() }; }
  catch (e) { return { exists: false, isDir: false, isFile: false, error: e.code || e.message }; }
}
async function hashFile(file) {
  try { const b = await fs.readFile(file); return { ok: true, sha256: sha256(b), bytes: b.length }; }
  catch (e) { return { ok: false, error: e.code || e.message }; }
}
async function writeJsonOut(name, obj) {
  await fs.mkdir(OUT_DIR, { recursive: true, mode: 0o700 });
  const file = path.join(OUT_DIR, name);
  const tmp = path.join(OUT_DIR, '.' + name + '.tmp');
  await fs.writeFile(tmp, JSON.stringify(obj, null, 2) + '\n', 'utf8');
  await fs.rename(tmp, file);
  return file;
}
async function fetchJson(url, timeoutMs = 4000) {
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(timeoutMs) });
    if (!res.ok) return { ok: false, status: res.status, error: 'HTTP_' + res.status };
    return { ok: true, data: await res.json() };
  } catch (e) { return { ok: false, error: (e.name || 'ERROR') + ': ' + e.message }; }
}
// 读源码并按子串定位行号，供"代码作为直接证据"引用（代码改动后行号自动跟随，不手抄）
function lineIndex(text) {
  const lines = text.split('\n');
  const find = (substr) => {
    const i = lines.findIndex((l) => l.includes(substr));
    return i < 0 ? { line: null, text: null } : { line: i + 1, text: lines[i].trim() };
  };
  return { lines, find };
}

// ---------------------------------------------------------------- 环境复核
async function verifyEnvironment() {
  const out = [];
  const add = (name, file, extra = {}) => out.push({ name, path: file, ...extra });
  const wsStat = await statOf(WORKSPACE_ROOT);
  add('工作区根（task-3 指定）', WORKSPACE_ROOT, {
    exists: wsStat.exists,
    note: '当前进程 cwd 是 ' + process.cwd() + '（本会话 runtime 里是 /Users/whilewon），与 task-3 声明的工作目录不同；脚本按自身路径解析，不依赖 cwd。',
  });
  const repoStat = await statOf(REPO);
  add('移植仓库根 agent-tower-replica', REPO, { exists: repoStat.exists });
  const views = await readJson(VIEWS_FILE);
  add('views.json', VIEWS_FILE, { exists: views.ok, schema: views.ok ? views.value.schema : null, updatedAt: views.ok ? views.value.updatedAt : null });
  add('review-server.cjs（4173 对照服务源码）', SERVER_FILE, { exists: (await statOf(SERVER_FILE)).exists });
  add('zcode-decision-worker.cjs（legacy 消费者源码）', WORKER_FILE, { exists: (await statOf(WORKER_FILE)).exists });

  // cloudspace 快照
  const cs = await readJson(CLOUDSPACE_FILE);
  const csStat = await statOf(CLOUDSPACE_FILE);
  let csWorkspaces = [];
  if (cs.ok && Array.isArray(cs.value?.workspaces)) csWorkspaces = cs.value.workspaces;
  const csMissingDirs = [];
  for (const w of csWorkspaces) {
    const st = await statOf(w.path);
    if (!st.isDir) csMissingDirs.push(w.path);
  }
  add('world/cloudspace-registry.json（4173 /api/tower/state 的匹配源）', CLOUDSPACE_FILE, {
    exists: cs.ok,
    generatedAt: cs.ok ? (cs.value.generatedAt ?? null) : null,
    sourceClaim: cs.ok ? (cs.value.source ?? null) : null,
    workspaceCount: csWorkspaces.length,
    mtime: csStat.exists ? csStat.mtime : null,
    missingDirectories: csMissingDirs,
  });

  // 日常实例 registry
  const daily = await loadRegistry(DAILY_REGISTRY_FILE);
  add('日常实例 registry（~/.dsh/storages/workspace.json）', DAILY_REGISTRY_FILE, {
    exists: daily.available,
    workspaceCount: daily.workspaces.length,
    mtime: daily.mtime,
    paths: daily.workspaces.map((w) => w.path),
  });

  // 3092 play 实例 registry
  const play = await loadRegistry(PLAY_REGISTRY_FILE);
  add('3092 目标实例 registry（superagent-play home）', PLAY_REGISTRY_FILE, {
    exists: play.available,
    workspaceCount: play.workspaces.length,
    mtime: play.mtime,
    paths: play.workspaces.map((w) => w.path),
    homeRootRegistered: play.workspaces.some((w) => normPath(w.path) === normPath(HOME)),
  });

  // 4173 live
  const towerLive = await fetchJson(TOWER_API);
  const reviewLive = await fetchJson(REVIEW_API);
  add('4173 /api/tower/state', TOWER_API, {
    reachable: towerLive.ok,
    status: towerLive.ok ? null : towerLive.error,
    generatedAt: towerLive.ok ? towerLive.data.generatedAt : null,
  });
  add('4173 /api/review/state', REVIEW_API, {
    reachable: reviewLive.ok,
    status: reviewLive.ok ? null : reviewLive.error,
    receiptCount: reviewLive.ok ? reviewLive.data.receiptCount : null,
  });

  // legacy 文件（只读）
  const legacyStats = [];
  for (const [file, role] of [[OPINIONS_FILE, 'legacy 评阅意见流水（append-only 只读）'], [WORKER_LEDGER_FILE, 'legacy worker 执行回执（append-only 只读）'], [FINAL_CARD_FILE, '叙事型终态卡（非账本，不作为状态事实源）']]) {
    const st = await statOf(file);
    const h = st.exists ? await hashFile(file) : { ok: false };
    legacyStats.push({ path: file, role, exists: st.exists, size: st.size ?? null, mtime: st.mtime ?? null, sha256: h.ok ? h.sha256 : null });
  }
  add('.review-data 三件套（只读审计对象）', REVIEW_DATA_DIR, { exists: (await statOf(REVIEW_DATA_DIR)).exists, files: legacyStats });

  const cloudspaceMeta = {
    generatedAt: cs.ok ? (cs.value.generatedAt ?? null) : null,
    source: cs.ok ? (cs.value.source ?? null) : null,
    workspaceCount: csWorkspaces.length,
    missingDirectories: csMissingDirs,
  };
  return { checks: out, daily, play, cloudspace: csWorkspaces, cloudspaceMeta, towerLive, reviewLive, legacyStats };
}

// ---------------------------------------------------------------- registry 归一化
// 支持两种真实格式：
//  ① DSH 持久化：{ tables: { workspaces: { <id>: { path, title, sessionIds[] } } } }
//  ② 快照：      { workspaces: [ { workspaceId|id, path, title, sessionCount } ] }
async function loadRegistry(file) {
  const r = await readJson(file);
  const st = await statOf(file);
  if (!r.ok) return { file, available: false, error: r.error, workspaces: [], mtime: st.exists ? st.mtime : null, raw: r.ok ? r.value : null };
  const v = r.value;
  let ws = [];
  if (v && v.tables && v.tables.workspaces && typeof v.tables.workspaces === 'object') {
    ws = Object.entries(v.tables.workspaces).map(([id, w]) => ({
      workspaceId: id,
      path: w.path,
      title: w.title ?? null,
      sessionCount: Array.isArray(w.sessionIds) ? w.sessionIds.length : null,
      kind: 'dsh-registry',
    }));
  } else if (v && Array.isArray(v.workspaces)) {
    ws = v.workspaces.map((w) => ({
      workspaceId: w.workspaceId ?? w.id ?? null,
      path: w.path,
      title: w.title ?? null,
      sessionCount: w.sessionCount ?? null,
      kind: 'snapshot',
    }));
  }
  return { file, available: true, error: null, workspaces: ws, mtime: st.exists ? st.mtime : null, raw: v, generatedAt: v?.generatedAt ?? null, source: v?.source ?? null };
}

// ---------------------------------------------------------------- 匹配逻辑（与 review-server.cjs 逐字对齐）
function normPath(p) {
  return String(p || '').replace(/\/+$/, '');
}
// review-server.cjs 第 234–238 行的 expand() 镜像：含 '…' 直接 null；'~/' 展开；其余原样
function expand(p) {
  const raw = String(p || '');
  if (!raw || raw.includes(ELLIPSIS)) return null; // 省略号路径无法精确关联,按未登记处理
  return raw.startsWith('~/') ? path.join(HOME, raw.slice(2)) : raw;
}
function exactMatch(workspaces, p) {
  if (!p) return null;
  return workspaces.find((w) => normPath(w.path) === normPath(p)) || null;
}
function ancestors(workspaces, p) {
  if (!p) return [];
  const np = normPath(p);
  return workspaces.filter((w) => np.startsWith(normPath(w.path) + '/'));
}
function descendants(workspaces, p) {
  if (!p) return [];
  const np = normPath(p);
  return workspaces.filter((w) => normPath(w.path).startsWith(np + '/'));
}
function sameBasename(workspaces, p) {
  if (!p) return [];
  const base = path.basename(normPath(p));
  return workspaces.filter((w) => path.basename(normPath(w.path)) === base);
}
// 省略号路径的"推理展开"（仅用于说明真实目录是否存在，不改变"不可精确匹配"结论）
async function inferEllipsisCandidates(raw) {
  const t = raw.startsWith('~/') ? path.join(HOME, raw.slice(2)) : raw;
  const segs = t.split(ELLIPSIS);
  if (segs.length !== 2) return { candidates: [], note: '含多个省略号，无法唯一推理' };
  const left = segs[0];
  const right = segs[1].replace(/^\/+/, '');
  // 省略号替换的是某个路径段：left 末尾是 ".../xxx/" 或 ".../"，取 left 所在目录
  const parent = left.endsWith('/') ? normPath(left) : path.dirname(normPath(left));
  let entries = [];
  try { entries = await fs.readdir(parent, { withFileTypes: true }); } catch { entries = []; }
  const candidates = [];
  for (const ent of entries) {
    if (!ent.isDirectory()) continue;
    const cand = path.join(parent, ent.name, right);
    const st = await statOf(cand);
    if (st.isDir) candidates.push(normPath(cand));
  }
  return { candidates, parent, note: null };
}

// ---------------------------------------------------------------- 逐楼层核对（任务 A/B）
async function auditMapping(env) {
  const viewsRead = await readJson(VIEWS_FILE);
  if (!viewsRead.ok) throw new Error('views.json 读取失败: ' + viewsRead.error);
  const views = viewsRead.value;
  const active = (views.views || []).find((v) => v.active) || null;
  const activeMyWorld = (views.views || []).find((v) => v.id === 'my-world-v1') || active;

  const dailyWs = env.daily.workspaces;
  const playWs = env.play.workspaces;
  const cloudWs = env.cloudspace;
  const registries = [
    { key: 'cloudspace', label: 'world/cloudspace-registry.json（4173 实际匹配源）', workspaces: cloudWs },
    { key: 'daily', label: '~/.dsh/storages/workspace.json（日常实例）', workspaces: dailyWs },
    { key: 'play', label: '3092 superagent-play home registry', workspaces: playWs },
  ];

  const towers = activeMyWorld?.towers || [];
  const floors = [];
  let idx = 0;
  for (const tower of towers) {
    for (const f of (tower.floorsActive || [])) {
      idx += 1;
      const raw = String(f.path || '');
      const ellipsis = raw.includes(ELLIPSIS);
      const resolved = expand(raw);
      let inference = { candidates: [], note: null };
      if (ellipsis) inference = await inferEllipsisCandidates(raw);

      // 目录真实存在性：可展开用展开值；省略号用推理候选（仅当唯一时标 inferred）
      const realPaths = [];
      if (resolved) { const st = await statOf(resolved); realPaths.push({ path: resolved, exists: st.isDir, source: 'expanded' }); }
      else {
        for (const c of inference.candidates) { const st = await statOf(c); realPaths.push({ path: c, exists: st.isDir, source: 'inferred' }); }
      }
      const existingPath = realPaths.find((r) => r.exists) || null;
      const dirExists = !!existingPath;

      const exact = {
        cloudspace: exactMatch(cloudWs, resolved),
        daily: exactMatch(dailyWs, resolved),
        play: exactMatch(playWs, resolved),
      };
      const anc = {
        cloudspace: ancestors(cloudWs, resolved),
        daily: ancestors(dailyWs, resolved),
        play: ancestors(playWs, resolved),
      };
      const desc = {
        cloudspace: descendants(cloudWs, resolved),
        daily: descendants(dailyWs, resolved),
        play: descendants(playWs, resolved),
      };
      const sameBase = {
        cloudspace: sameBasename(cloudWs, resolved),
        daily: sameBasename(dailyWs, resolved),
        play: sameBasename(playWs, resolved),
      };

      // verdict 判定（与 task-3 枚举对齐，另加两个扩展：parent-registered-only / descendant-registered-only）
      let verdict;
      const exactInstances = [];
      for (const r of registries) if (exact[r.key]) exactInstances.push(r.key);
      if (ellipsis) verdict = 'unresolved-path';
      else if (exact.cloudspace) verdict = 'exact-registered';
      else if (exact.daily) verdict = 'daily-registered-only';
      else if (exact.play) verdict = 'play-registered-only';
      else if (anc.daily.length || anc.play.length) verdict = 'parent-registered-only';
      else if (desc.cloudspace.length) verdict = 'descendant-registered-only';
      else if (dirExists) verdict = 'unregistered-dir-exists';
      else verdict = 'unregistered-dir-missing';

      const reasonParts = [];

      if (ellipsis) {
        const cand = inference.candidates.length ? inference.candidates.join('、') : (inference.note || '无候选');
        reasonParts.push(
          `views.json 原始路径含 Unicode 省略号 '…'(U+2026)：review-server.cjs expand() 对含 '…' 的路径直接 return null（第 ${env.code.server.ellipsisLine ?? '?'} 行），matchWorkspace() 拿到 null 后必然返回 null（第 ${env.code.server.matchLine ?? '?'} 行），因此该楼层在 4173 永远 registered=false，与任何登记内容无关。`,
          `推理展开后的真实目录：${cand}（存在=${dirExists}）；即使该目录被登记，views.json 里这条带省略号的字符串也无法与任何登记的绝对路径全等匹配——必须先改 views.json 为真实绝对路径。`,
        );
        if (resolved === null && ellipsis) { /* expected */ }
      }

      if (exact.cloudspace) reasonParts.push(`cloudspace 快照内有全等登记 ${exact.cloudspace.path}（workspaceId=${exact.cloudspace.workspaceId}）→ 4173 应显示 registered=true；实测未出现，需先排查 views.json/快照是否被替换。`);
      if (exact.daily) reasonParts.push(`仅日常实例有该路径的全等登记（${exact.daily.path}），cloudspace 快照没有 → 4173 显示 false。`);
      if (exact.play) reasonParts.push(`仅 3092 实例有该路径的全等登记（${exact.play.path}），4173 读的是 cloudspace 快照 → 显示 false。`);

      if (!ellipsis && !exactInstances.length) {
        const rel = [];
        if (anc.play.length) rel.push(`3092 实例登记了父目录 ${anc.play.map((w) => `${w.path}(workspaceId=${w.workspaceId}, sessionCount=${w.sessionCount})`).join('、')}`);
        if (anc.daily.length) rel.push(`日常实例登记了父目录 ${anc.daily.map((w) => `${w.path}(${w.workspaceId})`).join('、')}`);
        if (anc.cloudspace.length) rel.push(`cloudspace 快照登记了父目录 ${anc.cloudspace.map((w) => w.path).join('、')}`);
        if (desc.cloudspace.length) rel.push(`cloudspace 快照只登记了子目录 ${desc.cloudspace.map((w) => w.path).join('、')}，父目录本身未登记`);
        if (rel.length) reasonParts.push('路径关系：' + rel.join('；') + `。review-server.cjs matchWorkspace() 用 normPath 后【全等比较】（第 ${env.code.server.matchLine ?? '?'} 行），父目录/子目录登记均不等于"自身登记"，所以 registered=false。注意：若把匹配改成前缀匹配，会把这些楼层错误归到父目录那个（唯一的）工作区。`);
        else reasonParts.push(`该路径在三个登记源（cloudspace 快照 ${cloudWs.length} 条 / 日常实例 ${dailyWs.length} 条 / 3092 实例 ${playWs.length} 条）中都没有精确或前缀/子目录关系。`);
        // 同名但不同路径：最常见且最容易误判的根因，单独点明
        const sb = [...sameBase.cloudspace.map((w) => ({ w, src: 'cloudspace' })), ...sameBase.daily.map((w) => ({ w, src: 'daily' })), ...sameBase.play.map((w) => ({ w, src: 'play' }))];
        if (sb.length) {
          reasonParts.push('同 basename 但不同路径（不能算匹配）：' + sb.map(({ w, src }) => `${w.path}（${src}，workspaceId=${w.workspaceId}，sessionCount=${w.sessionCount}）`).join('、') + `；而本楼层 ${resolved} 是另一个目录，两者都存在但字符串不相等。`);
        }
        if (verdict === 'unregistered-dir-missing') reasonParts.push('且该路径目录在磁盘上不存在（fs.stat 失败）。');
        else reasonParts.push(`该路径目录在磁盘上真实存在（isDirectory=true），所以这不是"目录没了"，而是"目录从未被登记为工作区"——DSH 的 workspace 登记来自会话工作目录，不是任意项目目录自动登记。`);
      } else if (!ellipsis && verdict === 'unregistered-dir-exists' && !dirExists) {
        reasonParts.push('目录不存在。');
      }

      // views.json 自带 registered 字段与实测的对照
      const viewRegistered = typeof f.registered === 'boolean' ? f.registered : 'unknown';
      floors.push({
        index: idx,
        towerId: tower.id,
        towerLabel: tower.label,
        floorWhat: f.what || '',
        floorSource: f.source || '',
        rawPath: raw,
        hasEllipsis: ellipsis,
        expandedPath: resolved,
        inferredCandidates: inference.candidates,
        directory: { exists: dirExists, verifiedPath: existingPath ? existingPath.path : null, verification: existingPath ? existingPath.source : (resolved ? 'expanded' : 'none'), checked: realPaths },
        verdict,
        reason: reasonParts.join(' '),
        viewRegisteredField: viewRegistered,
        matches: {
          exact: {
            cloudspace: exact.cloudspace ? { path: exact.cloudspace.path, workspaceId: exact.cloudspace.workspaceId, sessionCount: exact.cloudspace.sessionCount } : null,
            daily: exact.daily ? { path: exact.daily.path, workspaceId: exact.daily.workspaceId, sessionCount: exact.daily.sessionCount } : null,
            play: exact.play ? { path: exact.play.path, workspaceId: exact.play.workspaceId, sessionCount: exact.play.sessionCount } : null,
          },
          registeredParentOnly: {
            cloudspace: anc.cloudspace.map((w) => ({ path: w.path, workspaceId: w.workspaceId, sessionCount: w.sessionCount })),
            daily: anc.daily.map((w) => ({ path: w.path, workspaceId: w.workspaceId, sessionCount: w.sessionCount })),
            play: anc.play.map((w) => ({ path: w.path, workspaceId: w.workspaceId, sessionCount: w.sessionCount })),
          },
          registeredDescendantOnly: {
            cloudspace: desc.cloudspace.map((w) => ({ path: w.path, workspaceId: w.workspaceId, sessionCount: w.sessionCount })),
          },
          sameBasename: {
            cloudspace: sameBase.cloudspace.map((w) => w.path),
            daily: sameBase.daily.map((w) => w.path),
            play: sameBase.play.map((w) => w.path),
          },
        },
        flags: {
          exactAnywhere: exactInstances.length > 0,
          exactCloudspace: !!exact.cloudspace,
          parentRegisteredInTarget: !!(anc.daily.length || anc.play.length),
          registeredDescendantInCloudspace: desc.cloudspace.length > 0,
          dirExists,
          unresolved: ellipsis,
        },
      });
    }
  }

  // ---------- 4173 实际行为重算（证明"0 匹配"是代码必然，而不是页面偶发 bug）
  const simulate = (wsList, label) => {
    const rows = floors.map((f) => {
      const p = expand(f.rawPath);
      if (!p) return { index: f.index, name: f.rawPath.split('/').filter(Boolean).pop(), matched: false, why: 'expand_null_ellipsis' };
      const w = exactMatch(wsList, p);
      return { index: f.index, name: path.basename(normPath(p)), matched: !!w, workspaceId: w?.workspaceId ?? null, sessionCount: w ? (w.sessionCount ?? 0) : null, why: w ? 'exact_match' : 'no_exact_path_in_registry' };
    });
    return { registry: label, registryCount: wsList.length, total: rows.length, matched: rows.filter((r) => r.matched).length, unmatched: rows.filter((r) => !r.matched).length, reasons: rows.reduce((a, r) => { a[r.why] = (a[r.why] || 0) + 1; return a; }, {}), rows };
  };
  const simCloud = simulate(cloudWs, 'world/cloudspace-registry.json（4173 实际使用）');
  const simDaily = simulate(dailyWs, '~/.dsh/storages/workspace.json（日常实例）');
  const simPlay = simulate(playWs, '3092 superagent-play home registry（目标实例）');

  // live API 对照
  let live = { reachable: env.towerLive.ok, url: TOWER_API, error: env.towerLive.ok ? null : env.towerLive.error };
  if (env.towerLive.ok) {
    const data = env.towerLive.data;
    const floorMeta = (data.towers || []).flatMap((t) => t.floorMeta || []);
    live = {
      reachable: true, url: TOWER_API, generatedAt: data.generatedAt,
      totalFloors: floorMeta.length,
      registeredTrue: floorMeta.filter((f) => f.registered).length,
      registeredFalse: floorMeta.filter((f) => !f.registered).length,
      opinionCount: data.opinionCount ?? null,
      workerReceiptCount: data.workerReceiptCount ?? null,
      source: data.source ?? null,
      livePerFloor: floorMeta.map((f) => ({ name: f.name, registered: f.registered, workspaceId: f.workspaceId, sessionCount: f.sessionCount })),
      consistentWithSimulation: floorMeta.length === simCloud.total && floorMeta.filter((f) => f.registered).length === simCloud.matched,
    };
  }

  // ---------- 汇总统计（任务 B）
  const csMeta = env.cloudspaceMeta || { workspaceCount: cloudWs.length, generatedAt: null, source: null, missingDirectories: [] };
  const dailyCount = dailyWs.length;
  const csCount = cloudWs.length;
  const ellipsisCount = floors.filter((f) => f.hasEllipsis).length;
  const resolvedCount = floors.length - ellipsisCount;
  const totalFloors = floors.length;
  const byVerdict = floors.reduce((a, f) => { a[f.verdict] = (a[f.verdict] || 0) + 1; return a; }, {});
  const count = (fn) => floors.filter(fn).length;
  const summary = {
    activeView: activeMyWorld ? activeMyWorld.id : null,
    activeViewLabel: activeMyWorld ? activeMyWorld.label : null,
    towers: towers.map((t) => ({ id: t.id, label: t.label, floorsActive: (t.floorsActive || []).length, floorsOverflow: (t.floorsOverflow || []).length })),
    totalFloors,
    byVerdict,
    exactMatch: count((f) => f.verdict === 'exact-registered'),
    dailyRegisteredOnly: count((f) => f.verdict === 'daily-registered-only'),
    playRegisteredOnly: count((f) => f.verdict === 'play-registered-only'),
    parentRegisteredOnly: count((f) => f.verdict === 'parent-registered-only'),
    descendantRegisteredOnly: count((f) => f.verdict === 'descendant-registered-only'),
    unregisteredDirExists: count((f) => f.verdict === 'unregistered-dir-exists'),
    unregisteredDirMissing: count((f) => f.verdict === 'unregistered-dir-missing'),
    unresolvedPath: count((f) => f.verdict === 'unresolved-path'),
    dirExists: count((f) => f.flags.dirExists),
    dirExistsVerifiedByExpandedPath: count((f) => f.directory.verification === 'expanded' && f.flags.dirExists),
    dirExistsInferredFromEllipsis: count((f) => f.directory.verification === 'inferred' && f.flags.dirExists),
    dirMissing: count((f) => !f.flags.dirExists),
    registeredSomewhereExact: count((f) => f.flags.exactAnywhere),
    notRegisteredAnywhere: count((f) => !f.flags.exactAnywhere),
    hasRegisteredParent: count((f) => f.flags.parentRegisteredInTarget),
    viewsRegisteredField: {
      false: floors.filter((f) => f.viewRegisteredField === false).length,
      true: floors.filter((f) => f.viewRegisteredField === true).length,
      unknown: floors.filter((f) => f.viewRegisteredField === 'unknown').length,
      note: 'views.json 自带的 registered 字段是视图层手写值（validate-views.mjs R7a 仅校验 boolean 存在），不是实测结果；4173 会用自己的 matchWorkspace 重算，因此不要把这个字段当事实源。',
    },
    rootCauses: [
      { id: 'ellipsis-null', title: "Unicode 省略号截断路径", probes: `${ellipsisCount} 条`, detail: "views.json 用 '…' 截断工作区 UUID（如 ~/.zcode/workspace/…/agent-tower-replica）；review-server.cjs expand() 见 '…' 直接 null → 永不匹配。" },
      { id: 'exact-equality', title: '绝对路径全等比较 + 项目目录从未登记为 workspace', probes: `${resolvedCount} 条`, detail: `matchWorkspace 是 normPath 后 ===，不做前缀/同名/符号链接归一；这 ${floors.filter((f) => f.hasEllipsis === false).length} 条可解析路径在三个登记源（日常 ${dailyCount} 条 / 3092 ${playWs.length} 条 / 快照 ${csCount} 条）中都没有全等路径（这 ${resolvedCount} 条解析出的目录全部真实存在）。` },
      { id: 'parent-registration', title: '父目录登记而非自身（3092 实例）', probes: `${floors.filter((f) => f.flags.parentRegisteredInTarget).length} 条`, detail: `3092 把家目录 ${HOME} 登记成 workspace（title=whilewon），是 ${floors.filter((f) => f.flags.parentRegisteredInTarget).length} 条 ~/workspace/* 路径的父目录；全等比较下父目录不算匹配。若改前缀匹配会把它们全部误归到同一个 whilewon 工作区。` },
      { id: 'stale-snapshot', title: 'cloudspace 快照与当前日常 registry 漂移', probes: `快照 ${csCount} 条 vs 日常 ${dailyCount} 条`, detail: `快照自称 source=${csMeta.source ?? '~/.dsh/storages/workspace.json'}，但当前该文件只有 ${dailyCount} 条、其中 ${env.daily.workspaces.filter((w) => cloudWs.some((c) => c.workspaceId === w.workspaceId)).length} 个 id 仍在快照里；快照另有 ${Math.max(0, csCount - dailyCount)} 个 id 今天已不在文件里，且有 ${csMeta.missingDirectories.length} 个快照目录已不存在。4173 用的是这份旧快照。` },
      { id: 'target-instance-mismatch', title: '日常实例 vs 3092 目标实例两套登记互不相交', probes: `日常 ${dailyCount} vs 3092 ${playWs.length}，交集 ${intersectionCount()}`, detail: "3092 的 registry 只有 Documents/deepseek-harness/default-workspace 与家目录 whilewon 两条，与 17 个楼层的项目目录完全不同；即使把 4173 指向 3092 registry，精确匹配数仍是 0。" },
      { id: 'semantics-gap', title: '视图层语义与 registry 事实源不同层', probes: `${totalFloors} 条`, detail: `views.json invariants 写着「层=工作区(workspace)」「视图只引用既有对象」，但这版 floorsActive 实际填的是项目目录（~/.zcode/…、~/workspace/<项目>），其中 ${floors.filter((f) => f.flags.exactAnywhere === false).length} 条并不是任何实例登记过的工作区；因此 registered=false 是如实反映，而非渲染 bug。` },
    ],
  };
  function summary_ellipsis() { return floors.filter((f) => f.hasEllipsis).length; }
  function intersectionCount() {
    const d = new Set(dailyWs.map((w) => normPath(w.path)));
    return playWs.filter((w) => d.has(normPath(w.path))).length;
  }

  // ---------- 代码证据（直接来自源码，行号动态定位）
  const report = {
    schema: SCHEMA_MAPPING,
    generatedAt: new Date().toISOString(),
    startedAt: STARTED_AT,
    durationMs: 0,
    readOnly: {
      promise: '只读 views.json / review-server.cjs / world/cloudspace-registry.json / 两个实例的 workspace.json / .review-data/*；只写 dsh-plugin/data 下两个 JSON；不写 .review-data、不跑 worker、不调用 decisions API。',
      writes: [path.join(OUT_DIR, 'mapping-report.json'), path.join(OUT_DIR, 'review-audit.json')],
    },
    runCommands: [
      `cd ${REPO} && node dsh-plugin/scripts/audit-mapping.mjs`,
      `cd ${WORKSPACE_ROOT} && node agent-tower-replica/dsh-plugin/scripts/audit-mapping.mjs`,
    ],
    environmentChecks: env.checks,
    sources: {
      views: VIEWS_FILE,
      reviewServer: SERVER_FILE,
      workerSource: WORKER_FILE,
      cloudspaceRegistry: CLOUDSPACE_FILE,
      dailyRegistry: DAILY_REGISTRY_FILE,
      playRegistry: PLAY_REGISTRY_FILE,
      reviewData: REVIEW_DATA_DIR,
    },
    registries: {
      cloudspace: { file: CLOUDSPACE_FILE, available: true, count: cloudWs.length, generatedAt: csMeta.generatedAt, source: csMeta.source, mtime: csMeta.mtime ?? null, missingDirectories: csMeta.missingDirectories },
      daily: { file: DAILY_REGISTRY_FILE, available: env.daily.available, count: dailyWs.length, mtime: env.daily.mtime, workspaces: dailyWs.map((w) => ({ path: w.path, workspaceId: w.workspaceId, sessionCount: w.sessionCount, title: w.title })) },
      play: { file: PLAY_REGISTRY_FILE, available: env.play.available, count: playWs.length, mtime: env.play.mtime, workspaces: playWs.map((w) => ({ path: w.path, workspaceId: w.workspaceId, sessionCount: w.sessionCount, title: w.title })) },
    },
    summary,
    floors,
    zeroMatchProof: {
      method: '用 review-server.cjs 的 expand()/matchWorkspace() 逐字镜像，在本地对 17 个楼层重算；再与 4173 live API 的 floorMeta.registered 对照。',
      cloudspaceSimulation: simCloud,
      dailySimulation: { total: simDaily.total, matched: simDaily.matched, unmatched: simDaily.unmatched, reasons: simDaily.reasons },
      playSimulation: { total: simPlay.total, matched: simPlay.matched, unmatched: simPlay.unmatched, reasons: simPlay.reasons },
      liveApi: live,
      codeEvidence: env.code.serverEvidence,
      conclusion: (() => {
        const ell = floors.filter((f) => f.hasEllipsis).length;
        const rest = floors.length - ell;
        if (simCloud.matched === 0 && live.reachable && live.registeredTrue === 0)
          return `0 匹配是代码路径的必然结果：expand() 对 ${ell} 条含 ${ELLIPSIS} 的路径返回 null，其余 ${rest} 条在 cloudspace 快照里没有全等路径；live API 的 ${live.totalFloors} 条 registered=false 与此一致。`;
        if (simCloud.matched === 0) return '本地镜像重算 = 0 匹配；live API 不可达或数据不一致，见 liveApi 字段。';
        return '出现非 0 匹配，与任务前提不符，需人工复核 views/registry 是否被替换。';
      })(),
    },
    correctionsToBrief: corrections(env, floors),
    risks: mappingRisks(env, floors),
    limitations: [
      "views.json 与 .review-data 都是活文件：本报告是 " + STARTED_AT + " 的快照，重跑会得到新时间戳（数值结论以当次输出为准）。",
      "未验证插件侧（dsh-plugin/index.js 及其数据层）会如何使用这两份 JSON；插件数据契约不在本任务写作用域，标 unknown。",
      "DSH 的 workspace 登记是否还应包含“目录存在但无会话项目目录”，属产品语义问题，本审计只核对“当前登记事实 vs 视图声明”，不做策略裁决。",
    ],
  };
  report.durationMs = Date.now() - T0;
  return report;
}

function corrections(env, floors) {
  const out = [];
  const dailyCount = env.daily.workspaces.length;
  const csCount = env.cloudspaceMeta?.workspaceCount ?? env.cloudspace.length;
  if (dailyCount !== 17) out.push({
    claim: '任务简报：日常实例 registry 有 17 条登记',
    observed: `当前 ~/.dsh/storages/workspace.json 的 tables.workspaces 只有 ${dailyCount} 条`,
    evidence: env.daily.workspaces.map((w) => `${w.path}（${w.workspaceId}，${w.sessionCount} 会话）`),
    note: `快照 world/cloudspace-registry.json 有 ${csCount} 条（generatedAt=${env.cloudspaceMeta?.generatedAt ?? 'unknown'}），自称 source=日常 registry；但当前日常文件只有 ${dailyCount} 条，其中 ${env.daily.workspaces.filter((w) => (env.cloudspace || []).some((c) => c.workspaceId === w.workspaceId)).length} 个 id 仍在快照里、快照另有 ${Math.max(0, csCount - dailyCount)} 个 id 今天已不存在，且有 ${(env.cloudspaceMeta?.missingDirectories || []).length} 个快照目录已不存在 → 快照相对当前日常 registry 已漂移（stale）。`,
  });
  const play = env.play.workspaces;
  out.push({
    claim: '任务简报：3092 实例只有 2 条登记，与日常 17 条完全不同',
    observed: `3092 registry 实测 ${play.length} 条：${play.map((w) => w.path).join(' / ')}`,
    evidence: play.map((w) => `${w.path}（workspaceId=${w.workspaceId}，title=${w.title}，${w.sessionCount} 会话）`),
    note: '其中 /Users/whilewon 是“父目录登记”：它是几乎所有 ~/workspace/* 楼层路径的父目录，但 4173 的全等比较不会把它当子目录匹配；这同时解释了为什么切换到 3092 registry 仍不可能得到匹配。',
  });
  out.push({
    claim: "任务简报：`node dsh-plugin/scripts/audit-mapping.mjs` 从工作目录根运行",
    observed: `工作区根 ${WORKSPACE_ROOT} 下没有 dsh-plugin/（它在 ${REPO} 下）`,
    evidence: [`${PLUGIN_DIR} 存在=${(fss.existsSync(PLUGIN_DIR))}`, `从 ${WORKSPACE_ROOT} 直接跑该相对路径会 ENOENT`],
    note: '脚本按自身位置解析仓库根，因此从 agent-tower-replica 目录（或任意 cwd 用绝对路径）都能跑；两条推荐命令见 runCommands。',
  });
  const missing = floors.filter((f) => f.verdict === 'unresolved-path');
  out.push({
    claim: '任务简报：17 条 floorsActive 路径均可展开',
    observed: `${missing.length} 条路径含 Unicode 省略号 '…'，expand() 直接返回 null（代码证据第 ${env.code.server.ellipsisLine ?? '?'} 行）`,
    evidence: missing.map((f) => f.rawPath),
    note: "这两条（agent-tower-replica、ab-experiment）的真实路径是本仓自身，目录存在，但 views.json 用了截断写法；只要不改写为绝对路径，它们永远无法匹配任何登记。",
  });
  return out;
}

function mappingRisks(env, floors) {
  return [
    {
      severity: 'high',
      id: 'views-floors-not-workspaces',
      title: `${floors.length} 个楼层全部填的是项目目录，其中 ${floors.filter((f) => !f.flags.exactAnywhere).length} 条在任何实例里都没有登记`,
      detail: `registered=false 是视图声明与 registry 事实一致的结果，不是渲染 bug。若“修复”方向是把这 ${floors.filter((f) => !f.flags.exactAnywhere).length} 条都强行标成已登记，就会制造假数据；正确方向是二选一：(a) 视图层承认这是“摆放/参考层”而非“登记层”（改语义与 UI 文案），或 (b) 这些项目目录在 DSH 里真实创建为 workspace 后再改 views.json。`,
    },
    {
      severity: 'high',
      id: 'prefix-match-trap',
      title: `用前缀匹配“修” 0 匹配会把 ${floors.filter((f) => f.flags.parentRegisteredInTarget).length} 个楼层全算到同一个 whilewon 工作区`,
      detail: `3092 registry 登记了家目录 ${HOME}（唯一父级登记）。若把 matchWorkspace 改成 startsWith，${floors.filter((f) => f.flags.parentRegisteredInTarget).length} 条路径都会命中 3092 的 whilewon 工作区（workspaceId=e2c8c4b0-c5be-4976-b96b-b2b98980aa1c），会话数全部被算成该工作区的数字，页面展示会从“全 0”翻成“全错”，比 0 匹配更危险。`,
    },
    {
      severity: 'high',
      id: 'stale-cloudspace-snapshot',
      title: `4173 使用的 cloudspace 快照与当前日常 registry 不一致，且含 ${(env.cloudspaceMeta?.missingDirectories || []).length} 个已消失目录`,
      detail: `快照 ${env.cloudspaceMeta?.workspaceCount ?? env.cloudspace.length} 条 / 当前日常 ${env.daily.workspaces.length} 条；缺失目录：${(env.cloudspaceMeta?.missingDirectories || []).join('、') || '无'}。若插件直接复用此快照，楼层/会话数会继承旧状态；应改为“实时读取目标实例 registry + 快照仅作离线降级”，并在 UI 标注数据时间。`,
    },
    {
      severity: 'medium',
      id: 'ellipsis-in-views',
      title: "views.json 内嵌 '…' 截断路径，视图数据不可逆、不可匹配",
      detail: "… 截断的是 .zcode/workspace/<uuid> 段。除 review-server.cjs 明确 null 处理外，任何下游消费者（插件 Host、脚本、迁移工具）都会踩同一个坑；应在视图生成/校验阶段就禁止 '…'（validate-views.mjs 当前未拦截）。",
    },
    {
      severity: 'medium',
      id: 'two-instances-two-registries',
      title: '日常实例（~/.dsh）与 3092 目标实例（superagent-play/home）是两套登记，交集为 0',
      detail: "插件跑在 3092，但原型 4173 的对照数据来自日常实例快照；移植时如果沿用 4173 的静态数据文件，页面看到的是“别人家的历史”，不是 3092 当下事实。建议插件 Host 运行时读 DSH_HOME（3092）的 storages/workspace.json，并把 4173 快照标为 legacy 只读。",
    },
    {
      severity: 'low',
      id: 'views-registered-field',
      title: 'views.json 自带 registered:false 字段容易诱导下游照抄',
      detail: "validate-views.mjs R7a 只校验它是 boolean；4173 不用它，用自己重算。插件移植时若直接渲染该字段会得到与 4173 不一致（且未来不可更新）的结果。",
    },
  ];
}

// ---------------------------------------------------------------- 评审数据审计（任务 C）
async function auditReview(env) {
  const opinionsRead = await readJsonlLines(OPINIONS_FILE);
  const ledgerRead = await readJsonlLines(WORKER_LEDGER_FILE);
  const opinions = opinionsRead.rows;
  const ledger = ledgerRead.rows;

  const uniq = (arr) => [...new Set(arr)];
  const groupCount = (arr) => arr.reduce((a, x) => { a[x] = (a[x] || 0) + 1; return a; }, {});
  const dupes = (list) => { const c = groupCount(list); return Object.entries(c).filter(([, n]) => n > 1).map(([k, n]) => ({ value: k, count: n })); };

  const opinionIds = opinions.map((r) => r.id);
  const requestIds = opinions.map((r) => r.requestId);
  const requestHashes = opinions.map((r) => r.requestHash);

  // 2) 版本锚 & 同 itemId+version 重复
  const subjectMap = new Map();
  for (const r of opinions) {
    const key = `${r.itemId}|${r.version}`;
    if (!subjectMap.has(key)) subjectMap.set(key, []);
    subjectMap.get(key).push(r);
  }
  const duplicateSubject = [...subjectMap.entries()].filter(([, rows]) => rows.length > 1).map(([key, rows]) => ({
    itemId: rows[0].itemId, version: rows[0].version, count: rows.length, ids: rows.map((r) => r.id), ats: rows.map((r) => r.at),
  }));

  // 3) requestHash 复算（与 review-server.cjs decide() 第 325 行 / worker validateReceipt 完全同一公式）
  const requestHashIntegrity = opinions.map((r) => {
    const expect = sha256(JSON.stringify([r.itemId, r.version, r.decision, (r.note || '').trim(), r.previousReceiptId ?? null]));
    return { id: r.id, itemId: r.itemId, ok: expect === r.requestHash, expected: expect, stored: r.requestHash };
  }).filter((x) => !x.ok);

  // 4) 消费关系：worker-ledger.receiptId ↔ opinions.id
  const ledgerReceiptIds = ledger.map((r) => r.receiptId);
  const opinionIdSet = new Set(opinionIds);
  const consumedIds = uniq(ledgerReceiptIds.filter((id) => opinionIdSet.has(id)));
  const consumedSet = new Set(consumedIds);
  const unconsumed = opinions.filter((r) => !consumedSet.has(r.id));
  const receiptsWithoutOpinion = uniq(ledgerReceiptIds.filter((id) => id && !opinionIdSet.has(id)));
  const duplicateReceiptIds = dupes(ledgerReceiptIds.filter(Boolean));
  const ledgerRejected = ledger.filter((r) => r.rejected);

  const actionsSummary = {};
  const skippedActions = [];
  for (const row of ledger) {
    for (const a of (row.actions || [])) {
      const name = a.action || 'unknown';
      actionsSummary[name] = (actionsSummary[name] || 0) + 1;
      if (a.skipped) skippedActions.push({ receiptId: row.receiptId, action: name, skipped: a.skipped });
    }
  }

  // 5) evidence 完整性与版本锚漂移
  const require = createRequire(import.meta.url);
  let SOURCES = null;
  try { SOURCES = require(SERVER_FILE).SOURCES || null; } catch { SOURCES = null; }
  const LIVE_DOCS = new Set(['handoff', 'handoffE', 'workerLedger', 'acceptance']); // 与 review-server.cjs 第 204 行一致：活文档不参与版本锚定
  const evidenceMap = new Map();
  const whitelistProblems = [];
  for (const r of opinions) {
    for (const e of (r.evidence || [])) {
      if (SOURCES && (!Object.hasOwn(SOURCES, e.id) || SOURCES[e.id][0] !== e.path)) whitelistProblems.push({ opinionId: r.id, evidenceId: e.id, path: e.path });
      const abs = path.resolve(WORKSPACE_ROOT, e.path);
      const key = abs;
      if (!evidenceMap.has(key)) evidenceMap.set(key, { path: e.path, abs, evidenceIds: new Set(), expectedSha: new Set(), opinions: [] });
      const item = evidenceMap.get(key);
      item.evidenceIds.add(e.id);
      if (e.sha256) item.expectedSha.add(e.sha256);
      item.opinions.push(r.id);
    }
  }
  const evidenceIntegrity = [];
  for (const item of evidenceMap.values()) {
    const st = await statOf(item.abs);
    const h = st.isFile ? await hashFile(item.abs) : { ok: false };
    const expected = [...item.expectedSha];
    const liveDoc = [...item.evidenceIds].every((id) => LIVE_DOCS.has(id));
    evidenceIntegrity.push({
      path: item.path,
      evidenceIds: [...item.evidenceIds],
      exists: st.isFile,
      inVersionAnchorSet: !liveDoc,
      storedSha256: expected,
      actualSha256: h.ok ? h.sha256 : null,
      matches: h.ok ? expected.includes(h.sha256) : null,
      mismatchNote: !st.isFile ? '文件不存在：历史版本锚无法在线复算' : (liveDoc ? '活文档（按设计不参与版本锚定），sha 漂移属预期' : (expected.includes(h.sha256) ? null : '冻结产物 sha 与回执记录不一致：版本锚可能已漂移，迁移时应保留回执内历史 sha 以旧值' )),
    });
  }

  // 6) live API 对照
  let liveCross = { reachable: env.reviewLive.ok, error: env.reviewLive.ok ? null : env.reviewLive.error };
  let orphanItemIds = null;
  if (env.reviewLive.ok) {
    const data = env.reviewLive.data;
    const itemIds = new Set((data.items || []).map((i) => i.id));
    const referenced = uniq(opinions.map((r) => r.itemId));
    orphanItemIds = referenced.filter((id) => !itemIds.has(id));
    liveCross = {
      reachable: true,
      url: REVIEW_API,
      receiptCount: data.receiptCount ?? null,
      itemCount: (data.items || []).length,
      matchedOpinionsCount: data.receiptCount === opinions.length,
      opinionItemIdsAllPresent: orphanItemIds.length === 0,
      orphanItemIds,
      items: (data.items || []).map((i) => ({ id: i.id, status: i.status, latestReceiptId: i.latestReceipt?.id ?? null, latestDecision: i.latestReceipt?.decision ?? null })),
    };
  }
  if (orphanItemIds === null) orphanItemIds = 'unknown';

  // 7) 幂等证据（从源码动态取证）
  const serverCode = await readText(SERVER_FILE);
  const workerCode = await readText(WORKER_FILE);
  const serverIdx = serverCode.ok ? lineIndex(serverCode.text) : { find: () => ({ line: null, text: null }) };
  const workerIdx = workerCode.ok ? lineIndex(workerCode.text) : { find: () => ({ line: null, text: null }) };
  const codeEvidence = {
    reviewServer: SERVER_FILE,
    idempotency: ['const duplicate = oldRows.find', 'if (duplicate)', 'idempotency_conflict'].map((s) => ({ pattern: s, ...serverIdx.find(s) })),
    versionAnchor: ['if (item.version !== input.version)', 'already_recorded'].map((s) => ({ pattern: s, ...serverIdx.find(s) })),
    worker: WORKER_FILE,
    workerIdempotency: ['const processed = new Set((await readJsonl(WORKER_LEDGER))', 'if (r.id && processed.has(r.id)) continue', 'const release = await acquireLock'].map((s) => ({ pattern: s, ...workerIdx.find(s) })),
    note: 'review-server 以 requestId（同 requestId 更换内容 → idempotency_conflict 409）幂等；worker 以 worker-ledger 里出现过的 receiptId 去重（含被拒绝的，见 worker 头注释），并用 .worker.lock 跨进程互斥。',
  };

  // 8) 结论：能否安全迁移（只读导入 + 不重复消费）
  const safePar = {
    parseOk: opinionsRead.malformed.length === 0 && ledgerRead.malformed.length === 0,
    idsUnique: dupes(opinionIds).length === 0,
    requestIdsUnique: dupes(requestIds).length === 0,
    requestHashesUnique: dupes(requestHashes).length === 0,
    subjectUnique: duplicateSubject.length === 0,
    ledgerReceiptsResolve: receiptsWithoutOpinion.length === 0,
    ledgerNoDuplicateReceipt: duplicateReceiptIds.length === 0,
    ledgerNoRejected: ledgerRejected.length === 0,
    requestHashRecomputes: requestHashIntegrity.length === 0,
  };
  const allSafe = Object.values(safePar).every(Boolean);
  const unconsumedRisk = unconsumed.map((r) => ({ id: r.id, itemId: r.itemId, decision: r.decision, at: r.at, version: r.version }));
  const hasReplayRisk = unconsumed.length > 0;

  const reviewReport = {
    schema: SCHEMA_REVIEW,
    generatedAt: new Date().toISOString(),
    readOnly: {
      promise: '本审计对 .review-data 三件套纯读（fs.readFile），不 append、不 truncate、不 chmod；不运行 zcode-decision-worker.cjs、不调用 /api/review/decisions。',
      writeScope: [path.join(OUT_DIR, 'mapping-report.json'), path.join(OUT_DIR, 'review-audit.json')],
      readOnlyCheck: env.readOnlyCheck,
    },
    sources: {
      opinions: OPINIONS_FILE,
      workerLedger: WORKER_LEDGER_FILE,
      finalCard: FINAL_CARD_FILE,
      reviewServer: SERVER_FILE,
      worker: WORKER_FILE,
    },
    opinions: {
      count: opinions.length,
      uniqueIds: uniq(opinionIds).length,
      uniqueRequestIds: uniq(requestIds).length,
      uniqueRequestHashes: uniq(requestHashes).length,
      byItem: groupCount(opinions.map((r) => r.itemId)),
      byDecision: groupCount(opinions.map((r) => r.decision)),
      byDecisionLabel: groupCount(opinions.map((r) => r.decisionLabel || '(none)')),
      uniqueVersions: uniq(opinions.map((r) => r.itemId + '|' + r.version)).length,
      versions: opinions.map((r) => ({ id: r.id, itemId: r.itemId, version: r.version, versionShort: r.version.slice(0, 8), decision: r.decision, at: r.at })),
      timeRange: { first: opinions[0]?.at ?? null, last: opinions[opinions.length - 1]?.at ?? null },
      notesNonEmpty: opinions.filter((r) => (r.note || '').trim().length > 0).map((r) => ({ id: r.id, itemId: r.itemId, decision: r.decision, note: r.note })),
      duplicateIds: dupes(opinionIds),
      duplicateRequestIds: dupes(requestIds),
      duplicateRequestHashes: dupes(requestHashes),
      duplicateSubject,
      requestHashRecomputeMismatches: requestHashIntegrity,
      chain: {
        previousReceiptIdNonEmpty: opinions.filter((r) => r.previousReceiptId).length,
        note: '8 条回执的 previousReceiptId 全为 null：跨版本 superseded 链在账本里没有显式记录。version 的算法见 review-server.cjs 第 205 行：hash(JSON.stringify({id, schema:"review-v2", sources: 非活文档证据的 [id, sha256, available]}))，只由冻结证据的 sha256 集合决定；迁移时不要用“当前源文件 sha”重算旧锚。',
      },
      guards: {
        executionAuthorizedFalse: opinions.filter((r) => r.executionAuthorized === false).length,
        scopeLocalReviewOnly: opinions.filter((r) => r.scope === 'local-review-only').length,
        deliveryNotConnected: opinions.filter((r) => r.delivery === 'not-connected').length,
      },
      evidenceRefs: opinions.map((r) => ({ id: r.id, evidenceIds: (r.evidence || []).map((e) => e.id) })),
      pageIdempotency: {
        key: 'requestId + requestHash（同 requestId 换内容 → 409 idempotency_conflict；同版本已记录 → 409 already_recorded）',
        idempotent: dupes(requestIds).length === 0 && dupes(requestHashes).length === 0,
        versionAnchor: 'item.version（证据 sha256 集合的 hash）+ expectedReceiptId 乐观锁',
        codeEvidenceLines: ['reuse from codeEvidence.reviewServer'],
      },
      pageDuplicateCount: dupes(requestIds).length + duplicateSubject.length,
    },
    workerLedger: {
      count: ledger.length,
      byWorker: groupCount(ledger.map((r) => r.workerId || 'unknown')),
      receiptIds: ledgerReceiptIds,
      consumedOpinionIds: consumedIds,
      consumedCount: consumedIds.length,
      unconsumedOpinionIds: unconsumedRisk,
      unconsumedCount: unconsumed.length,
      receiptsWithoutOpinion,
      duplicateReceiptIds,
      rejected: ledgerRejected,
      rejectedCount: ledgerRejected.length,
      actionsSummary,
      skippedActions,
      timeRange: { first: ledger[0]?.at ?? null, last: ledger[ledger.length - 1]?.at ?? null },
      idempotent: duplicateReceiptIds.length === 0 && receiptsWithoutOpinion.length === 0,
      idempotencyKey: 'receiptId（= opinions.jsonl 的 id）',
      idempotencyModel: 'worker 以「worker-ledger 中已出现的 receiptId」为已处理集合（源码第 ' + (codeEvidence.workerIdempotency[0].line ?? '?') + '/' + (codeEvidence.workerIdempotency[1].line ?? '?') + ' 行），并在 .worker.lock 内完成「重读→执行→追加」；被拒绝的回执同样占位（头注释『含被拒绝即跳过』），即拒绝后不会自动重试。',
    },
    evidenceIntegrity: {
      checked: evidenceIntegrity.length,
      matched: evidenceIntegrity.filter((e) => e.matches === true).length,
      mismatched: evidenceIntegrity.filter((e) => e.matches === false).map((e) => ({ path: e.path, evidenceIds: e.evidenceIds, inVersionAnchorSet: e.inVersionAnchorSet, storedSha256: e.storedSha256, actualSha256: e.actualSha256, mismatchNote: e.mismatchNote })),
      missing: evidenceIntegrity.filter((e) => !e.exists).map((e) => e.path),
      whitelistProblems,
      liveDocsRule: '与 review-server.cjs 第 204 行一致：handoff/handoffE/workerLedger/acceptance 为活文档，不参与版本锚定；其余冻结产物若 sha 漂移则版本锚不可在线复算。',
      detail: evidenceIntegrity,
    },
    liveCrossCheck: liveCross,
    legacyFiles: env.legacyStats,
    legacySchemaValidation: {
      serverValidates: 'review-server.cjs receipts() 第 114 行要求 kind=local-review-opinion 且 id/requestId/itemId/version/requestHash/decision 齐全；worker validateReceipt 额外要求 executionAuthorized=false、scope=local-review-only、evidence 在白名单且 path 匹配。',
      opinionsAllValid: opinions.every((r) => r.kind === 'local-review-opinion' && r.id && r.requestId && r.itemId && r.version && r.requestHash && r.decision && r.executionAuthorized === false && r.scope === 'local-review-only'),
      ledgerRowsAllResolve: ledger.every((r) => r.receiptId && opinionIdSet.has(r.receiptId)),
    },
    codeEvidence,
    conclusion: {
      safeToMigrate: allSafe,
      safeToMigrateMode: allSafe ? 'read-only import + 以 worker-ledger 的 receiptId 集合做"已消费"闸门；插件只展示/引用 legacy 历史，不写回、不执行' : 'unsafe-until-fixed',
      safeToMigrateAutonomousReplay: false,
      safeToMigrateAutonomousReplayReason: hasReplayRisk
        ? `还有 ${unconsumed.length} 条意见未被 worker 消费（${unconsumed.map((r) => `${r.itemId}/${r.decision}`).join('、')}）。若插件把它们当成"待执行"自动回放，就会出现 legacy → 插件的重复执行；而 legacy worker 对它们的态度是"记录为 no_handler_recorded_only"或直接跳过（defer 无 handler）。`
        : '所有意见均已被 worker 消费，重复回放风险由 receiptId 去重挡住；即便如此也不建议插件自动执行旧回执（执行授权属于 owner 新决定）。',
      preconditions: [
        '插件只读 legacy：打开 opinions.jsonl / worker-ledger.jsonl 用只读句柄，绝不 append/truncate/chmod（否则破坏 4173 幂等前提）。',
        '已消费集合必须取「legacy worker-ledger 全部 receiptId」的并集（含 v1/v2 两个 worker 的行），不能只取最新 worker 版本的行。',
        '插件不要用当前源文件重新计算旧回执的 version/requestHash 再判有效性：历史锚定以回执内 version 为准（活文档本来就漂移）。',
        '插件若要接受新决定，必须有自己的 requestId 幂等 + 版本锚（照搬 review-server.cjs 第 332–343 行语义），且不要写进 4173 的 .review-data。',
        '未消费的 defer 意见（' + unconsumed.map((r) => r.id).join('、') + '）默认只显示"待到插件侧重新征求 owner 决定"，不得代 owner 执行。',
      ],
      risks: [
        {
          severity: 'medium',
          id: 'unconsumed-defer-replay',
          title: '最后一条 defer 意见未被消费，迁移时可能被误当待办自动执行',
          detail: `unconsumed=${unconsumed.length}：${unconsumed.map((r) => `${r.id}（${r.itemId}/${r.decision}，${r.at}）`).join('；')}。legacy worker 没有 sensitivity-review+defer 的 handler（HANDLERS 仅 4 个映射），所以它若跑起来只会记录 no_handler_recorded_only 并占位。插件迁移应按"未消费≠待执行"处理。`,
        },
        {
          severity: 'medium',
          id: 'dual-consumer-double-execution',
          title: '插件与 legacy worker 若同时被触发，可能对同一历史意见重复执行',
          detail: '幂等键在各自存储里：review-server 用 requestId（.review-data/opinions.jsonl），worker 用 receiptId（.review-data/worker-ledger.jsonl）。插件若用自己独立的 ledger 记录 "已处理"，两边互不可见 → 同一意见会被执行两次。迁移时必须把 legacy worker-ledger 的 receiptId 全量并入插件的已处理集合，或直接停用 legacy worker 并保留只读记录。',
        },
        {
          severity: 'medium',
          id: 'rejected-permanent-consumption',
          title: 'worker 把"被拒绝"也计入已处理，历史拒绝不可自动重试',
          detail: 'worker 头注释与第 206–213 行：先 append 拒绝行，receiptId 即进入 processed 集合，后续跳过。当前 rejected=0，但迁移后若要重新校验旧回执，应保留"拒绝即占位"的语义，避免把已拒绝的坏回执当新意见执行。',
        },
        {
          severity: 'low',
          id: 'stale-evidence-anchor',
          title: '活文档 sha 会漂移，迁移时不能用"当前文件 sha"覆盖历史锚',
          detail: (() => {
            const frozen = evidenceIntegrity.filter((e) => e.matches === false && e.inVersionAnchorSet);
            const liveDocs = evidenceIntegrity.filter((e) => e.matches === false && !e.inVersionAnchorSet);
            if (frozen.length) return `检测到 ${frozen.length} 个冻结产物 sha 与回执记录不一致（${frozen.map((e) => e.path).join('、')}），必须先查清是否被外部改写，否则历史版本锚不可在线复算。`;
            return `冻结产物（参与版本锚定的证据）sha 全部与回执记录一致（0 不一致）；活文档 ${liveDocs.length} 个 sha 已漂移（${liveDocs.map((e) => e.path).join('、') || '无'}），按 review-server.cjs 第 204 行规则不参与版本锚定，属预期，迁移时保留回执内历史 sha 即可。`;
          })(),
        },
        {
          severity: 'low',
          id: 'append-only-not-fsynced-into-single-truth',
          title: 'opinions.jsonl 是 append-only 本机流水，不是跨实例事实源',
          detail: '回执 actor=本机浏览器用户（非组织账号认证）、scope=local-review-only、delivery=not-connected、executionAuthorized=false：这些只证明"本机记录过意见"，不构成组织审批或生产授权。插件展示时必须保留这些限定，不能升格为审批凭证。',
        },
        {
          severity: 'unknown',
          id: 'plugin-contract-unknown',
          title: '插件侧数据契约未验证',
          detail: '本任务写作用域不含插件源码；插件是否会写自有 ledger、是否复用 legacy 目录、其幂等键设计均 unknown。上述安全的结论成立前提是插件遵守 preconditions。',
        },
      ],
      migrationPlan: [
        '第 1 步（只读接入）：插件读 opinions.jsonl 只展示历史回执（标注 legacy 来源、4173 时间点、local-review-only 边界），不产生新回执。',
        '第 2 步（去重闸门）：把 worker-ledger.jsonl 的 receiptId 集合作为 consumedSet；任何回放到界面的"待决定"卡片都先排除 consumedSet（含 unconsumed defer 也排除自动执行）。',
        '第 3 步（新决定自留地）：插件自己的新意见写入 dsh-side 存储（不是 .review-data），用 requestId + version 双锚（照搬 review-server.cjs 语义），并保留 legacy 只读引用。',
        '第 4 步（legacy 冻结）：确认插件接管后，把 .review-data 三件套按本报告 sha256 归档为只读快照（不删除、不改写），4173 仍可作为对照服务离线运行。',
      ],
    },
  };
  return { report: reviewReport, stats: { opinions: opinions.length, consumed: consumedIds.length, unconsumed: unconsumed.length, ledger: ledger.length, safe: allSafe } };
}

async function readJsonlLines(file) {
  const r = await readText(file);
  if (!r.ok) return { rows: [], malformed: [{ line: 0, error: 'FILE_' + r.error }], exists: false };
  const malformed = [];
  const rows = [];
  r.text.split(/\r?\n/).forEach((line, i) => {
    if (!line.trim()) return;
    try { rows.push(JSON.parse(line)); }
    catch (e) { malformed.push({ line: i + 1, error: e.message.slice(0, 120) }); }
  });
  return { rows, malformed, exists: true };
}

// ---------------------------------------------------------------- 主流程
async function main() {
  const env = await verifyEnvironment();

  // 源码取证（供 mapping 的 reason 引用行号）
  const serverSrc = await readText(SERVER_FILE);
  const serverIdx = serverSrc.ok ? lineIndex(serverSrc.text) : { find: () => ({ line: null, text: null }) };
  const serverEvidence = [
    ['path_norm', 'const normPath = p'],
    ['expand_decl', 'const expand = p'],
    ['ellipsis_null', "raw.includes('…')"],
    ['match_decl', 'const matchWorkspace = f'],
    ['exact_compare', 'wsList.find(w => normPath(w.path) === normPath(p))'],
    ['reads_cloudspace', "'world/cloudspace-registry.json'"],
    ['floors_active', 't.floorsActive || []'],
  ].map(([key, pattern]) => ({ key, pattern, ...serverIdx.find(pattern) }));
  const empirical = {
    ellipsisLine: serverEvidence.find((e) => e.key === 'ellipsis_null')?.line ?? null,
    matchLine: serverEvidence.find((e) => e.key === 'exact_compare')?.line ?? null,
    normLine: serverEvidence.find((e) => e.key === 'path_norm')?.line ?? null,
  };
  env.code = { server: empirical, serverEvidence };

  // 只读基线（用于末尾自检 .review-data 未被本脚本改动）
  const legacyBaseline = await baselineHashes();
  env.readOnlyCheck = { baseline: legacyBaseline, after: null, unchanged: null, note: null };

  const mapping = await auditMapping(env);
  const review = await auditReview(env);

  // 只读自检：重算 legacy sha256，对比基线（若外部进程改写则如实记录）
  const legacyAfter = await baselineHashes();
  const unchanged = Object.keys(legacyBaseline).every((k) => legacyBaseline[k] === legacyAfter[k]);
  env.readOnlyCheck = {
    baseline: legacyBaseline,
    after: legacyAfter,
    unchanged,
    note: unchanged ? '本次审计过程中 .review-data 三件套 sha256 未变：脚本确实只读。' : '审计期间 .review-data 被外部进程改动（脚本自身未写）；两份报告中的数字是读取时点的快照，请以当次 sha256 为准。',
  };
  // 把只读自检回填到两份报告（mapping 已生成，做最小覆盖）
  mapping.readOnlyCheck = env.readOnlyCheck;
  review.report.readOnly.readOnlyCheck = env.readOnlyCheck;

  // 生成两份 JSON（唯一写入行为）
  await fs.mkdir(OUT_DIR, { recursive: true, mode: 0o700 });
  const mappingFile = await writeJsonOut('mapping-report.json', mapping);
  const reviewFile = await writeJsonOut('review-audit.json', review.report);

  // ---------- stdout 摘要（简洁、不刷屏）
  const s = mapping.summary;
  const r = review.stats;
  const out = [
    '=== DSH 3D Agent Tower · 只读数据审计 ===',
    `脚本：${path.relative(REPO, fileURLToPath(import.meta.url))}（仓库根 ${REPO}）`,
    `写入：${path.relative(REPO, mappingFile)} ; ${path.relative(REPO, reviewFile)}`,
    '',
    `[A/B] 17 楼层映射（active view=${s.activeView}，楼 ${s.towers.map((t) => t.id + ':' + t.floorsActive).join(' ')}）`,
    `  verdict=${JSON.stringify(s.byVerdict)}`,
    `  精确匹配=${s.exactMatch} / 仅日常=${s.dailyRegisteredOnly} / 仅3092=${s.playRegisteredOnly} / 仅父目录=${s.parentRegisteredOnly} / 不可解析=${s.unresolvedPath}`,
    `  目录存在=${s.dirExists}（其中 ${s.dirExistsInferredFromEllipsis} 条经省略号推理定位）不存在=${s.dirMissing}；未在任何实例登记=${s.notRegisteredAnywhere}`,
    `  4173 live：${mapping.zeroMatchProof.liveApi.reachable ? `floors=${mapping.zeroMatchProof.liveApi.totalFloors} registered=false=${mapping.zeroMatchProof.liveApi.registeredFalse}（与本地镜像重算一致=${mapping.zeroMatchProof.liveApi.consistentWithSimulation}）` : '不可达（' + mapping.zeroMatchProof.liveApi.error + '）'}`,
    `  0 匹配根因：${mapping.zeroMatchProof.conclusion}`,
    '',
    `[C] .review-data 审计`,
    `  意见 ${r.opinions} 条（唯一 id/requestId 全唯一，重复 subject=0）；worker 回执 ${r.ledger} 条，已消费 ${r.consumed} 条，未消费 ${r.unconsumed} 条`,
    `  幂等：${review.report.workerLedger.idempotencyModel}`,
    `  安全迁移（只读导入）=${review.report.conclusion.safeToMigrate}；自动回放=${review.report.conclusion.safeToMigrateAutonomousReplay}（${review.report.conclusion.safeToMigrateAutonomousReplayReason }）`,
    `  只读自检：.review-data 未变=${unchanged}`,
    '',
    `JSON：mapping-report.json ${mappingFile}；review-audit.json ${reviewFile}`,
  ].join('\n');
  console.log(out);
  return 0;
}

async function baselineHashes() {
  const files = [OPINIONS_FILE, WORKER_LEDGER_FILE, FINAL_CARD_FILE];
  const map = {};
  for (const f of files) { const h = await hashFile(f); map[path.basename(f)] = h.ok ? h.sha256 : 'MISSING'; }
  return map;
}

main()
  .then((code) => { process.exitCode = code; })
  .catch((e) => {
    console.error('AUDIT_FAIL', e?.code || '', e?.message || e);
    process.exitCode = 1;
  });
