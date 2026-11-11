/** Tool handlers and DSH tool definitions for dsh-task-board (M3: board-file truth).
 *
 * Handlers stay pure: ({tasks, board}, args, inTurn) -> {ok, payload?, tasks?, error?} — the
 * guard chain (v1 §5 full ordering, unchanged) runs inside; on success they return the next
 * tasks array, which the store commits under the host file lock. No session records are written
 * in M3 — the v0 plugin-record channel is retired (spec §5).
 */
import {
  createTask,
  updateTask,
  moveTask,
  reorderColumn,
  queryTasks,
  cancelTask,
  undoTaskStatus,
} from './board.js'
import { TaskBoardError } from './errors.js'
import { MAX_DESCRIPTION_LENGTH } from './constants.js'

function formatError(error) {
  if (error instanceof TaskBoardError) {
    return { ok: false, error: { code: error.code, detail: error.detail ?? {} } }
  }
  return { ok: false, error: { code: error.code || 'UNKNOWN_ERROR', detail: error.detail ?? {} } }
}

function guard(fn, args, inTurn) {
  try { return fn(args, inTurn) } catch (error) { return formatError(error) }
}

export function handleTaskCreate({ tasks, board }, args, inTurn = true) {
  return guard((a, t) => {
    const created = createTask(tasks, board, { ...a, inTurn: t })
    return { ok: true, payload: created.task, tasks: created.tasks }
  }, args, inTurn)
}

export function handleTaskUpdate({ tasks, board }, args, inTurn = true) {
  return guard((a, t) => {
    const next = updateTask(tasks, board, { ...a, inTurn: t })
    return { ok: true, payload: next.find(task => task.id === a.id), tasks: next }
  }, args, inTurn)
}

export function handleTaskMove({ tasks, board }, args, inTurn = true) {
  return guard((a, t) => {
    if (a.items) {
      const reordered = reorderColumn(tasks, board, { ...a, inTurn: t })
      const affectedTasks = reordered.affectedTasks ?? []
      return { ok: true, payload: { column: a.column, tasks: affectedTasks }, tasks: reordered }
    }
    const moved = moveTask(tasks, board, { ...a, inTurn: t })
    return { ok: true, payload: moved.find(task => task.id === a.id), tasks: moved }
  }, args, inTurn)
}

export function handleTaskQuery({ tasks }, args, inTurn = true) {
  return guard(() => ({ ok: true, payload: queryTasks(tasks, args) }), args, inTurn)
}

export function handleTaskCancel({ tasks, board }, args, inTurn = true) {
  return guard((a, t) => {
    const cancelled = cancelTask(tasks, board, { ...a, inTurn: t })
    return { ok: true, payload: cancelled.find(task => task.id === a.id), tasks: cancelled }
  }, args, inTurn)
}

// Kept out of Agent tool registration: this is an explicit human correction.
export function handleTaskUndo({ tasks, board }, args, inTurn = true) {
  return guard((a, t) => {
    const next = undoTaskStatus(tasks, board, { ...a, inTurn: t })
    return { ok: true, payload: next.find(task => task.id === a.id), tasks: next }
  }, args, inTurn)
}

// The model only ever sees the outcome envelope; internal shapes stay server-side.
function toModelResult(res) {
  return res.ok ? { ok: true, payload: res.payload } : { ok: false, error: res.error }
}

const envelopeOutput = (renderSummary) => ({
  schema: {
    type: 'object',
    additionalProperties: false,
    properties: {
      ok: { type: 'boolean', required: true },
      payload: { type: 'object', additionalProperties: true },
      error: {
        type: 'object',
        additionalProperties: false,
        properties: {
          code: { type: 'string', required: true },
          detail: { type: 'object', additionalProperties: true },
        },
      },
    },
  },
  render: (_args, value) => [{
    type: 'text',
    text: value.ok ? renderSummary(value.payload) : `Task operation failed: ${value.error?.code}`,
  }],
})

/**
 * Store-backed tool definitions. Writes go through store.commit (host file lock + atomic
 * rename, spec §4); reads snapshot the board document. Pass the host `defineTool` so
 * parameter specs compile to JSON Schema for the wire (the identity default silently broke
 * the wire schema once already; it must not come back).
 */
