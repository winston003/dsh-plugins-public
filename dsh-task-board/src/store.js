/** Board file store: the single source of truth for the kanban board (M3 spec §2–§7).
 *
 * The board document `board.json` under the plugin data root IS the truth — not the session,
 * not memory, not a projection. All write coordination and atomic commits come from the host
 * primitive `@deepseek-ai/dsh-atomic-write`: `withFileLock` takes over a lock only when its
 * recorded PID has exited (a slow-but-alive writer never loses it), and `writeFileAtomic`
 * commits via wx-temp + rename so readers always see the old or the new complete document.
 * No hand-rolled lock protocol lives in this file.
 */
import { readFile, appendFile, mkdir } from 'node:fs/promises'
import { join } from 'node:path'
import { withFileLock, writeFileAtomic } from '@deepseek-ai/dsh-atomic-write'
import { TaskBoardError } from './errors.js'
import { DEFAULT_BOARD } from './board-constants.js'
import { MAX_DESCRIPTION_LENGTH } from './constants.js'
import { appendStatusHistory, validStatusHistory } from './status-history.js'

export const SCHEMA_VERSION = 2
const FILE_MODE = 0o600
const DIR_MODE = 0o700

/** A fresh first-run document. Absence of the file is initialization, never "corruption". */
function initDocument() {
  return {
    $schemaVersion: SCHEMA_VERSION,
    revision: 0,
    board: structuredClone(DEFAULT_BOARD),
    tasks: [],
    updatedAt: null,
  }
}

function serialize(doc) {
  return `${JSON.stringify(doc, null, 2)}\n`
}

function corrupt(path, cause) {
  return new TaskBoardError('BOARD_FILE_CORRUPT', { path, cause: String(cause?.message ?? cause) })
}

/** Parse and shape-check one board document text (spec §3). Throws TaskBoardError on damage. */
function parseDocument(text, path) {
  let doc
  try { doc = JSON.parse(text) } catch (error) { throw corrupt(path, error) }
  if (!doc || doc.$schemaVersion !== SCHEMA_VERSION
    || !Number.isSafeInteger(doc.revision) || doc.revision < 0
    || !doc.board || !Array.isArray(doc.board.columns)
    || !Array.isArray(doc.tasks)) throw corrupt(path, 'document shape')
  if (doc.tasks.some(task => task?.description !== undefined && (typeof task.description !== 'string' || task.description.length > MAX_DESCRIPTION_LENGTH))) throw corrupt(path, 'task description shape')
  if (doc.tasks.some(task => !validStatusHistory(task))) throw corrupt(path, 'task status history shape')
  return doc
}

/** Map host-primitive and IO failures onto the spec's file-level error codes. */
function mapWriteFailure(error) {
  if (error instanceof TaskBoardError) return error
  const message = String(error?.message ?? error)
  if (message.includes('timed out waiting for the writer lock')) {
    return new TaskBoardError('BOARD_LOCK_BUSY', { waitedMs: null, cause: message })
  }
  return new TaskBoardError('BOARD_IO', { op: 'commit', cause: message })
}

async function readRaw(path) {
  try { return await readFile(path, 'utf8') }
  catch (error) {
    if (error.code === 'ENOENT') return undefined
    throw new TaskBoardError('BOARD_IO', { op: `read:${path}`, cause: error.message })
  }
}

/**
 * @param {string} root plugin data root (`$DSH_HOME/task-board`, injected via config)
 * @param {{audit?: boolean, waitMs?: number}} options
 */
