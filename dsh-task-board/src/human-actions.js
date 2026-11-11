/** New, explicitly authorized human-web adapter. Agent tool turn guards are unchanged.
 * Official Connection admission is the authentication boundary; Origin alone is not auth.
 */
import { handleTaskCreate, handleTaskMove, handleTaskUpdate, handleTaskCancel, handleTaskUndo } from './tools.js'
import { PATCH_WHITELIST, MAX_DESCRIPTION_LENGTH } from './constants.js'

export const MAX_HUMAN_BODY_BYTES = 32 * 1024
const object = value => value !== null && typeof value === 'object' && !Array.isArray(value)
const ownKeys = (value, allowed) => object(value) && Object.keys(value).every(key => allowed.includes(key))
const text = value => typeof value === 'string' && value.length > 0 && value.length <= 4096
const version = value => Number.isSafeInteger(value) && value >= 1
const handlers = { create: handleTaskCreate, move: handleTaskMove, update: handleTaskUpdate, cancel: handleTaskCancel, undo: handleTaskUndo }
const fields = {
  create: ['title', 'description', 'status', 'column', 'priority', 'assignee', 'due', 'dependsOn'],
  move: ['id', 'expectedVersion', 'toStatus', 'toColumn', 'order'],
  update: ['id', 'expectedVersion', 'patch'],
  cancel: ['id', 'expectedVersion'],
  undo: ['id', 'expectedVersion', 'changeId'],
}
const publicCodes = new Set(['TURN_REQUIRED', 'TASK_NOT_FOUND', 'VERSION_CONFLICT', 'UNKNOWN_STATUS', 'INVALID_FIELD', 'IMMUTABLE_FIELD', 'ILLEGAL_TRANSITION', 'UNKNOWN_COLUMN', 'COLUMN_STATUS_MISMATCH', 'UNKNOWN_DEPENDENCY', 'DEPENDENCY_CYCLE', 'ACTIVE_LIMIT', 'WIP_LIMIT', 'DEPENDENCY_BLOCKED', 'ORDER_CONFLICT', 'VERSION_GAP', 'BOARD_FILE_CORRUPT', 'BOARD_LOCK_BUSY', 'BOARD_IO', 'BOARD_WIP_OVER_CAP', 'STATUS_UNDO_NOT_AVAILABLE'])
export function safeBoardCode(error) { return publicCodes.has(error?.code) ? error.code : 'BOARD_IO' }

export function writeJson(res, status, body, headers = {}) {
  res.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store', ...headers })
  res.end(JSON.stringify(body))
}
const failure = (code, status = 400) => ({ status, body: { ok: false, error: { code } } })

/** Uses the current official service, never cookie parsing, secrets, or a synthetic Peer. */
export function boardAdmission(req, connection, humanOnly = false) {
  if (typeof connection?.admit !== 'function' || !connection.browserPeer) return failure('AUTH_UNAVAILABLE', 503)
  try {
    const admission = connection.admit(req)
    if (admission?.rejection) return failure(admission.rejection === 403 ? 'FORBIDDEN' : 'AUTH_REQUIRED', admission.rejection === 403 ? 403 : 401)
    if (!admission?.peer || admission.peer.principal?.kind !== 'owner') return failure('FORBIDDEN', 403)
    if (humanOnly && admission.peer !== connection.browserPeer) return failure('HUMAN_CHANNEL_REQUIRED', 403)
    return null
  } catch { return failure('AUTH_UNAVAILABLE', 503) }
}

export function isSameOrigin(req, protocol = 'http:') {
  const origin = req.headers?.origin, host = req.headers?.host
  if (typeof origin !== 'string' || typeof host !== 'string' || !['http:', 'https:'].includes(protocol)) return false
  try {
    const target = new URL(`${protocol}//${host}`), source = new URL(origin)
    return target.username === '' && target.password === '' && target.pathname === '/' && !target.search && !target.hash && source.origin === origin && source.origin === target.origin
  } catch { return false }
}

