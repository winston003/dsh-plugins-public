import test from 'node:test'
import assert from 'node:assert/strict'
import { BOARD, task } from './helpers.js'
import {
  moveTask,
  updateTask,
  createTask,
  cancelTask,
  queryTasks,
  reorderColumn,
  assertBoardWithinCap,
} from '../src/board.js'
import { TaskBoardError } from '../src/errors.js'

test('stale expectedVersion is rejected with exact detail', () => {
  const tasks = [task('a')]
  assert.throws(
    () => moveTask(tasks, BOARD, { id: 'a', expectedVersion: 9, toStatus: 'in_progress' }),
    error => {
      assert.ok(error instanceof TaskBoardError)
      assert.equal(error.code, 'VERSION_CONFLICT')
      assert.deepEqual(error.detail, { id: 'a', expectedVersion: 9, actualVersion: 1 })
      return true
    }
  )
})

test('illegal transition is rejected with from/to detail', () => {
  const tasks = [task('a')]
  assert.throws(
    () => moveTask(tasks, BOARD, { id: 'a', expectedVersion: 1, toStatus: 'done' }),
    error => {
      assert.ok(error instanceof TaskBoardError)
      assert.equal(error.code, 'ILLEGAL_TRANSITION')
      assert.deepEqual(error.detail, { from: 'todo', to: 'done' })
      return true
    }
  )
})

test('column must accept the target status', () => {
  const tasks = [task('a')]
  assert.throws(
    () => moveTask(tasks, BOARD, { id: 'a', expectedVersion: 1, toStatus: 'in_progress', toColumn: 'done' }),
    error => error.code === 'COLUMN_STATUS_MISMATCH' && error.detail.columnId === 'done' && error.detail.status === 'in_progress'
  )
})

test('WIP limit is enforced per column with detail', () => {
  const board = { id: 'b', columns: [{ id: 'review', name: 'Review', statuses: ['review'], wipLimit: 1 }] }
  const tasks = [
    task('a', { status: 'review', column: 'review' }),
    task('b', { status: 'in_progress', column: 'in_progress' }),
  ]
  assert.throws(
    () => moveTask(tasks, board, { id: 'b', expectedVersion: 1, toStatus: 'review', toColumn: 'review' }),
    error => error.code === 'WIP_LIMIT' && error.detail.columnId === 'review' && error.detail.limit === 1 && error.detail.count === 1
  )
})

test('active limit is strictly 1: hardcoded, no configuration override', () => {
  const tasks = [task('a'), task('b', { order: 1 })]
  const first = moveTask(tasks, BOARD, { id: 'a', expectedVersion: 1, toStatus: 'in_progress', toColumn: 'in_progress' })
  assert.throws(
    () => moveTask(first, BOARD, { id: 'b', expectedVersion: 1, toStatus: 'in_progress', toColumn: 'in_progress', order: 1 }),
    error => {
      assert.equal(error.code, 'ACTIVE_LIMIT')
      assert.deepEqual(error.detail, { limit: 1, active: 1 })
      return true
    }
  )
})

test('cancelled dependency is considered satisfied (prevents deadlocks)', () => {
  const tasks = [
    task('dep', { status: 'cancelled', column: 'cancelled' }),
    task('child', { dependsOn: ['dep'] }),
  ]
  assert.doesNotThrow(() => {
    moveTask(tasks, BOARD, { id: 'child', expectedVersion: 1, toStatus: 'in_progress' })
  })
})

test('unfinished todo/blocked dependency blocks in_progress with no override switch', () => {
  const tasks = [task('dep', { status: 'todo' }), task('child', { dependsOn: ['dep'] })]
  assert.throws(
    () => moveTask(tasks, BOARD, { id: 'child', expectedVersion: 1, toStatus: 'in_progress' }),
    error => error.code === 'DEPENDENCY_BLOCKED' && Array.isArray(error.detail.dependsOn)
  )
})

test('order clash inside one column is rejected', () => {
  const tasks = [task('a'), task('b', { order: 5 })]
  assert.throws(
    () => moveTask(tasks, BOARD, { id: 'a', expectedVersion: 1, order: 5 }),
    error => error.code === 'ORDER_CONFLICT' && error.detail.columnId === 'todo' && error.detail.order === 5
  )
})

test('moveTask does not mutate its input', () => {
  const tasks = [task('a')]
  const snapshot = structuredClone(tasks)
  moveTask(tasks, BOARD, { id: 'a', expectedVersion: 1, toStatus: 'in_progress' })
  assert.deepEqual(tasks, snapshot)
})

test('createTask validates title, priority, assignee, due and throws INVALID_FIELD', () => {
  assert.throws(() => createTask({ title: '  ' }), error => error.code === 'INVALID_FIELD' && error.detail.field === 'title')
  assert.throws(() => createTask({ title: ' padded ' }), error => error.code === 'INVALID_FIELD' && error.detail.field === 'title')
  assert.throws(() => createTask({ title: 'ok', priority: 'critical' }), error => error.code === 'INVALID_FIELD' && error.detail.field === 'priority')
  assert.throws(() => createTask({ title: 'ok', assignee: '   ' }), error => error.code === 'INVALID_FIELD' && error.detail.field === 'assignee')
  assert.throws(() => createTask({ title: 'ok', due: 'not-a-date' }), error => error.code === 'INVALID_FIELD' && error.detail.field === 'due')
})

