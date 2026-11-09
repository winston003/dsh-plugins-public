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
  const captured = sandbox.captured
  const stubReact = {
    createElement: () => null,
    useState: (value) => [value, () => {}],
    useEffect: () => {},
    useLayoutEffect: () => {},
    useMemo: (factory) => factory(),
    useCallback: (fn) => fn,
    useRef: () => ({ current: null }),
  }
  const mod = captured.factory((name) => {
    if (name === 'react') return stubReact
    throw new Error(`unexpected require: ${name}`)
  })
  return { captured, mod }
}

test('bundle id matches the package and exports the Cordis surface', () => {
  const { captured, mod } = loadBundle()
  assert.equal(captured.id, 'dsh-plugin-orgdev-arch-lens')
  assert.deepEqual(Array.from(mod.inject), ['slots'])
  assert.equal(typeof mod.apply, 'function')
})

test('apply registers the sidebar icon and the keyed main page', () => {
  const { mod } = loadBundle()
  const registrations = []
  const injections = []
  const ctx = {
    slots: {
      inject(slot, callback) { injections.push(slot); callback() },
      register(options) { registrations.push(options); return () => {} },
    },
  }
  mod.apply(ctx)
  assert.deepEqual(injections, ['main', 'sidebar.panellist'])
  const main = registrations.find((row) => row.name === 'main')
  const panel = registrations.find((row) => row.name === 'sidebar.panellist')
  assert.equal(main.key, 'orgdev-arch-lens')
  assert.equal(panel.id, 'orgdev-arch-lens')
  assert.equal(panel.label(), '架构透镜')
})

test('pure display helpers stay deterministic', () => {
  const { mod } = loadBundle()
  const { statusLabel, ageText, pct, PAGE_KEY, API } = mod.__internals
  assert.equal(statusLabel('expired'), '严重过期')
  assert.equal(statusLabel('unconfigured'), '未接入')
  assert.equal(PAGE_KEY, 'orgdev-arch-lens')
  assert.equal(API, '/arch-lens/api')
  assert.match(ageText(3 * 3_600_000), /3 小时前/)
  assert.match(pct(180_000), /分钟/)
})

test('five display states have distinct text and are derived without colour alone', () => {
  const { mod } = loadBundle()
  const { displayState, displayText, DISPLAY_TEXT, STATE_OF } = mod.__internals
  assert.equal(displayState('fresh'), 'fresh')
  assert.equal(displayState('ok'), 'fresh')
  assert.equal(displayState('partial'), 'attention')
  assert.equal(displayState('unavailable'), 'risk')
  assert.equal(displayState('denied'), 'unknown')
  assert.equal(displayState('stale'), 'stale')
  assert.equal(displayState('expired'), 'stale')
  assert.equal(displayState('some-future'), 'unknown')
  const texts = Object.values(DISPLAY_TEXT)
  assert.equal(new Set(texts).size, 5, 'five distinct status texts')
  for (const text of texts) assert.ok(!text.includes('健康'), 'no state label may claim health')
  for (const status of Object.keys(STATE_OF)) {
    assert.match(displayText(status), /\S/, 'every mapped status has visible text')
  }
  assert.equal(displayText('fresh'), '数据新鲜')
  assert.equal(displayText('expired'), '严重过期')
  // denied vs unconfigured keep their own wording instead of collapsing to 未知.
  assert.equal(displayText('denied'), '无权限')
  assert.equal(displayText('unconfigured'), '未接入')
  assert.notEqual(displayText('denied'), displayText('unconfigured'))
})

test('fresh status is never a health claim on service nodes', () => {
  const { mod } = loadBundle()
  const { nodeDisplay } = mod.__internals
  // Service/runtime kinds: fresh evidence only proves data freshness.
  for (const kind of ['entry', 'agent', 'plugin', 'service', 'container', 'process']) {
    const display = nodeDisplay({ id: 'x', kind, status: 'fresh' })
    assert.equal(display.state, 'unknown', `${kind} must not read healthy`)
    assert.equal(display.text, '健康未知')
  }
  // Data-plane nodes and ids: fresh is exactly what the evidence proves.
  assert.deepEqual([nodeDisplay({ id: 'ops.repo', kind: 'repo', status: 'fresh' }).text, nodeDisplay({ id: 'ops.repo', kind: 'repo', status: 'fresh' }).state], ['数据新鲜', 'fresh'])
  assert.equal(nodeDisplay({ id: 'ops.inventory', kind: 'doc', status: 'ok' }).text, '数据新鲜')
  // Expired evidence stays stale, unavailable stays a hard risk label.
  assert.equal(nodeDisplay({ id: 'infra.gateway', kind: 'container', status: 'stale' }).text, '过期')
  assert.equal(nodeDisplay({ id: 'a', kind: 'process', status: 'unavailable' }).text, '不可用')
  // Ghost slots stay evidence-free unknowns.
  assert.equal(nodeDisplay({ ghost: true, status: 'unknown' }).text, '无证据')
  assert.equal(nodeDisplay(undefined).state, 'unknown')
})

