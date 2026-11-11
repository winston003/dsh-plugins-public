import test from 'node:test'
import assert from 'node:assert/strict'
import { BOARD, task } from './helpers.js'
import { moveTask, updateTask, createTask, reorderColumn } from '../src/board.js'

test('Precedence 1: TURN_REQUIRED beats TASK_NOT_FOUND', () => {
  assert.throws(
    () => moveTask([], BOARD, { id: 'missing', expectedVersion: 1, inTurn: false }),
    error => error.code === 'TURN_REQUIRED'
  )
})

test('Precedence 2: TASK_NOT_FOUND beats VERSION_CONFLICT and ILLEGAL_TRANSITION', () => {
  const tasks = [task('a')]
  assert.throws(
    () => moveTask(tasks, BOARD, { id: 'ghost', expectedVersion: 99, toStatus: 'done' }),
    error => error.code === 'TASK_NOT_FOUND' && error.detail.id === 'ghost'
  )
})

test('Precedence 3: VERSION_CONFLICT beats UNKNOWN_STATUS and ILLEGAL_TRANSITION', () => {
  const tasks = [task('a', { version: 1 })]
  assert.throws(
    () => moveTask(tasks, BOARD, { id: 'a', expectedVersion: 2, toStatus: 'invalid_status' }),
    error => error.code === 'VERSION_CONFLICT'
  )
})

test('Precedence 4: UNKNOWN_STATUS beats INVALID_FIELD and ILLEGAL_TRANSITION', () => {
  const tasks = [task('a', { version: 1 })]
  assert.throws(
    () => updateTask(tasks, BOARD, { id: 'a', expectedVersion: 1, patch: { status: 'invalid_status', order: -1 } }),
    error => error.code === 'UNKNOWN_STATUS' && error.detail.status === 'invalid_status'
  )
})

test('Precedence 5: INVALID_FIELD beats IMMUTABLE_FIELD', () => {
  const tasks = [task('a', { version: 1 })]
  // patch has both unknown field (INVALID_FIELD) and immutable field id (IMMUTABLE_FIELD)
  assert.throws(
    () => updateTask(tasks, BOARD, { id: 'a', expectedVersion: 1, patch: { unlisted_key: 123, id: 'new_id' } }),
    error => error.code === 'INVALID_FIELD' && error.detail.field === 'unlisted_key'
  )
})

test('Precedence 6: IMMUTABLE_FIELD beats ILLEGAL_TRANSITION', () => {
  const tasks = [task('a', { version: 1, status: 'todo' })]
  assert.throws(
    () => updateTask(tasks, BOARD, { id: 'a', expectedVersion: 1, patch: { id: 'new_id', status: 'done' } }),
    error => error.code === 'IMMUTABLE_FIELD' && error.detail.field === 'id'
  )
})

test('Precedence 7: ILLEGAL_TRANSITION beats UNKNOWN_COLUMN and COLUMN_STATUS_MISMATCH', () => {
  const tasks = [task('a', { version: 1, status: 'todo' })]
  assert.throws(
    () => moveTask(tasks, BOARD, { id: 'a', expectedVersion: 1, toStatus: 'done', toColumn: 'non_existent_column' }),
    error => error.code === 'ILLEGAL_TRANSITION' && error.detail.from === 'todo' && error.detail.to === 'done'
  )
})

test('Precedence 8: UNKNOWN_COLUMN beats COLUMN_STATUS_MISMATCH', () => {
  const tasks = [task('a', { version: 1, status: 'todo' })]
  assert.throws(
    () => moveTask(tasks, BOARD, { id: 'a', expectedVersion: 1, toStatus: 'in_progress', toColumn: 'missing_col' }),
    error => error.code === 'UNKNOWN_COLUMN' && error.detail.columnId === 'missing_col'
  )
})

test('Precedence 9: COLUMN_STATUS_MISMATCH beats UNKNOWN_DEPENDENCY and ACTIVE_LIMIT', () => {
  const tasks = [task('a', { version: 1, status: 'todo', dependsOn: ['missing_dep'] })]
  assert.throws(
    () => moveTask(tasks, BOARD, { id: 'a', expectedVersion: 1, toStatus: 'in_progress', toColumn: 'done' }),
    error => error.code === 'COLUMN_STATUS_MISMATCH' && error.detail.columnId === 'done'
  )
})

