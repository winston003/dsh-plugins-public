'use strict';
/**
 * agentTowerLink（Host 同进程服务）的最小契约测试。
 * 运行：node tests/tower-link.test.cjs
 *
 * 覆盖：
 *  - selection：结构校验、registered=false 时 workspaceId/sessionId 强制 null、个人定义楼层不冒充登记工作区
 *  - selection：registered=true 必须经 3092 实时 registry 核验；核验不到 → 降级未登记；未知 sessionId 不冒充
 *  - selection：last-write-wins + provenance + 最近历史；跨实例持久化（磁盘 selection.json）
 *  - followups：append-only + requestId 幂等（重复返回既有回执，不追加第二条）+ 非法 status/origin 拒绝
 *  - 只写 dataRoot 下的 selection.json / followups.jsonl，不触碰受保护文件
 */
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { test } = require('node:test');

const {
  createLinkService,
  normalizeSelectionPatch,
  normalizeFollowupInput,
  FOLLOWUP_STATUSES,
} = require('../host/link.js');

async function tempDir(prefix) {
  return fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), prefix)));
}

const pausedNow = () => '2026-11-09T06:00:00.000Z';

test('selection 结构校验：缺 towerId / floorIndex 越界 / 类型错误一律 400', () => {
  assert.throws(() => normalizeSelectionPatch(null), (e) => e.code === 'invalid_selection' && e.status === 400);
  assert.throws(() => normalizeSelectionPatch({ floorIndex: 1 }), /towerId/);
  assert.throws(() => normalizeSelectionPatch({ towerId: 'a', floorIndex: 0 }), /floorIndex/);
  assert.throws(() => normalizeSelectionPatch({ towerId: 'a', floorIndex: 1.5 }), /floorIndex/);
  assert.throws(() => normalizeSelectionPatch({ towerId: 'a', floorIndex: 1, workspaceId: 42 }), /workspaceId/);
  const ok = normalizeSelectionPatch({ towerId: 'a', floorIndex: 3, floorName: '  dsh-personal-agent  ', artifactPath: '/tmp/x' });
  assert.equal(ok.towerId, 'a');
  assert.equal(ok.floorName, 'dsh-personal-agent');
  assert.equal(ok.registered, false);
  assert.equal(ok.sessionId, null);
});

test('selection：registered=false 时 workspaceId/sessionId 必须 null（个人定义楼层不冒充登记工作区）', async () => {
  const dataRoot = await tempDir('tower-link-sel-');
  const service = createLinkService({ dataRoot, verifyWorkspace: () => ({ workspaceId: 'ws-any', sessionIds: [] }) });
  // 即使页面错误地把 ids 带上来，服务端也必须清空
  const saved = await service.setSelection({ towerId: 'a', floorIndex: 2, floorName: 'unregistered-dir', workspaceId: 'ws-any', sessionId: 'session-x', registered: false });
  assert.equal(saved.selection.registered, false);
  assert.equal(saved.selection.workspaceId, null, '未登记楼层不得保留 workspaceId');
  assert.equal(saved.selection.sessionId, null, '未登记楼层不得保留 sessionId');
  assert.equal(saved.selection.towerId, 'a');
  assert.equal(saved.selection.floorIndex, 2);
  assert.equal(saved.selection.floorName, 'unregistered-dir', 'floorName/towerId 保留给 UI 展示');
  assert.equal(saved.selection.artifactPath, null);
  assert.ok(saved.provenance.adjustments.some((t) => /清空 workspaceId\/sessionId/.test(t)));
  assert.equal(saved.provenance.verifier, '3092-live-workspace-registry');
  const doc = await service.readSelectionDoc();
  assert.equal(doc.storage, 'host-json');
  assert.equal(doc.selection.workspaceId, null);
});

