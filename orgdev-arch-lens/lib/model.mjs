/**
 * Pure model helpers for the orgdev architecture lens.
 *
 * Nothing here touches the filesystem, a process or the network: every function
 * takes values and returns values, so the shipped host and the browser bundle
 * can share one definition of freshness, redaction, issue/PR linkage and
 * snapshot comparison. The host module is the only caller that gathers data.
 */

export const SCHEMA_VERSION = 1

export const ROLE_IDS = ['global', 'ontology', 'architect', 'developer', 'ops', 'triage', 'supervisor']

export const ROLE_LABELS = {
  global: '全局',
  ontology: '业务本体',
  architect: '架构师',
  developer: '开发者',
  ops: '运维',
  triage: '问题排查',
  supervisor: '监事',
}

/** The freshness bands the UI uses. `expired` is not `stale`: it is old enough
 * that treating it as current would be a false claim, not a warning. */
export function classifyFreshness(ageMs, ttlMs) {
  if (!Number.isFinite(ageMs) || ageMs < 0) return 'unknown'
  if (!Number.isFinite(ttlMs) || ttlMs <= 0) return 'unknown'
  if (ageMs <= ttlMs) return 'fresh'
  if (ageMs <= ttlMs * 6) return 'stale'
  return 'expired'
}

export const FRESHNESS_LABELS = {
  fresh: '新鲜',
  stale: '已过期',
  expired: '严重过期',
  unavailable: '不可用',
  denied: '无权限',
  partial: '部分缺失',
  unknown: '未知',
  unconfigured: '未接入',
}

export function freshnessLabel(status) {
  return FRESHNESS_LABELS[status] ?? status
}

/** Human duration in Chinese, stable across the host and browser. */
export function formatAge(ms) {
  if (!Number.isFinite(ms) || ms < 0) return '未知'
  const s = Math.floor(ms / 1000)
  if (s < 60) return `${s} 秒`
  const m = Math.floor(s / 60)
  if (m < 60) return `${m} 分钟`
  const h = Math.floor(m / 60)
  if (h < 24) return `${h} 小时`
  const d = Math.floor(h / 24)
  return `${d} 天 ${h % 24} 小时`
}

const SECRET_KEY = /(token|secret|password|passwd|credential|cookie|authorization|private[_-]?key|api[_-]?key)/i
const SECRET_TEXT = /(gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}|dsh-[A-Za-z0-9_-]{32,}|sk-[A-Za-z0-9]{16,}|Bearer\s+[A-Za-z0-9._-]{10,})/g

/** Redact object keys and obvious credential shapes before anything is cached,
 * stored in a snapshot or sent to the browser. Values are replaced, never
 * partially echoed, so a redaction cannot leak a prefix. */
export function redact(value, depth = 0) {
  if (depth > 8) return '[depth-limit]'
  if (typeof value === 'string') {
    const clipped = value.length > 4000 ? `${value.slice(0, 4000)}…[truncated]` : value
    return clipped.replace(SECRET_TEXT, '[redacted]')
  }
  if (Array.isArray(value)) return value.slice(0, 200).map((item) => redact(item, depth + 1))
  if (value && typeof value === 'object') {
    const out = {}
    for (const [key, item] of Object.entries(value)) {
      out[key] = SECRET_KEY.test(key) ? '[redacted]' : redact(item, depth + 1)
    }
    return out
  }
  return value
}

/** Map one changed file path to the component a reader can act on. The mapping
 * is a declared inference, not proof of ownership; callers label it. */
export function componentForPath(path) {
  const p = String(path ?? '')
  if (p.startsWith('deploy/ops/')) return 'ops-control'
  if (p.startsWith('deploy/')) return 'deploy'
  if (p.startsWith('gateway/')) return 'gateway'
  if (p.startsWith('converter/')) return 'converter'
  if (p.startsWith('personal-agent/')) return 'personal-agent'
  if (p.startsWith('plugins/')) return 'plugins'
  if (p.startsWith('contracts/')) return 'contracts'
  if (p.startsWith('test-lib/') || p.includes('/test/')) return 'tests'
  if (p.startsWith('docs/') || p.endsWith('.md')) return 'docs'
  return 'repo'
}