test('validEdges keeps only relationships present in data.edges with resolvable endpoints', () => {
  const { mod } = loadBundle()
  const { validEdges } = mod.__internals
  const data = {
    nodes: [{ id: 'a' }, { id: 'b' }],
    edges: [
      { from: 'a', to: 'b', kind: 'verified' },
      { from: 'a', to: 'ghost.missing', kind: 'inferred' },
      { from: 'nope', to: 'b', kind: 'stale' },
    ],
  }
  assert.equal(JSON.stringify(validEdges(data)), JSON.stringify([{ from: 'a', to: 'b', kind: 'verified' }]))
  assert.equal(JSON.stringify(validEdges({ nodes: [], edges: [] })), '[]')
  assert.equal(JSON.stringify(validEdges({ nodes: [{ id: 'a' }] })), '[]')
})

test('edgeGeometry draws band-spanning edges, skips intra-layer ones and dangling ends', () => {
  const { mod } = loadBundle()
  const { edgeGeometry } = mod.__internals
  const rectOf = (id) => (id === 'x' || id === 'y' || id === 'z' ? { cx: 10, top: 0, bottom: 20, cy: 10 } : null)
  const layerIndexAt = (id) => ({ x: 0, y: 1, z: 1 }[id])
  const lines = edgeGeometry([
    { from: 'x', to: 'y', kind: 'inferred', label: '加载' },
    { from: 'y', to: 'z', kind: 'verified', label: '同层' },
    { from: 'x', to: 'ghost', kind: 'stale', label: '悬空' },
  ], rectOf, layerIndexAt)
  assert.equal(lines.length, 1)
  assert.equal(lines[0].kind, 'inferred')
  assert.match(lines[0].d, /^M 10 20 C /)
})

test('summary chips and attention rail derive from the envelope only', () => {
  const { mod } = loadBundle()
  const { summaryChips, attentionRail } = mod.__internals
  const data = {
    collectedAt: '2026-11-08T06:00:00Z',
    nodes: [
      { id: 'ops.repo', kind: 'repo', status: 'fresh' },
      { id: 'infra.dsh', kind: 'process', status: 'partial' },
      { id: 'infra.gateway', kind: 'container', status: 'stale' },
    ],
    gaps: [{ id: 'g1' }],
    inventory: { status: 'expired', collectedAt: '2026-11-06T02:00:00Z' },
    issues: [
      { number: 15, title: '焦点', state: 'open', updatedAt: '2026-11-08T05:00:00Z', componentDetails: [{ id: 'gateway' }] },
      { number: 16, title: '次级', state: 'open', updatedAt: '2026-11-07T05:00:00Z', componentDetails: [] },
    ],
    focusIssue: 15,
  }
  const chips = summaryChips(data)
  assert.equal(chips.length, 3)
  assert.deepEqual([...chips.map((chip) => chip.key)], ['fresh', 'attention', 'unknown'])
  assert.match(chips[0].title, /数据新鲜/)
  // The aggregate must never claim health, in any chip title or subtitle.
  for (const chip of chips) {
    assert.ok(!chip.title.includes('健康'), `chip ${chip.key} title must not claim health`)
    assert.ok(!chip.sub.includes('健康') || chip.key === 'fresh' || chip.key === 'unknown', 'only the freshness/unknown caveats may mention health')
  }
  assert.match(chips[0].sub, /不代表服务健康/)
  const rail = attentionRail(data)
  assert.equal(rail.issues[0].number, 15)
  assert.ok(rail.issues[0].evidence.includes('GitHub'))
  assert.ok(rail.decisions.every((decision) => decision.title && decision.detail))
  assert.ok(rail.unknowns.some((item) => item.text.includes('过期巡检')))
  assert.ok(rail.unknowns.some((item) => item.text.includes('DSH 源码态')))
  assert.ok(rail.unknowns.some((item) => item.text.includes('进程健康无巡检覆盖')))
})

