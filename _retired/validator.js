/** Board and event validator for dsh-task-board. Audit-only: collects issues, marks invalid, never throws. */
import { STATUSES } from './state-machine.js'
import { EVENT_TYPES } from './projection.js'
import { PARALLELISM } from './constants.js'
import { DEFAULT_BOARD } from './board-constants.js'
import { findDependencyCycle } from './board.js'
import { EVENT_PREFIX } from './projection.js'

/**
 * Validate current board state against task invariant rules.
 * @returns {{ ok: boolean, issues: { code: string, detail?: object }[] }}
 */
export function validateBoard(tasks, board = DEFAULT_BOARD) {
  const issues = []
  const issue = (code, detail) => issues.push({ code, ...detail ? { detail } : {} })
  const ids = new Set()

  for (const task of tasks) {
    if (ids.has(task.id)) {
      issue('DUPLICATE_ID', { id: task.id })
    }
    ids.add(task.id)

    if (typeof task.title !== 'string' || task.title.length === 0 || task.title.trim() !== task.title) {
      issue('INVALID_FIELD', { id: task.id, field: 'title' })
    }
    if (!STATUSES.includes(task.status)) {
      issue('UNKNOWN_STATUS', { id: task.id, status: task.status })
    }
    if (!Number.isSafeInteger(task.version) || task.version < 1) {
      // Not a version *gap* (that is prev+1 vs event): a non-positive/non-integer version is a
      // malformed field, so report it as such rather than misusing VERSION_GAP's detail.
      issue('INVALID_FIELD', { id: task.id, field: 'version' })
    }
    const column = board.columns?.find(candidate => candidate.id === task.column)
    if (!column) {
      issue('UNKNOWN_COLUMN', { id: task.id, columnId: task.column })
    } else if (!column.statuses.includes(task.status)) {
      issue('COLUMN_STATUS_MISMATCH', { id: task.id, columnId: task.column, status: task.status })
    }
    if (!Number.isSafeInteger(task.order) || task.order < 0) {
      issue('INVALID_FIELD', { id: task.id, field: 'order' })
    }
  }

  for (const task of tasks) {
    for (const dependencyId of task.dependsOn ?? []) {
      if (!ids.has(dependencyId)) {
        issue('UNKNOWN_DEPENDENCY', { id: task.id, dependsOn: dependencyId })
      }
    }
  }

  // Cycle detection
  const checkedCycleIds = new Set()
  for (const task of tasks) {
    if (checkedCycleIds.has(task.id)) continue
    const cycle = findDependencyCycle(tasks, task.id)
    if (cycle) {
      issue('DEPENDENCY_CYCLE', { id: task.id, path: cycle })
      for (const id of cycle) checkedCycleIds.add(id)
    }
  }

  const byColumn = new Map()
  let active = 0
  for (const task of tasks) {
    if (task.status === 'in_progress') active += 1
    const list = byColumn.get(task.column) ?? []
    list.push(task)
    byColumn.set(task.column, list)
  }

  for (const column of board.columns ?? []) {
    const list = byColumn.get(column.id) ?? []
    const orders = list.map(task => task.order)
    const uniqueOrders = new Set(orders)
    if (uniqueOrders.size !== orders.length) {
      const seen = new Set()
      let duplicateOrder
      for (const order of orders) {
        if (seen.has(order)) { duplicateOrder = order; break }
        seen.add(order)
      }
      issue('ORDER_CONFLICT', { columnId: column.id, order: duplicateOrder })
    }
    if (column.wipLimit !== undefined && list.length > column.wipLimit) {
      issue('WIP_LIMIT', { columnId: column.id, limit: column.wipLimit, count: list.length })
    }
  }

  // Active limit hardcoded from PARALLELISM
  if (active > PARALLELISM.maxActivePerAgent) {
    issue('ACTIVE_LIMIT', { limit: PARALLELISM.maxActivePerAgent, active })
  }

  return { ok: issues.length === 0, issues }
}

/** Logical type of one stored record, or undefined when the record is not ours. */
function logicalOf(record) {
  const type = record?.type
  if (typeof type !== 'string' || !type.startsWith(EVENT_PREFIX)) return undefined
  return type.slice(EVENT_PREFIX.length)
}

/**
 * Audit one committed record. Scope is the `plugin:dsh-task-board/` prefix only; records written by
 * other plugins are out of scope and never reported as problems.
 *
 * Audit-only by contract: issues are returned, never thrown, so a historical record that cannot
 * be applied cannot break the live session. `inScope: false` means "not our record".
 */
export function validateEvent(record) {
  const logical = logicalOf(record)
  if (logical === undefined) return { ok: true, issues: [], inScope: false }

  const issues = []
  const payload = record.data
  if (payload === undefined || payload === null || typeof payload !== 'object') {
    issues.push({ code: 'INVALID_FIELD', detail: { field: 'data' } })
    return { ok: false, issues, inScope: true }
  }
  if (payload.type !== undefined && payload.type !== logical) {
    issues.push({ code: 'UNKNOWN_TASK_EVENT', detail: { type: payload.type } })
  }
  if (!EVENT_TYPES.includes(logical)) {
    issues.push({ code: 'UNKNOWN_TASK_EVENT', detail: { type: logical } })
    return { ok: false, issues, inScope: true }
  }
  if (payload.type === undefined) {
    issues.push({ code: 'INVALID_FIELD', detail: { field: 'type' } })
  }
  // Field presence required by §11 for every logical type we accept.
  const requiredByType = {
    'task/created': ['task'],
    'task/updated': ['id', 'patch', 'version'],
    'task/moved': ['id', 'toStatus', 'toColumn', 'order', 'version'],
    'task/reordered': ['column', 'items'],
    'task/board': ['board'],
  }
  for (const field of requiredByType[logical]) {
    if (payload[field] === undefined) issues.push({ code: 'INVALID_FIELD', detail: { field } })
  }
  return { ok: issues.length === 0, issues, inScope: true }
}
