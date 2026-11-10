import assert from 'node:assert/strict';
import test from 'node:test';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { apply } from '../index.js';

async function setup(t, { scoped = true, followupToken = 'assistant-secret' } = {}) {
  const dataRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'tower-http-contract-'));
  const cleanups = [];
  let handler;
  const webServer = {
    getOrigin: () => 'http://127.0.0.1:3092',
    register(route) { handler = route.handler; return () => {}; },
  };
  const registry = {
    list: () => [{ id: 'ws-a', path: '/workspace/a', title: 'A', sessionIds: ['s1'], createdAt: null, updatedAt: null, status: async () => 'ok' }],
  };
  const agents = { list: () => [{ id: 's1' }] };
  const ctx = {
    webServer,
    get(name) {
      if (name === 'webServer') return webServer;
      if (name === 'workspaceRegistry') return registry;
      if (name === 'agents') return agents;
      if (name === 'connection') return { requestRejection: () => null };
      return undefined;
    },
    provide() {},
    effect(fn) { const cleanup = fn(); if (typeof cleanup === 'function') cleanups.push(cleanup); },
  };
  t.after(async () => {
    for (const cleanup of cleanups.reverse()) cleanup();
    await fs.rm(dataRoot, { recursive: true, force: true });
  });
  await apply(ctx, {
    allowedRoots: scoped ? ['/workspace'] : null,
    followupToken,
    dataRoot,
  });
  assert.equal(typeof handler, 'function');

  return async function request(method, route, { body, headers = {} } = {}) {
    const req = {
      method,
      url: `/dsh-tower${route}`,
      headers: { ...headers, ...(body ? { 'content-type': 'application/json' } : {}) },
      async *[Symbol.asyncIterator]() { if (body) yield Buffer.from(JSON.stringify(body)); },
    };
    let status = 0;
    let payload = null;
    const res = {
      headersSent: false,
      writeHead(value) { status = value; this.headersSent = true; },
      end(chunk) { payload = chunk ? JSON.parse(chunk) : null; },
    };
    await handler(req, res);
    return { status, body: payload };
  };
}

test('HTTP：scope 未配置时完整数据面关闭，ping 不含路径', async (t) => {
  const request = await setup(t, { scoped: false });
  const ping = await request('GET', '/api/ping');
  assert.equal(ping.status, 200);
  assert.equal(ping.body.sourceRoot, undefined);
  assert.equal(ping.body.dataRoot, undefined);
  for (const route of ['/api/state', '/api/tower/state', '/api/review/state', '/api/mapping', '/api/followups']) {
    const response = await request('GET', route);
    assert.equal(response.status, 403, route);
    assert.equal(response.body.error, 'scope_unconfigured', route);
  }
});

test('HTTP：页面令牌不能写助理回执，独立通道才可写且只追加', async (t) => {
  const request = await setup(t);
  const state = await request('GET', '/api/state');
  assert.equal(state.status, 200);
  assert.ok(state.body.writeToken);
  assert.equal(state.body.followupToken, undefined);
  const input = { origin: 'personal-agent', status: 'note', summary: 'HTTP 契约测试回执', requestId: 'fu-http-contract-1' };
  const pageWrite = await request('POST', '/api/followups', {
    body: input,
    headers: { 'x-dsh-tower-token': state.body.writeToken },
  });
  assert.equal(pageWrite.status, 403);
  assert.equal(pageWrite.body.error, 'followup_token_refused');
  const assistantWrite = await request('POST', '/api/followups', {
    body: input,
    headers: { 'x-dsh-tower-followup-token': 'assistant-secret' },
  });
  assert.equal(assistantWrite.status, 200);
  assert.equal(assistantWrite.body.written, true);
  const duplicate = await request('POST', '/api/followups', {
    body: input,
    headers: { 'x-dsh-tower-followup-token': 'assistant-secret' },
  });
  assert.equal(duplicate.status, 200);
  assert.equal(duplicate.body.duplicate, true);
  const list = await request('GET', '/api/followups');
  assert.equal(list.body.count, 1);
});

test('HTTP：Canvas 投影包含逐层数组与未分配 Session，不包含硬编码交付物', async (t) => {
  const request = await setup(t);
  const response = await request('GET', '/api/tower/state');
  assert.equal(response.status, 200);
  assert.equal(response.body.liveMode, 'snapshot-on-load');
  assert.deepEqual(response.body.sessions, []);
  assert.deepEqual(response.body.unassignedSessions.map((row) => row.sessionId), ['s1']);
  assert.equal(response.body.deliverablesStatus, '4173-review-archive');
  for (const tower of response.body.towers) {
    for (const floor of tower.floorMeta) {
      assert.ok(Array.isArray(floor.sessions));
      assert.ok(Array.isArray(floor.documents));
      assert.ok(Array.isArray(floor.activity));
      for (const doc of floor.documents) {
        assert.equal(doc.provenance, '4173-review-archive');
        assert.equal(doc.producedBySessionId, null);
      }
    }
  }
});