test('createTask generates server UUID and defaults order to max+1 in column', () => {
  const t1 = createTask({ title: 'First' })
  assert.ok(t1.id.startsWith('task_'))
  assert.equal(t1.order, 0)
  assert.equal(t1.version, 1)

  const res = createTask([t1], BOARD, { title: 'Second' })
  const t2 = res.task
  assert.ok(t2.id.startsWith('task_'))
  assert.notEqual(t1.id, t2.id)
  assert.equal(t2.order, 1)
  assert.equal(res.tasks.length, 2)
})

test('updateTask enforces patch whitelist and rejects immutable fields', () => {
  const tasks = [task('a')]
  assert.throws(
    () => updateTask(tasks, BOARD, { id: 'a', expectedVersion: 1, patch: { id: 'b' } }),
    error => error.code === 'IMMUTABLE_FIELD' && error.detail.field === 'id'
  )
  assert.throws(
    () => updateTask(tasks, BOARD, { id: 'a', expectedVersion: 1, patch: { version: 2 } }),
    error => error.code === 'IMMUTABLE_FIELD' && error.detail.field === 'version'
  )
  assert.throws(
    () => updateTask(tasks, BOARD, { id: 'a', expectedVersion: 1, patch: { custom_unknown: true } }),
    error => error.code === 'INVALID_FIELD' && error.detail.field === 'custom_unknown'
  )

  const updated = updateTask(tasks, BOARD, { id: 'a', expectedVersion: 1, patch: { priority: 'urgent', title: 'new title' } })
  assert.equal(updated[0].priority, 'urgent')
  assert.equal(updated[0].title, 'new title')
  assert.equal(updated[0].version, 2)
})

test('cancelTask moves task to cancelled column', () => {
  const tasks = [task('a')]
  const cancelled = cancelTask(tasks, BOARD, { id: 'a', expectedVersion: 1 })
  assert.equal(cancelled[0].status, 'cancelled')
  assert.equal(cancelled[0].column, 'cancelled')
  assert.equal(cancelled[0].version, 2)
})

test('reorderColumn atomically updates orders and versions, rejecting version gap', () => {
  const tasks = [task('a', { order: 0, version: 1 }), task('b', { order: 1, version: 1 })]
  // Stale version on b
  assert.throws(
    () => reorderColumn(tasks, BOARD, {
      column: 'todo',
      items: [{ id: 'a', order: 1, version: 1 }, { id: 'b', order: 0, version: 9 }],
    }),
    error => error.code === 'VERSION_GAP' && error.detail.id === 'b'
  )

  // Duplicate order inside reorder request
  assert.throws(
    () => reorderColumn(tasks, BOARD, {
      column: 'todo',
      items: [{ id: 'a', order: 1, version: 1 }, { id: 'b', order: 1, version: 1 }],
    }),
    error => error.code === 'ORDER_CONFLICT' && error.detail.order === 1
  )

  // Success atomic reorder
  const reordered = reorderColumn(tasks, BOARD, {
    column: 'todo',
    items: [{ id: 'a', order: 1, version: 1 }, { id: 'b', order: 0, version: 1 }],
  })
  assert.equal(reordered.find(t => t.id === 'a').order, 1)
  assert.equal(reordered.find(t => t.id === 'a').version, 2)
  assert.equal(reordered.find(t => t.id === 'b').order, 0)
  assert.equal(reordered.find(t => t.id === 'b').version, 2)
  assert.equal(reordered.affectedTasks.length, 2)
})

test('queryTasks filters by status, column, and aggregates byStatus and byColumn', () => {
  const tasks = [
    task('a', { status: 'todo', column: 'todo' }),
    task('b', { status: 'in_progress', column: 'in_progress', order: 0 }),
    task('c', { status: 'todo', column: 'todo', order: 1 }),
  ]
  const q = queryTasks(tasks, { status: 'todo' })
  assert.equal(q.tasks.length, 2)
  assert.deepEqual(q.byStatus, { todo: 2, in_progress: 1 })
  assert.deepEqual(q.byColumn, { todo: 2, in_progress: 1 })
})

test('assertBoardWithinCap throws BOARD_WIP_OVER_CAP if in_progress column wipLimit > maxActivePerAgent', () => {
  const badBoard = {
    id: 'bad',
    columns: [{ id: 'in_progress', name: 'In progress', statuses: ['in_progress'], wipLimit: 2 }],
  }
  assert.throws(
    () => assertBoardWithinCap(badBoard),
    error => error.code === 'BOARD_WIP_OVER_CAP' && error.detail.wipLimit === 2 && error.detail.cap === 1
  )
})

test('cycle detection throws DEPENDENCY_CYCLE with closed loop path', () => {
  const tasks = [
    task('a', { dependsOn: ['b'] }),
    task('b', { dependsOn: [] }),
  ]
  assert.throws(
    () => updateTask(tasks, BOARD, { id: 'b', expectedVersion: 1, patch: { dependsOn: ['a'] } }),
    error => {
      assert.equal(error.code, 'DEPENDENCY_CYCLE')
      assert.deepEqual(error.detail.path, ['b', 'a', 'b'])
      return true
    }
  )
})

test('unknown dependency throws UNKNOWN_DEPENDENCY', () => {
  const tasks = [task('a')]
  assert.throws(
    () => updateTask(tasks, BOARD, { id: 'a', expectedVersion: 1, patch: { dependsOn: ['ghost'] } }),
    error => error.code === 'UNKNOWN_DEPENDENCY' && error.detail.dependsOn === 'ghost'
  )
})