export function buildToolDefinitions(store, defineTool) {
  const define = defineTool ?? (definition => definition)
  const sessionIdOf = exec => exec?.agent?.session?.id ?? null
  const write = async (exec, op, handler, args) => {
    try {
      const res = await store.commit(
        snapshot => handler(snapshot, args, Boolean(exec?.agent)),
        { op, actor: `tool:${op}`, session: sessionIdOf(exec) },
      )
      return toModelResult(res)
    } catch (error) {
      // File-level failures (lock busy / corrupt / IO) precede the guard chain (spec §7).
      return toModelResult(formatError(error))
    }
  }

  return [
    define({
      name: 'task_create',
      description: 'Create a new task with stable id, column, order and initial status todo.',
      parameters: {
        title: { type: 'string', required: true, description: 'Task title' },
        description: { type: 'string', description: `Optional multiline task description, at most ${MAX_DESCRIPTION_LENGTH} UTF-16 code units; plain text, not execution authorization.` },
        status: { type: 'string', description: 'Status (backlog|todo|in_progress|blocked|review|done|cancelled)' },
        column: { type: 'string', description: 'Target Kanban column' },
        priority: { type: 'string', description: 'Priority (low|normal|high|urgent)' },
        assignee: { type: 'string', description: 'Assignee identity' },
        due: { type: 'string', description: 'ISO-8601 due date' },
        dependsOn: { type: 'array', items: { type: 'string' }, description: 'Task IDs this task depends on' },
      },
      output: envelopeOutput(p => `Created task ${p.id}: ${p.title}`),
      execute(args, exec) {
        return write(exec, 'task_create', handleTaskCreate, args)
      },
    }),

    define({
      name: 'task_update',
      description: 'Update fields of an existing task with optimistic version check.',
      parameters: {
        id: { type: 'string', required: true, description: 'Task ID' },
        expectedVersion: { type: 'integer', required: true, description: 'Current task version' },
        patch: { type: 'object', additionalProperties: true, required: true, description: `Field updates; description may be a multiline string (at most ${MAX_DESCRIPTION_LENGTH} UTF-16 code units), or empty to clear it.` },
      },
      output: envelopeOutput(p => `Updated task ${p.id}`),
      execute(args, exec) {
        return write(exec, 'task_update', handleTaskUpdate, args)
      },
    }),

    define({
      name: 'task_move',
      description: 'Move a single task or reorder a column atomically.',
      parameters: {
        id: { type: 'string', description: 'Task ID for single move' },
        expectedVersion: { type: 'integer', description: 'Expected version for single move' },
        toStatus: { type: 'string', description: 'Target status' },
        toColumn: { type: 'string', description: 'Target column' },
        order: { type: 'integer', description: 'Target order' },
        column: { type: 'string', description: 'Column ID for reorder mode' },
        items: {
          type: 'array',
          items: {
            type: 'object',
            additionalProperties: false,
            properties: {
              id: { type: 'string', required: true },
              order: { type: 'integer', required: true },
              version: { type: 'integer', required: true },
            },
          },
          description: 'Items for atomic reorder mode',
        },
      },
      output: envelopeOutput(p => p.column ? `Reordered column ${p.column}` : `Moved task ${p.id} to ${p.status}`),
      execute(args, exec) {
        return write(exec, 'task_move', handleTaskMove, args)
      },
    }),

    define({
      name: 'task_query',
      description: 'Query tasks with filtering and count aggregations (read-only).',
      parameters: {
        status: { type: 'string' },
        column: { type: 'string' },
        assignee: { type: 'string' },
        dueBefore: { type: 'string' },
        dueAfter: { type: 'string' },
      },
      output: envelopeOutput(p => `Found ${p.tasks?.length ?? 0} tasks`),
      async execute(args, exec) {
        try {
          const doc = await store.read()
          return toModelResult(handleTaskQuery(doc, args, Boolean(exec?.agent)))
        } catch (error) {
          return toModelResult(formatError(error))
        }
      },
    }),

    define({
      name: 'task_cancel',
      description: 'Cancel a task, moving it to cancelled column with version check.',
      parameters: {
        id: { type: 'string', required: true, description: 'Task ID' },
        expectedVersion: { type: 'integer', required: true, description: 'Expected task version' },
      },
      output: envelopeOutput(p => `Cancelled task ${p.id}`),
      execute(args, exec) {
        return write(exec, 'task_cancel', handleTaskCancel, args)
      },
    }),
  ]
}
