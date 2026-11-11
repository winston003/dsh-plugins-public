import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, stat, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { apply, createReadApi, name, inject } from '../src/apply.js'
import { createBoardStore } from '../src/store.js'
import { TRANSITIONS } from '../src/state-machine.js'
import { PRIORITIES } from '../src/constants.js'

async function freshRoot() {
  return mkdtemp(join(tmpdir(), 'tb-apply-'))
}

function mockCtx() {
  const registrations = []
  const injections = []
  return {
    ctx: {
      tools: { register: definition => registrations.push({ kind: 'tool', definition }) },
      effect: () => () => {},
      inject: (services, handler) => injections.push({ services, handler }),
      logger: { warn: () => {} },
    },
    registrations,
    injections,
  }
}

test('plugin contract: name/inject unchanged by M3 (no sessionProjections)', () => {
  assert.equal(name, 'task-board')
  assert.deepEqual(inject, ['tools'])
})

test('apply registers the five tools against the store and preloads the board', async () => {
  const root = await freshRoot()
  const { ctx, registrations } = mockCtx()
  const handles = apply(ctx, { root })
  const doc = await handles.ready
  assert.equal(doc.revision, 0)
  assert.equal(registrations.filter(r => r.kind === 'tool').length, 5)
  assert.ok(registrations.every(r => typeof r.definition.execute === 'function'))
  // Root must exist after apply (withFileLock parent-dir precondition, spec §10-9).
  assert.ok(await stat(root).then(() => true, () => false))
})

test('webServer half registers only when the service exists, via dynamic inject', async () => {
  const root = await freshRoot()
  const routes = []
  const { ctx, injections } = mockCtx()
  apply(ctx, { root })
  // headless profile: no webServer service injection callback still deferred — nothing mounted, no crash.
  assert.equal(injections.length, 1)
  assert.deepEqual(injections[0].services, ['webServer', 'connection'])

  // web profile: bare HTTP routes require the official connection service too.
  const peer = { principal: { kind: 'owner' } }
  const webCtx = { webServer: { register: route => routes.push(route) }, connection: { browserPeer: peer, admit: () => ({ peer }) }, effect: () => () => {} }
  injections[0].handler(webCtx)
  assert.deepEqual(routes.map(r => r.path), ['/api/task-board/board', '/api/task-board/events', '/api/task-board/watch', '/api/task-board/action'])
  assert.ok(routes.every(r => r.kind === 'exact'))
})

test('read api: ETag = revision, If-None-Match short-circuits to 304', async () => {
  const store = createBoardStore(await freshRoot())
  await store.commit(() => ({ ok: true, payload: { done: true }, tasks: [{ id: 't', title: 'x' }] }), { op: 'seed' })
  const api = createReadApi(store)
  const first = await api.board({})
  assert.equal(first.status, 200)
  assert.equal(first.etag, '"r1"')
  assert.equal(first.body.revision, 1)
  assert.deepEqual(first.body.ui, { transitions: TRANSITIONS, priorities: PRIORITIES, statusHistoryVersion: 1, undoStatus: true })
  assert.equal(Object.hasOwn(JSON.parse(await readFile(store.boardPath, 'utf8')), 'ui'), false)
  const cached = await api.board({ 'if-none-match': '"r1"' })
  assert.equal(cached.status, 304)
  assert.equal(cached.body, null)
})

test('fresh-root web mount waits for initialization before attaching directory watch', async t => {
  const parent = await freshRoot()
  t.after(() => rm(parent, { recursive: true, force: true }))
  const root = join(parent, 'not-created-yet')
  const { ctx, injections } = mockCtx()
  const handles = apply(ctx, { root })
  const cleanups = []
  let routesDisposed = 0
  const peer = { principal: { kind: 'owner' } }
  assert.doesNotThrow(() => injections[0].handler({
    webServer: { register() { return () => { routesDisposed++ } } }, connection: { browserPeer: peer, admit: () => ({ peer }) },
    effect: fn => { cleanups.push(fn()); return () => {} },
  }))
  await handles.ready
  await Promise.resolve()
  cleanups.forEach(clean => clean())
  assert.equal(routesDisposed, 4)
  assert.ok(await stat(root))
})

test('all exact read and SSE routes reject unadmitted requests before data access', async () => {
  const { ctx, injections } = mockCtx()
  const handles = apply(ctx, { root: await freshRoot() })
  await handles.ready
  const routes = []
  const cleanups = []
  injections[0].handler({
    webServer: { register: route => routes.push(route) },
    connection: { browserPeer: {}, admit: () => ({ rejection: 401 }) },
    effect: fn => { cleanups.push(fn()); return () => {} },
  })
  for (const route of routes.filter(route => route.path !== '/api/task-board/action')) {
    const response = { writeHead(status) { this.status = status }, end(body) { this.body = body } }
    await route.handler({ method: 'GET', headers: {}, url: route.path }, response)
    assert.equal(response.status, 401, route.path)
    assert.equal(JSON.parse(response.body).error.code, 'AUTH_REQUIRED')
  }
  cleanups.forEach(clean => clean())
})

test('read api: events tail honours byte offsets', async () => {
  const store = createBoardStore(await freshRoot(), { audit: true })
  await store.commit(() => ({ ok: true, payload: null, tasks: [] }), { op: 'one' })
  await store.commit(() => ({ ok: true, payload: null, tasks: [] }), { op: 'two' })
  const api = createReadApi(store)
  const all = await api.events(0)
  assert.equal(all.body.events.length, 2)
  const tail = await api.events(all.body.nextOffset)
  assert.deepEqual(tail.body.events, [])
})

test('apply passes config through: audit flag reaches the store', async () => {
  const root = await freshRoot()
  const { ctx } = mockCtx()
  const handles = apply(ctx, { root, audit: true })
  await handles.ready
  await handles.store.commit(() => ({ ok: true, payload: null, tasks: [] }), { op: 'flagged' })
  const tail = await handles.store.readAudit()
  assert.equal(tail.events.length, 1)
  assert.equal(tail.events[0].op, 'flagged')
})
