/** Board columns plus guarded task moves. Pure functions: input arrays are never mutated. */
import { randomUUID } from 'node:crypto'
import { assertTransition, isStatus } from './state-machine.js'
import { TaskBoardError } from './errors.js'
import { PARALLELISM, PRIORITIES, IMMUTABLE_KEYS, PATCH_WHITELIST, MAX_DESCRIPTION_LENGTH } from './constants.js'
import { DEFAULT_COLUMNS, DEFAULT_BOARD } from './board-constants.js'

export { DEFAULT_COLUMNS, DEFAULT_BOARD, PARALLELISM }

export function createBoard(columns = DEFAULT_COLUMNS) {
  return { id: 'default', columns: columns.map(column => ({ ...column, statuses: [...column.statuses] })) }
}

export function assertBoardWithinCap(board) {
  for (const column of board.columns ?? []) {
    if (column.statuses.includes('in_progress') && column.wipLimit !== undefined) {
      if (column.wipLimit > PARALLELISM.maxActivePerAgent) {
        throw new TaskBoardError('BOARD_WIP_OVER_CAP', {
          columnId: column.id,
          wipLimit: column.wipLimit,
          cap: PARALLELISM.maxActivePerAgent,
        })
      }
    }
  }
}

function columnFor(board, id) {
  const column = board.columns?.find(candidate => candidate.id === id)
  if (!column) throw new TaskBoardError('UNKNOWN_COLUMN', { columnId: id })
  return column
}

function columnAccepts(column, status) {
  return column.statuses.includes(status)
}

function columnForStatus(board, status) {
  return board.columns?.find(c => c.statuses.includes(status))
}

function activeCount(tasks, excludeId = null) {
  return tasks.filter(task => task.id !== excludeId && task.status === 'in_progress').length
}

function nextOrder(tasks, columnId) {
  const orders = tasks.filter(task => task.column === columnId).map(task => task.order)
  return orders.length ? Math.max(...orders) + 1 : 0
}

export function findTask(tasks, id) {
  const task = tasks.find(candidate => candidate.id === id)
  if (!task) throw new TaskBoardError('TASK_NOT_FOUND', { id })
  return task
}

export function findDependencyCycle(tasks, startId) {
  const taskMap = new Map()
  for (const t of tasks) {
    if (!taskMap.has(t.id)) taskMap.set(t.id, t)
  }
  const visited = new Set()
  const path = []
  const onPath = new Set()

  function dfs(currentId) {
    visited.add(currentId)
    path.push(currentId)
    onPath.add(currentId)

    const currentTask = taskMap.get(currentId)
    for (const depId of currentTask?.dependsOn ?? []) {
      if (!taskMap.has(depId)) continue
      if (onPath.has(depId)) {
        const cycleStartIndex = path.indexOf(depId)
        return [...path.slice(cycleStartIndex), depId]
      }
      if (!visited.has(depId)) {
        const cycle = dfs(depId)
        if (cycle) return cycle
      }
    }

    path.pop()
    onPath.delete(currentId)
    return null
  }

  return dfs(startId)
}

function validateTaskFields({ title, description, priority, assignee, due, order, dependsOn }) {
  if (description !== undefined && (typeof description !== 'string' || description.length > MAX_DESCRIPTION_LENGTH)) {
    throw new TaskBoardError('INVALID_FIELD', { field: 'description' })
  }
  if (title !== undefined) {
    if (typeof title !== 'string' || title.length === 0 || title.trim() !== title) {
      throw new TaskBoardError('INVALID_FIELD', { field: 'title' })
    }
  }
  if (priority !== undefined) {
    if (!PRIORITIES.includes(priority)) {
      throw new TaskBoardError('INVALID_FIELD', { field: 'priority' })
    }
  }
  if (assignee !== undefined) {
    if (typeof assignee !== 'string' || assignee.length === 0 || assignee.trim() !== assignee) {
      throw new TaskBoardError('INVALID_FIELD', { field: 'assignee' })
    }
  }
  if (due !== undefined && due !== null) {
    if (typeof due !== 'string' || Number.isNaN(Date.parse(due))) {
      throw new TaskBoardError('INVALID_FIELD', { field: 'due' })
    }
  }
  if (order !== undefined) {
    if (!Number.isSafeInteger(order) || order < 0) {
      throw new TaskBoardError('INVALID_FIELD', { field: 'order' })
    }
  }
  if (dependsOn !== undefined) {
    if (!Array.isArray(dependsOn) || !dependsOn.every(d => typeof d === 'string' && d.length > 0)) {
      throw new TaskBoardError('INVALID_FIELD', { field: 'dependsOn' })
    }
  }
}

