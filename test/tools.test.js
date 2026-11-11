import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createBoardStore } from '../src/store.js'
import {
  handleTaskCreate, handleTaskUpdate, handleTaskMove, handleTaskQuery, handleTaskCancel,
  buildToolDefinitions,
} from '../src/tools.js'

import { BOARD as board } from './helpers.js'
const task = (id, overrides = {}) => ({
  id, title: `task ${id}`, status: 'todo', column: 'todo', order: 0, priority: 'normal',
  assignee: 'agent', dependsOn: [], version: 1,
  createdBy: 'agent', createdAt: '2026-10-22T00:00:00.000Z', updatedAt: '2026-10-22T00:00:00.000Z',
  ...overrides,
})
const snap = (tasks = []) => ({ tasks, board })

async function freshStore() {
  const root = await mkdtemp(join(tmpdir(), 'tb-tools-'))
  return createBoardStore(root, { audit: true })
}
const exec = { agent: { session: { id: 'session-tools-test' } } }

// Pure handler layer: guard chain semantics preserved, plus next-tasks for the store commit.
test('handleTaskCreate returns payload and the next tasks array', () => {
  const res = handleTaskCreate(snap(), { title: 'New Task' }, true)
  assert.equal(res.ok, true)
  assert.ok(res.payload.id.startsWith('task_'))
  assert.equal(res.tasks.length, 1)
})

test('handleTaskCreate maps guard failures to the error envelope', () => {
  const res = handleTaskCreate(snap(), { title: '   ' }, true)
  assert.equal(res.ok, false)
  assert.equal(res.error.code, 'INVALID_FIELD')
  assert.equal(res.error.detail.field, 'title')
})

test('handleTaskUpdate rejects immutable fields and reports task-level version conflicts', () => {
  const state = snap([task('a')])
  const immutable = handleTaskUpdate(state, { id: 'a', expectedVersion: 1, patch: { id: 'b' } }, true)
  assert.equal(immutable.ok, false)
  assert.equal(immutable.error.code, 'IMMUTABLE_FIELD')
  const stale = handleTaskUpdate(state, { id: 'a', expectedVersion: 9, patch: { priority: 'high' } }, true)
  assert.equal(stale.error.code, 'VERSION_CONFLICT')
  const ok = handleTaskUpdate(state, { id: 'a', expectedVersion: 1, patch: { priority: 'high' } }, true)
  assert.equal(ok.ok, true)
  assert.equal(ok.payload.version, 2)
  assert.equal(ok.tasks[0].priority, 'high')
})

test('handleTaskMove supports single move and reorder; handleTaskCancel reaches cancelled', () => {
  const moved = handleTaskMove(snap([task('a')]), { id: 'a', expectedVersion: 1, toStatus: 'in_progress' }, true)
  assert.equal(moved.ok, true)
  assert.equal(moved.payload.status, 'in_progress')
  const reordered = handleTaskMove(snap([task('a'), task('b', { order: 1 })]), {
    column: 'todo', items: [{ id: 'a', order: 1, version: 1 }, { id: 'b', order: 0, version: 1 }],
  }, true)
  assert.equal(reordered.ok, true)
  assert.equal(reordered.payload.tasks.length, 2)
  const cancelled = handleTaskCancel(snap([task('a')]), { id: 'a', expectedVersion: 1 }, true)
  assert.equal(cancelled.ok, true)
  assert.equal(cancelled.payload.status, 'cancelled')
})

test('handleTaskQuery is read-only and aggregates', () => {
  const res = handleTaskQuery(snap([task('a'), task('b', { status: 'done', column: 'done', order: 0 })]), { status: 'todo' }, true)
  assert.equal(res.ok, true)
  assert.equal(res.payload.tasks.length, 1)
})

test('TURN_REQUIRED still precedes everything for out-of-turn writes', () => {
  const res = handleTaskCreate(snap(), { title: 'x' }, false)
  assert.equal(res.ok, false)
  assert.equal(res.error.code, 'TURN_REQUIRED')
})

// Store-backed tool layer.
test('tool definitions commit through the store and persist across instances', async () => {
  const store = await freshStore()
  const tools = buildToolDefinitions(store)
  assert.deepEqual(tools.map(t => t.name), ['task_create', 'task_update', 'task_move', 'task_query', 'task_cancel'])

  const create = tools.find(t => t.name === 'task_create')
  const res = await create.execute({ title: 'Persisted' }, exec)
  assert.equal(res.ok, true)
  assert.ok(res.payload.id.startsWith('task_'))

  // A NEW store instance over the same root sees the write — file is the truth, not memory.
  const reopened = createBoardStore(store.root)
  const query = tools.find(t => t.name === 'task_query')
  const seen = await query.execute({ status: 'todo' }, exec)
  assert.equal(seen.ok, true)
  assert.equal(seen.payload.tasks.length, 1)
  const doc = await reopened.read()
  assert.equal(doc.tasks[0].title, 'Persisted')
  assert.equal(doc.revision, 1)
})

test('guard failure over the store writes nothing; audit records only successes', async () => {
  const store = await freshStore()
  const tools = buildToolDefinitions(store)
  const move = tools.find(t => t.name === 'task_move')
  const res = await move.execute({ id: 'ghost', expectedVersion: 1, toStatus: 'done' }, exec)
  assert.equal(res.ok, false)
  assert.equal(res.error.code, 'TASK_NOT_FOUND')
  const doc = await store.read()
  assert.equal(doc.revision, 0)
  const tail = await store.readAudit()
  assert.deepEqual(tail.events, [])
})

test('model result envelope hides internal shapes (no event/task arrays leak)', async () => {
  const store = await freshStore()
  const tools = buildToolDefinitions(store)
  const create = tools.find(t => t.name === 'task_create')
  const res = await create.execute({ title: 'envelope' }, exec)
  assert.deepEqual(Object.keys(res).sort(), ['ok', 'payload'])
  assert.ok(!('tasks' in res) && !('event' in res))
})

test('file-level failure surfaces as the error envelope, not a throw', async () => {
  const store = await freshStore()
  const tools = buildToolDefinitions(store)
  const { writeFile } = await import('node:fs/promises')
  await store.commit(snap => handleTaskCreate(snap, { title: 'seed' }), { op: 'task_create' })
  await writeFile(store.boardPath, 'corrupt', 'utf8')
  await writeFile(store.bakPath, 'corrupt too', 'utf8')
  const create = tools.find(t => t.name === 'task_create')
  const res = await create.execute({ title: 'nope' }, exec)
  assert.equal(res.ok, false)
  assert.equal(res.error.code, 'BOARD_FILE_CORRUPT')
})
