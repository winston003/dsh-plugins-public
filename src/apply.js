/** Cordis plugin entry for dsh-task-board (M3): board-file truth, tools, HTTP read API.
 *
 * apply(ctx, config) — config comes from the profile patch row (`root: !!js dshHomePath('task-board')`).
 * The projection registration and session-event auditing of v0/M2a are retired: the board
 * document under the data root is the truth (spec §1), reads go over the node-half HTTP API
 * when a webServer is present (web profiles); headless profiles get storage + tools only.
 */
import { watch } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { homedir } from 'node:os'
import { buildToolDefinitions } from './tools.js'
import { createBoardStore } from './store.js'
import { assertBoardWithinCap } from './board.js'
import { TRANSITIONS } from './state-machine.js'
import { PRIORITIES } from './constants.js'
import { createHumanActionApi, boardAdmission, createHumanActionHandler, safeBoardCode, writeJson } from './human-actions.js'
import { defineTool } from '@deepseek-ai/dsh-tools'
import { handleTaskMove, handleTaskCreate } from './tools.js'

/** In-process, delegated execution adapter. It keeps the original board as truth and
 * preserves its version/transition/dependency/WIP guards. This is not a browser identity. */
export function createExecutionBoardApi(store) {
  return {
    async readBoard() { return structuredClone(await store.read()) },
    async createHumanTask(args) {
      const result = await createHumanActionApi(store)({ action: 'create', args })
      if (!result.body.ok) throw Object.assign(Error(result.body.error.code), { code: result.body.error.code })
      return structuredClone(result.body.payload)
    },
    async createTask(args) {
      if (!args || typeof args !== 'object' || Array.isArray(args) || typeof args.title !== 'string' || !args.title.trim() || Object.keys(args).some(key => !['title', 'description', 'sessionId'].includes(key)) || (args.sessionId !== undefined && args.sessionId !== null && (typeof args.sessionId !== 'string' || !args.sessionId || args.sessionId.length > 512 || /[\x00-\x1f]/.test(args.sessionId)))) throw Object.assign(Error('INVALID_FIELD'), { code: 'INVALID_FIELD' })
      const result = await store.commit(snapshot => handleTaskCreate(snapshot, { title: args.title, description: args.description }, true),
        { op: 'execution_create', actor: 'agent:development-cycle', session: args.sessionId ?? null })
      if (!result.ok) throw Object.assign(Error(result.error.code), { code: result.error.code })
      return structuredClone(result.payload)
    },
    async readTask(id) {
      const doc = await store.read()
      const matches = doc.tasks.filter(task => task.id === id)
      if (matches.length !== 1) throw Object.assign(Error('TASK_NOT_FOUND'), { code: 'TASK_NOT_FOUND' })
      return structuredClone(matches[0])
    },
    async moveTask({ id, expectedVersion, toStatus }) {
      if (!Number.isSafeInteger(expectedVersion)) throw Object.assign(Error('VERSION_REQUIRED'), { code: 'VERSION_REQUIRED' })
      const result = await store.commit(snapshot => handleTaskMove(snapshot, { id, expectedVersion, toStatus }, true),
        { op: 'execution_move', actor: 'agent:development-cycle', session: null })
      if (!result.ok) throw Object.assign(Error(result.error.code), { code: result.error.code })
      return structuredClone(result.payload)
    },
  }
}

export const name = 'task-board'
export const inject = ['tools']

function resolveRoot(config) {
  if (typeof config?.root === 'string' && config.root.length > 0) return config.root
  const dshHome = process.env.DSH_HOME ?? join(homedir(), '.dsh')
  return join(dshHome, 'task-board')
}

/** Read API handlers, kept standalone so tests can drive them without a socket. */
export function createReadApi(store) {
  return {
    async board(headers = {}) {
      const doc = await store.read()
      const etag = `"r${doc.revision}"`
      if (headers['if-none-match'] === etag) return { status: 304, etag, body: null }
      return { status: 200, etag, body: { ...doc, ui: { transitions: TRANSITIONS, priorities: PRIORITIES, statusHistoryVersion: 1, undoStatus: true } } }
    },
    async events(since = 0) {
      return { status: 200, body: await store.readAudit(since) }
    },
  }
}

