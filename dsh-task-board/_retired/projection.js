/** Event fold for the board projection. The visible board persists across turns; only events change it.
 *
 * Storage shape: the host keeps a fixed set of known session event types and refuses to interpret a
 * log containing an unknown type that is not `ignorable`. Our records are therefore written through
 * the host's plugin-record channel as `plugin:dsh-task-board/<logical>` with `ignorable: true`.
 * The fold normalizes that prefix back to the logical type first.
 */
import { canTransition } from './state-machine.js'
import { ReplayError } from './errors.js'
import { DEFAULT_BOARD } from './board-constants.js'
import { IMMUTABLE_KEYS, PATCH_WHITELIST } from './constants.js'

/** Storage-type prefix owned by this plugin. Records without it are not ours. */
export const EVENT_PREFIX = 'plugin:dsh-task-board/'

export const EVENT_TYPES = Object.freeze([
  'task/created',
  'task/updated',
  'task/moved',
  'task/reordered',
  'task/board',
])

/** Logical type of a stored record, or undefined when the record belongs to someone else. */
export function logicalTypeOf(event) {
  const type = event?.type
  if (typeof type !== 'string' || !type.startsWith(EVENT_PREFIX)) return undefined
  return type.slice(EVENT_PREFIX.length)
}

/** §11 allowed top-level keys per logical type (additionalProperties:false, enforced here). */
const ALLOWED_KEYS = {
  'task/created': ['type', 'task'],
  'task/updated': ['type', 'id', 'patch', 'version'],
  'task/moved': ['type', 'id', 'toStatus', 'toColumn', 'order', 'version'],
  'task/reordered': ['type', 'column', 'items'],
  'task/board': ['type', 'board'],
}

const REQUIRED_KEYS = {
  'task/created': ['task'],
  'task/updated': ['id', 'patch', 'version'],
  'task/moved': ['id', 'toStatus', 'toColumn', 'order', 'version'],
  'task/reordered': ['column', 'items'],
  'task/board': ['board'],
}

/** Task object keys per §2.1 (the `task/created` payload is the only nested full object). */
const TASK_KEYS = ['id', 'title', 'status', 'column', 'order', 'priority', 'assignee', 'due', 'dependsOn', 'version', 'createdBy', 'createdAt', 'updatedAt']

/** §11 schema gate: reject unknown keys and missing required ones with INVALID_FIELD. */
function assertPayloadShape(logical, payload) {
  for (const key of Object.keys(payload)) {
    if (!ALLOWED_KEYS[logical].includes(key)) throw new ReplayError('INVALID_FIELD', { field: key })
  }
  for (const key of REQUIRED_KEYS[logical]) {
    if (payload[key] === undefined) throw new ReplayError('INVALID_FIELD', { field: key })
  }
  if (payload.type === undefined) throw new ReplayError('INVALID_FIELD', { field: 'type' })
  if (logical === 'task/created') {
    const task = payload.task
    if (!task || typeof task !== 'object' || Array.isArray(task)) {
      throw new ReplayError('INVALID_FIELD', { field: 'task' })
    }
    for (const key of Object.keys(task)) {
      if (!TASK_KEYS.includes(key)) throw new ReplayError('INVALID_FIELD', { field: `task.${key}` })
    }
    for (const key of ['id', 'title', 'status', 'column', 'order', 'version', 'createdBy', 'createdAt', 'updatedAt']) {
      if (task[key] === undefined) throw new ReplayError('INVALID_FIELD', { field: `task.${key}` })
    }
    if (task.version !== 1) throw new ReplayError('INVALID_FIELD', { field: 'task.version' })
  }
}

function assertVersion(task, version, id) {
  if (version !== task.version + 1) {
    throw new ReplayError('VERSION_GAP', { id, expected: task.version + 1, got: version })
  }
}

/**
 * Apply one event.
 * Unknown task/* events throw UNKNOWN_TASK_EVENT (fail-closed to avoid losing operations).
 * Non-task/* events are safely ignored.
 */
function columnOrThrow(board, columnId) {
  const column = board?.columns?.find(c => c.id === columnId)
  if (!column) throw new ReplayError('UNKNOWN_COLUMN', { columnId })
  return column
}

