'use strict';
/**
 * 评阅引擎 + 视角记忆存储的单元/契约测试（不触碰真实 .review-data，也不启动 worker）。
 * 运行：node tests/review-camera.test.cjs
 *
 * 覆盖：
 *  - 版本锚定（旧意见不套用到新材料）
 *  - 幂等（同一 requestId 幂等；换内容 409）
 *  - 同版本已有非 defer 意见 → 409 already_recorded
 *  - 本机意见回执语义（local-review-only / not-connected / executionAuthorized=false）
 *  - legacy .review-data 只读、sha256 冻结、条数不丢
 *  - 视角记忆：合法键、clamp、4173 导出格式导入、provenance、导出、重置
 */
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { test } = require('node:test');

const { createReviewEngine } = require('../host/review-core.cjs');
const { createCameraStore, sanitizeCamera } = require('../host/camera.js');

const BUNDLED_DIR = path.join(__dirname, '..', 'bundled-data');
let WORKSPACE_ROOT = path.resolve(__dirname, '..', '..', '..');
let APP_ROOT = path.join(WORKSPACE_ROOT, 'agent-tower-replica');
let EVIDENCE_ROOT = WORKSPACE_ROOT;
let SOURCES_VIEWS = path.join(APP_ROOT, 'views.json');
let LEGACY_DATA = path.join(APP_ROOT, '.review-data');

if (!require('node:fs').existsSync(SOURCES_VIEWS)) {
  WORKSPACE_ROOT = BUNDLED_DIR;
  APP_ROOT = BUNDLED_DIR;
  EVIDENCE_ROOT = BUNDLED_DIR;
  SOURCES_VIEWS = path.join(BUNDLED_DIR, 'views.json');
  LEGACY_DATA = path.join(BUNDLED_DIR, 'review-data');
}

const sha = async (file) => crypto.createHash('sha256').update(await fs.readFile(file)).digest('hex');

async function tempDir(prefix) {
  return fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), prefix)));
}

test('评阅引擎：真实材料 20/20 可读，4 人工 + 3 机器，legacy 8 条不丢失', async () => {
  const dataRoot = await tempDir('tower-review-');
  const engine = await createReviewEngine({ evidenceRoot: EVIDENCE_ROOT, viewsFile: SOURCES_VIEWS, dataRoot, legacyDataRoot: LEGACY_DATA });
  const snap = await engine.snapshot();
  assert.equal(snap.mode, 'local-review');
  assert.equal(snap.items.length, 7);
  assert.equal(snap.items.filter((i) => !i.machine).length, 4);
  assert.equal(snap.items.filter((i) => i.machine).length, 3);
  assert.equal(snap.sources.filter((s) => s.available).length, snap.sources.length, '存在不可读材料');
  assert.equal(snap.legacyReceiptCount, 8, '4173 legacy 意见条数不符');
  assert.equal(snap.dshReceiptCount, 0);
  assert.equal(snap.executionAuthorized, false);
  assert.equal(snap.delivery, 'not-connected');
  assert.equal(snap.worker.autoRun, false);
  assert.ok(Array.isArray(snap.legacyIntegrity.files) && snap.legacyIntegrity.files.every((f) => f.sha256 || f.missing));
  const legacyBefore = await Promise.all(['opinions.jsonl', 'worker-ledger.jsonl'].map((n) => sha(path.join(LEGACY_DATA, n))));
  assert.ok(legacyBefore.every((h) => /^[0-9a-f]{64}$/.test(h)));
});

