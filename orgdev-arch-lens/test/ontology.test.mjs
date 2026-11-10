/**
 * Behavioural tests for the ontology projection.
 *
 * The fixtures are small hand-written shapes that mirror the real merged views,
 * so the suite runs without the external `ainativeorg-dev` checkout. One
 * integration test at the end reads the real baseline when it is present and is
 * skipped otherwise, which is how this repository already handles tests that
 * need a checkout that CI does not have.
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

import {
  buildAnchorIndex,
  buildOntologyDetail,
  buildOntologySection,
  buildReverseIndex,
  capabilitiesForPaths,
  CAPABILITIES,
  checkProjectionDrift,
  checkReferentialIntegrity,
  derivePermissions,
  ONTOLOGY_EXCLUSIONS,
  parseEvidenceAnchors,
  rankRules,
  resolveOntologyModels,
  rollupCapabilities,
  verifyAnchors,
} from '../lib/ontology.mjs'

function fixture() {
  const m1 = {
    model_type: 'OBJECT',
    version: '2.2',
    domain: '测试域',
    aggregates: [
      { id: 'OBJ-T-ACCOUNT', name: '账号', alias: 'Account', _cap: 'CAP-ADMIT', tags: ['主数据'], lifecycle: ['可用'], attributes: [{ name: 'a' }], entities: [], valueObjects: [], _evidence: 'gateway/src/auth.js:10-20 账号' },
      { id: 'OBJ-T-SESSION', name: '会话', _cap: 'CAP-ADMIT', attributes: [], entities: [], valueObjects: [], _evidence: 'gateway/src/auth.js:30-40 会话' },
      { id: 'OBJ-T-PROJECT', name: '项目', _cap: 'CAP-PROJECT', attributes: [], entities: [], valueObjects: [], _evidence: 'gateway/src/project.js:1-9 项目' },
    ],
    aggregate_associations: [
      { id: 'ASSOC-T-1', sourceAggregate: 'OBJ-T-SESSION', targetAggregate: 'OBJ-T-ACCOUNT', associationType: 'REFERENCE' },
      { id: 'ASSOC-T-2', sourceAggregate: 'OBJ-T-PROJECT', targetAggregate: 'OBJ-T-ACCOUNT', associationType: 'REFERENCE' },
    ],
    data_dictionaries: [{ id: 'DICT-T-ROLE', types: [] }],
  }
  const m2 = {
    model_type: 'BEHAVIOR',
    version: '1.0',
    behaviors: [
      { id: 'BHV-T-OPEN', name: '开通会话', ownerEntity: 'OBJ-T-ACCOUNT', behaviorType: 'COMMAND', appliedRules: ['RULE-T-DISABLED'], requiredPermissions: ['ORG:AUTH:LOGIN@BHV-T-OPEN'], _cap: 'CAP-ADMIT' },
      { id: 'BHV-T-SESSION', name: '维持会话', ownerEntity: 'OBJ-T-SESSION', behaviorType: 'COMMAND', appliedRules: [], requiredPermissions: ['ORG:AUTH:SESSION@BHV-T-SESSION'], _cap: 'CAP-ADMIT' },
      { id: 'BHV-T-FREEZE', name: '冻结账号', ownerEntity: 'OBJ-T-ACCOUNT', behaviorType: 'COMMAND', appliedRules: ['RULE-T-DISABLED'], requiredPermissions: ['ORG:ACCOUNT:FREEZE@BHV-T-FREEZE'], _cap: 'CAP-ADMIT' },
      { id: 'BHV-T-ROSTER', name: '查询名册', ownerEntity: 'OBJ-T-ACCOUNT', behaviorType: 'QUERY', appliedRules: [], requiredPermissions: [], _cap: 'CAP-ORG' },
    ],
  }
  const m3 = {
    model_type: 'RULE',
    version: '2.0',
    rules: [
      { id: 'RULE-T-DISABLED', name: '停用逐请求生效', ruleType: 'VALIDATION', reusedBy: ['BHV-T-OPEN', 'BHV-T-FREEZE'], _cap: 'CAP-ADMIT' },
    ],
  }
  const m4 = {
    model_type: 'SCENARIO',
    version: '4.1',
    event_scenarios: [
      {
        id: 'SCN-T-ADMIT',
        name: '准入',
        _cap: 'CAP-ADMIT',
        sourceObjectRef: 'OBJ-T-ACCOUNT',
        targetObjectRefs: ['OBJ-T-SESSION'],
        steps: [
          { stepId: 'S01', stepType: 'RULE_EVALUATE', ruleRef: 'RULE-T-DISABLED', nextSteps: ['S02', 'F01'], gatewayType: 'BROWSER' },
          { stepId: 'S02', stepType: 'BEHAVIOR_CALL', behaviorRef: 'BHV-T-OPEN', nextSteps: [], gatewayType: 'BROWSER' },
          { stepId: 'F01', stepType: 'BEHAVIOR_CALL', behaviorRef: 'BHV-T-SESSION', nextSteps: [], gatewayType: 'SYSTEM' },
        ],
      },
    ],
  }
  const m7 = {
    model_type: 'REPORT',
    version: '1.0',
    query_reports: [
      { id: 'QR-T-ROSTER', name: '名册', behaviorRef: 'BHV-T-ROSTER', _cap: 'CAP-ORG', sourceObjects: [{ objectRef: 'OBJ-T-ACCOUNT', alias: 'a' }], joins: [], resultColumns: ['c1', 'c2'] },
    ],
  }
  const me = {
    model_type: 'EVENT',
    version: '1.1',
    events: [
      { id: 'EVT-T-OPENED', eventName: '会话已开通', producerBehaviorRef: 'BHV-T-OPEN', producerEntityRef: 'OBJ-T-SESSION', subscribers: [{ subscriberBehaviorRef: 'BHV-T-SESSION' }], ordering: 'EXACTLY_ONCE', _cap: 'CAP-ADMIT' },
      { id: 'EVT-T-REVOKED', eventName: '凭据已吊销', producerBehaviorRef: 'BHV-T-FREEZE', producerEntityRef: 'OBJ-T-ACCOUNT', subscribers: [], ordering: 'EXACTLY_ONCE', _cap: 'CAP-ADMIT' },
    ],
  }
  return { m1, m2, m3, m4, m7, me }
}

const evidence = {
  note: 'test',
  nodes: {
    'OBJ-T-ACCOUNT': { _cap: 'CAP-ADMIT', _evidence: 'gateway/src/auth.js:10-20 账号；gateway/src/db.js:1-3 表' },
    'OBJ-T-SESSION': { _cap: 'CAP-ADMIT', _evidence: 'gateway/src/auth.js:30-40 会话' },
    'OBJ-T-PROJECT': { _cap: 'CAP-PROJECT', _evidence: 'gateway/src/project.js:1-9 项目' },
    'BHV-T-OPEN': { _cap: 'CAP-ADMIT', _evidence: 'gateway/src/auth.js:50' },
  },
}

const fileInfoStub = {
  'gateway/src/auth.js': { exists: true, lines: 100 },
  'gateway/src/db.js': { exists: true, lines: 10 },
  'gateway/src/project.js': { exists: true, lines: 20 },
}

test('anchor parsing stops at the range and keeps every file in one string', () => {
  const refs = parseEvidenceAnchors('gateway/src/auth-store.js:301-324,543-576；gateway/src/throttle.js:71-169')
  assert.equal(refs.length, 2)
  assert.equal(refs[0].path, 'gateway/src/auth-store.js')
  assert.deepEqual(refs[0].ranges, [{ from: 301, to: 324 }, { from: 543, to: 576 }])
  assert.equal(refs[1].path, 'gateway/src/throttle.js')
  assert.deepEqual(parseEvidenceAnchors('gateway/src/db.js:27-34 users').at(0).ranges, [{ from: 27, to: 34 }])
  assert.deepEqual(parseEvidenceAnchors(''), [])
  assert.equal(parseEvidenceAnchors('没有文件路径的说明').length, 0)
})

test('anchor index inverts evidence into file -> capability domains', () => {
  const index = buildAnchorIndex(evidence)
  assert.deepEqual(index.paths, ['gateway/src/auth.js', 'gateway/src/db.js', 'gateway/src/project.js'])
  assert.deepEqual(index.byPath['gateway/src/auth.js'].caps, ['CAP-ADMIT'])
  assert.deepEqual(index.byPath['gateway/src/auth.js'].nodes, ['BHV-T-OPEN', 'OBJ-T-ACCOUNT', 'OBJ-T-SESSION'])
  assert.equal(index.refCount, 5)
  assert.equal(index.nodeCaps['OBJ-T-PROJECT'], 'CAP-PROJECT')
})

test('capability attribution declares ambiguity instead of picking one domain', () => {
  const index = buildAnchorIndex(evidence)
  const single = capabilitiesForPaths(['gateway/src/project.js'], index)
  assert.deepEqual(single.caps, ['CAP-PROJECT'])
  assert.equal(single.ambiguous, false)
  const across = capabilitiesForPaths(['gateway/src/auth.js', 'gateway/src/project.js'], index)
  assert.deepEqual(across.caps, ['CAP-ADMIT', 'CAP-PROJECT'])
  assert.equal(across.ambiguous, true)
  const unknown = capabilitiesForPaths(['gateway/src/nowhere.js'], index)
  assert.deepEqual(unknown.caps, [])
  assert.deepEqual(unknown.unmatched, ['gateway/src/nowhere.js'])
})

test('reverse index computes the produces/consumes edges the event view omits', () => {
  const models = fixture()
  const { produced, consumed } = buildReverseIndex(models.me.events)
  assert.deepEqual(produced['BHV-T-OPEN'], ['EVT-T-OPENED'])
  assert.deepEqual(produced['BHV-T-FREEZE'], ['EVT-T-REVOKED'])
  assert.deepEqual(consumed['BHV-T-SESSION'], ['EVT-T-OPENED'])
  assert.equal(produced['BHV-T-ROSTER'], undefined)
})

test('referential integrity is clean on a consistent model and names exact offenders', () => {
  const models = fixture()
  assert.deepEqual(checkReferentialIntegrity(models).problems, [])

  const broken = fixture()
  broken.m2.behaviors[0].ownerEntity = 'OBJ-T-MISSING'
  broken.m2.behaviors[0].appliedRules = ['RULE-T-MISSING']
  broken.m3.rules[0].reusedBy = ['BHV-T-MISSING']
  broken.me.events[0].producerBehaviorRef = 'BHV-T-MISSING'
  broken.me.events[0].subscribers = [{ subscriberBehaviorRef: 'BHV-T-MISSING' }]
  broken.m4.event_scenarios[0].sourceObjectRef = 'OBJ-T-MISSING'
  broken.m4.event_scenarios[0].targetObjectRefs = ['OBJ-T-MISSING']
  broken.m4.event_scenarios[0].steps[0].nextSteps = ['S99']
  broken.m4.event_scenarios[0].steps[1].behaviorRef = 'BHV-T-MISSING'
  broken.m7.query_reports[0].behaviorRef = 'BHV-T-MISSING'
  broken.m7.query_reports[0].sourceObjects = [{ objectRef: 'OBJ-T-MISSING', alias: 'a' }]
  broken.m7.query_reports[0].joins = [{ joinId: 'JN-1', leftSource: 'a', rightSource: 'zz' }]
  broken.m1.aggregate_associations[0].targetAggregate = 'OBJ-T-MISSING'
  broken.m1.aggregates[0].attributes = [{ name: 'role', dictionaryRef: { dictionaryId: 'DICT-T-MISSING' } }]

  const codes = new Set(checkReferentialIntegrity(broken).problems.map((item) => item.code))
  for (const code of [
    'behavior.ownerEntity',
    'behavior.appliedRule',
    'rule.reusedBy',
    'event.producer',
    'event.subscriber',
    'scenario.source',
    'scenario.target',
    'scenario.step.next',
    'scenario.step.behavior',
    'report.behavior',
    'report.sourceObject',
    'report.join',
    'association.target',
    'attribute.dictionaryRef',
  ]) assert.ok(codes.has(code), `missing problem code ${code}`)
})

test('anchor verification distinguishes pass, out-of-range and missing files', () => {
  const pass = verifyAnchors(evidence, (path) => fileInfoStub[path] ?? { exists: false, lines: 0 })
  assert.equal(pass.status, 'pass')
  assert.equal(pass.refs, 5)
  assert.equal(pass.missing.length, 0)

  const beyond = verifyAnchors(evidence, (path) => {
    if (path === 'gateway/src/auth.js') return { exists: true, lines: 15 }
    return fileInfoStub[path] ?? { exists: false, lines: 0 }
  })
  assert.equal(beyond.status, 'fail')
  assert.ok(beyond.beyond.some((row) => row.path === 'gateway/src/auth.js' && row.lines === 15))

  const missing = verifyAnchors(evidence, () => ({ exists: false, lines: 0 }))
  assert.equal(missing.status, 'fail')
  assert.equal(missing.missing.length, 5)

  assert.equal(verifyAnchors({ nodes: {} }, () => ({ exists: true, lines: 1 })).status, 'unknown')
})

test('projection drift reports an invented edge and a collapsed parallel association', () => {
  const models = fixture()
  // Hand-written from the fixture by hand on purpose: this is an independent
  // statement of what the views declare, not a re-run of the same derivation.
  const clean = {
    edges: [
      { source: 'BHV-T-OPEN', target: 'OBJ-T-ACCOUNT', type: 'owner' },
      { source: 'BHV-T-SESSION', target: 'OBJ-T-SESSION', type: 'owner' },
      { source: 'BHV-T-FREEZE', target: 'OBJ-T-ACCOUNT', type: 'owner' },
      { source: 'BHV-T-ROSTER', target: 'OBJ-T-ACCOUNT', type: 'owner' },
      { source: 'BHV-T-OPEN', target: 'RULE-T-DISABLED', type: 'applies' },
      { source: 'BHV-T-FREEZE', target: 'RULE-T-DISABLED', type: 'applies' },
      { source: 'BHV-T-OPEN', target: 'EVT-T-OPENED', type: 'produces' },
      { source: 'BHV-T-FREEZE', target: 'EVT-T-REVOKED', type: 'produces' },
      { source: 'EVT-T-OPENED', target: 'BHV-T-SESSION', type: 'consumes' },
      { source: 'OBJ-T-SESSION', target: 'OBJ-T-ACCOUNT', type: 'assoc' },
      { source: 'OBJ-T-PROJECT', target: 'OBJ-T-ACCOUNT', type: 'assoc' },
      { source: 'BHV-T-ROSTER', target: 'QR-T-ROSTER', type: 'binds' },
      { source: 'SCN-T-ADMIT', target: 'OBJ-T-ACCOUNT', type: 'scope' },
      { source: 'SCN-T-ADMIT', target: 'OBJ-T-SESSION', type: 'scope' },
      { source: 'QR-T-ROSTER', target: 'OBJ-T-ACCOUNT', type: 'source' },
      { source: 'SCN-T-ADMIT', target: 'RULE-T-DISABLED', type: 'step' },
      { source: 'SCN-T-ADMIT', target: 'BHV-T-OPEN', type: 'step' },
      { source: 'SCN-T-ADMIT', target: 'BHV-T-SESSION', type: 'step' },
    ],
  }
  const cleanResult = checkProjectionDrift(models, clean)
  assert.deepEqual(cleanResult.offenders, [], 'the hand-written graph must match the views exactly')
  assert.equal(cleanResult.status, 'pass')

  const drifted = { edges: [...clean.edges, { source: 'BHV-T-SESSION', target: 'EVT-T-REVOKED', type: 'produces' }] }
  const result = checkProjectionDrift(models, drifted)
  assert.equal(result.status, 'fail')
  const produces = result.offenders.find((item) => item.type === 'produces')
  assert.deepEqual(produces.extra, ['BHV-T-SESSION>EVT-T-REVOKED'])

  const missingEdge = { edges: clean.edges.filter((edge) => !(edge.type === 'consumes')) }
  const missing = checkProjectionDrift(models, missingEdge)
  const consumes = missing.offenders.find((item) => item.type === 'consumes')
  assert.deepEqual(consumes.missing, ['EVT-T-OPENED>BHV-T-SESSION'])

  assert.equal(checkProjectionDrift(models, null).status, 'unknown')
  assert.equal(checkProjectionDrift(models, {}).status, 'unknown')
})

test('parallel associations collapse in the viewer graph and are named as drift', () => {
  const models = fixture()
  // Two associations between the same pair, exactly like MESSAGE -> ACCOUNT.
  models.m1.aggregate_associations.push({ id: 'ASSOC-T-3', sourceAggregate: 'OBJ-T-PROJECT', targetAggregate: 'OBJ-T-ACCOUNT', associationType: 'REFERENCE' })
  const graph = {
    edges: [
      { source: 'OBJ-T-SESSION', target: 'OBJ-T-ACCOUNT', type: 'assoc' },
      { source: 'OBJ-T-PROJECT', target: 'OBJ-T-ACCOUNT', type: 'assoc' },
    ],
  }
  const result = checkProjectionDrift(models, graph)
  const assoc = result.checks.find((item) => item.type === 'assoc')
  assert.deepEqual(assoc.duplicateDeclared, ['OBJ-T-PROJECT>OBJ-T-ACCOUNT'])
  assert.deepEqual(assoc.extra, [])
  assert.deepEqual(assoc.missing, [])
  assert.ok(result.offenders.some((item) => item.type === 'assoc'))
})

test('capability rollup and rule ranking are deterministic aggregates', () => {
  const models = fixture()
  const caps = rollupCapabilities(models)
  assert.equal(caps.length, 8)
  assert.deepEqual(caps.map((item) => item.id), CAPABILITIES.map((item) => item.id))
  const admit = caps.find((item) => item.id === 'CAP-ADMIT')
  assert.equal(admit.aggregates, 2)
  assert.equal(admit.behaviors, 3)
  assert.equal(admit.events, 2)
  const org = caps.find((item) => item.id === 'CAP-ORG')
  assert.equal(org.reports, 1)
  assert.equal(org.aggregates, 0)

  const ranked = rankRules(models)
  assert.equal(ranked[0].id, 'RULE-T-DISABLED')
  assert.equal(ranked[0].n, 2)
})

test('permissions are derived from M2 without parsing the M5 YAML', () => {
  const rows = derivePermissions(fixture())
  assert.equal(rows.length, 3)
  assert.deepEqual(rows.map((row) => row.behavior), ['BHV-T-FREEZE', 'BHV-T-OPEN', 'BHV-T-SESSION'])
  assert.deepEqual(rows.map((row) => row.permission), ['ORG:ACCOUNT:FREEZE@BHV-T-FREEZE', 'ORG:AUTH:LOGIN@BHV-T-OPEN', 'ORG:AUTH:SESSION@BHV-T-SESSION'])
})

test('the envelope section stays wire-safe: ids and counts, no long prose', () => {
  const models = fixture()
  const section = buildOntologySection({ models, evidence, quality: { summary: { score: 98, errors: 0, warnings: 1 }, items: [{ level: 'warn', code: 'X', message: 'm' }] }, anchorFiles: fileInfoStub })
  assert.equal(section.status, 'fresh')
  assert.equal(section.meta.counts.aggregates, 3)
  assert.equal(section.meta.counts.behaviors, 4)
  assert.equal(section.meta.counts.commands, 3)
  assert.equal(section.meta.counts.queries, 1)
  assert.equal(section.meta.counts.events, 2)
  assert.equal(section.meta.counts.permissions, 3)
  assert.equal(section.meta.counts.evidenceNodes, 4)
  assert.equal(section.quality.score, 98)
  assert.equal(section.declarations.rolesEmpty, true)
  assert.deepEqual(section.exclusions.map((item) => item.id), ONTOLOGY_EXCLUSIONS.map((item) => item.id))

  const json = JSON.stringify(section)
  // Long prose must not ride in the envelope; it is fetched per node instead.
  assert.ok(!json.includes('operationSteps'))
  assert.ok(!json.includes('"expression"'))
  assert.ok(!json.includes('"description"'))
  assert.ok(json.length < 12000, `fixture section should stay small, got ${json.length}`)
})

test('an unreadable ontology is unconfigured, and unrun checks are unknown', () => {
  const empty = buildOntologySection({ models: {} })
  assert.equal(empty.status, 'unconfigured')
  assert.ok(empty.note)

  const models = fixture()
  const partial = buildOntologySection({ models: { ...models, m7: null }, evidence, anchorFiles: null })
  assert.equal(partial.status, 'partial')
  assert.deepEqual(partial.missingViews, ['m7'])
  assert.equal(partial.conformance.anchors.status, 'unknown')
  assert.equal(partial.conformance.projection.status, 'unknown')
  assert.notEqual(partial.verdict, 'fresh')
})

test('node detail resolves every view and returns null for an unknown id', () => {
  const models = fixture()
  assert.equal(buildOntologyDetail(models, 'OBJ-T-ACCOUNT').kind, 'aggregate')
  assert.equal(buildOntologyDetail(models, 'ASSOC-T-1').kind, 'association')
  assert.equal(buildOntologyDetail(models, 'DICT-T-ROLE').kind, 'dictionary')
  assert.equal(buildOntologyDetail(models, 'BHV-T-OPEN').kind, 'behavior')
  assert.equal(buildOntologyDetail(models, 'RULE-T-DISABLED').kind, 'rule')
  assert.equal(buildOntologyDetail(models, 'EVT-T-OPENED').kind, 'event')
  assert.equal(buildOntologyDetail(models, 'SCN-T-ADMIT').kind, 'scenario')
  assert.equal(buildOntologyDetail(models, 'QR-T-ROSTER').kind, 'report')
  assert.equal(buildOntologyDetail(models, 'NOPE-MISSING'), null)
  assert.equal(buildOntologyDetail(models, ''), null)
})

// ---------------------------------------------------------------------------
// Real-baseline integration. Skipped when the ontology checkout is absent, which
// is how this repository already treats tests needing an ops checkout.
// ---------------------------------------------------------------------------
const REAL = process.env.DSH_ARCH_LENS_ONTOLOGY_PATH || '/Users/whilewon/workspace/ainativeorg-dev/ontology'

test('real baseline: the six views load and the conformance baseline holds', { skip: !existsSync(join(REAL, 'baseline/merged/m1.json')) && 'ontology checkout not present' }, () => {
  const root = join(REAL, 'baseline')
  const read = (relative) => JSON.parse(readFileSync(join(root, relative), 'utf8'))
  const models = resolveOntologyModels((relative) => read(relative))
  assert.equal(models.m1.aggregates.length, 30)
  assert.equal(models.m1.aggregate_associations.length, 34)
  assert.equal(models.m2.behaviors.length, 50)
  assert.equal(models.m3.rules.length, 20)
  assert.equal(models.me.events.length, 20)
  assert.equal(models.m4.event_scenarios.length, 7)
  assert.equal(models.m7.query_reports.length, 11)

  const integrity = checkReferentialIntegrity(models)
  assert.deepEqual(integrity.problems, [], 'the authoritative views must stay internally consistent')
  assert.equal(derivePermissions(models).length, 39)

  const evidenceNodes = read('merged/_evidence.json')
  const index = buildAnchorIndex(evidenceNodes)
  assert.equal(Object.keys(index.nodeCaps).length, 177)
  assert.equal(index.paths.length, 60)
  assert.equal(index.refCount, 275)

  const projection = checkProjectionDrift(models, read('yaml/ontology-model.json'))
  assert.equal(projection.status, 'fail', 'the generated viewer graph is known to have drifted')
  assert.deepEqual(projection.offenders.map((item) => item.type).sort(), ['assoc', 'produces', 'step'])
  const produces = projection.offenders.find((item) => item.type === 'produces')
  assert.deepEqual(produces.extra, ['BHV-OC-MAINTAIN-SESSION>EVT-OC-CREDENTIALS-REVOKED'])
  const assoc = projection.offenders.find((item) => item.type === 'assoc')
  assert.deepEqual(assoc.duplicateDeclared, ['OBJ-OC-MESSAGE>OBJ-OC-ACCOUNT'])
  const step = projection.offenders.find((item) => item.type === 'step')
  assert.equal(step.duplicateDeclared.length, 18, 'steps sharing a scenario+ref collapse into one edge')
  // Every other relation type must match exactly: a difference there would be a
  // real inconsistency, not a known projection loss.
  for (const type of ['owner', 'applies', 'consumes', 'binds', 'scope', 'source']) {
    const row = projection.checks.find((item) => item.type === type)
    assert.equal(row.extra.length, 0, `${type} must have no invented edge`)
    assert.equal(row.missing.length, 0, `${type} must have no missing edge`)
    assert.equal(row.duplicateDeclared.length, 0, `${type} must have no collapsed pair`)
  }
})