function validateBody(body) {
  if (!ownKeys(body, ['action', 'args']) || typeof body.action !== 'string' || !Object.hasOwn(handlers, body.action)) return failure('INVALID_ACTION')
  const { action, args } = body
  if (!ownKeys(args, fields[action])) return failure('INVALID_ARGUMENTS')
  if (action !== 'create' && !version(args.expectedVersion)) return failure('EXPECTED_VERSION_REQUIRED')
  if (action !== 'create' && !text(args.id)) return failure('INVALID_ARGUMENTS')
  if (action === 'undo' && !text(args.changeId)) return failure('INVALID_ARGUMENTS')
  if (action === 'create' && !text(args.title)) return failure('INVALID_ARGUMENTS')
  if (action === 'update' && (!ownKeys(args.patch, PATCH_WHITELIST) || Object.keys(args.patch).length === 0)) return failure('INVALID_ARGUMENTS')
  const values = action === 'update' ? args.patch : args
  if (Object.hasOwn(values, 'description') && (typeof values.description !== 'string' || values.description.length > MAX_DESCRIPTION_LENGTH)) return failure('INVALID_ARGUMENTS')
  for (const key of ['title', 'status', 'column', 'priority', 'assignee', 'toStatus', 'toColumn']) {
    if (Object.hasOwn(values, key) && !text(values[key])) return failure('INVALID_ARGUMENTS')
  }
  if (Object.hasOwn(values, 'due') && values.due !== null && !text(values.due)) return failure('INVALID_ARGUMENTS')
  if (Object.hasOwn(values, 'order') && (!Number.isSafeInteger(values.order) || values.order < 0)) return failure('INVALID_ARGUMENTS')
  if (Object.hasOwn(values, 'dependsOn') && (!Array.isArray(values.dependsOn) || values.dependsOn.length > 256 || !values.dependsOn.every(text))) return failure('INVALID_ARGUMENTS')
  if (action === 'move' && args.toStatus === undefined && args.toColumn === undefined && args.order === undefined) return failure('INVALID_ARGUMENTS')
  return null
}

/** Commits only domain-approved tasks. The explicit human channel supplies execution authority,
 * not an Agent/session identity. The existing Agent tool.execute guard is never modified.
 */
export function createHumanActionApi(store) {
  return async body => {
    const invalid = validateBody(body)
    if (invalid) return invalid
    try {
      const { action, args } = body
      const result = await store.commit(snapshot => {
        const outcome = handlers[action](snapshot, args, true)
        if (action === 'create' && outcome.ok) {
          const human = { ...outcome.payload, createdBy: 'human' }
          return { ...outcome, payload: human, tasks: outcome.tasks.map(task => task.id === human.id ? human : task) }
        }
        return outcome
      }, { op: `human_${action}`, actor: 'human:web', session: null, ...(action === 'undo' ? { statusUndoOf: args.changeId } : {}) })
      if (!result.ok) {
        const code = safeBoardCode(result.error)
        return failure(code, ['VERSION_CONFLICT', 'STATUS_UNDO_NOT_AVAILABLE'].includes(code) ? 409 : 400)
      }
      return { status: 200, body: { ok: true, payload: result.payload } }
    } catch (error) {
      const code = safeBoardCode(error)
      return failure(code, code === 'BOARD_LOCK_BUSY' ? 409 : 500)
    }
  }
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0, done = false
    const chunks = []
    const clean = () => { req.off('data', onData); req.off('end', onEnd); req.off('error', onError); req.off('aborted', onAbort) }
    const finish = (error, value) => {
      if (done) return
      done = true; clean()
      if (error) reject(error); else resolve(value)
    }
    const onData = chunk => {
      const bytes = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)
      size += bytes.length
      if (size > MAX_HUMAN_BODY_BYTES) { finish(failure('BODY_TOO_LARGE', 413)); req.resume?.(); return }
      chunks.push(bytes)
    }
    const onEnd = () => {
      try { finish(null, JSON.parse(Buffer.concat(chunks).toString('utf8'))) }
      catch { finish(failure('INVALID_JSON')) }
    }
    const onError = () => finish(failure('INVALID_BODY'))
    const onAbort = () => finish(failure('INVALID_BODY'))
    req.on('data', onData); req.on('end', onEnd); req.on('error', onError); req.on('aborted', onAbort)
  })
}

export function createHumanActionHandler(store, connection, protocol = 'http:') {
  const act = createHumanActionApi(store)
  return async (req, res) => {
    let rejected = boardAdmission(req, connection, true)
    if (!rejected && req.method !== 'POST') rejected = failure('METHOD_NOT_ALLOWED', 405)
    if (!rejected && !isSameOrigin(req, protocol)) rejected = failure('ORIGIN_REJECTED', 403)
    if (!rejected && !/^application\/json(?:\s*;\s*charset=utf-8)?$/i.test(req.headers?.['content-type'] ?? '')) rejected = failure('JSON_REQUIRED', 415)
    const length = req.headers?.['content-length']
    if (!rejected && length !== undefined && (typeof length !== 'string' || !/^\d+$/.test(length) || !Number.isSafeInteger(Number(length)))) rejected = failure('INVALID_BODY')
    if (!rejected && Number(length) > MAX_HUMAN_BODY_BYTES) rejected = failure('BODY_TOO_LARGE', 413)
    if (rejected) { req.resume?.(); writeJson(res, rejected.status, rejected.body); return }
    try {
      const result = await act(await readBody(req))
      writeJson(res, result.status, result.body)
    } catch (result) { writeJson(res, result?.status ?? 400, result?.body ?? failure('INVALID_BODY').body) }
  }
}
