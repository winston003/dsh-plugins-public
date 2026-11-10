/**
 * Pure ontology model helpers for the orgdev architecture lens.
 *
 * The baseline ontology in `<repoPath>/ontology` is an authoritative business
 * model of the gateway domain (object / behavior / rule / event / scenario /
 * report views, plus node-level capability and evidence annotations). This
 * module turns those six merged JSON views into the two things the lens needs:
 *
 *   1. a compact, wire-safe projection of the model itself, and
 *   2. six conformance verdicts that only exist once the model is read and
 *      checked against the checkout it claims to describe.
 *
 * Nothing here touches the filesystem, a process or the network: every function
 * takes values and returns values, so the Host collector and the tests share one
 * definition. The Host half is the only caller that reads files.
 *
 * Honesty rules this module enforces (they mirror the shipped client contract):
 *  - a view that could not be read is `unknown`, never an empty-and-fine model;
 *  - a check that could not run is `unknown`, never `pass`;
 *  - reverse edges (`behavior -> event`) are computed from `producerBehaviorRef`
 *    because the event view deliberately has no `producedEvents` field;
 *  - the generated viewer graph (`yaml/ontology-model.json`) is a *checked
 *    artefact*, not an input: it has already drifted from the authoritative
 *    views (one invented `produces` edge, one collapsed parallel association).
 */

/** The eight capability domains declared in `profile.md §3`, in document order. */
export const CAPABILITIES = [
  { id: 'CAP-ADMIT', name: '准入与凭据' },
  { id: 'CAP-ORG', name: '组织与成员存在' },
  { id: 'CAP-PROJECT', name: '项目与协作者' },
  { id: 'CAP-SHARE', name: '工作区协作' },
  { id: 'CAP-MSG', name: '消息与请求' },
  { id: 'CAP-EGRESS', name: '模型出网与预算' },
  { id: 'CAP-STORE', name: '云盘与发布' },
  { id: 'CAP-HOST', name: '宿主接入与运行' },
]

export function capabilityName(id) {
  return CAPABILITIES.find((item) => item.id === id)?.name ?? String(id ?? '未归属')
}

/**
 * The eight exclusions `profile.md §3 "本域不建什么"` declares on purpose.
 *
 * They are kept as a declared constant, exactly like `boundary.mjs` keeps the
 * ops rules as doc-quoted constants, because parsing Markdown prose is not a
 * stable contract. The collector verifies the section still exists, so the
 * constant cannot silently outlive the document.
 */
export const ONTOLOGY_EXCLUSIONS = [
  { id: 'vendor-billing', text: '不建供应商结算与发票：本域只记调用行，不做应付。' },
  { id: 'deploy-image', text: '不建部署与镜像构建：deploy/、Dockerfile* 是交付流水线，不是业务域。' },
  { id: 'dsh-product', text: '不建 DSH 产品本身（会话、prompt、模型推理）：DSH 的对话语义在域外。' },
  { id: 'converter-algorithm', text: '不建文档转换算法：converter/ 是外部服务，本域只记请求被拒或成功。' },
  { id: 'frontend-tree', text: '不建前端组件树：插件的组件结构不是业务对象。' },
  { id: 'generic-fs', text: '不建通用文件系统：只建“账号 → 根目录”的绑定与收容规则。' },
  { id: 'hr-process', text: '不建组织人事流程（入职、离职、职级）：组织在本域只是可见性边界。' },
  { id: 'content-review', text: '不建内容审核：注入风险由上游 agent 承担，本域只做形状校验与长度上限。' },
].map((item) => ({ ...item, anchor: 'ontology/baseline/profile.md §3 本域不建什么' }))

/** The merged JSON views the lens reads. `yaml/m5-actor-model.yaml` is not read:
 *  the 39 permissions are derived from M2 `requiredPermissions` (the same
 *  mechanical source M5 documents in its own `_provenance`), so no YAML parser
 *  and no second copy of the permission list are needed. */
export const ONTOLOGY_VIEWS = ['m1', 'm2', 'm3', 'm4', 'm7', 'me']

export const ONTOLOGY_FILES = {
  m1: 'baseline/merged/m1.json',
  m2: 'baseline/merged/m2.json',
  m3: 'baseline/merged/m3.json',
  m4: 'baseline/merged/m4.json',
  m7: 'baseline/merged/m7.json',
  me: 'baseline/merged/me.json',
  evidence: 'baseline/merged/_evidence.json',
  mergeReport: 'baseline/merged/merge-report.json',
  quality: 'baseline/quality-report.json',
  verify: 'baseline/verify-report.json',
  validation: 'baseline/yaml/validation-report.json',
  viewer: 'baseline/yaml/ontology-model.json',
  profile: 'baseline/profile.md',
}