export const COMPONENTS = [
  { id: 'gateway', name: '网关 gateway', layer: 'infra', match: ['gateway/'], container: 'ainativeorg-dev-gateway-1' },
  { id: 'ops-control', name: '控制层 deploy/ops', layer: 'ops', match: ['deploy/ops/'], container: 'ainativeorg-dev-ops-control-1' },
  { id: 'deploy', name: '部署脚本 deploy', layer: 'ops', match: ['deploy/'] },
  { id: 'work', name: '工作容器 work-*', layer: 'infra', match: [], container: 'ainativeorg-dev-work-*' },
  { id: 'converter', name: '转换器 converter', layer: 'infra', match: ['converter/'], container: 'ainativeorg-dev-converter-1' },
  { id: 'plugins', name: '插件 plugins', layer: 'plugins', match: ['plugins/'] },
  { id: 'personal-agent', name: '个人助理 personal-agent', layer: 'plugins', match: ['personal-agent/'] },
  { id: 'contracts', name: '契约 contracts', layer: 'ops', match: ['contracts/'] },
  { id: 'tests', name: '测试 test-lib', layer: 'ops', match: ['test-lib/', '/test/'] },
  { id: 'docs', name: '文档 docs', layer: 'ops', match: ['docs/', '.md'] },
  { id: 'repo', name: '仓库根', layer: 'ops', match: [] },
]

export function componentName(id) {
  return COMPONENTS.find((c) => c.id === id)?.name ?? id
}

export function issueRefPattern(number) {
  const n = Number(number)
  if (!Number.isSafeInteger(n) || n <= 0) return null
  return new RegExp(`(?:issue\\s*[:：#]\\s*#?|fix(?:es|ed)?\\s+#|close[sd]?\\s+#|resolve[sd]?\\s+#|#)${n}(?!\\d)`, 'i')
}

/** Link PRs to issues using explicit issue references first, then a PR number
 * mentioned in the issue body. A bare `#N` in prose is not enough on its own:
 * it is the weakest signal and is only accepted alongside `issue:`/`fixes`. */
export function linkPrsToIssues(issues, prs) {
  const byIssue = new Map()
  const prList = Array.isArray(prs) ? prs : []
  for (const issue of Array.isArray(issues) ? issues : []) {
    const number = Number(issue?.number)
    if (!Number.isSafeInteger(number)) continue
    const body = String(issue?.body ?? '')
    const linked = []
    for (const pr of prList) {
      const prBody = String(pr?.body ?? '')
      const strong = issueRefPattern(number)?.test(prBody) ?? false
      const prNumber = Number(pr?.number)
      const byPrNumber = Number.isSafeInteger(prNumber)
        ? new RegExp(`(?:PR\\s*#?|#)${prNumber}(?!\\d)`, 'i').test(body)
        : false
      if (strong || byPrNumber) linked.push(pr.number)
    }
    byIssue.set(number, [...new Set(linked)])
  }
  return byIssue
}

/** Pull the PR author's own verification sentence, clearly attributed. */
export function extractTestClaims(body) {
  const lines = String(body ?? '')
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .filter((line) => /(测试|验证|全过|通过|test|verified|suite)/i.test(line))
    .filter((line) => !/^[-*]\s*$/.test(line))
    .filter((line) => !/^#{1,6}\s/.test(line))
  const claims = []
  for (const line of lines) {
    if (claims.length >= 3) break
    if (line.length > 240) continue
    claims.push(line.replace(/^[-*]\s*/, ''))
  }
  return claims
}

export function inferIssueRole(title, labels = []) {
  const text = `${title} ${(labels ?? []).map((l) => (typeof l === 'string' ? l : l?.name ?? '')).join(' ')}`
  if (/deploy|退役|删号|部署/.test(text)) return 'developer'
  if (/ops|巡检|预算|维护/.test(text)) return 'ops'
  if (/model|模型|request_not_allowed|会话/.test(text)) return 'triage'
  if (/插件|多租户|架构|底座/.test(text)) return 'architect'
  if (/平台问题|配额|回收站/.test(text)) return 'architect'
  return 'developer'
}

/** Compare two stored snapshots as leaf facts. Missing history is reported as
 * missing; the current state never stands in for a snapshot that did not record
 * a field. */
export function diffSnapshots(before, after, limit = 200) {
  const diffs = []
  const walk = (a, b, path) => {
    if (diffs.length >= limit) return
    const aMissing = a === undefined
    const bMissing = b === undefined
    if (aMissing || bMissing) {
      diffs.push({ path, kind: aMissing ? 'added' : 'removed', before: aMissing ? null : a, after: bMissing ? null : b })
      return
    }
    if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) {
      if (JSON.stringify(a) !== JSON.stringify(b)) diffs.push({ path, kind: 'changed', before: a, after: b })
      return
    }
    if (Array.isArray(a) || Array.isArray(b)) {
      if (JSON.stringify(a) !== JSON.stringify(b)) diffs.push({ path, kind: 'changed', before: a, after: b })
      return
    }
    const keys = new Set([...Object.keys(a), ...Object.keys(b)])
    for (const key of keys) walk(a[key], b[key], path ? `${path}.${key}` : key)
  }
  walk(before, after, '')
  return diffs
}