/**
 * Move one task with strict 16-code precedence.
 */
export function moveTask(tasks, board, args) {
  return moveWithTransition(tasks, board, args, assertTransition)
}

function moveWithTransition(tasks, board, {
  id, expectedVersion, toStatus, toColumn, order, inTurn = true,
}, checkTransition) {
  // 1. TURN_REQUIRED
  if (!inTurn) throw new TaskBoardError('TURN_REQUIRED', {})

  // 2. TASK_NOT_FOUND
  const task = findTask(tasks, id)

  // 3. VERSION_CONFLICT
  if (expectedVersion !== undefined && (!Number.isSafeInteger(expectedVersion) || task.version !== expectedVersion)) {
    throw new TaskBoardError('VERSION_CONFLICT', {
      id,
      expectedVersion,
      actualVersion: task.version,
    })
  }

  // 4. UNKNOWN_STATUS
  if (toStatus !== undefined && !isStatus(toStatus)) {
    throw new TaskBoardError('UNKNOWN_STATUS', { status: toStatus })
  }

  // 5. INVALID_FIELD
  if (order !== undefined && (!Number.isSafeInteger(order) || order < 0)) {
    throw new TaskBoardError('INVALID_FIELD', { field: 'order' })
  }

  // 6. IMMUTABLE_FIELD (n/a for moveTask parameters)

  // 7. ILLEGAL_TRANSITION
  const status = toStatus ?? task.status
  if (toStatus !== undefined) {
    checkTransition(task.status, status)
  }

  // 8. UNKNOWN_COLUMN
  const columnId = toColumn ?? (toStatus ? (columnForStatus(board, status)?.id ?? task.column) : task.column)
  const column = columnFor(board, columnId)

  // 9. COLUMN_STATUS_MISMATCH
  if (!columnAccepts(column, status)) {
    throw new TaskBoardError('COLUMN_STATUS_MISMATCH', { columnId, status })
  }

  const others = tasks.filter(candidate => candidate.id !== id)

  // 10. UNKNOWN_DEPENDENCY
  for (const depId of task.dependsOn ?? []) {
    if (!tasks.some(t => t.id === depId)) {
      throw new TaskBoardError('UNKNOWN_DEPENDENCY', { dependsOn: depId })
    }
  }

  // 11. DEPENDENCY_CYCLE
  const cycle = findDependencyCycle(tasks, task.id)
  if (cycle) {
    throw new TaskBoardError('DEPENDENCY_CYCLE', { path: cycle })
  }

  // 12. ACTIVE_LIMIT (evaluated only when from !== 'in_progress' and target is 'in_progress')
  const effectiveCap = Math.min(column.wipLimit ?? Infinity, PARALLELISM.maxActivePerAgent)
  if (status === 'in_progress' && task.status !== 'in_progress') {
    const activeBefore = activeCount(others)
    if (activeBefore + 1 > effectiveCap) {
      throw new TaskBoardError('ACTIVE_LIMIT', { limit: effectiveCap, active: activeBefore })
    }
  }

  // 13. WIP_LIMIT
  const movingIntoColumn = task.column !== columnId
  const columnCount = others.filter(candidate => candidate.column === columnId).length
  if (column.wipLimit !== undefined && (movingIntoColumn || task.column === columnId) && columnCount >= column.wipLimit) {
    throw new TaskBoardError('WIP_LIMIT', { columnId, limit: column.wipLimit, count: columnCount })
  }

  // 14. DEPENDENCY_BLOCKED
  if (status === 'in_progress' && task.status !== 'in_progress') {
    const unfinished = (task.dependsOn ?? []).filter(dependencyId => {
      const dependency = others.find(candidate => candidate.id === dependencyId)
      return dependency === undefined || !['done', 'cancelled'].includes(dependency.status)
    })
    if (unfinished.length) {
      throw new TaskBoardError('DEPENDENCY_BLOCKED', { dependsOn: unfinished })
    }
  }

  // 15. ORDER_CONFLICT
  // §9: an omitted `order` means "append to the target column" — the same rule applies when the
  // target column is the current one (a same-column move still relocates the card to the end).
  const resolvedOrder = Number.isSafeInteger(order) ? order : nextOrder(others, columnId)
  const clash = others.some(candidate => candidate.column === columnId && candidate.order === resolvedOrder)
  if (clash) {
    throw new TaskBoardError('ORDER_CONFLICT', { columnId, order: resolvedOrder })
  }

  const now = new Date().toISOString()
  return tasks.map(candidate => candidate.id === id
    ? { ...candidate, status, column: columnId, order: resolvedOrder, version: candidate.version + 1, updatedAt: now }
    : candidate)
}

