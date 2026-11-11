/** Status history is committed inside each task, in the same atomic board write.
 * Optional events.ndjson remains diagnostic, never the authority for an undo.
 */
import { randomUUID } from 'node:crypto'
import { isStatus } from './state-machine.js'

const state = task => ({ status: task.status, column: task.column, version: task.version, order: task.order })
const validState = value => value && isStatus(value.status) && typeof value.column === 'string'
  && Number.isSafeInteger(value.version) && value.version >= 1

export function validStatusHistory(task) {
  if (!task || typeof task !== 'object') return false
  if (task.statusHistory === undefined) return true
  if (!Array.isArray(task.statusHistory)) return false
  const ids = new Set()
  let version = 0
  for (const entry of task.statusHistory) {
    if (!entry || entry.schemaVersion !== 1 || typeof entry.id !== 'string' || !entry.id || ids.has(entry.id)
      || entry.taskId !== task.id || !['created', 'transition', 'undo'].includes(entry.kind)
      || !validState(entry.to) || entry.to.version <= version || entry.to.version > task.version
      || typeof entry.at !== 'string' || !Number.isFinite(Date.parse(entry.at))
      || typeof entry.actor !== 'string' || typeof entry.operation !== 'string') return false
    if (entry.kind === 'created' ? entry.from !== null : !validState(entry.from) || entry.to.version !== entry.from.version + 1) return false
    if (entry.kind === 'undo' && (typeof entry.undoOf !== 'string' || !ids.has(entry.undoOf))) return false
    ids.add(entry.id); version = entry.to.version
  }
  return true
}

export function appendStatusHistory(beforeTasks, nextTasks, meta) {
  const previous = new Map(beforeTasks.map(task => [task.id, task]))
  return nextTasks.map(task => {
    const before = previous.get(task.id), next = { ...task }
    // Mutators cannot replace the authoritative history supplied by the store.
    if (before?.statusHistory !== undefined) next.statusHistory = structuredClone(before.statusHistory)
    else delete next.statusHistory
    // The old low-level store permits incomplete legacy records. Keep them
    // readable, but do not invent a status/version history for unknown states.
    if (!validState(next) || before && !validState(before)) return next
    if (before && before.status === next.status && before.column === next.column) return next
    const history = next.statusHistory ?? []
    const entry = {
      schemaVersion: 1, id: randomUUID(), taskId: next.id, taskTitle: next.title,
      kind: !before ? 'created' : meta.statusUndoOf ? 'undo' : 'transition',
      from: before ? state(before) : null, to: state(next),
      at: meta.at, boardRevision: meta.boardRevision,
      actor: meta.actor ?? 'tool', operation: meta.op ?? 'write', session: meta.session ?? null,
      ...(meta.statusUndoOf ? { undoOf: meta.statusUndoOf } : {}),
      ...(before && history.length && (history.at(-1).to.status !== before.status || history.at(-1).to.column !== before.column) ? { gapBefore: true } : {}),
    }
    next.statusHistory = [...history, entry]
    return next
  })
}
