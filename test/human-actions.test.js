import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Readable } from 'node:stream'
import { createBoardStore } from '../src/store.js'
import { buildToolDefinitions } from '../src/tools.js'
import { boardAdmission, createHumanActionApi, createHumanActionHandler, MAX_HUMAN_BODY_BYTES } from '../src/human-actions.js'

async function fixture(t) {
  const root = await mkdtemp(join(tmpdir(), 'tb-human-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  const store = createBoardStore(root, { audit: true })
  return { root, store, act: createHumanActionApi(store) }
}
function connection() {
  const browserPeer = { principal: { kind: 'owner' } }
  return { browserPeer, admit: () => ({ peer: browserPeer }) }
}
async function request(handler, body, options = {}) {
  const bytes = typeof body === 'string' ? body : JSON.stringify(body)
  const req = Readable.from(options.chunks ?? [Buffer.from(bytes)])
  req.method = options.method ?? 'POST'
  req.headers = { host: '127.0.0.1:3081', origin: 'http://127.0.0.1:3081', 'content-type': 'application/json', ...options.headers }
  const res = { writeHead(status, headers) { this.status = status; this.headers = headers }, end(body) { this.body = JSON.parse(body) } }
  await handler(req, res)
  return res
}

test('human create and legal move persist through store reload with human audit attribution', async t => {
  const { root, store, act } = await fixture(t)
  const created = await act({ action: 'create', args: { title: 'A real UI task', priority: 'high' } })
  assert.equal(created.body.ok, true)
  assert.equal(created.body.payload.createdBy, 'human')
  const task = created.body.payload
  const moved = await act({ action: 'move', args: { id: task.id, expectedVersion: task.version, toStatus: 'in_progress' } })
  assert.equal(moved.body.ok, true)
  const reloaded = await createBoardStore(root).read()
  assert.equal(reloaded.revision, 2)
  assert.equal(reloaded.tasks[0].status, 'in_progress')
  assert.equal(reloaded.tasks[0].version, 2)
  const events = await store.readAudit()
  assert.equal(events.events.length, 2)
  assert.ok(events.events.every(event => event.actor === 'human:web' && event.session === null))
})

test('update and cancel reuse the domain handler and versioned commit', async t => {
  const { act, store } = await fixture(t)
  const task = (await act({ action: 'create', args: { title: 'Old' } })).body.payload
  const update = await act({ action: 'update', args: { id: task.id, expectedVersion: 1, patch: { title: 'New' } } })
  assert.equal(update.body.payload.title, 'New')
  const cancel = await act({ action: 'cancel', args: { id: task.id, expectedVersion: 2 } })
  assert.equal(cancel.body.payload.status, 'cancelled')
  assert.equal((await store.read()).revision, 3)
})

test('missing and invalid expectedVersion fail before any commit', async t => {
  const { act, store } = await fixture(t)
  for (const action of ['move', 'update', 'cancel']) for (const expectedVersion of [undefined, null, false, 0, -1, 1.5, '1']) {
    const result = await act({ action, args: { id: 'not-reached', ...(expectedVersion === undefined ? {} : { expectedVersion }), ...(action === 'update' ? { patch: { title: 'x' } } : {}) } })
    assert.equal(result.body.error.code, 'EXPECTED_VERSION_REQUIRED')
  }
  assert.equal((await store.read()).revision, 0)
})

test('version conflict and illegal transitions preserve board revision and task bytes', async t => {
  const { act, store } = await fixture(t)
  const task = (await act({ action: 'create', args: { title: 'Guarded' } })).body.payload
  const before = await store.read()
  const conflict = await act({ action: 'move', args: { id: task.id, expectedVersion: 5, toStatus: 'in_progress' } })
  assert.equal(conflict.status, 409)
  assert.equal(conflict.body.error.code, 'VERSION_CONFLICT')
  const illegal = await act({ action: 'move', args: { id: task.id, expectedVersion: 1, toStatus: 'done' } })
  assert.equal(illegal.body.error.code, 'ILLEGAL_TRANSITION')
  const unknown = await act({ action: 'move', args: { id: task.id, expectedVersion: 1, toStatus: 'magic' } })
  assert.equal(unknown.body.error.code, 'UNKNOWN_STATUS')
  assert.deepEqual(await store.read(), before)
})

test('human channel retains the active-task WIP guard', async t => {
  const { act, store } = await fixture(t)
  const one = (await act({ action: 'create', args: { title: 'one' } })).body.payload
  const two = (await act({ action: 'create', args: { title: 'two' } })).body.payload
  await act({ action: 'move', args: { id: one.id, expectedVersion: 1, toStatus: 'in_progress' } })
  const before = await store.read()
  const rejected = await act({ action: 'move', args: { id: two.id, expectedVersion: 1, toStatus: 'in_progress' } })
  assert.equal(rejected.body.error.code, 'ACTIVE_LIMIT')
  assert.deepEqual(await store.read(), before)
})

test('unknown actions, caller identities, arbitrary fields and patch identity spoofing are rejected', async t => {
  const { act, store } = await fixture(t)
  for (const body of [null, [], { action: 'delete', args: {} }, { action: 'constructor', args: {} }, { action: 'create', args: { title: 'x' }, actor: 'human' }, { action: 'create', args: { title: 'x', createdBy: 'owner' } }, { action: 'create', args: { title: 'x', session: 'fake' } }, { action: 'update', args: { id: 'x', expectedVersion: 1, patch: { createdBy: 'human' } } }, { action: 'cancel', args: [] }]) {
    assert.equal((await act(body)).body.ok, false)
  }
  assert.equal((await store.read()).revision, 0)
})

test('official admission rejects missing provider, unauthed, non-owner and API operator human writes', () => {
  assert.equal(boardAdmission({}, null).status, 503)
  assert.equal(boardAdmission({}, { browserPeer: {}, admit: () => ({ rejection: 401 }) }).status, 401)
  assert.equal(boardAdmission({}, { browserPeer: {}, admit: () => ({ rejection: 403 }) }).status, 403)
  assert.equal(boardAdmission({}, { browserPeer: {}, admit: () => ({ peer: { principal: { kind: 'external' } } }) }).status, 403)
  assert.equal(boardAdmission({}, { browserPeer: {}, admit: () => ({ peer: { principal: { kind: 'owner' } } }) }, true).body.error.code, 'HUMAN_CHANNEL_REQUIRED')
})

test('HTTP human channel accepts authenticated same-origin JSON, rejects method and origin mistakes', async t => {
  const { store } = await fixture(t)
  const handle = createHumanActionHandler(store, connection())
  const body = { action: 'create', args: { title: 'From browser' } }
  assert.equal((await request(handle, body)).body.ok, true)
  for (const origin of ['http://evil.invalid', 'null', undefined, 'http://127.0.0.1:3082', 'https://127.0.0.1:3081']) {
    const result = await request(handle, body, { headers: { origin } })
    assert.equal(result.status, 403)
    assert.equal(result.body.error.code, 'ORIGIN_REJECTED')
  }
  assert.equal((await request(handle, body, { method: 'GET' })).status, 405)
  assert.equal((await request(handle, body, { headers: { 'content-type': 'text/plain' } })).status, 415)
  assert.equal((await store.read()).revision, 1)
})

test('invalid JSON, invalid lengths and oversized declared or streamed bodies never commit', async t => {
  const { store } = await fixture(t)
  const handle = createHumanActionHandler(store, connection())
  assert.equal((await request(handle, '{broken')).body.error.code, 'INVALID_JSON')
  assert.equal((await request(handle, '{}', { headers: { 'content-length': 'bogus' } })).body.error.code, 'INVALID_BODY')
  assert.equal((await request(handle, '{}', { headers: { 'content-length': String(MAX_HUMAN_BODY_BYTES + 1) } })).status, 413)
  const large = Buffer.alloc(MAX_HUMAN_BODY_BYTES + 1, 'x')
  assert.equal((await request(handle, '', { chunks: [large.subarray(0, 20000), large.subarray(20000)] })).status, 413)
  assert.equal((await store.read()).revision, 0)
})

test('file errors expose only stable codes, never paths or error details', async () => {
  const act = createHumanActionApi({ commit() { throw Object.assign(new Error('secret /private/path'), { code: 'BOARD_IO', detail: { path: '/private/path' } }) } })
  const result = await act({ action: 'create', args: { title: 'x' } })
  assert.deepEqual(result.body, { ok: false, error: { code: 'BOARD_IO' } })
})

test('original Agent tool still rejects writes without an active Agent execution', async t => {
  const { store } = await fixture(t)
  const tool = buildToolDefinitions(store).find(tool => tool.name === 'task_create')
  const result = await tool.execute({ title: 'no Agent turn' }, {})
  assert.equal(result.error.code, 'TURN_REQUIRED')
  assert.equal((await store.read()).revision, 0)
})