test('selection：registered=true 经实时 registry 核验，未知 sessionId 不冒充', async () => {
  const dataRoot = await tempDir('tower-link-sel2-');
  const registry = {
    'ws-real': { workspaceId: 'ws-real', path: '/Users/whilewon', sessionIds: ['session-1', 'session-2'] },
  };
  const service = createLinkService({ dataRoot, verifyWorkspace: (id) => registry[id] || null });

  const good = await service.setSelection({ towerId: 'live', floorIndex: 1, floorName: 'dsh-home', workspaceId: 'ws-real', sessionId: 'session-1', registered: true });
  assert.equal(good.selection.registered, true);
  assert.equal(good.selection.workspaceId, 'ws-real');
  assert.equal(good.selection.sessionId, 'session-1');
  assert.deepEqual(good.provenance.adjustments, []);

  const unknownSession = await service.setSelection({ towerId: 'live', floorIndex: 1, floorName: 'dsh-home', workspaceId: 'ws-real', sessionId: 'session-fake', registered: true });
  assert.equal(unknownSession.selection.registered, true);
  assert.equal(unknownSession.selection.workspaceId, 'ws-real', '登记工作区保留');
  assert.equal(unknownSession.selection.sessionId, null, '未在该工作区会话列表中的 sessionId 不得冒充');
  assert.ok(unknownSession.provenance.adjustments.some((t) => /sessionId/.test(t)));
});

test('selection：registered=true 但 registry 核验不到 → 降级未登记，绝不冒充', async () => {
  const dataRoot = await tempDir('tower-link-sel3-');
  const service = createLinkService({ dataRoot, verifyWorkspace: () => null });
  const saved = await service.setSelection({ towerId: 'a', floorIndex: 1, floorName: 'fake', workspaceId: 'ws-fake', sessionId: 'session-y', registered: true });
  assert.equal(saved.selection.registered, false);
  assert.equal(saved.selection.workspaceId, null);
  assert.equal(saved.selection.sessionId, null);
  assert.ok(saved.provenance.adjustments.some((t) => /降级为未登记/.test(t)));

  // 缺少 workspaceId 的 registered=true 同样降级
  const missing = await service.setSelection({ towerId: 'a', floorIndex: 1, floorName: 'x', registered: true });
  assert.equal(missing.selection.registered, false);
  assert.ok(missing.provenance.adjustments.some((t) => /缺少 workspaceId/.test(t)));

  // 服务不可核验时严格按未登记处理（verifyWorkspace 缺省）
  const noVerifier = createLinkService({ dataRoot: await tempDir('tower-link-sel4-') });
  const fallback = await noVerifier.setSelection({ towerId: 'b', floorIndex: 1, floorName: 'y', workspaceId: 'ws-real', registered: true });
  assert.equal(fallback.selection.registered, false);
  assert.equal(fallback.provenance.verifier, 'unavailable');
});

test('selection：last-write-wins + provenance 与历史；跨实例持久化；空态默认值', async () => {
  const dataRoot = await tempDir('tower-link-sel5-');
  const service = createLinkService({ dataRoot, verifyWorkspace: (id) => (id === 'ws-real' ? { workspaceId: 'ws-real', sessionIds: [] } : null) });

  const first = await service.selection();
  assert.equal(first.empty, true);
  assert.equal(first.towerId, null);
  assert.equal(first.registered, false);
  assert.equal(first.updatedAt, null);

  await service.setSelection({ towerId: 'a', floorIndex: 1, floorName: 'first' });
  const second = await service.setSelection({ towerId: 'a', floorIndex: 2, floorName: 'second' });
  const doc = await service.readSelectionDoc();
  assert.equal(doc.selection.floorIndex, 2, 'last-write-wins');
  assert.ok(doc.history.length >= 1, '保留最近历史');
  assert.equal(doc.history[0].floorIndex, 1);
  assert.equal(second.provenance.source, 'page');

  // 重新实例化：从磁盘读回同一选中项
  const reopened = createLinkService({ dataRoot, verifyWorkspace: () => null });
  const persisted = await reopened.selection();
  assert.equal(persisted.floorIndex, 2);
  assert.equal(persisted.floorName, 'second');
  assert.equal(persisted.registered, false);
  const raw = JSON.parse(await fs.readFile(path.join(dataRoot, 'selection.json'), 'utf8'));
  assert.equal(raw.unit, 'agent-tower-selection');
  const stat = await fs.stat(path.join(dataRoot, 'selection.json'));
  assert.equal(stat.mode & 0o777, 0o600);
});

