import assert from 'node:assert/strict';
import test from 'node:test';
import path from 'node:path';
import os from 'node:os';

import { buildState, parseAllowedRoots } from '../host/state.js';

test('授权范围安全门禁：未配置 allowedRoots 时完整状态 fail-closed', async (t) => {
  const previousHome = process.env.DSH_HOME;
  const previousProfile = process.env.DSH_PROFILE;
  process.env.DSH_HOME = '/private/runtime/dsh-home';
  process.env.DSH_PROFILE = 'private-profile-secret';
  t.after(() => {
    if (previousHome === undefined) delete process.env.DSH_HOME;
    else process.env.DSH_HOME = previousHome;
    if (previousProfile === undefined) delete process.env.DSH_PROFILE;
    else process.env.DSH_PROFILE = previousProfile;
  });

  const mockRegistry = {
    list: () => [
      { id: 'ws-1', path: '/workspace/ainativeorg-dev', sessionIds: ['s1', 's2'], status: async () => 'ok' },
      { id: 'ws-2', path: '/home/otheruser/secret-project', sessionIds: ['s3'], status: async () => 'ok' },
      { id: 'ws-3', path: '/workspace/guomao-private', sessionIds: ['s4'], status: async () => 'ok' },
    ],
  };
  const mockAgents = {
    list: () => [
      { id: 's1' },
      { id: 's2' },
      { id: 's3' },
      { id: 's4' },
    ],
  };
  const ctx = {
    get: (k) => {
      if (k === 'workspaceRegistry') return mockRegistry;
      if (k === 'agents') return mockAgents;
      return undefined;
    },
  };
  const reviewEngine = {
    snapshot: async () => ({
      items: [{ id: 'private-item', evidence: [{ path: '/private/review/evidence.md' }] }],
      receipts: [{ requestId: 'private-receipt', ledger: '/private/review/opinions.jsonl' }],
      receiptCount: 1,
      legacyReceiptCount: 1,
      dshReceiptCount: 0,
      worker: { autoRun: false, ledger: '/private/review/worker-ledger.jsonl' },
      workerLedger: [{ path: '/private/review/worker-ledger.jsonl' }],
      newOpinionsChannel: { ledger: '/private/review/opinions.jsonl' },
    }),
  };

  const state = await buildState(ctx, {
    sourceRoot: '/private/snapshot/source-root',
    reviewEngine,
    allowedRoots: null,
    origin: 'https://tower.invalid/private/origin-secret',
  });

  assert.equal(state.live.scope.configured, false, 'scope 必须标明未配置');
  assert.equal(state.live.registry.status, 'scope_unconfigured', '状态必须为 scope_unconfigured');
  assert.equal(state.live.registry.count, 0, '未配置时工作区数量必须为 0');
  assert.equal(state.live.registry.workspaces.length, 0, '未配置时绝不能暴露任何工作区数组');
  assert.equal(state.live.registry.outOfScopeCount, 3, '必须仅统计范围外数量');
  assert.equal(state.live.agents.count, 0, '未配置时会话数量必须为 0');
  assert.equal(state.live.agents.agents.length, 0, '未配置时绝不能暴露任何会话');
  assert.equal(state.live.agents.outOfScopeCount, 4, '必须仅统计范围外会话数量');

  assert.equal(state.view.status, 'scope_unconfigured');
  assert.deepEqual(state.view.towers, []);
  assert.equal(state.mapping.status, 'scope_unconfigured');
  assert.deepEqual(state.mapping.orphanWorkspaces, []);
  assert.equal(state.snapshot.status, 'scope_unconfigured');
  assert.deepEqual(state.snapshot.files, []);
  assert.equal(state.review.status, 'scope_unconfigured');
  assert.equal(state.review.itemCount, 1, '只保留安全的评阅项计数');
  assert.equal(state.review.receiptCount, 1, '只保留安全的回执计数');
  assert.deepEqual(state.review.items, []);
  assert.deepEqual(state.review.receipts, []);
  assert.equal(state.instance.home, null);
  assert.equal(state.instance.origin, null);
  assert.equal(state.permissions.executionAuthorized, false);

  const serialized = JSON.stringify(state);
  const sensitiveMaterials = [
    '/workspace/ainativeorg-dev',
    '/home/otheruser/secret-project',
    '/workspace/guomao-private',
    '/private/snapshot/source-root',
    '/private/review/evidence.md',
    '/private/review/opinions.jsonl',
    '/private/review/worker-ledger.jsonl',
    '/private/runtime/dsh-home',
    '/private/origin-secret',
    'private-item',
    'private-receipt',
    'private-profile-secret',
  ];
  for (const sensitive of sensitiveMaterials) {
    assert.ok(!serialized.includes(sensitive), `完整 state 不得包含敏感材料：${sensitive}`);
  }
});

