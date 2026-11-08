/**
 * Behavioral regression tests for evidence-state semantics.
 *
 * Regression: StateGrid rendered the component drawer's 源码 row with raw
 * `state.source.status = "verified"` as "未知", because display state only
 * knew freshness bands. Raw statuses carry different axes (verified/inferred/
 * stale/unknown/unconfigured/denied) that must pass through stateRows() and
 * render with their own accurate label — separately from freshness and health.
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import vm from 'node:vm'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const code = readFileSync(join(here, '..', 'client.js'), 'utf8')

function loadBundle() {
  const sandbox = { console, URL, fetch, captured: null }
  vm.createContext(sandbox)
  vm.runInContext(`const window = { __ModuleLoader__: { load(opts) { globalThis.captured = opts } } };\n${code}`, sandbox)
  const stubReact = {
    createElement: () => null,
    useState: (value) => [value, () => {}],
    useEffect: () => {},
    useLayoutEffect: () => {},
    useMemo: (factory) => factory(),
    useCallback: (fn) => fn,
    useRef: () => ({ current: null }),
  }
  return sandbox.captured.factory((name) => {
    if (name === 'react') return stubReact
    throw new Error(`unexpected require: ${name}`)
  })
}

test('every raw evidence status renders its own accurate label', () => {
  const { badgeProps, displayText } = loadBundle().__internals
  // The reported bug: raw "verified" was routed through freshness and read 未知.
  assert.equal(displayText('verified'), '已验证', 'raw verified status must read 已验证, not 未知')
  assert.equal(typeof badgeProps, 'function', 'badgeProps must be exported')
  const expected = {
    verified: '已验证',
    inferred: '推断',
    stale: '过期',
    unknown: '未知',
    unconfigured: '未接入',
    denied: '无权限',
    fresh: '数据新鲜',
    expired: '严重过期',
    partial: '部分缺失',
    unavailable: '不可用',
    missing: '缺失',
    doc: '文档',
  }
  for (const [status, label] of Object.entries(expected)) {
    assert.equal(badgeProps(status).label, label, `raw status ${status} must read ${label}`)
  }
})

test('the six evidence states stay distinct and never claim health', () => {
  const { badgeProps } = loadBundle().__internals
  const states = ['verified', 'inferred', 'stale', 'unknown', 'unconfigured', 'denied']
  const labels = states.map((status) => badgeProps(status).label)
  assert.equal(new Set(labels).size, states.length, `evidence labels collapsed: ${labels.join(' / ')}`)
  for (const label of labels) assert.ok(!label.includes('健康'), `evidence label claims health: ${label}`)
})

test('badge tone and dash carry the evidence axis, not just freshness', () => {
  const { badgeProps } = loadBundle().__internals
  assert.deepEqual(
    (({ label, tone, dashed }) => ({ label, tone, dashed }))(badgeProps('verified')),
    { label: '已验证', tone: 'ok', dashed: false },
  )
  assert.equal(badgeProps('inferred').dashed, true, 'inferred evidence is dashed')
  assert.equal(badgeProps('unknown').dashed, true, 'unknown evidence is dashed')
  assert.equal(badgeProps('stale').tone, 'warn')
  assert.equal(badgeProps('denied').dashed, true)
  assert.equal(badgeProps('unconfigured').dashed, true)
})

test('stateRows passes raw statuses through unchanged (the drawer regression)', () => {
  const { stateRows } = loadBundle().__internals
  assert.equal(typeof stateRows, 'function', 'stateRows must be exported')
  const component = {
    state: {
      source: { status: 'verified', value: 'superagent-integration@abcd1234', at: '2026-11-08T05:00:00Z' },
      merged: { status: 'verified', value: 'PR #36 abc123', at: '2026-11-08T05:10:00Z' },
      built: { status: 'unconfigured', value: null, note: '没有镜像标签/构建产物与提交的映射接口' },
      deployed: { status: 'stale', value: 'container state', at: '2026-11-06T02:00:00Z' },
      running: { status: 'unknown', value: null, source: 'inventory' },
    },
  }
  const rows = stateRows(component)
  assert.equal(rows.length, 5)
  assert.deepEqual([...rows.map((row) => row.key)], ['source', 'merged', 'built', 'deployed', 'running'])
  // Raw status must be passed through verbatim; mapping happens only at render.
  assert.equal(rows[0].status, 'verified')
  assert.equal(rows[2].status, 'unconfigured')
  assert.equal(rows[3].status, 'stale')
  assert.equal(rows[4].status, 'unknown')
  // The exact reported path: gateway drawer source row must read 已验证.
  const { badgeProps } = loadBundle().__internals
  assert.equal(badgeProps(rows[0].status).label, '已验证', 'gateway source row must not read 未知')
  assert.equal(badgeProps(rows[2].status).label, '未接入')
  assert.equal(badgeProps(rows[3].status).label, '过期')
})

test('stateRows tolerates missing component state without inventing values', () => {
  const { stateRows } = loadBundle().__internals
  const rows = stateRows({})
  assert.equal(rows.length, 5)
  for (const row of rows) {
    assert.equal(row.status, 'unknown', 'absent state reads unknown, not verified')
    assert.equal(row.value, undefined)
  }
})