const ANCHOR_FILE = /([A-Za-z0-9_./-]+\.(?:js|mjs|cjs|ts|tsx|json|ya?ml|md|html|css))(?::([0-9]+(?:-[0-9]+)?(?:,[0-9]+(?:-[0-9]+)?)*))?/g

/**
 * Locate the baseline ontology.
 *
 * Precedence mirrors `defaultRepoPath()`: an explicit override wins even when
 * the directory is currently absent (predictable config beats a silent
 * fallback), and only the *default* probes the filesystem. Resolution is pure so
 * the Host can pass `exists` from `statSync` and the tests can pass a stub.
 */
export function resolveOntologyPath({ config = {}, env = {}, home = null, exists = () => false } = {}) {
  if (typeof config.ontologyPath === 'string' && config.ontologyPath) return config.ontologyPath
  if (typeof env.DSH_ARCH_LENS_ONTOLOGY_PATH === 'string' && env.DSH_ARCH_LENS_ONTOLOGY_PATH) return env.DSH_ARCH_LENS_ONTOLOGY_PATH
  const candidates = []
  if (config.repoPath) candidates.push(`${String(config.repoPath).replace(/\/+$/, '')}/ontology`)
  if (home) candidates.push(`${String(home).replace(/\/+$/, '')}/workspace/ainativeorg-dev/ontology`)
  for (const candidate of candidates) {
    try { if (exists(candidate)) return candidate } catch {}
  }
  return null
}

/**
 * Load the six merged views through an injected reader.
 *
 * `readJson(relativePathFromBaseline)` returns a parsed object or throws. A view
 * that cannot be read becomes `null` — an absent view, never an empty-but-valid
 * one — so the section can report exactly which views are missing.
 */