test('授权范围安全门禁：配置 allowedRoots 白名单时仅返回范围内工作区，范围外仅做聚合计数', async () => {
  const mockRegistry = {
    list: () => [
      { id: 'ws-1', path: '/workspace/ainativeorg-dev', sessionIds: ['s1', 's2'], status: async () => 'ok' },
      { id: 'ws-2', path: '/home/otheruser/secret-project', sessionIds: ['s3'], status: async () => 'ok' },
      { id: 'ws-3', path: '/workspace/guomao-private', sessionIds: ['s4'], status: async () => 'ok' },
    ],
  };
  const mockAgents = {
    list: () => [
      { id: 's1' },
      { id: 's2' },
      { id: 's3' },
      { id: 's4' },
    ],
  };
  const ctx = {
    get: (k) => {
      if (k === 'workspaceRegistry') return mockRegistry;
      if (k === 'agents') return mockAgents;
      return undefined;
    },
  };
  const reviewEngine = {
    snapshot: async () => ({ items: [], receipts: [], receiptCount: 0, legacyReceiptCount: 0, dshReceiptCount: 0, worker: { autoRun: false } }),
  };

  // 2. 仅允许 /workspace/ainativeorg-dev
  const allowedRoots = parseAllowedRoots(['/workspace/ainativeorg-dev']);
  const state = await buildState(ctx, {
    sourceRoot: '',
    reviewEngine,
    allowedRoots,
  });

  assert.equal(state.live.scope.configured, true);
  assert.equal(state.live.registry.status, 'ok');
  assert.equal(state.live.registry.count, 1);
  assert.equal(state.live.registry.workspaces.length, 1);
  assert.equal(state.live.registry.workspaces[0].workspaceId, 'ws-1');
  assert.equal(state.live.registry.workspaces[0].path, '/workspace/ainativeorg-dev');
  assert.equal(state.live.registry.outOfScopeCount, 2, '2 个范围外工作区仅做计数');

  // 确认未泄露范围外的路径或 ID
  const allJson = JSON.stringify(state.live);
  assert.ok(!allJson.includes('secret-project'), '不得包含范围外目录路径');
  assert.ok(!allJson.includes('guomao-private'), '不得包含范围外目录路径');
  assert.ok(!allJson.includes('ws-2'), '不得包含范围外工作区 ID');
  assert.ok(!allJson.includes('ws-3'), '不得包含范围外工作区 ID');

  // 检查会话：仅保留属于 inScope 工作区的会话 s1, s2
  assert.equal(state.live.agents.count, 2);
  assert.equal(state.live.agents.agents.length, 2);
  assert.ok(state.live.agents.agents.some((a) => a.sessionId === 's1'));
  assert.ok(state.live.agents.agents.some((a) => a.sessionId === 's2'));
  assert.ok(!state.live.agents.agents.some((a) => a.sessionId === 's3'));
  assert.ok(!state.live.agents.agents.some((a) => a.sessionId === 's4'));
  assert.equal(state.live.agents.outOfScopeCount, 2);
});

test('授权范围安全门禁：parseAllowedRoots 解析与归一化', () => {
  assert.equal(parseAllowedRoots(null), null);
  assert.equal(parseAllowedRoots(''), null);
  assert.equal(parseAllowedRoots([]), null);

  const parsed = parseAllowedRoots(['~/workspace', '/workspace']);
  assert.equal(parsed.length, 2);
  assert.equal(parsed[0], path.join(os.homedir(), 'workspace'));
  assert.equal(parsed[1], path.resolve('/workspace'));

  const parsedStr = parseAllowedRoots('~/project1, /workspace/project2');
  assert.equal(parsedStr.length, 2);
  assert.equal(parsedStr[0], path.join(os.homedir(), 'project1'));
  assert.equal(parsedStr[1], path.resolve('/workspace/project2'));
});
