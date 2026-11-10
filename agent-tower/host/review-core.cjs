'use strict';
/**
 * Review engine — brought over from the 4173 对照项目 agent-tower-replica/review-server.cjs
 * (same materials whitelist, same version anchors, same append-only receipts, same
 * local-review-only semantics) but without the HTTP server or its page token: the DSH
 * plugin Host half exposes it under /dsh-tower/api.
 *
 * 语义边界（与 4173 完全一致）：
 *  - 本机意见 ≠ 组织审批 ≠ 生产执行授权；
 *  - 不调用模型、不启动 Agent、不改 OWNER-ACCEPTANCE / HANDOFF；
 *  - 旧版本的页内意见不会套用到新材料（版本锚定只含产物类证据）；
 *  - .review-data 里的既有意见只读展示并参与幂等判断，不重写、不重复消费。
 */
const fs = require('node:fs/promises');
const fsSync = require('node:fs');
const constants = require('node:fs').constants;
const path = require('node:path');
const crypto = require('node:crypto');

// 与 4173 SOURCES 同一白名单（材料路径相对于 4173 工作区的上一层证据根目录）。
const SOURCES = Object.freeze({
  report: ['ab-experiment/run-D/report.md', '门店周报 · run-D'],
  data: ['ab-experiment/run-D/dataset/sales.csv', '本轮合成原始数据'],
  review: ['ab-experiment/run-D/tasks/task-20261108-001/review-d.md', 'run-D 复核记录'],
  handoff: ['ab-experiment/run-D/tasks/task-20261108-001/HANDOFF.md', '当前交接记录'],
  contract: ['阶段C-最小Context契约-20261108.md', 'Context 契约草案'],
  verification1: ['ab-experiment/verify.py', '原核验器 A/B'],
  verification2: ['ab-experiment/verify2.py', '原核验器 C'],
  verification3: ['ab-experiment/verify3.py', '原核验器 D'],
  acceptance: ['ab-experiment/OWNER-ACCEPTANCE.md', '现有验收单（只读）'],
  mapping: ['阶段E-v2-大楼数据层契约-20261108.md', '大楼数据层候选契约'],
  reportE: ['ab-experiment/run-E/report.md', '促销敏感性分析 · run-E'],
  resultsE: ['ab-experiment/run-E/tasks/task-20261109-001/results.json', 'run-E 结构化计算结果'],
  reviewE: ['ab-experiment/run-E/tasks/task-20261109-001/review-e.md', 'run-E 独立复核(B)'],
  handoffE: ['ab-experiment/run-E/tasks/task-20261109-001/HANDOFF.md', 'run-E 当前交接(Current/History)'],
  workerLedger: ['agent-tower-replica/.review-data/worker-ledger.jsonl', '决策消费器执行回执'],
  verify4: ['ab-experiment/verify4.py', 'run-E 核验器(v2 体系)'],
  selftest: ['ab-experiment/verify-selftest.py', '核验器负例自测(8负3正)'],
  ontology: ['agent-tower-replica/TOWER-ONTOLOGY.md', '大楼本体与视图定义规范'],
  initfw: ['agent-tower-replica/INIT-FRAMEWORK.md', '初始化框架 · 移交引导协议'],
  world: ['world/current-world.json', '我的工作世界 · 真实数据快照'],
});

const hash = (v) => crypto.createHash('sha256').update(v).digest('hex');
const BUNDLED_DIR = path.join(__dirname, '..', 'bundled-data');
const fail = (code, message, status = 400) => Object.assign(new Error(message), { code, status });
const contained = (root, target) => target.startsWith(root + path.sep);