export function apply(ctx, config = {}) {
  const root = resolveRoot(config)
  const store = createBoardStore(root, { audit: config.audit === true, waitMs: config.waitMs ?? 5000 })
  ctx.provide?.('taskBoard', createExecutionBoardApi(store))

  // Preload once at apply: ensure the root exists (withFileLock requires the parent dir) and
  // run the standing board-cap check (spec §10-9, same semantics as v1's startup validation).
  const ready = store.ensureRoot()
    .then(() => store.read())
    .then(doc => { assertBoardWithinCap(doc.board); return doc })
    .catch(error => {
      // A corrupt board with no backup is fail-closed: report loudly, keep tools returning
      // BOARD_FILE_CORRUPT. The plugin still mounts so the diagnosis is reachable.
      ctx.logger?.warn?.(`task-board: preload failed: ${error.code ?? error.message}`)
      return null
    })

  const getStore = () => store
  if (ctx.tools?.register) {
    for (const tool of buildToolDefinitions(store, defineTool)) ctx.tools.register(tool)
  }

  // Optional web-server half (web profiles only): read API + directory-watch SSE.
  // fs.watch must observe the DIRECTORY, not the file — atomic writes replace the inode,
  // and a file watcher would go silently blind after the first commit (spec §8, round-1 S3).
  const mountWeb = webCtx => {
    const api = createReadApi(store)
    const subscribers = new Set()
    const routeDisposers = []
    const register = route => {
      const dispose = webCtx.webServer.register(route)
      if (typeof dispose === 'function') routeDisposers.push(dispose)
    }
    let lastRevision = null
    // webServer is a bare carrier, not an authentication middleware. Every exact route
    // must use the official Connection service before it reads data or attaches SSE.
    const authenticatedRead = handler => async (req, res) => {
      const rejected = boardAdmission(req, webCtx.connection)
      if (rejected) { writeJson(res, rejected.status, rejected.body); return }
      if (req.method !== 'GET') { writeJson(res, 405, { ok: false, error: { code: 'METHOD_NOT_ALLOWED' } }); return }
      return handler(req, res)
    }

    const broadcast = revision => {
      for (const res of subscribers) {
        try { res.write(`event: revision\ndata: ${JSON.stringify({ revision })}\n\n`) } catch { subscribers.delete(res) }
      }
    }

    register({
      kind: 'exact',
      path: '/api/task-board/board',
      handler: authenticatedRead(async (req, res) => {
        try {
          const result = await api.board(req.headers)
          res.writeHead(result.status, { 'content-type': 'application/json', etag: result.etag })
          res.end(result.body === null ? undefined : JSON.stringify(result.body))
        } catch (error) {
          res.writeHead(500, { 'content-type': 'application/json' })
          res.end(JSON.stringify({ ok: false, error: { code: safeBoardCode(error) } }))
        }
      }),
    })

    register({
      kind: 'exact',
      path: '/api/task-board/events',
      handler: authenticatedRead(async (req, res) => {
        const since = Number(new URL(req.url, 'http://local').searchParams.get('since') ?? 0) || 0
        try {
          const result = await api.events(since)
          res.writeHead(200, { 'content-type': 'application/json' })
          res.end(JSON.stringify(result.body))
        } catch (error) {
          res.writeHead(500, { 'content-type': 'application/json' })
          res.end(JSON.stringify({ ok: false, error: { code: safeBoardCode(error) } }))
        }
      }),
    })

    register({
      kind: 'exact',
      path: '/api/task-board/watch',
      handler: authenticatedRead((req, res) => {
        res.writeHead(200, {
          'content-type': 'text/event-stream',
          'cache-control': 'no-cache',
          connection: 'keep-alive',
        })
        subscribers.add(res)
        // Initial frame must reflect current truth, not the apply-time snapshot.
        store.read().then(doc => { if (doc) { lastRevision = doc.revision; broadcast(doc.revision) } }).catch(() => {})
        const heartbeat = setInterval(() => { try { res.write(': ping\n\n') } catch { subscribers.delete(res) } }, 25000)
        // IncomingMessage close may mean the request body completed; ServerResponse close
        // is the stream lifetime used by EventSource.
        res.on('close', () => { subscribers.delete(res); clearInterval(heartbeat) })
      }),
    })

    register({
      kind: 'exact', path: '/api/task-board/action',
      handler: createHumanActionHandler(store, webCtx.connection, webCtx.webServer.protocol ?? 'http:'),
    })

    let watcherDebounce = null
    let watcher = null
    let disposed = false
    // persistent:false — the host web server (not this watcher) keeps the process alive,
    // and a persistent watcher would hang every context that mounts routes in tests.
    // Fresh roots do not exist when the service injection callback first runs. Do not
    // call fs.watch until initialization has created the directory, and respect disposal.
    ready.then(doc => {
      if (disposed || !doc) return
      try {
        watcher = watch(root, { persistent: false }, (event, filename) => {
          if (typeof filename === 'string' && !filename.endsWith('board.json')) return
          clearTimeout(watcherDebounce)
          watcherDebounce = setTimeout(async () => {
            try {
              const text = await readFile(store.boardPath, 'utf8')
              const revision = JSON.parse(text).revision
              if (revision !== lastRevision) { lastRevision = revision; broadcast(revision) }
            } catch { /* mid-write or unreadable: the next event or poll catches up */ }
          }, 50)
        })
        watcher.on('error', () => ctx.logger?.warn?.('task-board: watcher unavailable'))
      } catch { ctx.logger?.warn?.('task-board: watcher unavailable') }
    })
    webCtx.effect?.(() => () => {
      disposed = true; watcher?.close(); clearTimeout(watcherDebounce)
      for (const res of subscribers) res.end()
      subscribers.clear()
      for (const dispose of routeDisposers) dispose()
    }, 'task-board: web api')
  }

  if (typeof ctx.inject === 'function') ctx.inject(['webServer', 'connection'], mountWeb)

  return { store, getStore, ready }
}
