import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readFile, writeFile, mkdir } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createBoardStore } from '../src/store.js'
import { createHumanActionApi } from '../src/human-actions.js'
import { createExecutionBoardApi } from '../src/apply.js'
import { buildToolDefinitions } from '../src/tools.js'

async function setup() {
  const root = await mkdtemp(join(tmpdir(), 'task-status-history-'))
  const store = createBoardStore(root)
  return { root, store, act: createHumanActionApi(store) }
}
async function create(act, title = '可恢复任务') {
  const result = await act({ action: 'create', args: { title, description: '保留原说明', status: 'review' } })
  assert.equal(result.body.ok, true)
  return result.body.payload
}
async function move(act, task, status) {
  return act({ action: 'move', args: { id: task.id, expectedVersion: task.version, toStatus: status } })
}
function undo(act, task, change = task.statusHistory?.at(-1)?.id) {
  return act({ action: 'undo', args: { id: task.id, expectedVersion: task.version, changeId: change } })
}

test('state history lands with board truth even when optional audit is disabled', async () => {
  const { store, act, root } = await setup(), task = await create(act)
  assert.equal(task.statusHistory?.length, 1)
  const result = await move(act, task, 'done'), done = result.body.payload
  assert.equal(result.body.ok, true)
  const event = done.statusHistory.at(-1)
  assert.equal(event.kind, 'transition'); assert.equal(event.taskId, task.id)
  assert.equal(event.from.status, 'review'); assert.equal(event.to.status, 'done')
  assert.equal(event.from.version, 1); assert.equal(event.to.version, 2)
  assert.equal(event.actor, 'human:web'); assert.equal(event.operation, 'human_move')
  const reopened = await createBoardStore(root).read()
  assert.deepEqual(reopened.tasks[0].statusHistory, done.statusHistory)
  assert.deepEqual((await store.readAudit()).events, [])
})

test('undo restores the exact previous status as a new version and retains both records', async () => {
  const { act } = await setup(), task = await create(act)
  const done = (await move(act, task, 'done')).body.payload
  const result = await undo(act, done), restored = result.body.payload
  assert.equal(result.body.ok, true)
  assert.equal(restored.id, task.id); assert.equal(restored.status, 'review')
  assert.equal(restored.description, '保留原说明'); assert.equal(restored.version, 3)
  assert.equal(restored.statusHistory.length, 3)
  assert.deepEqual(restored.statusHistory.slice(0, 2), done.statusHistory)
  assert.equal(restored.statusHistory.at(-1).kind, 'undo')
  assert.equal(restored.statusHistory.at(-1).undoOf, done.statusHistory.at(-1).id)
})

test('failed transition and stale undo leave board bytes and history unchanged', async () => {
  const { store, act } = await setup(), task = await create(act)
  const done = (await move(act, task, 'done')).body.payload
  const before = await readFile(store.boardPath, 'utf8')
  assert.equal((await move(act, done, 'review')).body.error.code, 'ILLEGAL_TRANSITION')
  assert.equal((await undo(act, { ...done, version: 1 })).body.error.code, 'VERSION_CONFLICT')
  assert.equal(await readFile(store.boardPath, 'utf8'), before)
})

test('an intervening description edit is preserved and prevents blind undo', async () => {
  const { act, store } = await setup(), task = await create(act)
  const done = (await move(act, task, 'done')).body.payload
  const updated = (await act({ action: 'update', args: { id: done.id, expectedVersion: done.version, patch: { description: '后来修改的说明' } } })).body.payload
  const result = await undo(act, updated)
  assert.equal(result.body.ok, false); assert.equal(result.body.error.code, 'STATUS_UNDO_NOT_AVAILABLE')
  assert.equal((await store.read()).tasks[0].description, '后来修改的说明')
})

test('two concurrent undo requests commit only one compensation', async () => {
  const { root, act, store } = await setup(), task = await create(act)
  const done = (await move(act, task, 'done')).body.payload
  const other = createHumanActionApi(createBoardStore(root))
  const results = await Promise.all([undo(act, done), undo(other, done)])
  assert.equal(results.filter(r => r.body.ok).length, 1)
  assert.equal(results.find(r => !r.body.ok).body.error.code, 'VERSION_CONFLICT')
  assert.equal((await store.read()).tasks[0].statusHistory.filter(e => e.kind === 'undo').length, 1)
})

test('unknown or older event cannot roll back an unrelated transition', async () => {
  const { act, store } = await setup(), task = await create(act)
  const done = (await move(act, task, 'done')).body.payload
  for (const event of ['missing', task.statusHistory?.at(-1)?.id]) {
    assert.equal((await undo(act, done, event)).body.ok, false)
  }
  assert.equal((await store.read()).tasks[0].status, 'done')
})