/** A compensation can only invert the latest recorded transition at its exact
 * resulting version. It does not change the normal transition table, and all
 * target-column, dependency, capacity and order checks still run below it.
 */
export function undoTaskStatus(tasks, board, { id, expectedVersion, changeId, inTurn = true }) {
  if (!inTurn) throw new TaskBoardError('TURN_REQUIRED', {})
  const task = findTask(tasks, id)
  if (!Number.isSafeInteger(expectedVersion) || task.version !== expectedVersion) {
    throw new TaskBoardError('VERSION_CONFLICT', { id, expectedVersion, actualVersion: task.version })
  }
  const entry = task.statusHistory?.at(-1)
  if (!entry || entry.id !== changeId || entry.taskId !== id || entry.kind !== 'transition'
    || entry.to?.version !== task.version || entry.to.status !== task.status || entry.to.column !== task.column
    || !isStatus(entry.from?.status) || typeof entry.from.column !== 'string'
    || entry.from.version !== entry.to.version - 1) {
    throw new TaskBoardError('STATUS_UNDO_NOT_AVAILABLE', { id, changeId })
  }
  return moveWithTransition(tasks, board, { id, expectedVersion, toStatus: entry.from.status, toColumn: entry.from.column, inTurn }, () => {})
}

/**
 * Update task fields with patch whitelist and precedence.
 */
