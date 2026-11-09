import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, writeFileSync, utimesSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { apply } from '../index.js'

function fakeRes() {
  return {
    status: 0,
    headers: {},
    body: '',
    writeHead(status, headers) { this.status = status; this.headers = headers },
    end(body) { this.body = body ?? '' },
  }
}

function fakeCtx() {
  const routes = []
  return {
    routes,
    webServer: {
      register(route) { routes.push(route); return () => {} },
    },
    effect(fn) { return fn() },
    // Default: an authenticated same-origin request passes the gate.
    get(name) { return name === 'connection' ? { requestRejection: () => null } : undefined },
  }
}

test('the Host half registers exactly one prefix route', () => {
  const ctx = fakeCtx()
  apply(ctx, { repoPath: '/workspace/ainativeorg-dev', repoSlug: 'ln9527/ainativeorg-dev' })
  assert.equal(ctx.routes.length, 1)
  assert.equal(ctx.routes[0].kind, 'prefix')
  assert.equal(ctx.routes[0].path, '/arch-lens/api')
})

test('health route answers read-only and advertises inheritance of the DSH gateway', async () => {
  const ctx = fakeCtx()
  apply(ctx, {})
  const res = fakeRes()
  await ctx.routes[0].handler({ method: 'GET', url: '/arch-lens/api/health', headers: { host: 'localhost:7001' } }, res)
  assert.equal(res.status, 200)
  const body = JSON.parse(res.body)
  assert.equal(body.ok, true)
  assert.equal(body.readOnly, true)
  assert.match(body.auth, /DSH Web gateway/)
})

test('unknown paths are 404 and wrong methods are 405', async () => {
  const ctx = fakeCtx()
  apply(ctx, {})
  const notFound = fakeRes()
  await ctx.routes[0].handler({ method: 'GET', url: '/arch-lens/api/unknown', headers: { host: 'x' } }, notFound)
  assert.equal(notFound.status, 404)
  const wrong = fakeRes()
  await ctx.routes[0].handler({ method: 'PUT', url: '/arch-lens/api/health', headers: { host: 'x' } }, wrong)
  assert.equal(wrong.status, 405)
})

test('cross-origin snapshot writes are refused before collection', async () => {
  const ctx = fakeCtx()
  apply(ctx, {})
  const res = fakeRes()
  await ctx.routes[0].handler({
    method: 'POST',
    url: '/arch-lens/api/snapshots',
    headers: { host: 'localhost:7001', origin: 'https://evil.example' },
  }, res)
  assert.equal(res.status, 403)
  assert.match(JSON.parse(res.body).error, /cross_origin/)
})

test('a Connection rejection is applied before any read or write', async () => {
  const ctx = fakeCtx()
  ctx.get = (name) => (name === 'connection' ? { requestRejection: () => 401 } : undefined)
  apply(ctx, {})
  const res = fakeRes()
  await ctx.routes[0].handler({ method: 'GET', url: '/arch-lens/api/health', headers: { host: 'localhost:7001' } }, res)
  assert.equal(res.status, 401)
  assert.equal(JSON.parse(res.body).error, 'unauthenticated')
})

function seedSnapshot(home, { id = '20261109T000000Z-deadbeef', mtimeMs = null, collectedAt = '2026-11-08T00:00:00Z' } = {}) {
  const dir = join(home, 'state', 'orgdev-arch-lens', 'snapshots')
  mkdirSync(dir, { recursive: true })
  const payload = { collectedAt, summary: {}, sources: [], layers: [], nodes: [], edges: [], issues: [], prs: [], gaps: [] }
  const file = join(dir, `${id}.json`)
  writeFileSync(file, JSON.stringify({ id, sha256: 'a'.repeat(64), payload }))
  if (mtimeMs !== null) utimesSync(file, mtimeMs / 1000, mtimeMs / 1000)
  return { dir, file, id }
}

function freshEnvelope(collectedAt = '2026-11-09T00:00:00Z') {
  return { collectedAt, summary: {}, sources: [], layers: [], nodes: [], edges: [], issues: [], prs: [], gaps: [] }
}

test('cold page load replays the newest local snapshot instead of waiting for GitHub', async () => {
  const home = mkdtempSync(join(tmpdir(), 'oal-replay-'))
  const prevHome = process.env.DSH_HOME
  process.env.DSH_HOME = home
  try {
    seedSnapshot(home)
    const calls = []
    const ctx = fakeCtx()
    apply(ctx, {
      collectAll: async () => { calls.push(Date.now()); return freshEnvelope() },
    })
    const res = fakeRes()
    await ctx.routes[0].handler({ method: 'GET', url: '/arch-lens/api/snapshot', headers: { host: 'localhost:7001' } }, res)
    const body = JSON.parse(res.body)
    assert.equal(res.status, 200)
    assert.equal(body.cache.replayed, true, 'first paint must come from the durable snapshot')
    assert.equal(body.envelope.collectedAt, '2026-11-08T00:00:00Z')
    assert.equal(calls.length, 1, 'background refresh starts once, not per request')
    // Wait for the background refresh to land, then the next poll reads fresh data.
    await new Promise((resolve) => setTimeout(resolve, 50))
    const second = fakeRes()
    await ctx.routes[0].handler({ method: 'GET', url: '/arch-lens/api/snapshot', headers: { host: 'localhost:7001' } }, second)
    const secondBody = JSON.parse(second.body)
    assert.equal(secondBody.cache.replayed, undefined, 'second paint is the refreshed envelope')
    assert.equal(secondBody.envelope.collectedAt, '2026-11-09T00:00:00Z')
    assert.equal(calls.length, 1, 'no duplicate background refresh')
  } finally {
    process.env.DSH_HOME = prevHome
    rmSync(home, { recursive: true, force: true })
  }
})

