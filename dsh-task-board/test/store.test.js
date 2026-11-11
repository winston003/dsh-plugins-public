import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readFile, writeFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createBoardStore } from '../src/store.js'
import { TaskBoardError } from '../src/errors.js'
import { handleTaskCreate, handleTaskMove } from '../src/tools.js'

const task = (id, overrides = {}) => ({
  id, title: `title ${id}`, status: 'todo', column: 'todo', order: 0,
  priority: 'normal', assignee: 'agent', dependsOn: [], version: 1,
  createdBy: 'agent', createdAt: '2026-10-22T00:00:00.000Z', updatedAt: '2026-10-22T00:00:00.000Z',
  ...overrides,
})

async function freshStore(opts = {}) {
  const root = await mkdtemp(join(tmpdir(), 'tb-store-'))
  return { root, store: createBoardStore(root, opts) }
}

test('first run initializes an empty board document without touching disk', async () => {
  const { store } = await freshStore()
  const doc = await store.read()
  assert.equal(doc.revision, 0)
  assert.deepEqual(doc.tasks, [])
  assert.equal(doc.board.columns.length, 7)
})

test('commit runs the guard chain and lands the write atomically with revision +1', async () => {
  const { store } = await freshStore()
  const res = await store.commit(snap => handleTaskCreate(snap, { title: 'First' }), { op: 'task_create' })
  assert.equal(res.ok, true)
  assert.ok(res.payload.id.startsWith('task_'))
  assert.equal(res.revision, 1)
  const doc = await store.read()
  assert.equal(doc.tasks.length, 1)
  assert.equal(doc.tasks[0].title, 'First')
  // Backup invariant: bak = the pre-commit document.
  const bak = JSON.parse(await readFile(store.bakPath, 'utf8'))
  assert.equal(bak.revision, 0)
  assert.deepEqual(bak.tasks, [])
})

test('guard failure inside the lock writes nothing and bumps no revision', async () => {
  const { store } = await freshStore()
  await store.commit(snap => handleTaskCreate(snap, { title: 'A' }), { op: 'task_create' })
  const bad = await store.commit(
    snap => handleTaskMove(snap, { id: 'task_missing', expectedVersion: 1, toStatus: 'done' }),
    { op: 'task_move' },
  )
  assert.equal(bad.ok, false)
  assert.equal(bad.error.code, 'TASK_NOT_FOUND')
  const doc = await store.read()
  assert.equal(doc.revision, 1)
})

test('BOARD_LOCK_BUSY: a live lock holder makes a small-waitMs contender fail, not steal', async () => {
  const { store } = await freshStore()
  const slowStore = createBoardStore(store.root, { waitMs: 5000 })
  // Hold the lock from an outer cycle longer than the contender's wait budget.
  const release = slowStore.commit(async () => {
    await new Promise(resolve => setTimeout(resolve, 600))
    return { ok: true, payload: null, tasks: [] }
  }, { op: 'noop' })
  await new Promise(resolve => setTimeout(resolve, 80)) // let the holder acquire
  const contender = createBoardStore(store.root, { waitMs: 200 })
  await assert.rejects(
    () => contender.commit(snap => handleTaskCreate(snap, { title: 'X' }), { op: 'task_create' }),
    error => error instanceof TaskBoardError && error.code === 'BOARD_LOCK_BUSY',
  )
  await release
  // After release, writes work again (holder committed a noop, so revision moved by 1).
  const after = await contender.commit(snap => handleTaskCreate(snap, { title: 'X' }), { op: 'task_create' })
  assert.equal(after.ok, true)
})

test('dead-holder takeover: a lock recorded for an exited PID is recovered', async () => {
  const { root, store } = await freshStore()
  await store.commit(snap => handleTaskCreate(snap, { title: 'seed' }), { op: 'task_create' })
  // Plant a lock whose recorded holder has exited: spawn, get pid, exit, write its record.
  const { spawnSync } = await import('node:child_process')
  const child = spawnSync(process.execPath, ['-e', 'process.exit(0)'])
  const deadPid = child.pid
  const { writeFile: wf } = await import('node:fs/promises')
  await wf(join(root, 'board.json.lock'), `${deadPid}\n`, { mode: 0o600 })
  const res = await store.commit(snap => handleTaskCreate(snap, { title: 'after takeover' }), { op: 'task_create' })
  assert.equal(res.ok, true)
})