export function applyEvent(state, event) {
  const logical = logicalTypeOf(event)
  // Not ours: other plugins' records (including their own `plugin:` namespace) are ignored, never
  // interpreted and never reported as unknown — they belong to whoever wrote them.
  if (logical === undefined) return state

  if (!EVENT_TYPES.includes(logical)) {
    throw new ReplayError('UNKNOWN_TASK_EVENT', { type: logical })
  }

  const payload = event.data
  if (payload === undefined || payload === null || typeof payload !== 'object' || Array.isArray(payload)) {
    throw new ReplayError('INVALID_FIELD', { field: 'data' })
  }
  // The payload keeps its logical `type` for readability; a mismatch — or a missing one — means a
  // hand-edited or mis-written record, which must fail loud rather than be reinterpreted.
  if (payload.type !== undefined && payload.type !== logical) {
    throw new ReplayError('UNKNOWN_TASK_EVENT', { type: payload.type })
  }
  assertPayloadShape(logical, payload)

  const tasks = state.tasks ?? []
  const board = state.board ?? DEFAULT_BOARD

  switch (logical) {
    case 'task/created': {
      if (!payload.task || typeof payload.task !== 'object') {
        throw new ReplayError('INVALID_FIELD', { field: 'task' })
      }
      if (tasks.some(task => task.id === payload.task.id)) {
        throw new ReplayError('DUPLICATE_ID', { id: payload.task.id })
      }
      const column = columnOrThrow(board, payload.task.column)
      if (!column.statuses.includes(payload.task.status)) {
        throw new ReplayError('COLUMN_STATUS_MISMATCH', { columnId: payload.task.column, status: payload.task.status })
      }
      if (tasks.some(t => t.column === payload.task.column && t.order === payload.task.order)) {
        throw new ReplayError('ORDER_CONFLICT', { columnId: payload.task.column, order: payload.task.order })
      }
      return { ...state, tasks: [...tasks, { ...payload.task }] }
    }

    case 'task/updated': {
      const task = tasks.find(candidate => candidate.id === payload.id)
      if (!task) throw new ReplayError('TASK_NOT_FOUND', { id: payload.id })
      assertVersion(task, payload.version, payload.id)

      if (!payload.patch || typeof payload.patch !== 'object') {
        throw new ReplayError('INVALID_FIELD', { field: 'patch' })
      }
      for (const key of Object.keys(payload.patch)) {
        if (IMMUTABLE_KEYS.includes(key)) throw new ReplayError('IMMUTABLE_FIELD', { field: key })
        if (!PATCH_WHITELIST.includes(key)) throw new ReplayError('INVALID_FIELD', { field: key })
      }

      const nextStatus = payload.patch.status ?? task.status
      if (payload.patch.status !== undefined && payload.patch.status !== task.status
        && !canTransition(task.status, payload.patch.status)) {
        throw new ReplayError('ILLEGAL_TRANSITION', { from: task.status, to: payload.patch.status })
      }
      const nextColumn = payload.patch.column ?? task.column
      const column = columnOrThrow(board, nextColumn)
      if (!column.statuses.includes(nextStatus)) {
        throw new ReplayError('COLUMN_STATUS_MISMATCH', { columnId: nextColumn, status: nextStatus })
      }
      const nextOrder = payload.patch.order ?? task.order
      if (tasks.some(t => t.id !== task.id && t.column === nextColumn && t.order === nextOrder)) {
        throw new ReplayError('ORDER_CONFLICT', { columnId: nextColumn, order: nextOrder })
      }

      const next = { ...task, ...payload.patch, status: nextStatus, column: nextColumn, order: nextOrder, version: payload.version }
      return { ...state, tasks: tasks.map(candidate => candidate.id === task.id ? next : candidate) }
    }

    case 'task/moved': {
      const task = tasks.find(candidate => candidate.id === payload.id)
      if (!task) throw new ReplayError('TASK_NOT_FOUND', { id: payload.id })
      assertVersion(task, payload.version, payload.id)
      if (!canTransition(task.status, payload.toStatus)) {
        throw new ReplayError('ILLEGAL_TRANSITION', { from: task.status, to: payload.toStatus })
      }
      const column = columnOrThrow(board, payload.toColumn)
      if (!column.statuses.includes(payload.toStatus)) {
        throw new ReplayError('COLUMN_STATUS_MISMATCH', { columnId: payload.toColumn, status: payload.toStatus })
      }
      if (tasks.some(t => t.id !== task.id && t.column === payload.toColumn && t.order === payload.order)) {
        throw new ReplayError('ORDER_CONFLICT', { columnId: payload.toColumn, order: payload.order })
      }
      const next = { ...task, status: payload.toStatus, column: payload.toColumn, order: payload.order, version: payload.version }
      return { ...state, tasks: tasks.map(candidate => candidate.id === task.id ? next : candidate) }
    }

    case 'task/reordered': {
      if (!payload.column || typeof payload.column !== 'string') {
        throw new ReplayError('INVALID_FIELD', { field: 'column' })
      }
      columnOrThrow(board, payload.column)
      if (!Array.isArray(payload.items) || payload.items.length === 0) {
        throw new ReplayError('INVALID_FIELD', { field: 'items' })
      }
      const itemsMap = new Map()
      for (const item of payload.items) {
        if (!item || typeof item !== 'object' || Array.isArray(item)) {
          throw new ReplayError('INVALID_FIELD', { field: 'items' })
        }
        for (const key of ['id', 'order', 'version']) {
          if (item[key] === undefined) throw new ReplayError('INVALID_FIELD', { field: `items.${key}` })
        }
        if (!Number.isSafeInteger(item.order) || item.order < 0) {
          throw new ReplayError('INVALID_FIELD', { field: 'items.order' })
        }
        const task = tasks.find(t => t.id === item.id)
        if (!task) throw new ReplayError('TASK_NOT_FOUND', { id: item.id })
        if (task.column !== payload.column) {
          throw new ReplayError('COLUMN_STATUS_MISMATCH', { columnId: payload.column, status: task.status })
        }
        assertVersion(task, item.version, item.id)
        itemsMap.set(item.id, item)
      }
      const updatedColumnTasks = tasks
        .filter(t => t.column === payload.column)
        .map(t => itemsMap.has(t.id) ? { ...t, order: itemsMap.get(t.id).order, version: itemsMap.get(t.id).version } : t)
      const orders = updatedColumnTasks.map(t => t.order)
      if (new Set(orders).size !== orders.length) {
        const seen = new Set()
        let duplicateOrder = orders[0]
        for (const order of orders) {
          if (seen.has(order)) { duplicateOrder = order; break }
          seen.add(order)
        }
        throw new ReplayError('ORDER_CONFLICT', { columnId: payload.column, order: duplicateOrder })
      }
      const nextTasks = tasks.map(t => itemsMap.has(t.id)
        ? { ...t, order: itemsMap.get(t.id).order, version: itemsMap.get(t.id).version }
        : t)
      return { ...state, tasks: nextTasks }
    }

    case 'task/board': {
      if (!payload.board || !Array.isArray(payload.board.columns)) {
        throw new ReplayError('INVALID_BOARD', { cause: 'INVALID_FIELD' })
      }
      for (const t of tasks) {
        const col = payload.board.columns.find(c => c.id === t.column)
        if (!col || !col.statuses.includes(t.status)) {
          throw new ReplayError('INVALID_BOARD', { cause: 'COLUMN_STATUS_MISMATCH' })
        }
      }
      return { ...state, board: payload.board }
    }

    default:
      // Unreachable: EVENT_TYPES gate above already rejected unknown logical types.
      throw new ReplayError('UNKNOWN_TASK_EVENT', { type: logical })
  }
}

/** Records that belong to this plugin only. */
export function ownRecords(events) {
  return events.filter(event => logicalTypeOf(event) !== undefined)
}

export function fold(events, initial = { tasks: [], board: DEFAULT_BOARD }) {
  const baseState = {
    tasks: initial.tasks ? [...initial.tasks] : [],
    board: initial.board ?? DEFAULT_BOARD,
  }
  return events.reduce((state, event) => applyEvent(state, event), baseState)
}

/** T9 frozen entry point for coexistence verification: replays our records out of a session log. */
export function replayState(sessionLog) {
  return fold(ownRecords(sessionLog))
}