test('a snapshot older than the replay bound is not used', async () => {
  const home = mkdtempSync(join(tmpdir(), 'oal-stale-'))
  const prevHome = process.env.DSH_HOME
  process.env.DSH_HOME = home
  try {
    seedSnapshot(home, { mtimeMs: Date.now() - 2 * 60 * 60_000 })
    const calls = []
    const ctx = fakeCtx()
    apply(ctx, {
      collectAll: async () => { calls.push(Date.now()); return freshEnvelope() },
    })
    const res = fakeRes()
    await ctx.routes[0].handler({ method: 'GET', url: '/arch-lens/api/snapshot', headers: { host: 'localhost:7001' } }, res)
    const body = JSON.parse(res.body)
    assert.equal(res.status, 200)
    assert.equal(body.cache.replayed, undefined, 'stale snapshots must not be replayed as current')
    assert.equal(body.envelope.collectedAt, '2026-11-09T00:00:00Z')
    assert.equal(calls.length, 1)
  } finally {
    process.env.DSH_HOME = prevHome
    rmSync(home, { recursive: true, force: true })
  }
})

test('no local snapshot means the request waits for a real collection', async () => {
  const home = mkdtempSync(join(tmpdir(), 'oal-empty-'))
  const prevHome = process.env.DSH_HOME
  process.env.DSH_HOME = home
  try {
    const ctx = fakeCtx()
    apply(ctx, { collectAll: async () => freshEnvelope('2026-11-09T01:00:00Z') })
    const res = fakeRes()
    await ctx.routes[0].handler({ method: 'GET', url: '/arch-lens/api/snapshot', headers: { host: 'localhost:7001' } }, res)
    const body = JSON.parse(res.body)
    assert.equal(res.status, 200)
    assert.equal(body.cache.replayed, undefined)
    assert.equal(body.envelope.collectedAt, '2026-11-09T01:00:00Z')
  } finally {
    process.env.DSH_HOME = prevHome
    rmSync(home, { recursive: true, force: true })
  }
})

test('on-demand PR detail is auth-gated, validated and enriched server-side', async () => {
  // 1) auth gate still runs before the new route
  const gated = fakeCtx()
  gated.get = (name) => (name === 'connection' ? { requestRejection: () => 401 } : undefined)
  apply(gated, { prDetailImpl: async () => ({ parsed: null }) })
  const denied = fakeRes()
  await gated.routes[0].handler({ method: 'GET', url: '/arch-lens/api/pr?number=36', headers: { host: 'localhost:7001' } }, denied)
  assert.equal(denied.status, 401)

  // 2) number validation
  const ctx = fakeCtx()
  const seen = []
  apply(ctx, {
    prDetailImpl: async (number) => { seen.push(number); return { number, parsed: { state: 'OPEN', files: [{ path: 'gateway/a.mjs' }, { path: 'gateway/b.mjs' }], headRefOid: 'sha9' } } },
  })
  const bad = fakeRes()
  await ctx.routes[0].handler({ method: 'GET', url: '/arch-lens/api/pr?number=abc', headers: { host: 'localhost:7001' } }, bad)
  assert.equal(bad.status, 400)
  assert.deepEqual(seen, [], 'invalid numbers never reach gh')

  // 3) success path returns the enriched PR and its linked issues
  const ok = fakeRes()
  await ctx.routes[0].handler({ method: 'GET', url: '/arch-lens/api/pr?number=36', headers: { host: 'localhost:7001' } }, ok)
  const body = JSON.parse(ok.body)
  assert.equal(ok.status, 200)
  assert.equal(body.ok, true)
  assert.equal(body.number, 36)
  assert.equal(body.pr.detailStatus, 'ok')
  assert.deepEqual([...body.pr.files], ['gateway/a.mjs', 'gateway/b.mjs'])
  assert.deepEqual([...body.pr.components], ['gateway'])

  // 4) gh failure is reported as unavailable, not silently empty
  const failing = fakeCtx()
  apply(failing, { prDetailImpl: async (number) => ({ number, parsed: null, stderr: 'boom', exitCode: 1 }) })
  const failed = fakeRes()
  await failing.routes[0].handler({ method: 'GET', url: '/arch-lens/api/pr?number=36', headers: { host: 'localhost:7001' } }, failed)
  assert.equal(failed.status, 502)
  assert.equal(JSON.parse(failed.body).error, 'unavailable')
})

test('without a Connection gate the route fails closed instead of leaking data', async () => {
  const ctx = fakeCtx()
  ctx.get = () => undefined // a DSH build without the Connection service
  apply(ctx, {})
  const res = fakeRes()
  await ctx.routes[0].handler({ method: 'GET', url: '/arch-lens/api/snapshot', headers: { host: 'localhost:7001' } }, res)
  assert.equal(res.status, 503)
  assert.equal(JSON.parse(res.body).error, 'auth_gate_unavailable')
})

test('the Connection gate is invoked on its service (this-bound) and rejects', async () => {
  const ctx = fakeCtx()
  ctx.get = (name) => {
    if (name !== 'connection') return undefined
    // A method that needs `this` — the exact shape of the shipped gate.
    return {
      admitted: false,
      requestRejection() { return this.admitted ? undefined : 401 },
    }
  }
  apply(ctx, {})
  const res = fakeRes()
  await ctx.routes[0].handler({ method: 'GET', url: '/arch-lens/api/health', headers: { host: 'localhost:7001' } }, res)
  assert.equal(res.status, 401, 'a detached gate would throw and surface as 500')
  assert.equal(JSON.parse(res.body).error, 'unauthenticated')
})