export function createBoardStore(root, { audit = false, waitMs = 5000 } = {}) {
  const boardPath = join(root, 'board.json')
  const bakPath = `${boardPath}.bak`
  const auditPath = join(root, 'events.ndjson')
  const diagnostics = []

  async function ensureRoot() {
    await mkdir(root, { recursive: true, mode: DIR_MODE })
  }

  function note(code, detail) {
    diagnostics.push({ code, at: new Date().toISOString(), ...detail })
    if (diagnostics.length > 100) diagnostics.shift()
  }

  /** In-lock recovery (spec §6): re-read the main file first — if someone else already
   *  healed or committed a parseable document, give up rewriting and only report. */
  async function recoverUnderLock() {
    const fresh = await readRaw(boardPath)
    if (fresh !== undefined) {
      try {
        const healed = parseDocument(fresh, boardPath)
        note('BOARD_FILE_CORRUPT_RECOVERED', { path: boardPath, by: 'other-writer' })
        return healed
      } catch { /* still corrupt below */ }
    }
    const bakText = await readRaw(bakPath)
    if (bakText !== undefined) {
      try {
        const candidate = parseDocument(bakText, bakPath)
        await writeFileAtomic(boardPath, serialize(candidate), { mode: FILE_MODE, dirMode: DIR_MODE })
        note('BOARD_FILE_CORRUPT_RECOVERED', { path: boardPath, by: 'backup' })
        return candidate
      } catch (error) {
        if (error instanceof TaskBoardError) throw error
        throw new TaskBoardError('BOARD_IO', { op: 'self-heal', cause: error.message })
      }
    }
    throw corrupt(boardPath, 'both board.json and board.json.bak unreadable')
  }

  /** Lock-free read for GET / snapshots and the apply-time preload (spec §3/§10-9). */
  async function read() {
    const text = await readRaw(boardPath)
    if (text === undefined) return initDocument()
    try { return parseDocument(text, boardPath) }
    catch (mainError) {
      // The out-of-lock load is only a candidate recovery source (spec §6, M1 fix).
      let candidate = null
      const bakText = await readRaw(bakPath)
      if (bakText !== undefined) {
        try { candidate = parseDocument(bakText, bakPath) } catch { candidate = null }
      }
      if (!candidate) throw corrupt(boardPath, mainError.message)
      try {
        return await withFileLock(boardPath, recoverUnderLock, { waitMs })
      } catch (error) { throw mapWriteFailure(error) }
    }
  }

  /** Append one audit line inside the lock after commit. Failure is diagnostic-only (spec §5/M5):
   *  a committed truth must never be reported as a failed tool call. */
  async function appendAudit(actor, session, revision, op, payload) {
    if (!audit) return
    try {
      const line = `${JSON.stringify({ at: new Date().toISOString(), actor, session: session ?? null, revision, op, payload })}\n`
      await appendFile(auditPath, line, { mode: FILE_MODE })
    } catch (error) {
      note('BOARD_AUDIT_APPEND_FAILED', { cause: error.message })
    }
  }

  /**
   * One guarded write cycle under the host lock (spec §4).
   * @param mutate ({tasks, board}) => {ok:true, payload, tasks} | {ok:false, error} — guard
   *        failures return without any write (v1 §5 chain semantics unchanged).
   */
  async function commit(mutate, meta = {}) {
    await ensureRoot()
    let op
    try {
      return await withFileLock(boardPath, async () => {
        let doc
        const text = await readRaw(boardPath)
        if (text === undefined) doc = initDocument()
        else {
          try { doc = parseDocument(text, boardPath) }
          catch { doc = await recoverUnderLock() }
        }

        const snapshot = { tasks: structuredClone(doc.tasks), board: structuredClone(doc.board) }
        const result = mutate(snapshot)
        if (!result.ok) return result

        const at = new Date().toISOString()
        const tasks = appendStatusHistory(doc.tasks, result.tasks, { ...meta, at, boardRevision: doc.revision + 1 })
        if (tasks.some(task => !validStatusHistory(task))) throw new TaskBoardError('BOARD_IO', { op: 'status-history' })
        const payload = result.payload?.id
          ? tasks.find(task => task.id === result.payload.id) ?? result.payload
          : result.payload?.tasks ? { ...result.payload, tasks: result.payload.tasks.map(task => tasks.find(t => t.id === task.id) ?? task) } : result.payload
        const next = {
          $schemaVersion: SCHEMA_VERSION,
          revision: doc.revision + 1,
          board: snapshot.board,
          tasks,
          updatedAt: at,
        }
        op = meta.op ?? 'write'
        // Canonical order: backup of the pre-commit document first, then the commit itself.
        await writeFileAtomic(bakPath, serialize(doc), { mode: FILE_MODE, dirMode: DIR_MODE })
        await writeFileAtomic(boardPath, serialize(next), { mode: FILE_MODE, dirMode: DIR_MODE })
        await appendAudit(meta.actor ?? 'tool', meta.session, next.revision, op, payload ?? null)
        return { ...result, tasks, payload, revision: next.revision }
      }, { waitMs })
    } catch (error) {
      throw mapWriteFailure(error)
    }
  }

  /** Audit tail read for GET /events?since=<byte-offset>. A rebuilt stream restarts at 0. */
  async function readAudit(since = 0) {
    const text = await readRaw(auditPath)
    if (text === undefined || since >= text.length) return { events: [], nextOffset: text?.length ?? 0 }
    const offset = Math.max(0, Math.min(since, text.length))
    const slice = text.slice(offset)
    const events = slice.split('\n').filter(Boolean).map(line => { try { return JSON.parse(line) } catch { return { corrupt: true } } })
    return { events, nextOffset: text.length }
  }

  return {
    root,
    boardPath,
    bakPath,
    auditPath,
    ensureRoot,
    read,
    commit,
    readAudit,
    diagnostics,
    report: () => [...diagnostics],
  }
}
