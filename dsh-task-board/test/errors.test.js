import test from 'node:test'
import assert from 'node:assert/strict'
import { TaskBoardError, ReplayError } from '../src/errors.js'

test('TaskBoardError has code, detail and correct name', () => {
  const err = new TaskBoardError('ILLEGAL_TRANSITION', { from: 'todo', to: 'done' })
  assert.equal(err.name, 'TaskBoardError')
  assert.equal(err.code, 'ILLEGAL_TRANSITION')
  assert.deepEqual(err.detail, { from: 'todo', to: 'done' })
  assert.ok(err instanceof Error)
})

test('ReplayError has code, detail and correct name', () => {
  const err = new ReplayError('VERSION_GAP', { id: 't1', expected: 2, got: 5 })
  assert.equal(err.name, 'ReplayError')
  assert.equal(err.code, 'VERSION_GAP')
  assert.deepEqual(err.detail, { id: 't1', expected: 2, got: 5 })
  assert.ok(err instanceof Error)
})
