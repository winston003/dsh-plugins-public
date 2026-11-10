/**
 * Host half of the orgdev architecture lens.
 *
 * One read-only HTTP surface under /arch-lens/api, registered on the Host web
 * server. The browser half is a separate module (`client.js`) that renders the
 * sidebar entry and the main page. No tool is registered, no service mutates
 * state, and no request can trigger a deployment, a collection on the trusted
 * side, a credential read or a write to another account.
 */
import { join } from 'node:path'
import { collectAll, DEFAULT_CONFIG, enrichEnvelopeWithPrDetail, fetchPrDetail, ontologyDetail } from './lib/collect.mjs'
import { PLUGIN } from './lib/plugin-meta.mjs'
import { createSnapshotStore } from './lib/snapshots.mjs'

export const inject = ['webServer']

function json(res, status, value) {
  const body = JSON.stringify(value)
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    'x-content-type-options': 'nosniff',
  })
  res.end(body)
}

function sameOrigin(req) {
  const origin = req.headers.origin
  const host = req.headers.host
  if (!origin) return true
  try {
    return new URL(origin).host === host
  } catch {
    return false
  }
}

export function apply(ctx, config = {}) {
  const cfg = { ...DEFAULT_CONFIG, ...(config ?? {}) }
  const home = process.env.DSH_HOME || '/data/dsh'
  const store = createSnapshotStore({
    dir: join(home, 'state', 'orgdev-arch-lens', 'snapshots'),
    retention: Number.isSafeInteger(cfg.snapshotRetention) && cfg.snapshotRetention > 0 ? cfg.snapshotRetention : 30,
  })
  const cacheTtlMs = Number.isSafeInteger(cfg.cacheTtlMs) && cfg.cacheTtlMs >= 0 ? cfg.cacheTtlMs : 60_000
  const snapshotIntervalMs = Number.isSafeInteger(cfg.snapshotIntervalMs) && cfg.snapshotIntervalMs >= 0 ? cfg.snapshotIntervalMs : 600_000
  // A cold page load must not wait for GitHub. Replay the newest durable
  // snapshot immediately (stale-while-revalidate) and refresh in the
  // background; only a snapshot older than this bound is treated as unusable.
  const replayMaxAgeMs = Number.isSafeInteger(cfg.replayMaxAgeMs) && cfg.replayMaxAgeMs > 0 ? cfg.replayMaxAgeMs : 30 * 60_000
  // Test seam: the real collector spawns read-only subprocesses; tests inject
  // a stub so replay/refresh logic can be exercised without network access.
  const collectAllImpl = typeof cfg.collectAll === 'function' ? cfg.collectAll : collectAll
  const prDetailImpl = typeof cfg.prDetailImpl === 'function' ? cfg.prDetailImpl : fetchPrDetail

  let cached = null
  let cachedAt = 0
  let inflight = null

  function startRefresh() {
    return (async () => {
      const envelope = await collectAllImpl({ config: cfg, ctx })
      cached = envelope
      cachedAt = Date.now()
      let savedId = null
      try {
        const newest = await store.newestAgeMs()
        if (newest >= snapshotIntervalMs) {
          const saved = await store.save(envelope)
          savedId = saved.id
        }
      } catch (error) {
        envelope.snapshotError = String(error?.message ?? error)
      }
      return {
        envelope,
        cache: { hit: false, ageMs: 0, ttlMs: cacheTtlMs },
        snapshot: { savedId, intervalMs: snapshotIntervalMs, dir: store.dir },
      }
    })().finally(() => {
      inflight = null
    })
  }

  async function replayEnvelope() {
    try {
      const rows = await store.list()
      if (rows.length === 0) return null
      const newest = rows[0]
      const ageMs = Date.now() - Date.parse(newest.mtime)
      if (!Number.isFinite(ageMs) || ageMs > replayMaxAgeMs) return null
      const saved = await store.read(newest.id)
      if (!saved?.payload) return null
      return { envelope: saved.payload, ageMs, id: newest.id }
    } catch {
      return null
    }
  }

  async function collect(force) {
    const now = Date.now()
    if (!force && cached && now - cachedAt < cacheTtlMs) {
      return { envelope: cached, cache: { hit: true, ageMs: now - cachedAt, ttlMs: cacheTtlMs }, snapshot: { savedId: null, intervalMs: snapshotIntervalMs } }
    }
    if (inflight) return inflight
    if (!force) {
      const replay = await replayEnvelope()
      if (replay) {
        inflight = startRefresh()
        inflight.catch((error) => {
          ctx.logger?.warn?.(`arch-lens: background refresh failed: ${String(error?.message ?? error)}`)
        })
        return {
          envelope: replay.envelope,
          cache: { hit: false, replayed: true, ageMs: replay.ageMs, ttlMs: cacheTtlMs, snapshotId: replay.id },
          snapshot: { savedId: null, intervalMs: snapshotIntervalMs, dir: store.dir },
        }
      }
    }
    inflight = startRefresh()
    return inflight
  }

  async function handler(req, res) {
    const url = new URL(req.url ?? '/', `http://${req.headers.host ?? '127.0.0.1'}`)
    const path = url.pathname.replace(/\/+$/, '') || '/'
    const method = req.method ?? 'GET'
    try {
      // The Host web server does not put a prefix route behind the console's
      // cookie gate automatically. Ask Connection to apply the same Host,
      // Origin and signed-browser-cookie checks the shipped routes get, so a
      // loopback route cannot become an unauthenticated data leak.
      // Fail closed. If a DSH build does not expose the Connection gate, this
      // loopback route must not serve data unauthenticated.
      // Keep the method on its service: detaching it loses 'this' and the
      // Connection gate throws instead of rejecting. Fail closed only when the
      // service or the method is absent.
      const connection = ctx.get?.('connection')
      if (typeof connection?.requestRejection !== 'function') return json(res, 503, { ok: false, error: 'auth_gate_unavailable' })
      const rejection = connection.requestRejection({ headers: req.headers })
      if (rejection) return json(res, rejection, { ok: false, error: rejection === 401 ? 'unauthenticated' : 'untrusted_origin' })
      if (path === '/arch-lens/api/health') {
        if (method !== 'GET') return json(res, 405, { ok: false, error: 'method_not_allowed' })
        return json(res, 200, { ok: true, plugin: PLUGIN, readOnly: true, auth: 'inherits the DSH Web gateway; no second credential', time: new Date().toISOString() })
      }
      if (path === '/arch-lens/api/snapshot') {
        if (method !== 'GET') return json(res, 405, { ok: false, error: 'method_not_allowed' })
        const result = await collect(url.searchParams.get('refresh') === '1')
        return json(res, 200, { ok: true, ...result })
      }
      if (path === '/arch-lens/api/pr') {
        // On-demand PR detail: the cold snapshot defers 'gh pr view', so the
        // browser asks for exactly one PR when the user opens it.
        if (method !== 'GET') return json(res, 405, { ok: false, error: 'method_not_allowed' })
        const number = Number(url.searchParams.get('number'))
        if (!Number.isSafeInteger(number) || number <= 0) return json(res, 400, { ok: false, error: 'bad_number' })
        let detail
        try {
          detail = await prDetailImpl(number, { repoSlug: cfg.repoSlug })
        } catch (error) {
          return json(res, 502, { ok: false, error: 'fetch_failed', message: String(error?.message ?? error).slice(0, 200) })
        }
        if (!detail?.parsed) {
          return json(res, 502, { ok: false, error: 'unavailable', detailError: String(detail?.stderr ?? '').slice(0, 300) || `gh exit ${detail?.exitCode}` })
        }
        const base = cached ?? { issues: [], prs: [] }
        const holder = { ...base, prs: (base.prs ?? []).some((pr) => pr.number === number) ? base.prs : [...(base.prs ?? []), { number, title: '', state: 'unknown' }] }
        const enriched = enrichEnvelopeWithPrDetail(holder, { ...detail.parsed, number })
        if (!enriched) return json(res, 502, { ok: false, error: 'enrich_failed' })
        if (cached) cached = enriched.envelope
        return json(res, 200, { ok: true, number, pr: enriched.pr, issues: enriched.issues, cached: Boolean(cached) })
      }
      if (path === '/arch-lens/api/ontology') {
        // On-demand ontology node detail: the envelope ships ids, counts and the
        // conformance verdicts only, so the long prose (attribute descriptions,
        // operation steps, rule expressions, event payloads, report columns) is
        // fetched for exactly the node a reader opened. Same gate, same
        // fail-closed behaviour as every other route.
        if (method !== 'GET') return json(res, 405, { ok: false, error: 'method_not_allowed' })
        const id = String(url.searchParams.get('id') ?? '').trim()
        if (!id) return json(res, 400, { ok: false, error: 'missing_id' })
        // Every id shape in the baseline starts with a 2-5 letter kind prefix
        // (OBJ / BHV / RULE / EVT / SCN / QR / ASSOC / DICT) and never contains a
        // separator that could escape a path.
        if (!/^[A-Z]{2,6}-[A-Z0-9-]{3,64}$/.test(id)) return json(res, 400, { ok: false, error: 'bad_id' })
        let detail
        try {
          detail = await ontologyDetail(id, { config: cfg })
        } catch (error) {
          return json(res, 502, { ok: false, error: 'unavailable', message: String(error?.message ?? error).slice(0, 200) })
        }
        if (!detail) return json(res, 404, { ok: false, error: 'unknown_id', id })
        return json(res, 200, { ok: true, id, detail })
      }
      if (path === '/arch-lens/api/snapshots') {
        if (method === 'GET') {
          return json(res, 200, { ok: true, dir: store.dir, retention: cfg.snapshotRetention, snapshots: await store.list() })
        }
        if (method === 'POST') {
          if (!sameOrigin(req)) return json(res, 403, { ok: false, error: 'cross_origin_write_refused' })
          const result = await collect(false)
          const saved = await store.save(result.envelope)
          return json(res, 200, { ok: true, saved, snapshots: await store.list() })
        }
        return json(res, 405, { ok: false, error: 'method_not_allowed' })
      }
      if (path === '/arch-lens/api/compare') {
        if (method !== 'GET') return json(res, 405, { ok: false, error: 'method_not_allowed' })
        const before = url.searchParams.get('a') ?? ''
        const after = url.searchParams.get('b') ?? ''
        return json(res, 200, await store.compare(before, after))
      }
      return json(res, 404, { ok: false, error: 'not_found' })
    } catch (error) {
      return json(res, 500, { ok: false, error: 'internal', message: String(error?.message ?? error).slice(0, 500) })
    }
  }

  ctx.effect(
    () => ctx.webServer.register({ kind: 'prefix', path: '/arch-lens/api', handler }),
    'orgdev-arch-lens: read-only API',
  )
}
