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
import { collectAll, DEFAULT_CONFIG } from './lib/collect.mjs'
import { createSnapshotStore } from './lib/snapshots.mjs'

export const inject = ['webServer']

const PLUGIN = { name: 'dsh-plugin-orgdev-arch-lens', version: '0.1.1' }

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

  let cached = null
  let cachedAt = 0
  let inflight = null

  async function collect(force) {
    const now = Date.now()
    if (!force && cached && now - cachedAt < cacheTtlMs) {
      return { envelope: cached, cache: { hit: true, ageMs: now - cachedAt, ttlMs: cacheTtlMs }, snapshot: { savedId: null, intervalMs: snapshotIntervalMs } }
    }
    if (inflight) return inflight
    inflight = (async () => {
      const envelope = await collectAll({ config: cfg, ctx })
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
      const rejection = ctx.get?.('connection')?.requestRejection?.({ headers: req.headers })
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