export function updateTask(tasks, board, { id, expectedVersion, patch, inTurn = true }) {
  // 1. TURN_REQUIRED
  if (!inTurn) throw new TaskBoardError('TURN_REQUIRED', {})

  // 2. TASK_NOT_FOUND
  const task = findTask(tasks, id)

  // 3. VERSION_CONFLICT
  if (expectedVersion !== undefined && (!Number.isSafeInteger(expectedVersion) || task.version !== expectedVersion)) {
    throw new TaskBoardError('VERSION_CONFLICT', {
      id,
      expectedVersion,
      actualVersion: task.version,
    })
  }

  if (!patch || typeof patch !== 'object') {
    throw new TaskBoardError('INVALID_FIELD', { field: 'patch' })
  }

  // 4. UNKNOWN_STATUS
  if (patch.status !== undefined && !isStatus(patch.status)) {
    throw new TaskBoardError('UNKNOWN_STATUS', { status: patch.status })
  }

  // 5. INVALID_FIELD (unknown patch fields or format errors)
  for (const key of Object.keys(patch)) {
    if (!PATCH_WHITELIST.includes(key) && !IMMUTABLE_KEYS.includes(key)) {
      throw new TaskBoardError('INVALID_FIELD', { field: key })
    }
  }
  validateTaskFields(patch)

  // 6. IMMUTABLE_FIELD
  for (const key of Object.keys(patch)) {
    if (IMMUTABLE_KEYS.includes(key)) {
      throw new TaskBoardError('IMMUTABLE_FIELD', { field: key })
    }
  }

  // 7. ILLEGAL_TRANSITION
  const status = patch.status ?? task.status
  if (patch.status !== undefined) {
    assertTransition(task.status, status)
  }

  // 8. UNKNOWN_COLUMN
  const columnId = patch.column ?? (patch.status ? (columnForStatus(board, status)?.id ?? task.column) : task.column)
  const column = columnFor(board, columnId)

  // 9. COLUMN_STATUS_MISMATCH
  if (!columnAccepts(column, status)) {
    throw new TaskBoardError('COLUMN_STATUS_MISMATCH', { columnId, status })
  }

  const others = tasks.filter(candidate => candidate.id !== id)
  const nextDeps = patch.dependsOn ?? task.dependsOn ?? []

  // 10. UNKNOWN_DEPENDENCY
  for (const depId of nextDeps) {
    if (!tasks.some(t => t.id === depId)) {
      throw new TaskBoardError('UNKNOWN_DEPENDENCY', { dependsOn: depId })
    }
  }

  // 11. DEPENDENCY_CYCLE
  const tempTasks = tasks.map(t => t.id === id ? { ...t, dependsOn: nextDeps } : t)
  const cycle = findDependencyCycle(tempTasks, id)
  if (cycle) {
    throw new TaskBoardError('DEPENDENCY_CYCLE', { path: cycle })
  }

  // 12. ACTIVE_LIMIT
  const effectiveCap = Math.min(column.wipLimit ?? Infinity, PARALLELISM.maxActivePerAgent)
  if (status === 'in_progress' && task.status !== 'in_progress') {
    const activeBefore = activeCount(others)
    if (activeBefore + 1 > effectiveCap) {
      throw new TaskBoardError('ACTIVE_LIMIT', { limit: effectiveCap, active: activeBefore })
    }
  }

  // 13. WIP_LIMIT
  const movingIntoColumn = task.column !== columnId
  const columnCount = others.filter(candidate => candidate.column === columnId).length
  if (column.wipLimit !== undefined && (movingIntoColumn || task.column === columnId) && columnCount >= column.wipLimit) {
    throw new TaskBoardError('WIP_LIMIT', { columnId, limit: column.wipLimit, count: columnCount })
  }

  // 14. DEPENDENCY_BLOCKED
  if (status === 'in_progress' && task.status !== 'in_progress') {
    const unfinished = nextDeps.filter(dependencyId => {
      const dependency = others.find(candidate => candidate.id === dependencyId)
      return dependency === undefined || !['done', 'cancelled'].includes(dependency.status)
    })
    if (unfinished.length) {
      throw new TaskBoardError('DEPENDENCY_BLOCKED', { dependsOn: unfinished })
    }
  }

  // 15. ORDER_CONFLICT
  const resolvedOrder = Number.isSafeInteger(patch.order) ? patch.order : (movingIntoColumn ? nextOrder(others, columnId) : task.order)
  const clash = others.some(candidate => candidate.column === columnId && candidate.order === resolvedOrder)
  if (clash) {
    throw new TaskBoardError('ORDER_CONFLICT', { columnId, order: resolvedOrder })
  }

  const now = new Date().toISOString()
  return tasks.map(candidate => candidate.id === id
    ? {
        ...candidate,
        ...patch,
        status,
        column: columnId,
        order: resolvedOrder,
        dependsOn: nextDeps,
        version: candidate.version + 1,
        updatedAt: now,
      }
    : candidate)
}

/**
 * Reorder items in one column atomically.
 */