test('Precedence 10: UNKNOWN_DEPENDENCY beats DEPENDENCY_CYCLE and ACTIVE_LIMIT', () => {
  const tasks = [task('a', { version: 1, status: 'todo' })]
  assert.throws(
    () => updateTask(tasks, BOARD, { id: 'a', expectedVersion: 1, patch: { dependsOn: ['ghost_id', 'a'] } }),
    error => error.code === 'UNKNOWN_DEPENDENCY' && error.detail.dependsOn === 'ghost_id'
  )
})

test('Precedence 11: DEPENDENCY_CYCLE beats ACTIVE_LIMIT and WIP_LIMIT', () => {
  const tasks = [
    task('a', { status: 'in_progress', column: 'in_progress', order: 0 }),
    task('b', { status: 'todo', column: 'todo', order: 0 }),
  ]
  assert.throws(
    () => updateTask(tasks, BOARD, { id: 'b', expectedVersion: 1, patch: { status: 'in_progress', dependsOn: ['b'] } }),
    error => error.code === 'DEPENDENCY_CYCLE'
  )
})

test('Precedence 12: ACTIVE_LIMIT beats WIP_LIMIT and DEPENDENCY_BLOCKED', () => {
  const customBoard = {
    id: 'b',
    columns: [{ id: 'in_progress', name: 'In progress', statuses: ['in_progress'], wipLimit: 1 }],
  }
  const tasks = [
    task('dep', { status: 'todo', column: 'todo' }),
    task('a', { status: 'in_progress', column: 'in_progress', order: 0 }),
    task('b', { status: 'todo', column: 'todo', dependsOn: ['dep'] }),
  ]
  // Moving 'b' to 'in_progress' triggers ACTIVE_LIMIT, WIP_LIMIT (column count 1 >= wipLimit 1), and DEPENDENCY_BLOCKED (dep is todo)
  assert.throws(
    () => moveTask(tasks, customBoard, { id: 'b', expectedVersion: 1, toStatus: 'in_progress', toColumn: 'in_progress' }),
    error => error.code === 'ACTIVE_LIMIT'
  )
})

test('Precedence 13: WIP_LIMIT beats ORDER_CONFLICT in same column move', () => {
  const customBoard = {
    id: 'b',
    columns: [
      { id: 'todo', name: 'Todo', statuses: ['todo'], wipLimit: 1 },
    ],
  }
  const tasks = [
    task('a', { status: 'todo', column: 'todo', order: 0 }),
    task('b', { status: 'todo', column: 'todo', order: 1 }),
  ]
  assert.throws(
    () => moveTask(tasks, customBoard, { id: 'a', expectedVersion: 1, order: 1 }),
    error => error.code === 'WIP_LIMIT'
  )
})

test('Precedence 14: DEPENDENCY_BLOCKED beats ORDER_CONFLICT', () => {
  const tasks = [
    task('dep', { status: 'todo', column: 'todo', order: 0 }),
    task('a', { status: 'todo', column: 'todo', order: 1, dependsOn: ['dep'] }),
  ]
  assert.throws(
    () => moveTask(tasks, BOARD, { id: 'a', expectedVersion: 1, toStatus: 'in_progress', order: 0 }),
    error => error.code === 'DEPENDENCY_BLOCKED'
  )
})

test('Precedence 15: ORDER_CONFLICT in reorderColumn beats VERSION_GAP when order duplicate is checked', () => {
  const tasks = [task('a', { order: 0 }), task('b', { order: 1 })]
  // Both items target order 0
  assert.throws(
    () => reorderColumn(tasks, BOARD, {
      column: 'todo',
      items: [{ id: 'a', order: 0, version: 1 }, { id: 'b', order: 0, version: 1 }],
    }),
    error => error.code === 'ORDER_CONFLICT'
  )
})
