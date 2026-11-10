/**
 * Pure analysis tests for the scope ledger, cross-layer faults and the
 * "what to look at first" ordering. They load the browser bundle with a React
 * stub and call `__internals`, so the shipped functions are the tested ones.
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

const node = (id, layer, label, kind = 'service', status = 'fresh') => ({ id, layer, label, kind, status, summary: `${label} summary`, evidence: [] })

function envelope() {
  const layers = [
    { id: 'entry', label: '入口', question: 'q', nodes: [node('entry.dsh', 'entry', 'DSH Web', 'web'), node('entry.github', 'entry', 'GitHub', 'external')] },
    { id: 'agent', label: 'Agent', question: 'q', nodes: [node('agent.winston003', 'agent', 'winston003 运维 Agent', 'agent')] },
    { id: 'plugin', label: '插件', question: 'q', nodes: [node('plugin.superagent', 'plugin', 'superagent', 'plugin')] },
    { id: 'ops', label: '运维', question: 'q', nodes: [node('ops.controller', 'ops', '控制层', 'service')] },
    { id: 'infra', label: '基础设施', question: 'q', nodes: [node('infra.gateway', 'infra', 'gateway', 'container')] },
  ]
  return {
    collectedAt: '2026-11-09T08:00:00.000Z',
    layers,
    nodes: layers.flatMap((layer) => layer.nodes),
    edges: [
      { from: 'entry.dsh', to: 'agent.winston003', label: '会话', kind: 'verified' },
      { from: 'plugin.superagent', to: 'entry.github', label: 'gh', kind: 'verified' },
      { from: 'agent.winston003', to: 'ops.controller', label: 'socket', kind: 'verified' },
      { from: 'ops.controller', to: 'missing.node', label: '悬空', kind: 'stale' },
    ],
    sources: [
      { id: 'health', label: 'DSH 健康', status: 'fresh', summary: '200' },
      { id: 'inventory', label: '巡检', status: 'expired', summary: '旧快照' },
      { id: 'github', label: 'GitHub', status: 'partial', summary: '部分' },
    ],
    gaps: [
      { id: 'build', label: '构建↔提交', status: 'unconfigured', detail: '没有映射' },
      { id: 'other', label: '其他账号', status: 'denied', detail: '不读' },
      { id: 'hist', label: '历史', status: 'partial', detail: '不完整' },
    ],
    issues: [{ number: 15, title: '退役时拒绝清单身份漂移', state: 'open' }],
    focusIssue: 15,
    summary: { failedCount: 1 },
    inventory: { status: 'expired', collectedAt: '2026-11-09T07:00:00.000Z' },
    controller: { counts: { fail: 0 } },
  }
}

test('scope ledger names the subject and counts sources, nodes and gaps', () => {
  const { buildScope } = loadBundle().__internals
  const scope = buildScope(envelope())
  assert.equal(scope.subject.id, 'agent.winston003')
  assert.equal(scope.totalSources, 3)
  assert.equal(scope.observed, 1)
  assert.equal(scope.statusCount.fresh, 1)
  assert.equal(scope.statusCount.expired, 1)
  assert.equal(scope.statusCount.partial, 1)
  assert.equal(scope.counts.layers, 5)
  assert.equal(scope.counts.nodes, 6)
  assert.equal(scope.counts.edges, 4)
  assert.equal(scope.counts.gaps, 3)
  assert.equal(scope.counts.doors, 5)
  assert.equal(scope.counts.outside, 3)
  assert.equal(scope.counts.rules, 6)
})

test('scope ledger tolerates missing arrays without inventing counts', () => {
  const { buildScope } = loadBundle().__internals
  const scope = buildScope({})
  assert.equal(scope.subject, null)
  assert.equal(scope.totalSources, 0)
  assert.equal(scope.counts.nodes, 0)
  assert.equal(scope.counts.doors, 5)
})

test('fault analysis classifies cross-layer edges and ignores dangling ones', () => {
  const { analyzeFaults } = loadBundle().__internals
  const faults = analyzeFaults(envelope())
  assert.equal(faults.summary.total, 3, 'edge with a missing endpoint is ignored')
  assert.equal(faults.summary.cross, 2)
  assert.equal(faults.summary.adjacent, 1)
  assert.equal(faults.summary.same, 0)
  assert.ok(faults.faultNodeIds.has('plugin.superagent'))
  assert.ok(faults.faultNodeIds.has('entry.github'))
  assert.equal(faults.crossEdges[0].delta, 2)
})

test('priority list leads with an unreadable source, then the focus issue, then open gaps', () => {
  const { buildScope, analyzeFaults, priorityItems } = loadBundle().__internals
  const data = envelope()
  const scope = buildScope(data)
  const faults = analyzeFaults(data)
  const { items, total } = priorityItems(data, scope, faults)
  assert.ok(items.length <= 4, 'capped so the ledger stays readable')
  assert.ok(total >= items.length)
  // A live failure is news; a policy wall is a known boundary. Failures lead.
  assert.match(items[0].title, /来源不可用/)
  assert.equal(items[0].tone, 'bad')
  assert.equal(items[0].selection.kind, 'source')
  assert.match(items[1].title, /开放问题/)
  assert.match(items[2].title, /缺口/)
  // The denied gap exists in the candidate set but must not take a slot while
  // anything fresher is wrong; it is the tail of the ordering, not its head.
  assert.ok(!items.some((item) => /无权限|按边界不读/.test(item.title)), 'the static wall never leads')
})

test('priority list ranks a controller failure above an expired snapshot', () => {
  const { buildScope, analyzeFaults, priorityItems } = loadBundle().__internals
  const data = envelope()
  data.sources = data.sources.map((source) => ({ ...source, status: 'fresh' }))
  data.controller = { counts: { fail: 2 } }
  const { items } = priorityItems(data, buildScope(data), analyzeFaults(data))
  assert.match(items[0].title, /控制层检查失败/)
  assert.match(items[1].title, /巡检快照已过期/)
  assert.equal(items[0].tone, 'bad')
})

test('priority list says the snapshot is unreadable instead of inferring normal', () => {
  const { buildScope, analyzeFaults, priorityItems } = loadBundle().__internals
  const data = envelope()
  data.sources = data.sources.map((source) => (source.id === 'inventory' ? { ...source, status: 'unavailable' } : { ...source, status: 'fresh' }))
  data.inventory = null
  data.ontology = { status: 'fresh' }
  data.issues = []
  data.focusIssue = null
  const { items } = priorityItems(data, buildScope(data), analyzeFaults(data))
  assert.match(items[0].title, /来源不可用/)
  assert.ok(items.some((item) => /巡检快照不可读/.test(item.title)), 'a missing inventory gets its own honest line')
})

test('priority list surfaces ontology conformance failures under runtime failures', () => {
  const { buildScope, analyzeFaults, priorityItems } = loadBundle().__internals
  const data = envelope()
  data.sources = data.sources.map((source) => ({ ...source, status: 'fresh' }))
  data.inventory = { status: 'fresh', collectedAt: '2026-11-09T07:00:00.000Z' }
  data.ontology = {
    status: 'partial',
    conformance: {
      anchors: { status: 'pass', refs: 275, files: 60, missingCount: 0, beyondCount: 0 },
      references: { status: 'pass', total: 0, ids: {} },
      reverseIndex: { status: 'pass', events: 20, producers: 20, consumers: 17 },
      projection: { status: 'fail', offenders: [{ type: 'produces', extra: ['A>B'], missing: [], collapsed: [] }] },
      sourceDrift: { status: 'pass' },
    },
  }
  const { items } = priorityItems(data, buildScope(data), analyzeFaults(data))
  const conformance = items.find((item) => /本体一致性/.test(item.title))
  assert.ok(conformance, 'a failed conformance check must be surfaced, not buried')
  assert.equal(conformance.selection.kind, 'ontology')
  assert.match(conformance.detail, /投影图与权威模型一致/)
})

test('priority list is ordered by severity weight, not array order', () => {
  const { buildScope, analyzeFaults, priorityItems } = loadBundle().__internals
  const data = envelope()
  data.sources = [{ id: 'github', label: 'GitHub', status: 'partial', summary: '部分' }]
  data.gaps = []
  data.inventory = null
  data.issues = []
  data.focusIssue = null
  const items = priorityItems(data, buildScope(data), analyzeFaults(data)).items
  assert.equal(items[0].title, '1 个来源需复核')
  assert.equal(items[0].selection.kind, 'source')
})

test('impact model maps a candidate onto doors, approval and the wall', () => {
  const { computeImpact, BOUNDARY } = loadBundle().__internals
  const data = envelope()
  data.nodes.find((node) => node.id === 'agent.winston003').sourceId = 'health'
  const base = { id: 'h1', name: '候选', type: 'plugin', layer: 'plugin', needs: ['read-only'] }

  const adjacent = computeImpact({ ...base, attachTo: ['agent.winston003'] }, data, BOUNDARY)
  assert.equal(adjacent.edgeCount, 1)
  assert.equal(adjacent.cracks.length, 0)
  assert.equal(adjacent.adjacent.length, 1)
  assert.deepEqual([...adjacent.doors], ['fixed-readonly'])
  assert.equal(adjacent.approval, 'none')
  assert.equal(adjacent.sources.length, 1)
  assert.equal(adjacent.staleSources.length, 0)

  const crack = computeImpact({ ...base, attachTo: ['infra.gateway'] }, data)
  assert.equal(crack.cracks.length, 1)
  assert.ok(crack.items.some((item) => item.kind === 'crack'))

  const human = computeImpact({ ...base, attachTo: ['agent.winston003'], needs: ['write-data'] }, data)
  assert.equal(human.approval, 'human')
  assert.deepEqual([...human.doors], ['human-decision'])

  const deploy = computeImpact({ ...base, layer: 'ops', attachTo: ['agent.winston003'], needs: ['deploy'] }, data)
  assert.equal(deploy.approval, 'mixed')
  assert.deepEqual([...deploy.doors], ['control-service'])

  const outside = computeImpact({ ...base, attachTo: ['agent.winston003'], needs: ['host'] }, data)
  assert.equal(outside.blocked, true)
  assert.ok(outside.items.some((item) => item.kind === 'outside' && item.severity === 'bad'))

  const isolated = computeImpact({ ...base, attachTo: [] }, data)
  assert.ok(isolated.items.some((item) => item.kind === 'isolated'))
})

test('hypothetical nodes and edges stay presentation-only', () => {
  const { buildHypothesisModel } = loadBundle().__internals
  const data = envelope()
  const before = JSON.stringify(data)
  const model = buildHypothesisModel(data, [{ id: 'h1', name: '候选', type: 'plugin', layer: 'plugin', attachTo: ['agent.winston003'], needs: ['read-only'] }])
  assert.equal(JSON.stringify(data), before, 'source envelope is never mutated')
  const node = model.nodes.find((item) => item.hypothesis)
  assert.equal(node.id, 'hyp.h1')
  assert.equal(node.layer, 'plugin')
  assert.ok(model.edges.some((edge) => edge.kind === 'hypothesis' && edge.from === 'hyp.h1'))
  assert.equal(model.layers.find((layer) => layer.id === 'plugin').nodes.filter((item) => item.hypothesis).length, 1)
})

test('connector geometry marks cross-layer edges with their delta', () => {
  const { edgeGeometry } = loadBundle().__internals
  const rectOf = (id) => (id === 'missing' ? null : { cx: id === 'a' ? 10 : 30, top: 20, bottom: 40, cy: 30 })
  const layerIndexAt = (id) => (id === 'a' ? 0 : id === 'b' ? 4 : undefined)
  const lines = edgeGeometry([
    { from: 'a', to: 'b', kind: 'verified', label: '跨层' },
    { from: 'a', to: 'a', kind: 'verified', label: '同层' },
    { from: 'a', to: 'missing', kind: 'verified', label: '悬空' },
  ], rectOf, layerIndexAt)
  assert.equal(lines.length, 1, 'same-layer and dangling edges produce no connector')
  assert.equal(lines[0].delta, 4)
  assert.equal(lines[0].fault, true)
  assert.equal(lines[0].fromId, 'a')
  assert.equal(lines[0].toId, 'b')
  assert.equal(lines[0].midX, 20)
  assert.equal(lines[0].midY, 30)
})

test('stack keyboard navigation wraps and ignores non-movement keys', () => {
  const { stackKeyTarget } = loadBundle().__internals
  assert.equal(stackKeyTarget(0, 5, 'ArrowDown'), 1)
  assert.equal(stackKeyTarget(4, 5, 'ArrowDown'), 0, 'wraps forward')
  assert.equal(stackKeyTarget(0, 5, 'ArrowUp'), 4, 'wraps backward')
  assert.equal(stackKeyTarget(2, 5, 'Home'), 0)
  assert.equal(stackKeyTarget(2, 5, 'End'), 4)
  assert.equal(stackKeyTarget(0, 0, 'ArrowDown'), null, 'empty stack has no target')
  assert.equal(stackKeyTarget(0, 5, 'Enter'), null, 'only movement keys move focus')
})

test('edge labels are nudged apart when midpoints collide', () => {
  const { layoutEdgeLabels } = loadBundle().__internals
  const out = layoutEdgeLabels([
    { key: 'a', midX: 10, midY: 10, label: 'a' },
    { key: 'b', midX: 12, midY: 11, label: 'b' },
    { key: 'c', midX: 100, midY: 100, label: 'c' },
  ])
  assert.equal(out[0].labelDy, -5)
  assert.ok(out[1].labelDy > out[0].labelDy, 'colliding label moves down')
  assert.equal(out[2].labelDy, -5, 'far label keeps its baseline')
})

test('edge selection routes hypothesis edges to their drawer type', () => {
  const { edgeSelectionOf } = loadBundle().__internals
  assert.deepEqual({ ...edgeSelectionOf({ from: 'a', to: 'b', kind: 'verified' }) }, { kind: 'edge', from: 'a', to: 'b' })
  assert.deepEqual({ ...edgeSelectionOf({ from: 'hyp.h1', to: 'a', kind: 'hypothesis' }) }, { kind: 'hypothesis', id: 'h1' })
})

test('boundary snapshot is embedded in the bundle', () => {
  const { BOUNDARY } = loadBundle().__internals
  assert.equal(BOUNDARY.version, 1)
  assert.equal(BOUNDARY.doors.length, 5)
  assert.equal(BOUNDARY.outside.length, 3)
  assert.equal(BOUNDARY.rules.length, 6)
  assert.ok(BOUNDARY.snapshotAt)
})