export function reorderColumn(tasks, board, { column: columnId, items, inTurn = true }) {
  if (!inTurn) throw new TaskBoardError('TURN_REQUIRED', {})
  const column = columnFor(board, columnId)

  if (!Array.isArray(items) || items.length === 0) {
    throw new TaskBoardError('INVALID_FIELD', { field: 'items' })
  }

  // Validate tasks exist and versions match
  const itemsMap = new Map()
  for (const item of items) {
    if (!item || typeof item !== 'object') throw new TaskBoardError('INVALID_FIELD', { field: 'item' })
    const { id, order, version } = item
    if (typeof id !== 'string' || !id) throw new TaskBoardError('INVALID_FIELD', { field: 'id' })
    if (!Number.isSafeInteger(order) || order < 0) throw new TaskBoardError('INVALID_FIELD', { field: 'order' })

    const task = findTask(tasks, id)
    if (task.column !== column.id) {
      throw new TaskBoardError('COLUMN_STATUS_MISMATCH', { columnId, status: task.status })
    }
    if (task.version !== version) {
      throw new TaskBoardError('VERSION_GAP', { id, expected: task.version, got: version })
    }
    itemsMap.set(id, { order, nextVersion: task.version + 1 })
  }

  // Validate resulting order uniqueness in column
  const now = new Date().toISOString()
  const otherColumnTasks = tasks.filter(t => t.column !== columnId)
  const currentColumnTasks = tasks.filter(t => t.column === columnId)

  const updatedColumnTasks = currentColumnTasks.map(t => {
    if (itemsMap.has(t.id)) {
      const update = itemsMap.get(t.id)
      return { ...t, order: update.order, version: update.nextVersion, updatedAt: now }
    }
    return t
  })

  const orders = updatedColumnTasks.map(t => t.order)
  const uniqueOrders = new Set(orders)
  if (uniqueOrders.size !== orders.length) {
    // Find duplicate order
    const seen = new Set()
    let duplicateOrder = orders[0]
    for (const o of orders) {
      if (seen.has(o)) { duplicateOrder = o; break }
      seen.add(o)
    }
    throw new TaskBoardError('ORDER_CONFLICT', { columnId, order: duplicateOrder })
  }

  const affectedTasks = updatedColumnTasks.filter(t => itemsMap.has(t.id)).sort((a, b) => a.order - b.order)
  const allTasks = [...otherColumnTasks, ...updatedColumnTasks]
  allTasks.affectedTasks = affectedTasks
  return allTasks
}

/**
 * Cancel one task.
 */
export function cancelTask(tasks, board, { id, expectedVersion, inTurn = true }) {
  return moveTask(tasks, board, { id, expectedVersion, toStatus: 'cancelled', inTurn })
}

/**
 * Query tasks with pure filters.
 */
export function queryTasks(tasks, filters = {}) {
  let filtered = [...tasks]
  if (filters.status) {
    filtered = filtered.filter(t => t.status === filters.status)
  }
  if (filters.column) {
    filtered = filtered.filter(t => t.column === filters.column)
  }
  if (filters.assignee) {
    filtered = filtered.filter(t => t.assignee === filters.assignee)
  }
  if (filters.dueBefore) {
    filtered = filtered.filter(t => t.due && Date.parse(t.due) < Date.parse(filters.dueBefore))
  }
  if (filters.dueAfter) {
    filtered = filtered.filter(t => t.due && Date.parse(t.due) > Date.parse(filters.dueAfter))
  }

  const byStatus = {}
  const byColumn = {}
  for (const t of tasks) {
    byStatus[t.status] = (byStatus[t.status] || 0) + 1
    byColumn[t.column] = (byColumn[t.column] || 0) + 1
  }

  return { tasks: filtered, byStatus, byColumn }
}

/**
 * Create a new task.
 * Supports both createTask(tasks, board, input) and createTask(input).
 */