test('restoring in_progress still obeys active capacity and does not move other tasks', async () => {
  const { act, store } = await setup()
  const a = (await act({ action: 'create', args: { title: '原执行中', status: 'in_progress' } })).body.payload
  const cancelled = (await act({ action: 'cancel', args: { id: a.id, expectedVersion: a.version } })).body.payload
  const b = (await act({ action: 'create', args: { title: '后来执行中', status: 'in_progress', assignee: 'different-agent' } })).body.payload
  const before = await readFile(store.boardPath, 'utf8')
  const result = await undo(act, cancelled)
  assert.equal(result.body.error.code, 'ACTIVE_LIMIT')
  assert.equal(await readFile(store.boardPath, 'utf8'), before)
  assert.equal((await store.read()).tasks.find(t => t.id === b.id).status, 'in_progress')
})

test('old tasks stay readable without invented earlier history', async () => {
  const { act, store } = await setup(), task = await create(act)
  const doc = await store.read(); delete doc.tasks[0].statusHistory
  await writeFile(store.boardPath, JSON.stringify(doc))
  const old = (await store.read()).tasks[0]
  assert.equal(Object.hasOwn(old, 'statusHistory'), false)
  const done = (await move(act, old, 'done')).body.payload
  assert.equal(done.statusHistory.length, 1)
  assert.equal(done.statusHistory[0].from.version, task.version)
  assert.equal(done.statusHistory[0].kind, 'transition')
})

test('ordinary edits do not fabricate state changes', async () => {
  const { act } = await setup(), task = await create(act)
  const result = await act({ action: 'update', args: { id: task.id, expectedVersion: task.version, patch: { description: '只改说明' } } })
  assert.deepEqual(result.body.payload.statusHistory, task.statusHistory)
})

test('client cannot inject history or choose an arbitrary rollback target', async () => {
  const { act } = await setup(), task = await create(act)
  for (const args of [
    { id: task.id, expectedVersion: task.version, patch: { statusHistory: [] } },
  ]) assert.equal((await act({ action: 'update', args })).body.ok, false)
  assert.equal((await act({ action: 'undo', args: { id: task.id, expectedVersion: task.version, changeId: 'x', toStatus: 'in_progress' } })).body.ok, false)
})

test('optional audit failure does not lose the atomically saved status history', async () => {
  const root = await mkdtemp(join(tmpdir(), 'task-status-audit-'))
  const store = createBoardStore(root, { audit: true }), act = createHumanActionApi(store)
  await mkdir(store.auditPath)
  const task = await create(act), done = (await move(act, task, 'done')).body.payload
  assert.equal(done.statusHistory.length, 2)
  assert.equal((await createBoardStore(root).read()).tasks[0].statusHistory.length, 2)
  assert.ok(store.report().some(item => item.code === 'BOARD_AUDIT_APPEND_FAILED'))
})

test('undo rechecks dependency readiness against the current dependency task', async () => {
  const { act, store } = await setup()
  const dependency = (await act({ action: 'create', args: { title: '依赖', status: 'done' } })).body.payload
  const running = (await act({ action: 'create', args: { title: '依赖方', status: 'in_progress', dependsOn: [dependency.id] } })).body.payload
  const cancelled = (await act({ action: 'cancel', args: { id: running.id, expectedVersion: running.version } })).body.payload
  assert.equal((await move(act, dependency, 'todo')).body.ok, true)
  const before = await readFile(store.boardPath, 'utf8')
  assert.equal((await undo(act, cancelled)).body.error.code, 'DEPENDENCY_BLOCKED')
  assert.equal(await readFile(store.boardPath, 'utf8'), before)
})

test('undo rechecks the target column WIP after policy changes', async () => {
  const { act, store } = await setup(), task = await create(act)
  const done = (await move(act, task, 'done')).body.payload
  await store.commit(snapshot => {
    snapshot.board.columns.find(column => column.id === 'review').wipLimit = 0
    return { ok: true, payload: null, tasks: snapshot.tasks }
  }, { op: 'test-policy' })
  assert.equal((await undo(act, done)).body.error.code, 'WIP_LIMIT')
  assert.equal((await store.read()).tasks[0].status, 'done')
})

test('execution adapter writes history while undo remains absent from Agent tools', async () => {
  const { store } = await setup(), execution = createExecutionBoardApi(store)
  const task = await execution.createTask({ title: '内部执行任务' })
  const moved = await execution.moveTask({ id: task.id, expectedVersion: task.version, toStatus: 'in_progress' })
  assert.equal(moved.statusHistory.at(-1).operation, 'execution_move')
  assert.equal(moved.statusHistory.at(-1).actor, 'agent:development-cycle')
  assert.ok(buildToolDefinitions(store).every(tool => !/undo/i.test(tool.name)))
})

test('an undo does not become a one-click redo of completion', async () => {
  const { act } = await setup(), task = await create(act)
  const done = (await move(act, task, 'done')).body.payload
  const restored = (await undo(act, done)).body.payload
  assert.equal((await undo(act, restored)).body.error.code, 'STATUS_UNDO_NOT_AVAILABLE')
})