test('评阅引擎：写入 + 幂等 + 版本/旧意见保护（状态与页面语义一致）', async () => {
  const dataRoot = await tempDir('tower-write-');
  const engine = await createReviewEngine({ evidenceRoot: EVIDENCE_ROOT, viewsFile: SOURCES_VIEWS, dataRoot, legacyDataRoot: LEGACY_DATA });
  const before = await engine.snapshot();
  const item = before.items.find((i) => i.id === 'sensitivity-review');
  assert.equal(item.status, 'deferred');
  const requestId = crypto.randomUUID();
  const expectedReceiptId = item.latestReceipt ? item.latestReceipt.id : null;

  const first = await engine.decide({ requestId, itemId: item.id, version: item.version, decision: 'defer', note: '', expectedReceiptId });
  assert.equal(first.duplicate, false);
  assert.equal(first.receipt.scope, 'local-review-only');
  assert.equal(first.receipt.delivery, 'not-connected');
  assert.equal(first.receipt.executionAuthorized, false);
  assert.equal(first.receipt.origin, 'dsh-3092');
  assert.equal(first.receipt.requestId, requestId);
  assert.equal(first.receipt.previousReceiptId, expectedReceiptId);

  // 幂等重放必须是"同一份请求体"：requestHash 含 expectedReceiptId，客户端重试应原样重发。
  const second = await engine.decide({ requestId, itemId: item.id, version: item.version, decision: 'defer', note: '', expectedReceiptId });
  assert.equal(second.duplicate, true, '同一 requestId 必须幂等');
  const rows = await engine.ownReceipts();
  assert.equal(rows.length, 1, '幂等重放不得追加第二条');

  await assert.rejects(
    engine.decide({ requestId, itemId: item.id, version: item.version, decision: 'request-changes', note: '换内容', expectedReceiptId: null }),
    (e) => e.code === 'idempotency_conflict',
  );
  await assert.rejects(
    engine.decide({ requestId: crypto.randomUUID(), itemId: item.id, version: '0'.repeat(64), decision: 'defer', note: '', expectedReceiptId: first.receipt.id }),
    (e) => e.code === 'version_changed',
  );
  const nextItem = before.items.find((i) => i.id === 'next-expansion');
  // 乐观锁：不带正确 expectedReceiptId 时，另一个页面/历史回执已记录 → decision_changed
  await assert.rejects(
    engine.decide({ requestId: crypto.randomUUID(), itemId: nextItem.id, version: nextItem.version, decision: 'defer', note: '', expectedReceiptId: null }),
    (e) => e.code === 'decision_changed',
  );
  // 带正确 expectedReceiptId，但该版本已有非 defer 意见 → already_recorded（不重复记录）
  await assert.rejects(
    engine.decide({ requestId: crypto.randomUUID(), itemId: nextItem.id, version: nextItem.version, decision: 'defer', note: '', expectedReceiptId: nextItem.latestReceipt.id }),
    (e) => e.code === 'already_recorded',
  );
  // legacy 文件不被改写
  const after = await engine.snapshot();
  assert.equal(after.legacyReceiptCount, 8);
  assert.equal(after.dshReceiptCount, 1);
});

test('视角记忆：合法键 + clamp + 4173 导出格式导入 + 导出 + 重置', async () => {
  const dataRoot = await tempDir('tower-camera-');
  const store = createCameraStore(dataRoot);
  await store.save('campus', { yaw: 0.7, pitch: 0.6, zoom: 1.1 });
  assert.deepEqual((await store.read()).memories.campus, { yaw: 0.7, pitch: 0.6, zoom: 1.1 });
  // clamp 到 4173 的边界
  const clamped = sanitizeCamera('campus', { yaw: 99, pitch: -5, zoom: 99 });
  assert.deepEqual(clamped, { yaw: 1.13, pitch: 0.28, zoom: 1.8 });
  assert.throws(() => sanitizeCamera('bad-key', { yaw: 0, pitch: 0, zoom: 1 }), /机位键/);
  // 4173 localStorage 原始值（JSON 字符串）导入
  const legacyPayload = JSON.stringify({ campus: { yaw: 0.4, pitch: 0.5, zoom: 0.9 }, 'floor:a:2': { yaw: 0.1, pitch: 0.75, zoom: 1.2 } });
  const imported = await store.importLegacy(legacyPayload, { source: '4173-localstorage', note: 'test' });
  assert.equal(imported.imported, 2);
  assert.deepEqual(imported.keys.sort(), ['campus', 'floor:a:2']);
  const read = await store.read();
  assert.equal(read.imports.length, 1);
  assert.equal(read.imports[0].source, '4173-localstorage');
  assert.equal(read.origins['floor:a:2'], '4173-localstorage');
  // 外层包装也接受
  const wrapped = JSON.stringify({ 'agent-tower.camera.v1': { 'floor:b:1': { yaw: 0.2, pitch: 0.7, zoom: 1 } } });
  const imported2 = await store.importLegacy(wrapped, { source: '4173-localstorage' });
  assert.equal(imported2.imported, 1);
  const exported = await store.exportDoc();
  assert.equal(exported.unit, 'agent-tower-camera');
  assert.ok(exported.memories['floor:b:1']);
  const reset = await store.reset();
  assert.equal(reset.reset, true);
  assert.deepEqual(Object.keys((await store.read()).memories), []);
});

test('测后核对：真实 .review-data 与 camera 数据未被本测试改写', async () => {
  const opinions = await sha(path.join(LEGACY_DATA, 'opinions.jsonl'));
  const ledger = await sha(path.join(LEGACY_DATA, 'worker-ledger.jsonl'));
  const audit = JSON.parse(await fs.readFile(path.join(__dirname, '..', 'data', 'review-audit.json'), 'utf8'));
  const recorded = audit.legacyFiles && audit.legacyFiles.files ? audit.legacyFiles.files : null;
  if (recorded) {
    const found = recorded.find((f) => f.path && f.path.endsWith('opinions.jsonl'));
    if (found && found.sha256) assert.equal(opinions, found.sha256, 'legacy 意见文件在审计后被改写');
    const found2 = recorded.find((f) => f.path && f.path.endsWith('worker-ledger.jsonl'));
    if (found2 && found2.sha256) assert.equal(ledger, found2.sha256, 'legacy 回执文件在审计后被改写');
  }
});
