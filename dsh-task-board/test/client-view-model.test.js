import test from 'node:test'
import assert from 'node:assert/strict'
import {
  toBoardView, toColumns, toColumn, toCard, toPhase, toSummary,
  shortId, isProjectionMissing, isEmptyBoard,
} from '../src/client/view-model.js'
import { PARALLELISM } from '../src/constants.js'

const board = {
  id: 'default',
  columns: [
    { id: 'backlog', name: 'Backlog', statuses: ['backlog'] },
    { id: 'todo', name: 'Todo', statuses: ['todo'] },
    { id: 'in_progress', name: 'In progress', statuses: ['in_progress'] },
    { id: 'done', name: 'Done', statuses: ['done'] },
  ],
}
const task = (id, overrides = {}) => ({
  id, title: `title ${id}`, status: 'todo', column: 'todo', order: 0,
  priority: 'normal', assignee: 'agent', dependsOn: [], version: 1, ...overrides,
})

test('missing projection is distinguished from an empty board', () => {
  assert.equal(isProjectionMissing(undefined), true)
  assert.equal(isProjectionMissing(null), true)
  assert.equal(isProjectionMissing({ tasks: [], board }), false)
  assert.equal(isEmptyBoard({ tasks: [], board }), true)
  assert.equal(isEmptyBoard({ tasks: [task('a')], board }), false)
  assert.equal(toPhase(undefined), 'missing')
  assert.equal(toPhase({ tasks: [], board }), 'empty')
  assert.equal(toPhase({ tasks: [task('a')], board }), 'ready')
})

test('missing state renders no columns at all (never a fake empty board)', () => {
  const view = toBoardView(null)
  assert.equal(view.phase, 'missing')
  assert.deepEqual(view.columns, [])
  assert.equal(view.summary.total, 0)
})

test('columns follow board order and bucket tasks by column', () => {
  const state = {
    board,
    tasks: [task('a'), task('b', { order: 1 }), task('c', { column: 'done', status: 'done', order: 0 })],
  }
  const columns = toColumns(state)
  assert.deepEqual(columns.map(column => column.id), ['backlog', 'todo', 'in_progress', 'done'])
  assert.equal(columns[1].count, 2)
  assert.equal(columns[0].count, 0)
  assert.equal(columns[3].count, 1)
})

test('cards inside a column are ordered by order, not by insertion', () => {
  const state = { board, tasks: [task('later', { order: 5 }), task('first', { order: 0 })] }
  const todo = toColumns(state).find(column => column.id === 'todo')
  assert.deepEqual(todo.cards.map(card => card.id), ['first', 'later'])
})

test('in_progress shows capacity n/limit; other columns show a plain count', () => {
  const state = {
    board,
    tasks: [task('a', { column: 'todo' }), task('b', { column: 'todo', order: 1 })],
  }
  const columns = toColumns(state)
  const todo = columns.find(column => column.id === 'todo')
  const inProgress = columns.find(column => column.id === 'in_progress')
  assert.equal(todo.capacity, null)
  assert.equal(todo.capacityLabel, '2')
  assert.equal(inProgress.capacity, PARALLELISM.maxActivePerAgent)
  assert.equal(inProgress.capacityLabel, `0/${PARALLELISM.maxActivePerAgent}`)
})

test('card shows version, short id and dependency count only when present', () => {
  const card = toCard(task('task_0123456789abcdef', { version: 3, dependsOn: ['x', 'y'] }))
  assert.equal(card.versionLabel, 'v3')
  assert.equal(card.shortId, 'task_01234567…')
  assert.equal(card.dependsOnLabel, '+2')
  const plain = toCard(task('task_z', { version: 1 }))
  assert.equal(plain.dependsOnLabel, '')
})

test('shortId leaves short ids untouched and truncates long uuids', () => {
  assert.equal(shortId('task_abc'), 'task_abc')
  assert.equal(shortId('task_ebf2ee72-cbe7-47e9-a268-b8245c348795'), 'task_ebf2ee72…')
  assert.equal(shortId(undefined), '')
})

test('summary counts total and active against the frozen limit', () => {
  const state = { board, tasks: [task('a'), task('b', { status: 'in_progress', column: 'in_progress' })] }
  assert.deepEqual(toSummary(state), { total: 2, active: 1, activeLimit: PARALLELISM.maxActivePerAgent })
})

test('view-model exposes no transition table or legality decision (guards own that)', () => {
  const view = toBoardView({ board, tasks: [task('a')] })
  assert.deepEqual(Object.keys(view).sort(), ['columns', 'phase', 'summary'])
  const column = toColumn(board.columns[1], [task('a')])
  assert.deepEqual(Object.keys(column).sort(), ['accepts', 'capacity', 'capacityLabel', 'cards', 'count', 'id', 'label'])
})

test('a column listing several statuses still renders one column with its accepts list', () => {
  const merged = { id: 'work', name: 'Work', statuses: ['todo', 'in_progress'] }
  const column = toColumn(merged, [task('a', { column: 'work' }), task('b', { status: 'in_progress', column: 'work', order: 1 })])
  assert.deepEqual(column.accepts, ['todo', 'in_progress'])
  assert.equal(column.count, 2)
  assert.equal(column.capacity, PARALLELISM.maxActivePerAgent)
})
