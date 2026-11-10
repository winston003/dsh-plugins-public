import assert from 'node:assert/strict';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

import { buildState, parseAllowedRoots } from '../host/state.js';

function contextWith(workspaces, agents = []) {
  return {
    get(key) {
      if (key === 'workspaceRegistry') return { list: () => workspaces };
      if (key === 'agents') return { list: () => agents };
      return undefined;
    },
  };
}

const reviewEngine = {
  snapshot: async () => ({
    items: [],
    receipts: [],
    receiptCount: 0,
    legacyReceiptCount: 0,
    dshReceiptCount: 0,
    worker: { autoRun: false },
  }),
};

test('declared/orphan 正反例：已声明精确登记工作区不进入 orphan，未声明工作区仍进入', async (t) => {
  const sourceRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'agent-tower-mapping-root-'));
  t.after(async () => { await fs.rm(sourceRoot, { recursive: true, force: true }); });
  const declaredPath = path.join(sourceRoot, 'declared-workspace');
  const orphanPath = path.join(sourceRoot, 'orphan-workspace');
  await fs.mkdir(declaredPath);
  await fs.mkdir(orphanPath);

  const views = {
    views: [{
      id: 'declared-test-view',
      active: true,
      towers: [{ id: 'tower-a', floorsActive: [{ path: declaredPath }] }],
    }],
  };
  await fs.writeFile(path.join(sourceRoot, 'views.json'), JSON.stringify(views), 'utf8');

  const state = await buildState(contextWith([
    { id: 'ws-declared', path: declaredPath, sessionIds: ['session-declared'], status: async () => 'ok' },
    { id: 'ws-orphan', path: orphanPath, sessionIds: ['session-orphan'], status: async () => 'ok' },
  ]), {
    sourceRoot,
    reviewEngine,
    allowedRoots: parseAllowedRoots([sourceRoot]),
  });

  const floor = state.view.towers[0].floors[0];
  assert.equal(floor.registration, 'exact', 'declared 路径必须精确匹配登记工作区');
  assert.equal(floor.workspaceId, 'ws-declared');
  assert.equal(state.mapping.exactCount, 1);
  assert.deepEqual(
    state.mapping.orphanWorkspaces.map((workspace) => workspace.workspaceId),
    ['ws-orphan'],
    'expandPath 必须 await：declared 不应误入 orphan，未声明项也不能被误删',
  );
  assert.equal(state.mapping.orphanWorkspaces[0].path, orphanPath);
});

test('scope 精确路径过滤：同前缀兄弟目录与其会话不得混入授权工作区', async (t) => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'agent-tower-scope-'));
  t.after(async () => { await fs.rm(root, { recursive: true, force: true }); });
  const allowed = path.join(root, 'project');
  const sibling = path.join(root, 'project-private');
  const other = path.join(root, 'other');
  await fs.mkdir(allowed);
  await fs.mkdir(sibling);
  await fs.mkdir(other);
  await fs.writeFile(path.join(root, 'views.json'), JSON.stringify({ views: [] }), 'utf8');

  const state = await buildState(contextWith([
    { id: 'ws-allowed', path: allowed, sessionIds: ['session-allowed'], status: async () => 'ok' },
    { id: 'ws-sibling-secret', path: sibling, sessionIds: ['session-sibling-secret'], status: async () => 'ok' },
    { id: 'ws-other-secret', path: other, sessionIds: ['session-other-secret'], status: async () => 'ok' },
  ], [
    { id: 'session-allowed' },
    { id: 'session-sibling-secret' },
    { id: 'session-other-secret' },
  ]), {
    sourceRoot: root,
    reviewEngine,
    allowedRoots: parseAllowedRoots([allowed]),
  });

  assert.equal(state.live.scope.configured, true);
  assert.equal(state.live.registry.count, 1);
  assert.equal(state.live.registry.outOfScopeCount, 2);
  assert.deepEqual(state.live.registry.workspaces.map((workspace) => workspace.workspaceId), ['ws-allowed']);
  assert.deepEqual(state.live.agents.agents.map((agent) => agent.sessionId), ['session-allowed']);
  assert.equal(state.live.agents.outOfScopeCount, 2);

  const serializedLive = JSON.stringify(state.live);
  for (const sensitive of [sibling, other, 'ws-sibling-secret', 'ws-other-secret', 'session-sibling-secret', 'session-other-secret']) {
    assert.ok(!serializedLive.includes(sensitive), `scope 过滤后的 live 不得包含：${sensitive}`);
  }
});