export function createTask(...args) {
  let tasks = []
  let board = DEFAULT_BOARD
  let input = {}

  if (Array.isArray(args[0])) {
    tasks = args[0]
    board = args[1] ?? DEFAULT_BOARD
    input = args[2] ?? {}
  } else {
    input = args[0] ?? {}
    board = args[1] ?? DEFAULT_BOARD
  }

  const {
    id = 'task_' + randomUUID(),
    title,
    description = '',
    status = 'todo',
    column,
    priority = 'normal',
    assignee = 'agent',
    due,
    dependsOn = [],
    createdBy = 'agent',
    now = new Date().toISOString(),
    inTurn = true,
  } = input

  // 1. TURN_REQUIRED
  if (!inTurn) throw new TaskBoardError('TURN_REQUIRED', {})

  // 2. UNKNOWN_STATUS
  if (!isStatus(status)) throw new TaskBoardError('UNKNOWN_STATUS', { status })

  // 3. INVALID_FIELD
  validateTaskFields({ title, description, priority, assignee, due, dependsOn })

  // 4. UNKNOWN_COLUMN
  const columnId = column ?? (columnForStatus(board, status)?.id ?? status)
  const col = columnFor(board, columnId)

  // 5. COLUMN_STATUS_MISMATCH
  if (!columnAccepts(col, status)) {
    throw new TaskBoardError('COLUMN_STATUS_MISMATCH', { columnId, status })
  }

  // 6. UNKNOWN_DEPENDENCY
  for (const depId of dependsOn) {
    if (!tasks.some(t => t.id === depId)) {
      throw new TaskBoardError('UNKNOWN_DEPENDENCY', { dependsOn: depId })
    }
  }

  // 7. DEPENDENCY_CYCLE
  const tempTasks = [...tasks, { id, dependsOn }]
  const cycle = findDependencyCycle(tempTasks, id)
  if (cycle) {
    throw new TaskBoardError('DEPENDENCY_CYCLE', { path: cycle })
  }

  // 8. ACTIVE_LIMIT
  const effectiveCap = Math.min(col.wipLimit ?? Infinity, PARALLELISM.maxActivePerAgent)
  if (status === 'in_progress') {
    const activeBefore = activeCount(tasks)
    if (activeBefore + 1 > effectiveCap) {
      throw new TaskBoardError('ACTIVE_LIMIT', { limit: effectiveCap, active: activeBefore })
    }
  }

  // 9. WIP_LIMIT
  if (col.wipLimit !== undefined) {
    const count = tasks.filter(t => t.column === columnId).length
    if (count >= col.wipLimit) {
      throw new TaskBoardError('WIP_LIMIT', { columnId, limit: col.wipLimit, count })
    }
  }

  // 10. DEPENDENCY_BLOCKED
  if (status === 'in_progress') {
    const unfinished = dependsOn.filter(dependencyId => {
      const dependency = tasks.find(candidate => candidate.id === dependencyId)
      return dependency === undefined || !['done', 'cancelled'].includes(dependency.status)
    })
    if (unfinished.length) {
      throw new TaskBoardError('DEPENDENCY_BLOCKED', { dependsOn: unfinished })
    }
  }

  // 11. ORDER_CONFLICT
  const existingOrders = tasks.filter(t => t.column === columnId).map(t => t.order)
  const resolvedOrder = Number.isSafeInteger(input.order)
    ? input.order
    : (existingOrders.length ? Math.max(...existingOrders) + 1 : 0)

  if (existingOrders.includes(resolvedOrder)) {
    throw new TaskBoardError('ORDER_CONFLICT', { columnId, order: resolvedOrder })
  }

  // Check duplicate id
  if (tasks.some(t => t.id === id)) {
    throw new TaskBoardError('DUPLICATE_ID', { id })
  }

  const newTask = {
    id,
    title,
    description,
    status,
    column: columnId,
    order: resolvedOrder,
    priority,
    assignee,
    ...due ? { due } : {},
    dependsOn: [...dependsOn],
    version: 1,
    createdBy,
    createdAt: now,
    updatedAt: now,
  }

  if (Array.isArray(args[0])) {
    return {
      task: newTask,
      tasks: [...tasks, newTask],
    }
  }

  return newTask
}