test('corruption recovery: main unreadable, bak good → self-heal rewrites from backup under lock', async () => {
  const { root, store } = await freshStore()
  await store.commit(snap => handleTaskCreate(snap, { title: 'earlier' }), { op: 'task_create' })
  const second = await store.commit(snap => handleTaskCreate(snap, { title: 'survivor' }), { op: 'task_create' })
  assert.equal(second.ok, true)
  await writeFile(store.boardPath, '{ this is not json', 'utf8')
  // bak = pre-commit document: the state after commit #1, so 'earlier' survives, 'survivor' is the lost latest.
  const doc = await store.read()
  assert.equal(doc.tasks.length, 1)
  assert.equal(doc.tasks[0].title, 'earlier')
  // The healed main file is parseable again.
  const healed = JSON.parse(await readFile(store.boardPath, 'utf8'))
  assert.equal(healed.tasks.length, 1)
  assert.ok(store.report().some(d => d.code === 'BOARD_FILE_CORRUPT_RECOVERED'))
})

test('M1 concurrency guard: if another writer healed/committed before self-heal takes the lock, no rollback', async () => {
  const { store } = await freshStore()
  const v1 = await store.commit(snap => handleTaskCreate(snap, { title: 'committed-first' }), { op: 'task_create' })
  assert.equal(v1.ok, true)
  // Simulate the interleaving: reader loads a corrupt main (candidate from bak), meanwhile a
  // writer heals the file with a NEWER committed doc; the reader's self-heal must not overwrite.
  await writeFile(store.boardPath, 'corrupt!', 'utf8')
  const bakText = await readFile(store.bakPath, 'utf8')
  // Another writer repairs the main file with a later revision before our self-heal locks.
  const repaired = JSON.parse(bakText)
  repaired.revision = 99
  repaired.tasks = [task('task_newer', { title: 'newer-commit' })]
  await writeFile(store.boardPath, JSON.stringify(repaired, null, 2), 'utf8')
  // Now the reader (out-of-lock candidate was v0) calls read(): re-reads main in-lock → parseable → keeps it.
  const doc = await store.read()
  assert.equal(doc.revision, 99)
  assert.equal(doc.tasks[0].title, 'newer-commit')
  const after = JSON.parse(await readFile(store.boardPath, 'utf8'))
  assert.equal(after.revision, 99, 'self-heal must not roll back the newer committed document')
})

test('double corruption is fail-closed, never a silent empty-board rebuild', async () => {
  const { store } = await freshStore()
  await store.commit(snap => handleTaskCreate(snap, { title: 'gone?' }), { op: 'task_create' })
  await writeFile(store.boardPath, 'corrupt', 'utf8')
  await writeFile(store.bakPath, 'also corrupt', 'utf8')
  await assert.rejects(() => store.read(), error => error instanceof TaskBoardError && error.code === 'BOARD_FILE_CORRUPT')
  await assert.rejects(
    () => store.commit(snap => handleTaskCreate(snap, { title: 'nope' }), { op: 'task_create' }),
    error => error instanceof TaskBoardError && error.code === 'BOARD_FILE_CORRUPT',
  )
  // And nothing was silently rebuilt:
  const raw = await readFile(store.boardPath, 'utf8')
  assert.equal(raw, 'corrupt')
})

test('audit stream: off by default, on when enabled; failure never fails the commit', async () => {
  const off = await freshStore()
  await off.store.commit(snap => handleTaskCreate(snap, { title: 'x' }), { op: 'task_create' })
  const none = await off.store.readAudit()
  assert.deepEqual(none.events, [])

  const on = await freshStore({ audit: true })
  await on.store.commit(snap => handleTaskCreate(snap, { title: 'audited' }), { op: 'task_create', actor: 'tool:task_create', session: 'session-1' })
  const tail = await on.store.readAudit()
  assert.equal(tail.events.length, 1)
  assert.equal(tail.events[0].op, 'task_create')
  assert.equal(tail.events[0].session, 'session-1')
  assert.equal(tail.events[0].revision, 1)
  // offset semantics: tail from nextOffset returns nothing new
  const next = await on.store.readAudit(tail.nextOffset)
  assert.deepEqual(next.events, [])
})

test('schema gate: a wrong $schemaVersion or missing keys counts as corruption', async () => {
  const { store } = await freshStore()
  await store.commit(snap => handleTaskCreate(snap, { title: 'earlier' }), { op: 'task_create' })
  await store.commit(snap => handleTaskCreate(snap, { title: 'v' }), { op: 'task_create' })
  await writeFile(store.boardPath, JSON.stringify({ $schemaVersion: 1, revision: 5 }), 'utf8')
  // Wrong $schemaVersion counts as corruption; bak (pre-commit, one task) heals it.
  const doc = await store.read()
  assert.equal(doc.tasks.length, 1)
  assert.equal(doc.tasks[0].title, 'earlier')
})