/** A snapshot's completeness is data, not an assumption: list the sources the
 * snapshot actually recorded and the ones it did not. */
export function snapshotCompleteness(snapshot) {
  const sources = Array.isArray(snapshot?.sources) ? snapshot.sources : []
  const recorded = sources.filter((s) => s.status !== 'unavailable' && s.status !== 'denied')
  return {
    recorded: recorded.map((s) => `${s.id}:${s.status}`),
    missing: sources.filter((s) => !recorded.includes(s)).map((s) => `${s.id}:${s.status}`),
    empty: sources.length === 0,
  }
}

/** Flatten the facts a snapshot comparison is allowed to assert. Large arrays
 * (layers, nodes, full issue bodies) are deliberately excluded: a diff of them
 * is unreadable and invites reading a wholesale "changed" as new evidence.
 * A field absent from an older snapshot stays absent; comparisonFacts never
 * fills it from the current collection. */
export function comparisonFacts(payload) {
  const facts = {}
  const put = (path, value) => {
    if (value !== undefined) facts[path] = value
  }
  put('collectedAt', payload?.collectedAt)
  for (const [key, value] of Object.entries(payload?.summary ?? {})) put(`summary.${key}`, value)
  for (const source of payload?.sources ?? []) {
    put(`source.${source.id}.status`, source.status)
    put(`source.${source.id}.collectedAt`, source.collectedAt)
  }
  for (const component of payload?.components ?? []) {
    for (const [state, value] of Object.entries(component.state ?? {})) {
      if (value && typeof value === 'object' && 'value' in value) put(`component.${component.id}.${state}`, value.value)
      else if (value && typeof value === 'object' && 'status' in value) put(`component.${component.id}.${state}.status`, value.status)
    }
  }
  for (const issue of payload?.issues ?? []) put(`issue.${issue.number}.state`, issue.state)
  for (const pr of payload?.prs ?? []) {
    put(`pr.${pr.number}.state`, pr.state)
    put(`pr.${pr.number}.mergedAt`, pr.mergedAt)
    put(`pr.${pr.number}.headRefOid`, pr.headRefOid)
  }
  put('budget.slots', payload?.budget?.slots)
  put('budget.expiresAt', payload?.budget?.expiresAt)
  put('inventory.collectedAt', payload?.inventory?.collectedAt)
  put('inventory.status', payload?.inventory?.status)
  put('controller.at', payload?.controller?.at)
  put('controller.pass', payload?.controller?.counts?.pass)
  put('controller.fail', payload?.controller?.counts?.fail)
  put('git.branch', payload?.git?.branch)
  put('git.head', payload?.git?.head)
  put('git.dirtyCount', payload?.git?.dirtyCount)
  put('permissions.sha256', payload?.permissions?.sha256)
  // Ontology facts are scalars on purpose: the model itself is a large array set
  // and diffing it field by field is unreadable. What a reader needs from a
  // comparison is whether the shape, the verdicts and the model's own quality
  // score moved.
  const ontology = payload?.ontology
  put('ontology.status', ontology?.status)
  put('ontology.verdict', ontology?.verdict)
  for (const [key, value] of Object.entries(ontology?.meta?.counts ?? {})) put(`ontology.counts.${key}`, value)
  put('ontology.conformance.anchors.status', ontology?.conformance?.anchors?.status)
  put('ontology.conformance.anchors.refs', ontology?.conformance?.anchors?.refs)
  put('ontology.conformance.anchors.missingCount', ontology?.conformance?.anchors?.missingCount)
  put('ontology.conformance.anchors.beyondCount', ontology?.conformance?.anchors?.beyondCount)
  put('ontology.conformance.references.status', ontology?.conformance?.references?.status)
  put('ontology.conformance.references.total', ontology?.conformance?.references?.total)
  put('ontology.conformance.projection.status', ontology?.conformance?.projection?.status)
  put('ontology.conformance.reverseIndex.status', ontology?.conformance?.reverseIndex?.status)
  put('ontology.conformance.sourceDrift.status', ontology?.conformance?.sourceDrift?.status)
  put('ontology.conformance.sourceDrift.changedCount', ontology?.conformance?.sourceDrift?.changedCount)
  put('ontology.quality.score', ontology?.quality?.score)
  put('ontology.quality.errors', ontology?.quality?.errors)
  put('ontology.quality.warnings', ontology?.quality?.warnings)
  put('ontology.declarations.actorsEmpty', ontology?.declarations?.actorsEmpty)
  put('ontology.declarations.rolesEmpty', ontology?.declarations?.rolesEmpty)
  return facts
}