async function readFixed(root, relative, max = 1024 * 1024) {
  let file = path.resolve(root, relative);
  if (!contained(root, file) || !fsSync.existsSync(file)) {
    const bundled = path.resolve(BUNDLED_DIR, relative);
    if (fsSync.existsSync(bundled)) {
      file = bundled;
    } else if (!contained(root, file)) {
      throw fail('outside_scope', '文件不在授权读取范围内', 403);
    }
  }
  const real = await fs.realpath(file);
  if (real !== file) throw fail('symlink_refused', '不读取被链接替换的材料', 403);
  const handle = await fs.open(file, constants.O_RDONLY | constants.O_NOFOLLOW);
  try {
    const before = await handle.stat();
    if (!before.isFile() || before.size > max) throw fail('file_not_supported', '材料不是普通文件或超过大小上限', 422);
    const bytes = await handle.readFile();
    const after = await handle.stat();
    if (before.size !== after.size || before.mtimeMs !== after.mtimeMs) throw fail('source_changing', '材料正在更新，请刷新后重试', 409);
    return { text: bytes.toString('utf8'), sha256: hash(bytes), bytes: bytes.length, modifiedAt: after.mtime.toISOString() };
  } finally { await handle.close(); }
}

function dataSummary(text) {
  const rows = text.trim().split(/\r?\n/);
  if (rows.shift() !== 'date,store,amount') return null;
  const totals = new Map();
  const seen = new Set();
  for (const line of rows) {
    const cells = line.split(',');
    if (cells.length !== 3) return null;
    const [date, store, value] = cells;
    if (!/^2026-(10-(26|27|28|29|30|31)|11-01)$/.test(date) || !/^store-[ab]$/.test(store) || !/^\d+(\.\d{1,2})?$/.test(value) || seen.has(store + date)) return null;
    seen.add(store + date);
    const current = totals.get(store) || { store, cents: 0, days: 0 };
    current.cents += Math.round(Number(value) * 100); current.days++;
    totals.set(store, current);
  }
  return ['store-a', 'store-b'].map((store) => {
    const v = totals.get(store) || { cents: 0, days: 0 };
    return { store, amount: v.cents / 100, days: v.days, expectedDays: 7 };
  });
}

function loadViews(viewsFile) {
  try {
    if (fsSync.existsSync(viewsFile)) return JSON.parse(fsSync.readFileSync(viewsFile, 'utf8'));
    const b = path.join(BUNDLED_DIR, 'views.json');
    if (fsSync.existsSync(b)) return JSON.parse(fsSync.readFileSync(b, 'utf8'));
  } catch (error) {
    return { views: [], invariants: [], principles: [], loadError: error.message };
  }
  return { views: [], invariants: [], principles: [] };
}

function readJsonl(file) {
  try {
    return fsSync.readFileSync(file, 'utf8').split('\n').filter((line) => line.trim()).map((line) => JSON.parse(line));
  } catch (error) {
    if (error.code === 'ENOENT') return [];
    throw error;
  }
}

const RECEIPT_FIELDS = ['kind', 'id', 'requestId', 'itemId', 'version', 'requestHash', 'decision'];
function validReceipt(row) {
  return row && RECEIPT_FIELDS.every((field) => row[field] !== undefined && row[field] !== null && row[field] !== '');
}

/**
 * @param {object} options
 * @param {string} options.evidenceRoot 4173 工作区（appRoot）的上一层目录，材料白名单的根
 * @param {string} options.viewsFile    4173 views.json 绝对路径（视图元数据，只读）
 * @param {string} options.dataRoot     插件自己的 append-only 意见目录
 * @param {string} options.legacyDataRoot 4173 的 .review-data（只读，既有意见/回执）
 */
