/**
 * Behavioural tests for the browser half of the business ontology view.
 *
 * These load the real bundle in a VM with a stub React (the same harness
 * `client.test.mjs` uses) and exercise the pure projection helpers, because the
 * expensive mistakes here are not visual: they are a verdict that silently
 * upgrades `unknown` to `pass`, a role that duplicates a fact the Host already
 * stated, or a label that turns a declaration into a measurement.
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import vm from 'node:vm'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const source = readFileSync(join(here, '..', 'client.js'), 'utf8')

function loadBundle() {
  const sandbox = { console, URL, fetch, captured: null }
  vm.createContext(sandbox)
  vm.runInContext(`const window = { __ModuleLoader__: { load(opts) { globalThis.captured = opts } } };\n${source}`, sandbox)
  const stubReact = {
    createElement: () => null,
    useState: (value) => [value, () => {}],
    useEffect: () => {},
    useLayoutEffect: () => {},
    useMemo: (factory) => factory(),
    useCallback: (fn) => fn,
    useRef: () => ({ current: null }),
  }
  const mod = sandbox.captured.factory((name) => {
    if (name === 'react') return stubReact
    throw new Error(`unexpected require: ${name}`)
  })
  return { mod, internals: mod.__internals }
}

function ontologyEnvelope() {
  return {
    collectedAt: '2026-11-10T12:00:00.000Z',
    ontology: {
      status: 'partial',
      verdict: 'fail',
      collectedAt: '2026-11-10T12:00:00.000Z',
      meta: { counts: { aggregates: 2, associations: 1, behaviors: 3, commands: 2, queries: 1, rules: 1, events: 1, scenarios: 1, steps: 2, reports: 1, permissions: 2, evidenceNodes: 2, anchorFiles: 2, anchorRefs: 3 } },
      capabilities: [
        { id: 'CAP-ADMIT', name: '准入与凭据', aggregates: 2, behaviors: 2, rules: 1, events: 1, scenarios: 1, reports: 0 },
        { id: 'CAP-ORG', name: '组织与成员存在', aggregates: 0, behaviors: 1, rules: 0, events: 0, scenarios: 0, reports: 1 },
      ],
      aggregates: [
        { id: 'OBJ-T-ACCOUNT', name: '账号', cap: 'CAP-ADMIT', tags: [], attributes: 3, entities: 0, valueObjects: 0, anchors: 2 },
        { id: 'OBJ-T-SESSION', name: '会话', cap: 'CAP-ADMIT', tags: [], attributes: 1, entities: 0, valueObjects: 0, anchors: 1 },
      ],
      associations: [{ id: 'ASSOC-T-1', from: 'OBJ-T-SESSION', to: 'OBJ-T-ACCOUNT', type: 'REFERENCE' }],
      behaviors: [
        { id: 'BHV-T-OPEN', name: '开通会话', cap: 'CAP-ADMIT', type: 'COMMAND', owner: 'OBJ-T-ACCOUNT', produces: ['EVT-T-OPENED'], consumes: [] },
        { id: 'BHV-T-FREEZE', name: '冻结账号', cap: 'CAP-ADMIT', type: 'COMMAND', owner: 'OBJ-T-ACCOUNT', produces: [], consumes: [] },
        { id: 'BHV-T-ROSTER', name: '查询名册', cap: 'CAP-ORG', type: 'QUERY', owner: 'OBJ-T-ACCOUNT', produces: [], consumes: [] },
      ],
      rules: [{ id: 'RULE-T-DISABLED', name: '停用逐请求生效', cap: 'CAP-ADMIT', type: 'VALIDATION', reusedBy: ['BHV-T-OPEN', 'BHV-T-FREEZE'], n: 2 }],
      events: [{ id: 'EVT-T-OPENED', name: '会话已开通', cap: 'CAP-ADMIT', producer: 'BHV-T-OPEN', subscribers: ['BHV-T-FREEZE'], ordering: 'EXACTLY_ONCE' }],
      scenarios: [{
        id: 'SCN-T-ADMIT',
        name: '准入',
        cap: 'CAP-ADMIT',
        source: 'OBJ-T-ACCOUNT',
        targets: ['OBJ-T-SESSION'],
        steps: [
          { id: 'S01', type: 'RULE_EVALUATE', ref: 'RULE-T-DISABLED', next: ['S02', 'F01'], gateway: 'BROWSER' },
          { id: 'S02', type: 'BEHAVIOR_CALL', ref: 'BHV-T-OPEN', next: [], gateway: 'SYSTEM' },
          { id: 'F01', type: 'RULE_EVALUATE', ref: 'RULE-T-DISABLED', next: [], gateway: 'BROWSER' },
        ],
      }],
      reports: [{ id: 'QR-T-ROSTER', name: '名册', cap: 'CAP-ORG', behavior: 'BHV-T-ROSTER', objects: ['OBJ-T-ACCOUNT'], columns: 4 }],
      permissions: [{ permission: 'ORG:AUTH:LOGIN@BHV-T-OPEN', behavior: 'BHV-T-OPEN' }, { permission: 'ORG:ACCOUNT:FREEZE@BHV-T-FREEZE', behavior: 'BHV-T-FREEZE' }],
      declarations: { actorsEmpty: true, rolesEmpty: true, permissionGroupsEmpty: true, dataScope: 'ALL', provenance: '反推生成，待人审。' },
      exclusions: [{ id: 'dsh-product', text: '不建 DSH 产品本身。', anchor: 'profile.md §3' }],
      anchorIndex: [
        { path: 'gateway/src/auth.js', caps: ['CAP-ADMIT'] },
        { path: 'gateway/src/org/message.js', caps: ['CAP-MSG', 'CAP-SHARE'] },
      ],
      conformance: {
        anchors: { status: 'pass', refs: 3, ranged: 2, files: 2, missingCount: 0, beyondCount: 0, missing: [], beyond: [] },
        references: { status: 'pass', total: 0, problems: [], ids: { objects: 2, behaviors: 3, rules: 1, events: 1 } },
        reverseIndex: { status: 'pass', events: 1, producers: 1, consumers: 1 },
        projection: {
          status: 'fail',
          offenders: [{ type: 'produces', extraCount: 1, missingCount: 0, collapsedCount: 0, extra: ['BHV-T-SESSION>EVT-T-REVOKED'], missing: [], collapsed: [] }],
          checks: [],
        },
        sourceDrift: { status: 'attention', baselineAt: '2026-11-10T00:00:00.000Z', lastCommitAt: '2026-11-02T00:00:00.000Z', changedAnchored: ['gateway/src/auth.js'], changedCount: 1, note: '1 个被本体锚定的文件有未提交改动' },
      },
      quality: { score: 98, errors: 0, warnings: 1, items: [{ level: 'warn', code: 'AP_SCN_NARROW', message: '场景只涉及 2 个对象' }], verify: null, validation: null },
    },
  }
}

test('the ontology view is wired as its own rail question, not folded into 全局', () => {
  const { ONTOLOGY_ROLE } = loadBundle().internals
  assert.equal(ONTOLOGY_ROLE.id, 'ontology')
  assert.match(ONTOLOGY_ROLE.question, /证据指向哪段源码/)
  // The five technical layers keep their own axis: "本体" must not label both.
  assert.match(source, /五层运行栈/)
  assert.ok(!source.includes("title: '五层本体'"), 'the runtime stack must not be called an ontology')
})

test('an unconfigured ontology renders as not-wired, never as an empty model', () => {
  const { buildOntologyModel } = loadBundle().internals
  const empty = buildOntologyModel({})
  assert.equal(empty.available, false)
  assert.equal(empty.aggregates.length, 0)

  const unconfigured = buildOntologyModel({ ontology: { status: 'unconfigured', note: '配置 ontologyPath' } })
  assert.equal(unconfigured.available, false, 'unconfigured is not an empty-but-fine ontology')
})

test('conformance rows never upgrade an unrun check into a pass', () => {
  const { ontologyConformanceRows } = loadBundle().internals
  const rows = ontologyConformanceRows({
    conformance: {
      anchors: { status: 'unknown' },
      references: { status: 'pass', total: 0, ids: {} },
      reverseIndex: { status: 'unknown' },
      projection: { status: 'unknown' },
      sourceDrift: { status: 'unknown' },
    },
  })
  const anchors = rows.find((row) => row.id === 'anchors')
  assert.equal(anchors.status, 'unknown')
  assert.match(anchors.detail, /未校验/)
  assert.notEqual(anchors.status, 'pass')
  assert.equal(rows.find((row) => row.id === 'projection').status, 'unknown')
  const references = rows.find((row) => row.id === 'references')
  assert.equal(references.status, 'pass')
  assert.match(references.detail, /0 条悬空引用/)
})

test('conformance offenders name the exact edge and file, not a count alone', () => {
  const { ontologyConformanceRows } = loadBundle().internals
  const rows = ontologyConformanceRows(ontologyEnvelope().ontology)
  const projection = rows.find((row) => row.id === 'projection')
  assert.equal(projection.status, 'fail')
  assert.deepEqual([...projection.offenders], ['produces 多出：BHV-T-SESSION → EVT-T-REVOKED'])
  const drift = rows.find((row) => row.id === 'sourceDrift')
  assert.deepEqual([...drift.offenders], ['锚定文件有未提交改动：gateway/src/auth.js'])
})

test('the model projection joins rules and permissions back onto behaviors', () => {
  const { buildOntologyModel } = loadBundle().internals
  const model = buildOntologyModel(ontologyEnvelope())
  const open = model.behaviors.find((row) => row.id === 'BHV-T-OPEN')
  // The envelope no longer repeats appliedRules per behavior; the rules section's
  // reusedBy is inverted here, once.
  assert.deepEqual([...open.rules], ['RULE-T-DISABLED'])
  assert.deepEqual([...open.permissions], ['ORG:AUTH:LOGIN@BHV-T-OPEN'])
  assert.equal(open.ownerName, '账号')
  assert.equal(model.events.find((row) => row.id === 'EVT-T-OPENED').producerName, '开通会话')
  const account = model.aggregates.find((row) => row.id === 'OBJ-T-ACCOUNT')
  assert.equal(account.incoming.length, 1)
  assert.equal(account.outgoing.length, 0)
})

test('capability rows total only what the model declares', () => {
  const { capabilityRows } = loadBundle().internals
  const rows = capabilityRows(ontologyEnvelope().ontology)
  assert.equal(rows.length, 2)
  assert.equal(rows[0].total, 2 + 2 + 1 + 1 + 0)
  assert.equal(rows[1].total, 0 + 1 + 0 + 0 + 1)
  assert.equal(capabilityRows(null).length, 0)
})

test('a scenario splits its forward path from its failure branches', () => {
  const { scenarioChain } = loadBundle().internals
  const chain = scenarioChain(ontologyEnvelope().ontology.scenarios[0])
  assert.deepEqual([...chain.forward.map((step) => step.id)], ['S01', 'S02'])
  assert.deepEqual([...chain.failures.map((step) => step.id)], ['F01'])
  assert.equal(chain.behaviorCalls, 1)
  assert.equal(chain.ruleChecks, 2)
  assert.deepEqual([...chain.gates], ['BROWSER', 'SYSTEM'])
})

test('file to capability attribution declares ambiguity and ignores unanchored files', () => {
  const { capabilitiesOfFiles } = loadBundle().internals
  const index = new Map(ontologyEnvelope().ontology.anchorIndex.map((row) => [row.path, row.caps]))
  const single = capabilitiesOfFiles(['gateway/src/auth.js'], index)
  assert.deepEqual([...single.caps], ['CAP-ADMIT'])
  assert.equal(single.ambiguous, false)
  const across = capabilitiesOfFiles(['gateway/src/auth.js', 'gateway/src/org/message.js'], index)
  assert.equal(across.ambiguous, true)
  assert.equal(across.matched, 2)
  const unknown = capabilitiesOfFiles(['gateway/src/nowhere.js'], index)
  assert.equal(unknown.caps.length, 0)
  assert.equal(unknown.matched, 0)
  assert.equal(capabilitiesOfFiles(null, index).caps.length, 0)
})

test('a declared node is labelled as a declaration, not a measurement', () => {
  const { nodeDisplay } = loadBundle().internals
  const declared = nodeDisplay({ id: 'entry.feishu', kind: 'entry', status: 'partial', declared: true })
  assert.equal(declared.text, '声明 · 未探测')
  assert.equal(declared.state, 'unknown')
  // A measured row keeps its existing wording.
  assert.equal(nodeDisplay({ id: 'infra.gateway', kind: 'container', status: 'stale' }).text, '过期')
})

test('the ontology view body renders without throwing on a real-shaped envelope', () => {
  // A recursive createElement actually executes every component body instead of
  // returning a marker, so a crash in a filter or a chain build is caught here
  // rather than in the browser.
  const sandbox = { console, URL, fetch, captured: null }
  vm.createContext(sandbox)
  vm.runInContext(`const window = { __ModuleLoader__: { load(opts) { globalThis.captured = opts } } };\n${source}`, sandbox)
  const reached = []
  const stubReact = {
    createElement(type, props, ...children) {
      if (typeof type === 'function') {
        reached.push(type.name || 'anon')
        return type({ ...(props || {}), children })
      }
      return null
    },
    useState: (value) => [value, () => {}],
    useEffect: () => {},
    useLayoutEffect: () => {},
    useMemo: (factory) => factory(),
    useCallback: (fn) => fn,
    useRef: () => ({ current: null }),
  }
  const mod = sandbox.captured.factory((name) => {
    if (name === 'react') return stubReact
    throw new Error(`unexpected require: ${name}`)
  })
  const data = ontologyEnvelope()
  data.inventory = { status: 'unavailable' }
  data.sources = []
  data.components = []
  data.issues = []
  data.gaps = []
  assert.doesNotThrow(() => mod.__internals.OntologyView({ data, onSelect: () => {} }), 'the view must render')
  // Reaching the nested components proves the body ran past its early returns.
  assert.ok(reached.includes('Section'), 'the view body actually ran')
  assert.ok(reached.includes('ConformanceRow'), 'the conformance rows were rendered')
  assert.ok(reached.includes('ScopeStat'), 'the model-health cards were rendered')
  assert.doesNotThrow(() => mod.__internals.OntologyDrawerBody({ id: 'BHV-T-OPEN', data, onSelect: () => {} }), 'a behavior drawer must render')
  assert.doesNotThrow(() => mod.__internals.OntologyDrawerBody({ id: 'conformance', data, onSelect: () => {} }), 'the conformance drawer must render')

  // The same body must render the not-wired state instead of an empty model.
  const notWired = { ...data, ontology: { status: 'unconfigured', note: '配置 ontologyPath' } }
  assert.doesNotThrow(() => mod.__internals.OntologyView({ data: notWired, onSelect: () => {} }))
})

test('no ontology label claims health', () => {
  const { ONTOLOGY_KIND_LABEL, GATEWAY_LABEL, ontologyConformanceRows } = loadBundle().internals
  for (const text of [...Object.values(ONTOLOGY_KIND_LABEL), ...Object.values(GATEWAY_LABEL)]) {
    assert.ok(!text.includes('健康'), `label claims health: ${text}`)
  }
  for (const row of ontologyConformanceRows(ontologyEnvelope().ontology)) {
    assert.ok(!String(row.label).includes('健康'))
    assert.ok(!String(row.detail).includes('健康'))
  }
})
