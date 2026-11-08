import test from 'node:test'
import assert from 'node:assert/strict'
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
