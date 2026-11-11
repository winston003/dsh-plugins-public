import test from 'node:test'
import assert from 'node:assert/strict'
import { STATUSES, TRANSITIONS, canTransition, assertTransition, TaskBoardError } from '../src/state-machine.js'

test('transition table is exactly the declared one for all 7x7 pairs', () => {
  for (const from of STATUSES) {
    for (const to of STATUSES) {
      const expected = from === to || TRANSITIONS[from].includes(to)
      assert.equal(canTransition(from, to), expected, `${from} -> ${to}`)
    }
  }
})

test('illegal transition throws with a stable code and detail', () => {
  assert.throws(
    () => assertTransition('backlog', 'done'),
    error => error instanceof TaskBoardError && error.code === 'ILLEGAL_TRANSITION' && error.detail.from === 'backlog' && error.detail.to === 'done'
  )
})

test('same-status edit is allowed, unknown status is not', () => {
  assert.doesNotThrow(() => assertTransition('todo', 'todo'))
  assert.throws(
    () => assertTransition('todo', 'nope'),
    error => error instanceof TaskBoardError && error.code === 'UNKNOWN_STATUS' && error.detail.status === 'nope'
  )
  assert.throws(
    () => assertTransition('nope', 'todo'),
    error => error instanceof TaskBoardError && error.code === 'UNKNOWN_STATUS' && error.detail.status === 'nope'
  )
  assert.equal(canTransition('nope', 'todo'), false)
})