async function createReviewEngine(options) {
  let evidenceRoot = BUNDLED_DIR;
  try {
    if (options.evidenceRoot && fsSync.existsSync(options.evidenceRoot)) {
      evidenceRoot = await fs.realpath(options.evidenceRoot);
    }
  } catch {
    evidenceRoot = BUNDLED_DIR;
  }
  const dataRoot = path.resolve(options.dataRoot || path.join(__dirname, '..', 'data'));
  const legacyDataRoot = path.resolve(options.legacyDataRoot || path.join(BUNDLED_DIR, 'review-data'));
  const viewsFile = path.resolve(options.viewsFile || path.join(BUNDLED_DIR, 'views.json'));
  let diskReady = false;
  const ledger = path.join(dataRoot, 'opinions.jsonl');

  async function ensureDisk() {
    if (diskReady) return;
    await fs.mkdir(dataRoot, { recursive: true, mode: 0o700 });
    // 只拒绝“目录本身被链接替换”。不能用 realpath(dataRoot) !== dataRoot：
    // macOS 的 /var 是 /private/var 的链接，os.tmpdir() 会因此被误判成攻击。
    const stat = await fs.lstat(dataRoot);
    if (stat.isSymbolicLink() || !stat.isDirectory()) {
      throw fail('unsafe_storage', '本地记录目录被链接替换，拒绝写入', 503);
    }
    diskReady = true;
  }

  /** 插件自己写入的意见（唯一可写账本）。 */
  async function ownReceipts() {
    return readJsonl(ledger).filter(validReceipt);
  }

  /** 4173 .review-data 既有意见：只读，不重写、不重复消费。 */
  async function legacyReceipts() {
    try {
      const primary = path.join(legacyDataRoot, 'opinions.jsonl');
      const file = fsSync.existsSync(primary) ? primary : path.join(BUNDLED_DIR, 'review-data', 'opinions.jsonl');
      return readJsonl(file).filter(validReceipt);
    } catch { return []; }
  }

  async function workerLedger() {
    try {
      const primary = path.join(legacyDataRoot, 'worker-ledger.jsonl');
      const file = fsSync.existsSync(primary) ? primary : path.join(BUNDLED_DIR, 'review-data', 'worker-ledger.jsonl');
      return readJsonl(file);
    } catch { return []; }
  }

  /** legacy 账本冻结指纹：只读存档，证明插件没有改写 4173 的意见/回执。 */
  async function legacyIntegrity() {
    const result = { root: legacyDataRoot, capturedAt: new Date().toISOString(), files: [] };
    for (const name of ['opinions.jsonl', 'worker-ledger.jsonl', '.final-card.md']) {
      const file = path.join(legacyDataRoot, name);
      try {
        const bytes = await fs.readFile(file);
        result.files.push({ name, bytes: bytes.length, sha256: hash(bytes), readonly: true });
      } catch (error) {
        result.files.push({ name, missing: true, code: error.code || null });
      }
    }
    return result;
  }

  async function sources() {
    const result = {};
    for (const [id, [relative, title]] of Object.entries(SOURCES)) {
      try { result[id] = { id, title, path: relative, available: true, ...(await readFixed(evidenceRoot, relative)) }; }
      catch (error) { if (process.env.DSH_TOWER_DEBUG) console.error('[dsh-agent-tower] source', id, relative, 'code=', error.code, 'message=', error.message); result[id] = { id, title, path: relative, available: false, error: error.code === 'ENOENT' ? '材料尚未生成' : '材料当前不可读取', debug: error.code || null }; }
    }
    return result;
  }

  const publicSource = (s) => ({
    id: s.id, label: s.title, path: s.path, available: s.available,
    sha256: s.sha256 || null, bytes: s.bytes || 0, modifiedAt: s.modifiedAt || null, error: s.error || null,
  });

  /** 合并回执：legacy（只读）+ own（可写）；按时间升序。 */
  function merged(own, legacy) {
    const byId = new Map();
    for (const row of legacy) byId.set(row.id, { ...row, origin: 'snapshot-4173' });
    for (const row of own) byId.set(row.id, { ...row, origin: 'dsh-3092' });
    return [...byId.values()].sort((a, b) => String(a.at || '').localeCompare(String(b.at || '')));
  }

  function itemDefs(summary) {
    return [
      { id: 'weekly-report', category: '交付评阅', icon: '▤', title: '这份周报，可以作为讨论稿吗？',
        shortTitle: '门店销售周报', asker: 'Context 协作实验', location: 'B 座 · F1（示意位置）', tower: 'b', floor: 1,
        question: '请评价当前报告，不批准业务执行，也不把未确认的促销与行业基准升级为事实。',
        recommendation: '可分范围认可计算与呈现；把来源缺口留在待补项。',
        consequence: '保存你对当前版本的评阅意见；不会自动定稿、发布或启动任务。',
        caution: '促销说明的原始凭证、行业基准的来源与口径仍需核验。数值复算不等于整份报告通过。',
        sourceIds: ['report', 'data', 'review', 'handoff'], preview: 'report', summary,
        checks: ['CSV 摘要由本机复算，不是成本或模型效果量。', '复核记录作为证据入口提供，不由文件名推断“独立验证已通过”。'],
        actions: [{ id: 'accept-partial', label: '认可已核对部分' }, { id: 'request-changes', label: '退回补充' }, { id: 'defer', label: '暂缓判断' }] },
      { id: 'context-trial', category: '方法试用', icon: '◈', title: '下一轮，试用这两条交接规则？',
        shortTitle: 'Context 交接规则', asker: 'Personal Agent 研究线', location: 'B 座 · F2（示意位置）', tower: 'b', floor: 2,
        question: '建议试用“完成或暂停时回写当前状态”和“确认项必须指向可回源凭证”。',
        recommendation: '只表达下一轮隔离实验的试用意愿，保留撤回与修正空间。',
        consequence: '记录你的方法选择，待执行方读取与核对原有授权；不修改根 AGENTS.md，不新增预算或后台任务。',
        caution: '成本节省尚未得到可独立复算的系统计量；旧结论失效、并发更新与权限边界仍要复测。',
        sourceIds: ['contract', 'handoff', 'acceptance'], preview: 'contract',
        comparison: [
          { before: '交付后，下一位还要猜现在做到哪。', after: '更新唯一 Current 入口，历史与当前结论分开。' },
          { before: '写了 confirmed，却找不到确认出处。', after: '附可回源凭证；依据失效时关联结论一起降级。' },
        ],
        checks: ['这是待验证的试用选择，不是团队制度或长期方法已成立。', '当前展示为建议摘要；草案原文可在“证据与原文”中核对。'],
        actions: [{ id: 'support-trial', label: '支持下一轮试用' }, { id: 'request-changes', label: '退回修改' }, { id: 'defer', label: '暂缓判断' }] },
      { id: 'verification-repair', category: '机器继续处理', icon: '⌘', title: '验证器与数据适配，先由 Agent 修复',
        shortTitle: '自动检查与接线', asker: '独立审查待复测项', location: 'C 座 · F1（示意位置）', tower: 'c', floor: 1,
        question: '不把机器能继续处理的问题包装成人工审批。',
        recommendation: '复测失败退出码、冻结基线、矛盾数字与真实数据入口，再更新工程状态。',
        consequence: '此卡仅跟踪待复测线索；本页没有启动或调度 ZCode 的连接。',
        caution: '这里不运行核验器，也不声称缺陷仍存在或已经修复。需要带版本的实际复测回执。',
        sourceIds: ['verification1', 'verification2', 'verification3', 'mapping'], preview: 'verification1',
        checks: ['页面无“整体验收通过”按钮。', '底层有数据表不等于前端已有授权接口；材料存在不等于接线验收。'], actions: [], machine: true },
      { id: 'sensitivity-review', category: '交付评阅', icon: '◫', title: '敏感性分析（run-E）已交付并复核，等你决定',
        shortTitle: 'run-E 敏感性分析', asker: 'Agent A 交付 · Agent B 复核', location: 'B 座 · F3（示意位置）', tower: 'b', floor: 3,
        question: 'Agent A 交付促销敏感性分析，Agent B 独立复核为“有条件通过”（12/12 数字复算一致）。唯一条件项 B-1：第二节方向词写反——“若基准不含促销期，82.7% 口径”是把常态差距显示得更小，应写“低估常态差距”而非“高估”。',
        recommendation: '选择“退回修正”：写下处理要求后由执行方接续修正并重新交付、重新复核；或选择“认可已核对部分（含按 B-1 修正）”，仍未自动定稿。',
        consequence: '本页只记录本机意见；是否接续执行由执行方按原有授权核对，不由页面产生执行授权。',
        caution: '“认可”不等于自动定稿或发布；行业基准 15,000 仍为未确认参考值。',
        sourceIds: ['reportE', 'resultsE', 'reviewE', 'handoffE', 'verify4'], preview: 'reportE',
        checks: ['verify4.py（冻结基线）exit=0，24 项检查通过。', '复核冻结取证：freeze-runE 早于产物 54 秒，期望值为 CSV 派生硬编码。'],
        actions: [{ id: 'request-changes', label: '退回修正（请写明要求）' }, { id: 'accept-partial', label: '认可已核对部分（含按 B-1 修正）' }, { id: 'defer', label: '暂缓判断' }] },
      { id: 'decision-worker', category: '机器继续处理', icon: '⇄', title: '决策消费器通道：页面决定与真实执行的回执',
        shortTitle: '决策→接续通道', asker: 'zcode-decision-worker', location: 'C 座 · F2（示意位置）', tower: 'c', floor: 2,
        question: '2026-11-08 你在 4173 页面的两条真实决定（认可 run-D 已核对部分、支持试用两条交接规则）已由决策消费器真实消费并执行。',
        recommendation: '查看执行回执与 run-E 产物；本通道按需运行，非常驻服务，且在本插件内默认不自动运行。',
        consequence: '已执行：run-E 工作区建立（含两条试用规则，来源=回执哈希）、run-D 认可登记进 Current。幂等：同一回执不会执行两次。',
        caution: '通道覆盖 accept-partial / support-trial / request-changes 三类决定；其余决定只记录不执行。本插件不会触发它。',
        sourceIds: ['workerLedger', 'handoffE', 'contract'], preview: 'workerLedger',
        checks: ['执行回执 append-only，含回执哈希与动作清单。', '本卡为机器状态展示，无需评阅。'], actions: [], machine: true },
      { id: 'next-expansion', category: '交付评阅', icon: '✦', title: '3D 工作台已进入 DSH 面板——下一步方向等你定',
        shortTitle: '园区下一步', asker: 'Agent 交付 · 请 owner 拍板', location: 'A 座 · 顶楼', tower: 'a', floor: 7,
        question: '三栋楼的个人定义保留，楼层逐条映射到 3092 实例的真实登记工作区（无法对应者标注未登记/快照）。接下来先做哪个？A) 把 3092 的真实会话/小人状态接到楼层 B) 平台 L4 绑定（DEV 沙箱真实账号数据） C) 更多设施（图书馆/健身房/地图细节）',
        recommendation: 'A 最接近真实；B 是平台硬验证点；C 是表现层。也可以退回说你想要的其他方向。',
        consequence: '你的选择会被记录为本机意见；执行由后续会话按你的授权接续，不由本页触发。',
        caution: '均不涉及生产系统/预算/外发。',
        sourceIds: ['world', 'ontology', 'initfw'], preview: 'world',
        checks: ['三栋楼数据源: views.json(my-world-v1,owner 已确认)+ 3092 workspaceRegistry 实测。'],
        actions: [{ id: 'accept-partial', label: '选 A:真实会话接入' }, { id: 'support-trial', label: '选 B:平台 L4 绑定' }, { id: 'request-changes', label: '选 C:更多设施' }, { id: 'defer', label: '暂缓' }] },
      { id: 'world-overview', category: '工作世界', icon: '⌂', title: '我的工作世界 · 真实数据快照',
        shortTitle: '工作世界总览', asker: 'Agent 会话(world-snapshot v1)', location: 'A 座 · F1', tower: 'a', floor: 1,
        question: '你的工作世界现在有什么？——来自 Documents 顶层（L2 权威路由层）、workspace 实测目录（L1 原文）、活跃任务的真实 Current 文件。',
        recommendation: '刷新本快照：在会话里说一声即可重新生成；快照只增不删，历史版本由文件系统追溯。',
        consequence: '这是只读展示；修改请回各权威源（Documents/项目工作区），不要在本页改。',
        caution: 'OpenViking 记忆层本版未纳入；快照有生成时间，非实时。',
        sourceIds: ['world'], preview: 'world',
        checks: ['数据逐条标注来源层级（L1 原文 / L2 权威 / L3 摘要）。', '不含 PrivateVault 与私人材料。'], actions: [], machine: true },
    ];
  }

  async function snapshot() {
    const s = await sources();
    const own = await ownReceipts();
    const legacy = await legacyReceipts();
    const rows = merged(own, legacy);
    const summary = s.data.available ? dataSummary(s.data.text) : null;
    // 版本锚定只含产物类证据：交接记录、台账、验收单、本体/规范等活文档仍在证据面板展示，
    // 但不进 version/sameStable——否则改一次文档就把人已写下的意见判成"旧版本"。
    const LIVE_DOCS = new Set(['handoff', 'handoffE', 'workerLedger', 'acceptance', 'ontology', 'initfw']);
    const items = itemDefs(summary).map((item) => {
      const evidence = item.sourceIds.map((id) => publicSource(s[id]));
      const version = hash(JSON.stringify({ id: item.id, schema: 'review-v2', sources: evidence.filter((e) => !LIVE_DOCS.has(e.id)).map((e) => [e.id, e.sha256, e.available]) }));
      const stableNow = JSON.stringify(evidence.filter((e) => !LIVE_DOCS.has(e.id)).map((e) => e.sha256));
      const sameStable = (r) => JSON.stringify((r.evidence || []).filter((e) => !LIVE_DOCS.has(e.id)).map((e) => e.sha256)) === stableNow;
      const last = [...rows].reverse().find((r) => r.itemId === item.id && (r.version === version || sameStable(r))) || null;
      const old = [...rows].reverse().find((r) => r.itemId === item.id && r.version !== version) || null;
      const available = evidence.every((e) => e.available);
      return {
        ...item, evidence, version, available, latestReceipt: last, previousVersionReceipt: old,
        status: item.machine ? 'agent-work' : !available ? 'source-missing' : last ? (last.decision === 'defer' ? 'deferred' : 'recorded') : 'pending',
      };
    });
    const V = loadViews(viewsFile);
    return {
      mode: 'local-review',
      queueKind: 'fixed-review-archive',
      queueLabel: '4173 实验档案评阅',
      genericTaskQueue: false,
      connectedToAgent: false,
      actor: '本机浏览器用户（非组织账号认证）',
      view: {
        active: (V.views || []).find((v) => v.active) || null,
        available: (V.views || []).map((v) => ({ id: v.id, label: v.label, active: !!v.active })),
        invariants: V.invariants || [], principles: V.principles || [],
      },
      generatedAt: new Date().toISOString(),
      items,
      receipts: rows.slice(-50).reverse(),
      receiptCount: rows.length,
      legacyReceiptCount: legacy.length,
      dshReceiptCount: own.length,
      scope: '只保存本机评阅意见；未同步 ZCode，不批准生产操作。',
      delivery: 'not-connected',
      executionAuthorized: false,
      worker: { autoRun: false, note: 'ZCode worker 默认不自动运行；本插件只展示既有执行回执' },
      workerLedger: (await workerLedger()).slice(-20).reverse(),
      legacyIntegrity: await legacyIntegrity(),
      newOpinionsChannel: {
        ledger: path.join(dataRoot, 'opinions.jsonl'),
        consumer: 'none',
        note: '本插件写入的新意见只进本插件 append-only 账本；4173 的 ZCode 决策消费器不会自动读取或执行它们（autoRun=false）。',
      },
      sources: Object.values(s).map(publicSource),
      receiptOrigins: { '4173': legacy.length, '3092': own.length },
    };
  }

  async function readSource(id, wantSha) {
    if (!Object.hasOwn(SOURCES, id)) throw fail('source_not_allowed', '不在材料白名单内', 404);
    const [relative, title] = SOURCES[id];
    const value = await readFixed(evidenceRoot, relative);
    if (wantSha && wantSha !== value.sha256) throw fail('version_changed', '材料已变化，请刷新决策卡再打开', 409);
    return { id, title, path: relative, ...value, truncated: false };
  }

  let queue = Promise.resolve();

  async function decide(input) {
    if (!input || typeof input !== 'object' || Array.isArray(input) || Object.keys(input).some((k) => !['requestId', 'itemId', 'version', 'decision', 'note', 'expectedReceiptId'].includes(k))) throw fail('invalid_input', '请求字段不符合约定');
    if (!/^[0-9a-f-]{36}$/i.test(input.requestId || '') || !/^[0-9a-f]{64}$/.test(input.version || '') || typeof input.note !== 'string' || input.note.length > 2000) throw fail('invalid_input', '请求身份、版本或意见无效');
    if (input.expectedReceiptId !== null && typeof input.expectedReceiptId !== 'string') throw fail('invalid_input', '缺少评阅版本');
    if (input.decision === 'request-changes' && input.note.trim().length < 2) throw fail('reason_required', '请说明需要补充或修改什么');
    const requestHash = hash(JSON.stringify([input.itemId, input.version, input.decision, input.note.trim(), input.expectedReceiptId]));
    await ensureDisk();
    // 进程内串行：一个 Host 进程只有一个写者；意见账本 append-only。
    const work = queue.then(async () => {
      const own = await ownReceipts();
      const legacy = await legacyReceipts();
      const all = [...legacy, ...own];
      const duplicate = all.find((r) => r.requestId === input.requestId);
      if (duplicate) {
        if (duplicate.requestHash !== requestHash) throw fail('idempotency_conflict', '同一请求编号不能更换决定内容', 409);
        return { receipt: duplicate, duplicate: true, origin: duplicate.origin || (legacy.includes(duplicate) ? 'snapshot-4173' : 'dsh-3092') };
      }
      const current = await snapshot();
      const item = current.items.find((i) => i.id === input.itemId);
      if (!item || !item.actions.some((a) => a.id === input.decision)) throw fail('action_refused', '此事项不接受这个决定', 403);
      if (item.version !== input.version) throw fail('version_changed', '材料已更新。请刷新并重新审阅，原意见不会套用到新版本。', 409);
      if (!item.available) throw fail('source_missing', '证据材料不完整，暂不能记录此决定', 409);
      if ((item.latestReceipt?.id || null) !== input.expectedReceiptId) throw fail('decision_changed', '另一个页面已记录意见，请先刷新', 409);
      if (item.latestReceipt && item.latestReceipt.decision !== 'defer') throw fail('already_recorded', '这个版本已有意见；不会重复记录', 409);
      const receipt = {
        id: crypto.randomUUID(), kind: 'local-review-opinion', requestId: input.requestId, requestHash,
        itemId: item.id, title: item.shortTitle, version: item.version, decision: input.decision,
        decisionLabel: item.actions.find((a) => a.id === input.decision).label, note: input.note.trim(),
        at: new Date().toISOString(), actor: current.actor, scope: 'local-review-only',
        delivery: 'not-connected', executionAuthorized: false,
        origin: 'dsh-3092',
        evidence: item.evidence.map((e) => ({ id: e.id, path: e.path, sha256: e.sha256 })),
        previousReceiptId: item.latestReceipt?.id || null,
      };
      const handle = await fs.open(ledger, constants.O_WRONLY | constants.O_APPEND | constants.O_CREAT | constants.O_NOFOLLOW, 0o600);
      try {
        const stat = await handle.stat();
        if (!stat.isFile() || stat.size > 2 * 1024 * 1024) throw fail('storage_full', '记录空间需要维护，未保存意见', 503);
        await handle.writeFile(JSON.stringify(receipt) + '\n', 'utf8');
        await handle.sync();
      } finally { await handle.close(); }
      return { receipt, duplicate: false, origin: 'dsh-3092' };
    });
    queue = work.catch(() => {});
    return work;
  }

  return { SOURCES, snapshot, sources, readSource, decide, ownReceipts, legacyReceipts, workerLedger, viewsFile };
}

module.exports = { createReviewEngine, SOURCES, dataSummary, readJsonl };