export function resolveOntologyModels(readJson) {
  const models = {}
  for (const key of ONTOLOGY_VIEWS) {
    const relative = ONTOLOGY_FILES[key].replace(/^baseline\//, '')
    try {
      const value = readJson(relative)
      models[key] = value && typeof value === 'object' && !Array.isArray(value) ? value : null
    } catch {
      models[key] = null
    }
  }
  return models
}


/** Parse one `_evidence` string into file references with optional line ranges.
 *  Real anchors look like `gateway/src/db.js:27-34 users；gateway/src/auth-store.js:38 KNOWN_ROLES`
 *  and `gateway/src/auth-store.js:301-324,543-576`: prose follows the numbers, so
 *  the match deliberately stops at the range. */
export function parseEvidenceAnchors(text) {
  const source = String(text ?? '')
  const refs = []
  ANCHOR_FILE.lastIndex = 0
  let match = ANCHOR_FILE.exec(source)
  while (match) {
    const path = match[1]
    const ranges = []
    if (match[2]) {
      for (const part of match[2].split(',')) {
        const [from, to] = part.split('-')
        const low = Number(from)
        const high = Number(to ?? from)
        if (Number.isSafeInteger(low) && Number.isSafeInteger(high) && low > 0) ranges.push({ from: low, to: Math.max(low, high) })
      }
    }
    refs.push({ path, ranges, raw: match[0] })
    match = ANCHOR_FILE.exec(source)
  }
  return refs
}

const byKey = (a, b) => (a < b ? -1 : a > b ? 1 : 0)

function sortedUnique(list) {
  return [...new Set(list.filter(Boolean))].sort(byKey)
}

/**
 * Index `_evidence` anchors the other way round: source file -> capability
 * domains and ontology nodes.
 *
 * This is what makes a changed file attributable to a business capability
 * instead of only to a technical component. 52 of the 60 anchored files map to
 * exactly one domain; the 8 that map to two or three are reported as ambiguous
 * rather than resolved to a guess.
 */
export function buildAnchorIndex(evidenceNodes) {
  const nodes = evidenceNodes?.nodes ?? evidenceNodes ?? {}
  const byPath = {}
  const nodeCaps = {}
  let refCount = 0
  for (const nodeId of Object.keys(nodes).sort(byKey)) {
    const entry = nodes[nodeId] ?? {}
    const cap = typeof entry._cap === 'string' ? entry._cap : null
    nodeCaps[nodeId] = cap
    for (const ref of parseEvidenceAnchors(entry._evidence)) {
      refCount++
      const row = byPath[ref.path] ?? (byPath[ref.path] = { path: ref.path, caps: [], nodes: [], refs: 0 })
      row.refs++
      if (cap) row.caps.push(cap)
      row.nodes.push(nodeId)
    }
  }
  for (const path of Object.keys(byPath)) {
    byPath[path] = { ...byPath[path], caps: sortedUnique(byPath[path].caps), nodes: sortedUnique(byPath[path].nodes) }
  }
  return { byPath, nodeCaps, refCount, paths: Object.keys(byPath).sort(byKey) }
}

/** Attribute changed file paths to capability domains. Declared inference: the
 *  mapping is read off evidence anchors, not off ownership metadata. */
export function capabilitiesForPaths(paths, anchorIndex) {
  const index = anchorIndex?.byPath ?? {}
  const caps = new Set()
  const matched = []
  const unmatched = []
  for (const path of Array.isArray(paths) ? paths : []) {
    const key = String(path ?? '')
    const row = index[key]
    if (!row) { unmatched.push(key); continue }
    matched.push({ path: key, caps: row.caps, nodes: row.nodes.length })
    for (const cap of row.caps) caps.add(cap)
  }
  const list = [...caps].sort(byKey)
  return { caps: list, matched, unmatched, ambiguous: list.length > 1 }
}

/**
 * Reverse edges the event view cannot supply by itself: the model has
 * `producerBehaviorRef` and `subscribers` on each event, so behavior -> event
 * (produces) and behavior -> event (consumes) must be indexed here.
 */
export function buildReverseIndex(events) {
  const produced = {}
  const consumed = {}
  for (const event of Array.isArray(events) ? events : []) {
    const id = event?.id ?? event?.eventName
    if (!id) continue
    const producer = event?.producerBehaviorRef
    if (producer) (produced[producer] ?? (produced[producer] = [])).push(id)
    for (const sub of Array.isArray(event?.subscribers) ? event.subscribers : []) {
      const ref = sub?.subscriberBehaviorRef ?? sub?.subscriberRuleRef
      if (ref) (consumed[ref] ?? (consumed[ref] = [])).push(id)
    }
  }
  for (const key of Object.keys(produced)) produced[key] = sortedUnique(produced[key])
  for (const key of Object.keys(consumed)) consumed[key] = sortedUnique(consumed[key])
  return { produced, consumed }
}

function viewOf(models, key) {
  return models?.[key] ?? null
}

export function ontologyViewsReady(models) {
  const ready = {}
  for (const key of ONTOLOGY_VIEWS) ready[key] = Boolean(viewOf(models, key))
  return ready
}

/**
 * Cross-view referential integrity. Every reference the six views make must
 * resolve inside the same model set; a dangling reference is a modelling error,
 * not a display detail, so the exact `{code, from, to}` triple is reported.
 */
export function checkReferentialIntegrity(models) {
  const m1 = viewOf(models, 'm1') ?? {}
  const m2 = viewOf(models, 'm2') ?? {}
  const m3 = viewOf(models, 'm3') ?? {}
  const m4 = viewOf(models, 'm4') ?? {}
  const m7 = viewOf(models, 'm7') ?? {}
  const me = viewOf(models, 'me') ?? {}

  const objectIds = new Set((m1.aggregates ?? []).map((item) => item.id))
  const dictionaryIds = new Set((m1.data_dictionaries ?? []).map((item) => item.id))
  const behaviorIds = new Set((m2.behaviors ?? []).map((item) => item.id))
  const ruleIds = new Set((m3.rules ?? []).map((item) => item.id))
  const eventIds = new Set((me.events ?? []).map((item) => item.id ?? item.eventName))
  const scenarioIds = new Set((m4.event_scenarios ?? []).map((item) => item.id))
  const reportIds = new Set((m7.query_reports ?? []).map((item) => item.id))

  const problems = []
  const flag = (code, from, to) => problems.push({ code, from: String(from ?? ''), to: String(to ?? '') })

  for (const assoc of m1.aggregate_associations ?? []) {
    if (!objectIds.has(assoc.sourceAggregate)) flag('association.source', assoc.id, assoc.sourceAggregate)
    if (!objectIds.has(assoc.targetAggregate)) flag('association.target', assoc.id, assoc.targetAggregate)
  }
  const checkDictionaries = (ownerId, attributes) => {
    for (const attribute of Array.isArray(attributes) ? attributes : []) {
      const ref = attribute?.dictionaryRef?.dictionaryId
      if (ref && !dictionaryIds.has(ref)) flag('attribute.dictionaryRef', `${ownerId}.${attribute.name}`, ref)
    }
  }
  for (const aggregate of m1.aggregates ?? []) {
    checkDictionaries(aggregate.id, aggregate.attributes)
    for (const entity of aggregate.entities ?? []) checkDictionaries(`${aggregate.id}.${entity.name}`, entity.attributes)
    for (const value of aggregate.valueObjects ?? []) checkDictionaries(`${aggregate.id}.${value.name}`, value.attributes)
  }
  for (const behavior of m2.behaviors ?? []) {
    if (!objectIds.has(behavior.ownerEntity)) flag('behavior.ownerEntity', behavior.id, behavior.ownerEntity)
    for (const rule of behavior.appliedRules ?? []) if (!ruleIds.has(rule)) flag('behavior.appliedRule', behavior.id, rule)
  }
  for (const rule of m3.rules ?? []) {
    for (const behavior of rule.reusedBy ?? []) if (!behaviorIds.has(behavior)) flag('rule.reusedBy', rule.id, behavior)
  }
  for (const event of me.events ?? []) {
    const id = event.id ?? event.eventName
    if (event.producerBehaviorRef && !behaviorIds.has(event.producerBehaviorRef)) flag('event.producer', id, event.producerBehaviorRef)
    if (event.producerEntityRef && !objectIds.has(event.producerEntityRef)) flag('event.producerEntity', id, event.producerEntityRef)
    for (const sub of event.subscribers ?? []) {
      const ref = sub?.subscriberBehaviorRef
      if (ref && !behaviorIds.has(ref)) flag('event.subscriber', id, ref)
    }
  }
  for (const scenario of m4.event_scenarios ?? []) {
    if (scenario.sourceObjectRef && !objectIds.has(scenario.sourceObjectRef)) flag('scenario.source', scenario.id, scenario.sourceObjectRef)
    for (const target of scenario.targetObjectRefs ?? []) if (!objectIds.has(target)) flag('scenario.target', scenario.id, target)
    if (scenario.triggerEventRef && !eventIds.has(scenario.triggerEventRef)) flag('scenario.trigger', scenario.id, scenario.triggerEventRef)
    const steps = Array.isArray(scenario.steps) ? scenario.steps : []
    const stepIds = new Set(steps.map((step) => step.stepId))
    for (const step of steps) {
      const where = `${scenario.id}.${step.stepId}`
      if (step.behaviorRef && !behaviorIds.has(step.behaviorRef)) flag('scenario.step.behavior', where, step.behaviorRef)
      if (step.ruleRef && !ruleIds.has(step.ruleRef)) flag('scenario.step.rule', where, step.ruleRef)
      if (step.eventRef && !eventIds.has(step.eventRef)) flag('scenario.step.event', where, step.eventRef)
      for (const next of step.nextSteps ?? []) if (!stepIds.has(next)) flag('scenario.step.next', where, next)
    }
  }
  const scenarioRefs = new Set()
  for (const scenario of m4.event_scenarios ?? []) scenarioRefs.add(scenario.id)
  for (const report of m7.query_reports ?? []) {
    if (report.behaviorRef && !behaviorIds.has(report.behaviorRef)) flag('report.behavior', report.id, report.behaviorRef)
    const aliases = new Set((report.sourceObjects ?? []).map((item) => item.alias).filter(Boolean))
    for (const source of report.sourceObjects ?? []) {
      if (source.objectRef && !objectIds.has(source.objectRef)) flag('report.sourceObject', report.id, source.objectRef)
    }
    for (const join of report.joins ?? []) {
      for (const side of [join.leftSource, join.rightSource]) {
        if (side && !aliases.has(side)) flag('report.join', report.id, `${join.joinId}:${side}`)
      }
    }
  }
  return { problems, ids: { objects: objectIds.size, dictionaries: dictionaryIds.size, behaviors: behaviorIds.size, rules: ruleIds.size, events: eventIds.size, scenarios: scenarioIds.size, reports: reportIds.size, scenarioRefs: scenarioRefs.size } }
}

/**
 * Resolve every parsed anchor against a prebuilt file inventory.
 *
 * `fileInfo(path)` must return `{ exists: boolean, lines: number }`; the Host
 * supplies it from the checkout, so this function stays pure and the tests can
 * hand it three lines of stub data.
 */
export function verifyAnchors(evidenceNodes, fileInfo) {
  const nodes = evidenceNodes?.nodes ?? evidenceNodes ?? {}
  const missing = []
  const beyond = []
  let refs = 0
  let ranged = 0
  const seen = new Set()
  for (const nodeId of Object.keys(nodes).sort(byKey)) {
    for (const ref of parseEvidenceAnchors(nodes[nodeId]?._evidence)) {
      refs++
      const info = fileInfo(ref.path)
      if (!info?.exists) { missing.push({ nodeId, path: ref.path }); continue }
      seen.add(ref.path)
      for (const range of ref.ranges) {
        ranged++
        if (info.lines > 0 && range.to > info.lines) beyond.push({ nodeId, path: ref.path, range: `${range.from}-${range.to}`, lines: info.lines })
      }
    }
  }
  const status = refs === 0 ? 'unknown' : missing.length || beyond.length ? 'fail' : 'pass'
  return { status, refs, ranged, files: seen.size, missing, beyond }
}

const PROJECTION_EDGES = [
  { type: 'owner', declared: (models) => (models?.m2?.behaviors ?? []).map((item) => [item.id, item.ownerEntity]) },
  { type: 'applies', declared: (models) => (models?.m2?.behaviors ?? []).flatMap((item) => (item.appliedRules ?? []).map((rule) => [item.id, rule])) },
  { type: 'produces', declared: (models) => (models?.me?.events ?? []).map((item) => [item.producerBehaviorRef, item.id ?? item.eventName]) },
  // The viewer draws `consumes` event -> subscriber and `binds` behavior -> report,
  // and `scope` covers both the source and the target objects. The comparison
  // follows those directions so a difference means a difference, not a flipped
  // arrow.
  // Subscribers are not only behaviors: two events subscribe a rule instead, and
  // the viewer draws those too.
  { type: 'consumes', declared: (models) => (models?.me?.events ?? []).flatMap((item) => (item.subscribers ?? []).map((sub) => [item.id ?? item.eventName, sub.subscriberBehaviorRef ?? sub.subscriberRuleRef])) },
  { type: 'assoc', declared: (models) => (models?.m1?.aggregate_associations ?? []).map((item) => [item.sourceAggregate, item.targetAggregate]) },
  { type: 'binds', declared: (models) => (models?.m7?.query_reports ?? []).map((item) => [item.behaviorRef, item.id]) },
  { type: 'scope', declared: (models) => (models?.m4?.event_scenarios ?? []).flatMap((item) => [item.sourceObjectRef, ...(item.targetObjectRefs ?? []), item.triggerEventRef].filter(Boolean).map((ref) => [item.id, ref])) },
  { type: 'source', declared: (models) => (models?.m7?.query_reports ?? []).flatMap((item) => (item.sourceObjects ?? []).map((source) => [item.id, source.objectRef])) },
  { type: 'step', declared: (models) => (models?.m4?.event_scenarios ?? []).flatMap((item) => (item.steps ?? []).map((step) => [item.id, step.behaviorRef ?? step.ruleRef ?? step.eventRef])) },
]

const pairKey = (pair) => `${pair[0]}>${pair[1]}`

/**
 * Compare the generated viewer graph against the authoritative views.
 *
 * The graph is a downstream artefact and has already drifted: it carries one
 * `produces` edge the event view does not declare, and it silently drops one of
 * the two parallel `MESSAGE -> ACCOUNT` associations because its edge id is
 * `source|target|type`. The lens reports that instead of inheriting it.
 */
export function checkProjectionDrift(models, viewerGraph) {
  if (!viewerGraph || !Array.isArray(viewerGraph.edges)) return { status: 'unknown', reason: 'viewer graph not readable', checks: [] }
  const graphByType = {}
  for (const edge of viewerGraph.edges) {
    const type = String(edge?.type ?? '')
    if (!type) continue
    ;(graphByType[type] ?? (graphByType[type] = [])).push([edge.source, edge.target])
  }
  const checks = []
  for (const spec of PROJECTION_EDGES) {
    const declaredPairs = (spec.declared(models) ?? []).filter((pair) => pair[0] && pair[1])
    if (declaredPairs.length === 0) continue
    const declaredKeys = new Set(declaredPairs.map(pairKey))
    const graphPairs = graphByType[spec.type] ?? []
    const graphKeys = new Set(graphPairs.map(pairKey))
    const extra = [...graphKeys].filter((key) => !declaredKeys.has(key)).sort(byKey)
    const missing = [...declaredKeys].filter((key) => !graphKeys.has(key)).sort(byKey)
    // The viewer's edge id is `source|target|type`, so two parallel associations
    // between the same pair collapse into one edge. Surface the collapse as a
    // drift of its own instead of hiding it inside a matching pair set.
    const duplicateDeclared = Object.entries(
      declaredPairs.reduce((acc, pair) => { const key = pairKey(pair); acc[key] = (acc[key] ?? 0) + 1; return acc }, {}),
    ).filter(([, count]) => count > 1).map(([key]) => key).sort(byKey)
    checks.push({ type: spec.type, declared: declaredPairs.length, graphed: graphPairs.length, extra, missing, duplicateDeclared })
  }
  const failing = checks.filter((check) => check.extra.length || check.missing.length || check.duplicateDeclared.length)
  return { status: failing.length ? 'fail' : 'pass', checks, offenders: failing }
}

/** Per-domain counts. Pure aggregation of the declared views. */
export function rollupCapabilities(models) {
  const m1 = viewOf(models, 'm1') ?? {}
  const m2 = viewOf(models, 'm2') ?? {}
  const m3 = viewOf(models, 'm3') ?? {}
  const m4 = viewOf(models, 'm4') ?? {}
  const m7 = viewOf(models, 'm7') ?? {}
  const me = viewOf(models, 'me') ?? {}
  const count = (rows, cap) => (rows ?? []).filter((row) => row?._cap === cap).length
  return CAPABILITIES.map((capability) => ({
    id: capability.id,
    name: capability.name,
    aggregates: count(m1.aggregates, capability.id),
    behaviors: count(m2.behaviors, capability.id),
    rules: count(m3.rules, capability.id),
    events: count(me.events, capability.id),
    scenarios: count(m4.event_scenarios, capability.id),
    reports: count(m7.query_reports, capability.id),
  }))
}

/** Rules ordered by how many behaviors reuse them: a pure reference count, not
 *  a quality score. The top of this list is where a change travels furthest. */
export function rankRules(models) {
  const rules = (viewOf(models, 'm3')?.rules ?? []).map((rule) => ({
    id: rule.id,
    name: rule.name,
    cap: rule._cap ?? null,
    type: rule.ruleType ?? null,
    reusedBy: sortedUnique(rule.reusedBy ?? []),
    n: (rule.reusedBy ?? []).length,
  }))
  return rules.sort((a, b) => b.n - a.n || byKey(a.id, b.id))
}

/** The 39 permissions are derived from M2 rather than parsed from M5 YAML; M5
 *  documents exactly this provenance and leaves actors/roles empty. */
export function derivePermissions(models) {
  const rows = []
  for (const behavior of viewOf(models, 'm2')?.behaviors ?? []) {
    for (const permission of behavior.requiredPermissions ?? []) {
      rows.push({ permission, behavior: behavior.id })
    }
  }
  return rows.sort((a, b) => byKey(a.permission, b.permission))
}

const viewMeta = (models, key) => {
  const view = viewOf(models, key)
  return view ? { version: view.version ?? null, modelType: view.model_type ?? null } : null
}

/**
 * Assemble the wire-safe `ontology` envelope section.
 *
 * Long prose stays out: attribute descriptions, operation steps, rule
 * expressions, event payloads and report columns are fetched per node through
 * `/arch-lens/api/ontology?id=`. Measured against the real baseline this keeps
 * the section near 33 KB instead of 62 KB.
 */
export function buildOntologySection({ models = {}, evidence = null, quality = null, verify = null, validation = null, viewer = null, anchorFiles = null, sourceDrift = null, collectedAt = null } = {}) {
  const ready = ontologyViewsReady(models)
  const loaded = Object.values(ready).filter(Boolean).length
  if (loaded === 0) {
    return { status: 'unconfigured', collectedAt, views: ready, note: '本体目录未接入：配置 ontologyPath 或把仓库放到探测路径下。' }
  }
  const complete = loaded === ONTOLOGY_VIEWS.length
  const m1 = models.m1 ?? {}
  const m2 = models.m2 ?? {}
  const m3 = models.m3 ?? {}
  const m4 = models.m4 ?? {}
  const m7 = models.m7 ?? {}
  const me = models.me ?? {}

  const reverse = buildReverseIndex(me.events ?? [])
  const integrity = checkReferentialIntegrity(models)
  // A checkout that cannot be read means the anchors were not checked; that is
  // `unknown`, never `pass` and never a fake `fail`.
  const anchorCheck = anchorFiles
    ? verifyAnchors(evidence, (path) => anchorFiles[path] ?? { exists: false, lines: 0 })
    : { status: 'unknown', refs: 0, ranged: 0, files: 0, missing: [], beyond: [] }
  const projection = checkProjectionDrift(models, viewer)
  const permissions = derivePermissions(models)
  const anchorIndex = buildAnchorIndex(evidence)

  const aggregates = (m1.aggregates ?? []).map((item) => ({
    id: item.id,
    name: item.name,
    cap: item._cap ?? null,
    tags: item.tags ?? [],
    attributes: (item.attributes ?? []).length,
    entities: (item.entities ?? []).length,
    valueObjects: (item.valueObjects ?? []).length,
    anchors: parseEvidenceAnchors(item._evidence).length,
  }))

  const associations = (m1.aggregate_associations ?? []).map((item) => ({
    id: item.id,
    from: item.sourceAggregate,
    to: item.targetAggregate,
    type: item.associationType ?? null,
  }))

  const behaviors = (m2.behaviors ?? []).map((item) => ({
    id: item.id,
    name: item.name,
    cap: item._cap ?? null,
    type: item.behaviorType ?? null,
    owner: item.ownerEntity,
    produces: reverse.produced[item.id] ?? [],
    consumes: reverse.consumed[item.id] ?? [],
  }))

  const events = (me.events ?? []).map((item) => ({
    id: item.id ?? item.eventName,
    name: item.eventName,
    cap: item._cap ?? null,
    producer: item.producerBehaviorRef ?? null,
    subscribers: (item.subscribers ?? []).map((sub) => sub.subscriberBehaviorRef ?? sub.subscriberType ?? null).filter(Boolean),
    ordering: item.ordering ?? null,
  }))

  const scenarios = (m4.event_scenarios ?? []).map((item) => ({
    id: item.id,
    name: item.name,
    cap: item._cap ?? null,
    source: item.sourceObjectRef ?? null,
    targets: item.targetObjectRefs ?? [],
    steps: (item.steps ?? []).map((step) => ({
      id: step.stepId,
      type: step.stepType ?? null,
      ref: step.behaviorRef ?? step.ruleRef ?? step.eventRef ?? null,
      next: step.nextSteps ?? [],
      gateway: step.gatewayType ?? null,
    })),
  }))

  const reports = (m7.query_reports ?? []).map((item) => ({
    id: item.id,
    name: item.name,
    cap: item._cap ?? null,
    behavior: item.behaviorRef ?? null,
    objects: (item.sourceObjects ?? []).map((source) => source.objectRef),
    columns: (item.resultColumns ?? []).length,
  }))

  const qualityRow = quality?.summary ?? null
  const modelHealth = {
    score: qualityRow?.score ?? null,
    errors: qualityRow?.errors ?? null,
    warnings: qualityRow?.warnings ?? null,
    items: (quality?.items ?? []).map((item) => ({ level: item.level, code: item.code, message: item.message })),
    verify: verify?.summary ? { errors: verify.summary.errors, warnings: verify.summary.warnings, items: (verify.items ?? []).map((item) => ({ level: item.level, code: item.code, message: item.message })) } : null,
    validation: validation?.summary ? { errors: validation.summary.errors, warnings: validation.summary.warnings, items: (validation.items ?? []).map((item) => ({ level: item.level, code: item.code, message: item.message })) } : null,
  }

  const conformance = {
    anchors: {
      status: anchorCheck.status,
      refs: anchorCheck.refs,
      ranged: anchorCheck.ranged,
      files: anchorCheck.files,
      missing: anchorCheck.missing.slice(0, 20),
      beyond: anchorCheck.beyond.slice(0, 20),
      missingCount: anchorCheck.missing.length,
      beyondCount: anchorCheck.beyond.length,
    },
    references: {
      status: integrity.problems.length ? 'fail' : 'pass',
      problems: integrity.problems.slice(0, 40),
      total: integrity.problems.length,
      ids: integrity.ids,
    },
    reverseIndex: {
      status: (me.events ?? []).length === 0 ? 'unknown' : Object.keys(reverse.produced).length === new Set((me.events ?? []).map((item) => item.producerBehaviorRef).filter(Boolean)).size ? 'pass' : 'fail',
      events: (me.events ?? []).length,
      producers: Object.keys(reverse.produced).length,
      consumers: Object.keys(reverse.consumed).length,
    },
    projection: {
      status: projection.status,
      reason: projection.reason ?? null,
      offenders: (projection.offenders ?? []).map((check) => ({
        type: check.type,
        extraCount: check.extra.length,
        missingCount: check.missing.length,
        collapsedCount: check.duplicateDeclared.length,
        extra: check.extra.slice(0, 6),
        missing: check.missing.slice(0, 6),
        collapsed: check.duplicateDeclared.slice(0, 6),
      })),
      checks: (projection.checks ?? []).map((check) => ({ type: check.type, declared: check.declared, graphed: check.graphed })),
    },
    sourceDrift: sourceDrift ?? { status: 'unknown' },
  }

  const statuses = [conformance.references.status, conformance.projection.status, conformance.anchors.status]
  const worst = statuses.includes('fail') ? 'fail' : statuses.includes('unknown') ? 'partial' : 'fresh'

  return {
    status: complete ? (statuses.includes('fail') ? 'partial' : 'fresh') : 'partial',
    verdict: worst,
    collectedAt,
    views: ready,
    missingViews: ONTOLOGY_VIEWS.filter((key) => !ready[key]),
    meta: {
      domain: m1.domain ?? null,
      versions: { m1: viewMeta(models, 'm1'), m2: viewMeta(models, 'm2'), m3: viewMeta(models, 'm3'), m4: viewMeta(models, 'm4'), m7: viewMeta(models, 'm7'), me: viewMeta(models, 'me') },
      counts: {
        aggregates: aggregates.length,
        associations: associations.length,
        dictionaries: (m1.data_dictionaries ?? []).length,
        behaviors: behaviors.length,
        commands: behaviors.filter((item) => item.type === 'COMMAND').length,
        queries: behaviors.filter((item) => item.type === 'QUERY').length,
        rules: (m3.rules ?? []).length,
        events: events.length,
        scenarios: scenarios.length,
        steps: scenarios.reduce((sum, item) => sum + item.steps.length, 0),
        reports: reports.length,
        permissions: permissions.length,
        evidenceNodes: Object.keys(anchorIndex.nodeCaps).length,
        anchorFiles: anchorIndex.paths.length,
        anchorRefs: anchorIndex.refCount,
      },
    },
    capabilities: rollupCapabilities(models),
    aggregates,
    associations,
    behaviors,
    rules: rankRules(models),
    events,
    scenarios,
    reports,
    permissions,
    declarations: {
      actorsEmpty: true,
      rolesEmpty: true,
      permissionGroupsEmpty: true,
      dataScope: 'ALL',
      provenance: 'M5 权限由 M2 requiredPermissions 反推生成；角色/角色组为空，业务授权待人审。',
    },
    exclusions: ONTOLOGY_EXCLUSIONS,
    // Compact path + capability domains. It is what lets a changed file be
    // attributed to a business capability (on a PR, a component or an issue)
    // without shipping the 177-node anchor detail; that detail stays on demand.
    //
    // Shipped as rows rather than as an object keyed by path on purpose: a source
    // file name such as `console-cookie.js` would otherwise trip the key-based
    // secret redactor and the entry would arrive as `[redacted]`.
    anchorIndex: anchorIndex.paths.map((path) => ({ path, caps: anchorIndex.byPath[path].caps })),
    anchorSummary: {
      nodes: Object.keys(anchorIndex.nodeCaps).length,
      files: anchorIndex.paths.length,
      refs: anchorIndex.refCount,
      multiCapabilityFiles: anchorIndex.paths.filter((path) => anchorIndex.byPath[path].caps.length > 1).length,
    },
    conformance,
    quality: modelHealth,
  }
}

/**
 * Full detail for one node, served by the on-demand route. Returns `null` for an
 * unknown id so the Host can answer 404 instead of an empty object.
 */
export function buildOntologyDetail(models, id) {
  const key = String(id ?? '').trim()
  if (!key) return null
  const m1 = viewOf(models, 'm1') ?? {}
  const m2 = viewOf(models, 'm2') ?? {}
  const m3 = viewOf(models, 'm3') ?? {}
  const m4 = viewOf(models, 'm4') ?? {}
  const m7 = viewOf(models, 'm7') ?? {}
  const me = viewOf(models, 'me') ?? {}

  const aggregate = (m1.aggregates ?? []).find((item) => item.id === key)
  if (aggregate) return { kind: 'aggregate', ...aggregate }
  const association = (m1.aggregate_associations ?? []).find((item) => item.id === key)
  if (association) return { kind: 'association', ...association }
  const dictionary = (m1.data_dictionaries ?? []).find((item) => item.id === key)
  if (dictionary) return { kind: 'dictionary', ...dictionary }
  const behavior = (m2.behaviors ?? []).find((item) => item.id === key)
  if (behavior) return { kind: 'behavior', ...behavior }
  const rule = (m3.rules ?? []).find((item) => item.id === key)
  if (rule) return { kind: 'rule', ...rule }
  const event = (me.events ?? []).find((item) => (item.id ?? item.eventName) === key)
  if (event) return { kind: 'event', ...event }
  const scenario = (m4.event_scenarios ?? []).find((item) => item.id === key)
  if (scenario) return { kind: 'scenario', ...scenario }
  const report = (m7.query_reports ?? []).find((item) => item.id === key)
  if (report) return { kind: 'report', ...report }
  return null
}
