import assert from 'node:assert/strict';
import test from 'node:test';
import { buildTowerProjection, ARCHIVE } from '../host/tower-projection.js';
import { assertFollowupChannel, assertScopeConfigured } from '../host/guards.js';

function fixture() {
  return {
    generatedAt: '2026-11-10T12:00:00.000Z',
    live: {
      scope: { configured: true },
      registry: {
        status: 'ok', count: 2,
        workspaces: [
          { workspaceId: 'ws-a', path: '/workspace/a', title: 'A', sessionIds: ['s1'], sessionCount: 1 },
          { workspaceId: 'ws-home', path: '/Users/home', title: 'Home', sessionIds: ['s2'], sessionCount: 1 },
        ],
      },
      agents: { agents: [{ sessionId: 's1', status: 'live-instance' }] },
    },
    view: {
      towers: [
        { id: 'workbench', label: 'A', semantic: '工作台', sessions: 1, floors: [
          { index: 1, name: 'a', path: '~/workspace/a', expandedPath: '/workspace/a', registration: 'exact', registered: true, workspaceId: 'ws-a', sessionCount: 1, sessionIds: ['s1'] },
        ], overflow: [] },
        { id: 'org', label: 'B', semantic: '协作', sessions: 0, floors: [
          { index: 1, name: 'b', path: '~/workspace/b', expandedPath: '/workspace/b', registration: 'unregistered', registered: false, workspaceId: null, sessionCount: null, sessionIds: [] },
        ], overflow: ['overflow-a'] },
      ],
    },
    review: {
      receiptCount: 1,
      receipts: [{ itemId: 'review-a', at: '2026-11-10T11:00:00Z', decision: 'accept', origin: 'dsh' }],
      workerLedger: [],
      items: [
        { id: 'review-a', tower: 'a', floor: 1, title: 'A 材料', version: 'v1', evidence: [{ id: 'doc-a', label: 'A.md', available: true, bytes: 10, sha256: 'a', modifiedAt: 'date-a' }] },
        { id: 'review-b', tower: 'b', floor: 1, title: 'B 材料', version: 'v2', evidence: [{ id: 'doc-b', label: 'B.md', available: true, bytes: 20, sha256: 'b', modifiedAt: 'date-b' }] },
      ],
    },
  };
}

test('投影：会话只能经 exact workspace 进入楼层，其余进入未分配区', () => {
  const result = buildTowerProjection(fixture());
  const [a, b] = result.towers;
  assert.deepEqual(a.floorMeta[0].sessions.map((row) => row.sessionId), ['s1']);
  assert.equal(a.floorMeta[0].sessions[0].executionStatus, 'unknown');
  assert.deepEqual(b.floorMeta[0].sessions, []);
  assert.deepEqual(result.unassignedSessions.map((row) => row.sessionId), ['s2']);
  assert.equal(result.liveMode, 'snapshot-on-load');
  assert.equal(result.registrySummary.unassignedSessionCount, 1);
});

test('投影：楼层路径、档案和活动互不串层，档案不冒充会话产物', () => {
  const result = buildTowerProjection(fixture());
  const [a, b] = result.towers;
  assert.equal(a.floorMeta[0].expandedPath, '/workspace/a');
  assert.equal(b.floorMeta[0].expandedPath, '/workspace/b');
  assert.deepEqual(a.floorMeta[0].documents.map((row) => row.sid), ['doc-a']);
  assert.deepEqual(b.floorMeta[0].documents.map((row) => row.sid), ['doc-b']);
  assert.equal(a.floorMeta[0].documents[0].provenance, ARCHIVE);
  assert.equal(a.floorMeta[0].documents[0].producedBySessionId, null);
  assert.equal(a.floorMeta[0].activity[0].receiptId, null);
  assert.equal(a.path, null);
  assert.equal(b.status, '未接 · 无精确登记层');
});

test('门禁：scope 缺失即失败，助理回执必须走独立凭据', () => {
  assert.throws(() => assertScopeConfigured(null), (error) => error.code === 'scope_unconfigured' && error.status === 403);
  assert.doesNotThrow(() => assertScopeConfigured(['/workspace/a']));
  const equal = (a, b) => a === b;
  assert.throws(() => assertFollowupChannel('', 'anything', equal), (error) => error.code === 'followup_channel_unconfigured');
  assert.throws(() => assertFollowupChannel('secret', 'page-token', equal), (error) => error.code === 'followup_token_refused');
  assert.doesNotThrow(() => assertFollowupChannel('secret', 'secret', equal));
});