test('ghost slot surfaces the unknown DSH source state without inventing evidence', () => {
  const { mod } = loadBundle()
  const { withGhostSlots, GHOST_NODES } = mod.__internals
  const data = {
    nodes: [{ id: 'infra.dsh', layer: 'infra', status: 'fresh' }],
    layers: [{ id: 'infra', label: '基础设施', nodes: [{ id: 'infra.dsh', layer: 'infra', status: 'fresh' }] }],
  }
  const layers = withGhostSlots(data)
  const infra = layers.find((layer) => layer.id === 'infra')
  const ghost = infra.nodes.find((node) => node.id === 'ghost.infra.dsh-source')
  assert.ok(ghost, 'ghost slot is added when data has no DSH source node')
  assert.equal(ghost.status, 'unknown')
  assert.equal(ghost.ghost, true)
  assert.equal(ghost.evidence.length, 0)
  assert.ok(GHOST_NODES['ghost.infra.dsh-source'])
  const original = data.layers[0].nodes.length
  assert.equal(original, 1, 'input data is not mutated')
})

test('edge line classes differ per evidence kind (style, not colour alone)', () => {
  const { mod } = loadBundle()
  const { EDGE_LINE_CLASS } = mod.__internals
  const values = Object.values(EDGE_LINE_CLASS)
  assert.equal(new Set(values).size, 4)
  assert.ok(values.includes('oal-edge-line-hypothesis'), 'hypothetical edges get their own style')
})

test('replay polling is bounded and the notice is honest about age', () => {
  const { mod } = loadBundle()
  const { nextReplayPollMs, replayNotice } = mod.__internals
  assert.equal(nextReplayPollMs(0), 2000)
  assert.equal(nextReplayPollMs(6), 10000)
  assert.equal(nextReplayPollMs(7), null, 'no poll after the bounded schedule')
  assert.equal(nextReplayPollMs(-1), null)
  assert.equal(nextReplayPollMs(2.5), null)
  assert.equal(nextReplayPollMs('2'), null)
  assert.match(replayNotice({ replayed: true, ageMs: 120000 }), /2 分钟前/)
  assert.match(replayNotice({ replayed: true, ageMs: 120000 }), /本地快照/)
  assert.match(replayNotice({ replayed: true }), /本地最近一次快照/)
  assert.equal(replayNotice({ hit: true, ageMs: 0 }), null)
  assert.equal(replayNotice(null), null)
})

test('on-demand PR detail merges only into the requested PR and its issues', () => {
  const { mod } = loadBundle()
  const { shouldFetchPrDetail, mergePrDetail } = mod.__internals
  assert.equal(shouldFetchPrDetail({ detailStatus: 'not-fetched' }), true)
  assert.equal(shouldFetchPrDetail({ detailStatus: 'ok' }), false)
  assert.equal(shouldFetchPrDetail(undefined), false)
  const data = {
    prs: [
      { number: 36, title: 'gateway', detailStatus: 'not-fetched', files: [] },
      { number: 40, title: 'other', detailStatus: 'not-fetched', files: [] },
    ],
    issues: [
      { number: 15, linkedPrs: [36], components: [] },
      { number: 16, linkedPrs: [40], components: [] },
    ],
  }
  const merged = mergePrDetail(data, {
    ok: true,
    number: 36,
    pr: { number: 36, detailStatus: 'ok', files: ['deploy/gateway.mjs'], components: ['gateway'] },
    issues: [{ number: 15, components: ['gateway'], componentDetails: [{ id: 'gateway', count: 1 }] }],
  })
  assert.equal(merged.prs[0].detailStatus, 'ok')
  assert.deepEqual([...merged.prs[0].files], ['deploy/gateway.mjs'])
  assert.equal(merged.prs[1].detailStatus, 'not-fetched', 'other PRs stay untouched')
  assert.deepEqual([...merged.issues[0].components], ['gateway'])
  assert.deepEqual([...merged.issues[1].components], [], 'unrelated issue untouched')
  assert.equal(mergePrDetail(data, { ok: false }), data, 'failed responses never mutate data')
})
