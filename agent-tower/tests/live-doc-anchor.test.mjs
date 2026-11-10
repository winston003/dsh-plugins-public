/**
 * 回归测试：评审版本锚定只含产物，活文档不参与。
 *
 * 起因：2026-11-10 本轮把 TOWER-ONTOLOGY.md 升级到 v3（规范文档改写），
 * 结果 next-expansion 卡的 version 变化，人已经写下的 support-trial 意见被判成"旧版本"。
 * 这违背 views.json 的不变量「评审版本锚定只含产物,活文档不参与」。
 * 本测试用真实 bundled-data 的副本验证：改活文档不影响锚定，改产物才重新锚定。
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { createReviewEngine } = require('../host/review-core.cjs');

const BUNDLED_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'bundled-data');

async function cloneFixture() {
  const root = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), 'tower-anchor-')));
  await fs.cp(BUNDLED_DIR, root, { recursive: true });
  return root;
}

function engineFor(root) {
  return createReviewEngine({
    evidenceRoot: root,
    viewsFile: path.join(root, 'views.json'),
    dataRoot: path.join(root, '.own-receipts'),
    legacyDataRoot: path.join(root, 'review-data'),
  });
}

const pick = (snapshot) => snapshot.items.find((item) => item.id === 'next-expansion');

test('锚定：改写活文档（本体/移交框架）不使既有意见变旧', async () => {
  const root = await cloneFixture();
  const engine = await engineFor(root);
  const before = pick(await engine.snapshot());
  assert.ok(before.latestReceipt, '前提：legacy 意见应已锚定在当前材料上');
  const decision = before.latestReceipt.decision;
  const receiptsBefore = before.latestReceipt.id;

  // 活文档改写：追加一行说明（sha256 必然改变）
  for (const doc of ['agent-tower-replica/TOWER-ONTOLOGY.md', 'agent-tower-replica/INIT-FRAMEWORK.md']) {
    await fs.appendFile(path.join(root, doc), '\n\n<!-- 编辑一次活文档 -->\n');
  }

  const after = pick(await engine.snapshot());
  const doc = after.evidence.find((row) => row.id === 'ontology');
  assert.notEqual(doc.sha256, before.evidence.find((row) => row.id === 'ontology').sha256, '前提：活文档确实变了');
  assert.equal(after.version, before.version, '活文档不得进入版本锚定');
  assert.equal(after.latestReceipt && after.latestReceipt.id, receiptsBefore, '既有意见不得因文档改写而失效');
  assert.equal(after.latestReceipt.decision, decision);
  assert.equal(after.status, 'recorded');
});

test('锚定：产物（真实数据快照）改写后旧意见不套用到新材料', async () => {
  const root = await cloneFixture();
  const engine = await engineFor(root);
  const before = pick(await engine.snapshot());
  assert.ok(before.latestReceipt, '前提：legacy 意见应已锚定在当前材料上');
  const receiptsBefore = before.latestReceipt.id;

  await fs.appendFile(path.join(root, 'world/current-world.json'), '\n');

  const after = pick(await engine.snapshot());
  assert.notEqual(after.version, before.version, '产物变动必须重新锚定');
  assert.equal(after.latestReceipt, null, '新版本上不得继续挂着旧意见');
  assert.equal(after.previousVersionReceipt && after.previousVersionReceipt.id, receiptsBefore, '旧意见只能降级为历史');
  assert.equal(after.status, 'pending', '状态回到待评阅，不冒充已记录');
});
