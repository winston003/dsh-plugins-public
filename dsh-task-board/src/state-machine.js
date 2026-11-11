/** Task status vocabulary and the legal transition table. @module dsh-task-board/state-machine */
import { TaskBoardError } from './errors.js'

export const STATUSES = Object.freeze([
  'backlog', 'todo', 'in_progress', 'blocked', 'review', 'done', 'cancelled',
])

/** Default legal transitions. done/cancelled are reopened via todo by design. */
export const TRANSITIONS = Object.freeze({
  backlog: Object.freeze(['todo', 'cancelled']),
  todo: Object.freeze(['in_progress', 'blocked', 'cancelled']),
  in_progress: Object.freeze(['todo', 'blocked', 'review', 'cancelled']),
  blocked: Object.freeze(['in_progress', 'cancelled']),
  review: Object.freeze(['in_progress', 'blocked', 'done', 'cancelled']),
  done: Object.freeze(['todo', 'cancelled']),
  cancelled: Object.freeze(['todo']),
})

export { TaskBoardError }

export function isStatus(value) { return STATUSES.includes(value) }

/** Same-status writes are allowed (field edits); cross-status moves must be in the table. */
export function canTransition(from, to) {
  if (!isStatus(from) || !isStatus(to)) return false
  return from === to || TRANSITIONS[from].includes(to)
}

export function assertTransition(from, to) {
  if (!isStatus(from)) throw new TaskBoardError('UNKNOWN_STATUS', { status: from })
  if (!isStatus(to)) throw new TaskBoardError('UNKNOWN_STATUS', { status: to })
  if (!canTransition(from, to)) throw new TaskBoardError('ILLEGAL_TRANSITION', { from, to })
}