test('followups：append-only + requestId 幂等（不追加第二条）+ 真实 status', async () => {
  const dataRoot = await tempDir('tower-link-fu-');
  const service = createLinkService({ dataRoot });
  const requestId = 'req-' + crypto.randomUUID();

  const first = await service.recordFollowup({ requestId, taskId: 'task-1', status: 'queued', summary: '助理已排队，等待执行' });
  assert.equal(first.duplicate, false);
  assert.equal(first.written, true);
  assert.equal(first.receipt.requestId, requestId);
  assert.equal(first.receipt.status, 'queued');
  assert.equal(first.receipt.origin, 'personal-agent');
  assert.equal(first.receipt.scope, 'local-receipt-only');
  assert.equal(first.receipt.executionAuthorized, false);
  assert.ok(first.receipt.at && !Number.isNaN(Date.parse(first.receipt.at)), 'at 由服务端写入真实时间');

  const second = await service.recordFollowup({ requestId, taskId: 'task-1', status: 'queued', summary: '重复请求（内容不同也返回既有回执）' });
  assert.equal(second.duplicate, true);
  assert.equal(second.written, false);
  assert.equal(second.receipt.summary, '助理已排队，等待执行', '幂等返回既有回执');

  // 状态推进是新的回执（新 requestId），旧回执不改写
  const running = await service.recordFollowup({ requestId: requestId + '-run', taskId: 'task-1', status: 'running', summary: '执行中' });
  assert.equal(running.receipt.status, 'running');
  assert.equal(running.receipt.origin, 'personal-agent');

  const doc = await service.readFollowupsDoc(10);
  assert.equal(doc.count, 2);
  assert.equal(doc.entries.length, 2);
  assert.equal(doc.entries[0].status, 'running', '最新在前');
  assert.deepEqual(doc.statuses, FOLLOWUP_STATUSES.slice());

  const lines = (await fs.readFile(path.join(dataRoot, 'followups.jsonl'), 'utf8')).trim().split('\n');
  assert.equal(lines.length, 2, 'append-only：幂等重放不得追加第二条');

  // 重新实例化（模拟 Host HMR 重载）：幂等索引从文件重建
  const reopened = createLinkService({ dataRoot });
  const replay = await reopened.recordFollowup({ requestId, status: 'completed', summary: '模拟重放' });
  assert.equal(replay.duplicate, true);
  assert.equal((await reopened.readFollowupsDoc(10)).count, 2, '重载后仍不追加');
});

test('followups：非法输入拒绝 + limit clamp + origin 通道校验', async () => {
  const dataRoot = await tempDir('tower-link-fu2-');
  const service = createLinkService({ dataRoot });
  await assert.rejects(service.recordFollowup({ requestId: 'r1', status: 'done', summary: 'x' }), (e) => e.code === 'invalid_status');
  await assert.rejects(service.recordFollowup({ requestId: 'r2', status: 'queued', summary: '   ' }), /summary/);
  await assert.rejects(service.recordFollowup({ requestId: '', status: 'queued', summary: 'x' }), /requestId/);
  await assert.rejects(service.recordFollowup(null), (e) => e.code === 'invalid_followup');
  await assert.rejects(service.recordFollowup({ requestId: 'r3', status: 'note', summary: 'x', origin: 'someone-else' }), (e) => e.code === 'invalid_origin' && e.status === 403);

  // 契约：origin 只允许 personal-agent（HTTP 通道拒绝其它来源）
  assert.throws(() => service.assertFollowupOrigin('tower-page'), (e) => e.code === 'origin_refused' && e.status === 403);
  assert.doesNotThrow(() => service.assertFollowupOrigin('personal-agent'));

  for (let i = 0; i < 260; i += 1) await service.recordFollowup({ requestId: 'bulk-' + i, status: 'note', summary: '批量 ' + i });
  const doc = await service.readFollowupsDoc(1000);
  assert.equal(doc.limit, 200, 'limit 上限 200');
  assert.equal(doc.entries.length, 200);
  assert.equal(doc.count, 260);
  const small = await service.readFollowupsDoc(0);
  assert.equal(small.limit, 50, '非法 limit 回落到默认 50');
});

test('normalizeFollowupInput：requestId 缺省生成、字段上限', () => {
  const generated = normalizeFollowupInput({ status: 'queued', summary: 'x' }, pausedNow());
  assert.match(generated.requestId, /^fu-/);
  assert.equal(generated.at, pausedNow());
  assert.throws(() => normalizeFollowupInput({ status: 'queued', summary: 'x'.repeat(2001) }, pausedNow()), /summary/);
  assert.throws(() => normalizeFollowupInput({ status: 'queued', summary: 'ok', requestId: 'x'.repeat(129) }, pausedNow()), /requestId/);
});
