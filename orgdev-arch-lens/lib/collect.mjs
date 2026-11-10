/**
 * Read-only collection for the orgdev architecture lens.
 *
 * Every source is queried from the fixed, already-authorized interfaces the
 * winston003 account already has:
 *   - `node /opt/orgdev-ops-client/inventory.mjs read` (fixed snapshot; cannot
 *     trigger a fresh collection from inside DEV),
 *   - `node /opt/orgdev-ops-client/cli.mjs inspect` (fixed socket, GET /status),
 *   - `/run/orgdev-budget/grant.json` (read-only lease),
 *   - the local read-only Git checkout and `gh` CLI for the source repository,
 *   - the profile's installed plugin manifests and the account skill files.
 *
 * Nothing here writes to a service, a container, a repository, a credential or
 * another account. Commands are fixed argv arrays (never a shell string), and
 * every failure becomes a visible source status instead of a fabricated value.
 */
import { execFile } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, readFileSync, statSync } from 'node:fs'
import { homedir } from 'node:os'
import { readFile, readdir, stat } from 'node:fs/promises'
import http from 'node:http'
import { join } from 'node:path'
import {
  classifyFreshness,
  componentForPath,
  COMPONENTS,
  extractTestClaims,
  inferIssueRole,
  issueRefPattern,
  linkPrsToIssues,
  redact,
  ROLE_IDS,
  ROLE_LABELS,
  SCHEMA_VERSION,
} from './model.mjs'
import {
  buildAnchorIndex,
  buildOntologyDetail,
  buildOntologySection,
  capabilitiesForPaths,
  ONTOLOGY_FILES,
  ONTOLOGY_VIEWS,
  resolveOntologyModels,
  resolveOntologyPath,
} from './ontology.mjs'
import { PLUGIN_NAME, PLUGIN_VERSION } from './plugin-meta.mjs'

export const OPS_CLIENT = '/opt/orgdev-ops-client'
// The checkout path is deployment-specific: prefer an explicit override, then
// the container path, then the same checkout under $HOME (native/macOS hosts).
// A wrong path is not fatal: the git source degrades to 'unavailable' and the
// component 'source' row reads unknown.
export function defaultRepoPath() {
  // An explicit override wins even when the directory is currently absent:
  // predictable config beats a silent fallback. Only the *default* probes the
  // filesystem for the checkout location.
  if (process.env.DSH_ARCH_LENS_REPO_PATH) return process.env.DSH_ARCH_LENS_REPO_PATH
  for (const candidate of ['/workspace/ainativeorg-dev', join(homedir(), 'workspace', 'ainativeorg-dev')]) {
    try { if (statSync(candidate).isDirectory()) return candidate } catch {}
  }
  return '/workspace/ainativeorg-dev'
}

export const DEFAULT_CONFIG = {
  repoPath: defaultRepoPath(),
  repoSlug: 'ln9527/ainativeorg-dev',
  cacheTtlMs: 60_000,
  snapshotIntervalMs: 600_000,
  snapshotRetention: 30,
  // GitHub PR file/commit details are the slowest source; load them on
  // intent (triage view / PR drawer) instead of on every cold snapshot.
  deferPrDetails: true,
  // The baseline ontology lives next to the checkout. Resolved through
  // `resolveOntologyPath` so an override wins and the default probes.
  ontologyPath: undefined,
}

export const DEFAULT_WORK_ACCOUNTS = ['winston003', 'demo-director', 'demo-a', 'demo-b']

// Every environment-specific path or allowlist lives here, so the same plugin
// can run against another native DSH deployment: set the matching plugin
// config keys (or the standard DSH_* environment variables) instead of editing
// code. Missing integrations degrade to explicit 未接入 source rows.
export function resolveEnvironment(config = {}) {
  const dshHome = config.dshHome || process.env.DSH_HOME || '/data/dsh'
  const profileName = config.profileName || process.env.DSH_PROFILE || 'webnative'
  const builtinSkillsDir = join(process.env.DSH_ROOT || '/opt/dsh', 'node_modules/@deepseek-ai/dsh-agent-preset/skills')
  const repoPath = config.repoPath || defaultRepoPath()
  return {
    dshHome,
    profileName,
    profileDir: config.profileDir || process.env.DSH_PROFILE_DIR || join(dshHome, 'profiles', profileName),
    repoPath,
    // An explicit `ontologyPath` wins; otherwise probe `<repoPath>/ontology` and
    // the same checkout under $HOME. `null` means "not wired", which the lens
    // reports as unconfigured instead of pretending the model is empty.
    ontologyPath: resolveOntologyPath({
      config: { ontologyPath: config.ontologyPath, repoPath },
      env: process.env,
      home: homedir(),
      exists: (candidate) => { try { return statSync(candidate).isDirectory() } catch { return false } },
    }),
    opsClientDir: config.opsClientDir || OPS_CLIENT,
    budgetGrantPath: config.budgetGrantPath || '/run/orgdev-budget/grant.json',
    healthUrl: config.healthUrl || process.env.DSH_WEB_URL || 'http://127.0.0.1:7001',
    // '*' or [] means "every container this account can see"; undefined keeps the orgdev allowlist.
    workAccounts: Array.isArray(config.workAccounts) && config.workAccounts.length > 0
      ? config.workAccounts
      : config.workAccounts === undefined ? DEFAULT_WORK_ACCOUNTS : [],
    skillDirs: Array.isArray(config.skillDirs) && config.skillDirs.length > 0
      ? config.skillDirs
      : [join(dshHome, 'skills'), builtinSkillsDir],
  }
}

function localTime(iso) {
  const ms = Date.parse(iso)
  if (!Number.isFinite(ms)) return String(iso ?? '未知')
  return new Intl.DateTimeFormat('zh-CN', {
    timeZone: 'Asia/Shanghai',
    year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hour12: false,
  }).format(new Date(ms)).replaceAll('/', '-')
}

const TTL = {
  inventory: 10 * 60_000,
  controller: 10 * 60_000,
  budget: 5 * 60_000,
  git: 60_000,
  github: 5 * 60_000,
  plugins: 60 * 60_000,
  permissions: 60 * 60_000,
  skills: 60 * 60_000,
  ontology: 5 * 60_000,
}

/**
 * Map an inventory freshness value onto what it actually proves about container
 * state.
 *
 * The previous mapping was `expired ? 'stale' : 'fresh'`, which turned a
 * *missing* inventory (`unavailable`, `denied`, or no inventory at all) into a
 * `fresh` claim. A container row whose only source is an unreadable snapshot
 * proves nothing, so it must read `unknown`.
 */
export function inventoryStatus(status) {
  if (status === 'fresh') return 'fresh'
  if (status === 'stale' || status === 'expired') return 'stale'
  if (status === 'unavailable' || status === 'denied') return 'unavailable'
  if (status === 'partial') return 'partial'
  return 'unknown'
}

function run(command, args, { timeoutMs = 20_000 } = {}) {
  const started = Date.now()
  return new Promise((resolve) => {
    execFile(
      command,
      args,
      { timeout: timeoutMs, maxBuffer: 8 * 1024 * 1024, windowsHide: true, env: process.env },
      (error, stdout, stderr) => {
        const code = error?.code ?? 0
        resolve({
          ok: !error,
          code,
          signal: error?.signal,
          timedOut: Boolean(error?.killed || error?.signal),
          durationMs: Date.now() - started,
          stdout: String(stdout ?? ''),
          stderr: String(stderr ?? '').slice(0, 2000),
        })
      },
    )
  })
}

function parseJson(text) {
  try {
    return JSON.parse(text)
  } catch {
    return null
  }
}

function probe(url, timeoutMs = 2_500) {
  return new Promise((resolve) => {
    const req = http.get(url, { timeout: timeoutMs }, (res) => {
      res.resume()
      resolve({ ok: true, status: res.statusCode })
    })
    req.on('timeout', () => {
      req.destroy(new Error('timeout'))
    })
    req.on('error', (error) => resolve({ ok: false, status: 0, error: error.message }))
  })
}

/**
 * The envelope carries the anchor map as `[{ path, caps }]`, which is all a
 * reader needs and a fraction of the 177-node detail. The pure attribution
 * helpers want the richer `byPath` shape, so adapt it in one place.
 *
 * Rows, not an object keyed by path: `console-cookie.js` is a source file name,
 * and a key-based redactor would replace its value with `[redacted]`.
 */
function anchorIndexFromEnvelope(anchorIndex) {
  const byPath = {}
  for (const row of Array.isArray(anchorIndex) ? anchorIndex : []) {
    if (!row || typeof row.path !== 'string') continue
    byPath[row.path] = { path: row.path, caps: Array.isArray(row.caps) ? row.caps : [], nodes: [] }
  }
  return { byPath }
}

function source(id, label, init) {
  return {
    id,
    label,
    status: init.status,
    freshness: init.freshness ?? init.status,
    collectedAt: init.collectedAt ?? new Date().toISOString(),
    ageMs: init.ageMs ?? null,
    ttlMs: init.ttlMs ?? null,
    scope: init.scope ?? '',
    origin: init.origin ?? '',
    note: init.note ?? '',
    error: init.error ?? null,
    summary: init.summary ?? '',
    data: init.data ?? null,
  }
}

function orgdevServiceFromContainer(name) {
  const match = /^ainativeorg-dev-(.+)-1$/.exec(String(name ?? ''))
  return match ? match[1] : null
}

async function collectInventory(config = {}) {
  const started = Date.now()
  const env = resolveEnvironment(config)
  const result = await run(process.execPath, [join(env.opsClientDir, 'inventory.mjs'), 'read'], { timeoutMs: 25_000 })
  const parsed = parseJson(result.stdout)
  const collectedAt = new Date().toISOString()
  if (!parsed?.snapshot) {
    return source('inventory', '固定巡检快照', {
      status: 'unavailable',
      collectedAt,
      ttlMs: TTL.inventory,
      origin: 'node /opt/orgdev-ops-client/inventory.mjs read',
      scope: 'collector_namespace_visible_containers',
      error: result.stderr || `exit ${result.code}`,
      summary: '无法读取固定巡检快照',
    })
  }

  const assessment = parsed.assessment ?? {}
  const snapshot = parsed.snapshot
  const ageMs = snapshot.collectedAt ? Date.now() - Date.parse(snapshot.collectedAt) : NaN
  const freshness = assessment.status === 'stale' ? 'expired' : classifyFreshness(ageMs, TTL.inventory)
  const allContainers = Array.isArray(snapshot.containers?.items) ? snapshot.containers.items : []
  const containers = allContainers.map((item) => {
    const service = orgdevServiceFromContainer(item.name)
    return {
      id: item.id,
      name: item.name,
      service,
      registered: item.registered,
      state: item.state,
      imageId: item.imageId,
      createdAt: item.createdAt,
      memoryLimitBytes: item.memoryLimitBytes,
      pidsLimit: item.pidsLimit,
      inScope: Boolean(service),
    }
  })
  const orgdevVisible = containers.filter((item) => item.inScope)
  const inPolicy = orgdevVisible.filter((item) => {
    if (item.service === 'gateway' || item.service === 'ops-control' || item.service === 'converter') return true
    const account = item.service.startsWith('work-') ? item.service.slice('work-'.length) : null
    const allowed = new Set(env.workAccounts)
    return account ? allowed.size === 0 || allowed.has(account) : false
  })
  const outOfPolicy = orgdevVisible.filter((item) => !inPolicy.includes(item))
  const other = containers.filter((item) => !item.inScope)

  return source('inventory', '固定巡检快照', {
    status: freshness === 'fresh' ? 'fresh' : 'expired',
    freshness,
    collectedAt: snapshot.collectedAt,
    ageMs,
    ttlMs: TTL.inventory,
    scope: snapshot.scope ?? 'collector_namespace_visible_containers',
    origin: 'node /opt/orgdev-ops-client/inventory.mjs read',
    note: assessment.reason ? `assessment: ${assessment.reason}` : '',
    summary: `${inPolicy.length} 个授权范围内容器；${outOfPolicy.length} 个其他账号/范围外容器不展示；${other.length} 个其他项目容器不纳入`,
    data: {
      assessment,
      schemaVersion: snapshot.schemaVersion,
      sourceSha256: snapshot.sourceSha256,
      controller: snapshot.controller,
      registration: snapshot.registration,
      containers: inPolicy,
      hiddenContainerCount: outOfPolicy.length + other.length,
      outOfPolicyContainerCount: outOfPolicy.length,
      cgroup: snapshot.cgroup,
      exitCode: parsed.assessment?.exitCode ?? result.code,
      collectedAt: snapshot.collectedAt,
    },
  })
}

async function collectController(config = {}) {
  const env = resolveEnvironment(config)
  const result = await run(process.execPath, [join(env.opsClientDir, 'cli.mjs'), 'inspect'], { timeoutMs: 25_000 })
  const parsed = parseJson(result.stdout)
  const collectedAt = new Date().toISOString()
  if (!parsed?.checks) {
    return source('controller', '控制层检查', {
      status: 'unavailable',
      collectedAt,
      ttlMs: TTL.controller,
      origin: 'node /opt/orgdev-ops-client/cli.mjs inspect',
      scope: '固定 socket GET /status（只读）',
      error: result.stderr || `exit ${result.code}`,
      summary: '控制层不可达或返回不可解析',
    })
  }
  const at = parsed.at ?? null
  const ageMs = at ? Date.now() - Date.parse(at) : NaN
  const freshness = classifyFreshness(ageMs, TTL.controller)
  const checks = Array.isArray(parsed.checks) ? parsed.checks : []
  const counts = { pass: 0, fail: 0, unavailable: 0, 'known-gap': 0, other: 0 }
  const byService = {}
  for (const check of checks) {
    const key = counts[check.status] === undefined ? 'other' : check.status
    counts[key] += 1
    const service = check.service ?? 'unknown'
    byService[service] ??= { pass: 0, fail: 0, unavailable: 0, 'known-gap': 0, other: 0, failures: [] }
    byService[service][key] += 1
    if (key !== 'pass' && byService[service].failures.length < 6) byService[service].failures.push(`${check.code}:${check.status}`)
  }
  const attention = counts.fail + counts.unavailable + counts.other
  return source('controller', '控制层检查', {
    status: freshness === 'fresh' ? (attention > 0 ? 'partial' : 'fresh') : 'stale',
    freshness,
    collectedAt: at ?? collectedAt,
    ageMs,
    ttlMs: TTL.controller,
    origin: 'node /opt/orgdev-ops-client/cli.mjs inspect',
    scope: '固定 socket GET /status；只读，不含变更能力',
    note: `退出码 ${result.code}（未知/已知缺口也保留）`,
    summary: `${checks.length} 项检查：通过 ${counts.pass}，失败 ${counts.fail}，不可用 ${counts.unavailable}，已知缺口 ${counts['known-gap']}`,
    data: { at, counts, byService, checks: checks.slice(0, 400), exitCode: result.code },
  })
}

async function collectBudget(config = {}) {
  const path = resolveEnvironment(config).budgetGrantPath
  const collectedAt = new Date().toISOString()
  try {
    const [text, info] = await Promise.all([readFile(path, 'utf8'), stat(path)])
    const parsed = parseJson(text)
    if (!parsed || !Number.isFinite(parsed.expires)) throw new Error('grant.json 缺少 expires')
    const expiresAt = new Date(parsed.expires).toISOString()
    const remainingMs = parsed.expires - Date.now()
    return source('budget', '预算租约', {
      status: remainingMs > 0 ? 'fresh' : 'expired',
      freshness: remainingMs > 0 ? 'fresh' : 'expired',
      collectedAt,
      ageMs: 0,
      ttlMs: Math.max(0, remainingMs),
      origin: `read-only ${path}`,
      scope: '只读预算租约；不代表累计花费',
      note: `文件 mtime ${info.mtime.toISOString()}`,
      summary: `${parsed.slots} 个并行槽；${remainingMs > 0 ? '剩余' : '已过期'} ${Math.max(0, Math.round(remainingMs / 1000))} 秒`,
      data: { slots: parsed.slots, expires: parsed.expires, expiresAt, remainingMs, mtime: info.mtime.toISOString() },
    })
  } catch (error) {
    return source('budget', '预算租约', {
      status: 'unavailable',
      collectedAt,
      origin: `read-only ${path}`,
      scope: '只读预算租约',
      error: error.message,
      summary: '预算接口不可读',
    })
  }
}

async function collectGit(repoPath) {
  const started = Date.now()
  const collectedAt = new Date().toISOString()
  const git = (...args) => run('git', ['-C', repoPath, ...args], { timeoutMs: 10_000 })
  const [head, branch, status, log] = await Promise.all([
    git('rev-parse', 'HEAD'),
    git('rev-parse', '--abbrev-ref', 'HEAD'),
    git('status', '--porcelain'),
    git('log', '-6', '--format=%H%x09%cI%x09%s'),
  ])
  if (!head.ok) {
    return source('git', '运维仓库源码', {
      status: 'unavailable',
      collectedAt,
      ttlMs: TTL.git,
      origin: `git -C ${repoPath}`,
      scope: repoPath,
      error: head.stderr || `exit ${head.code}`,
      summary: '无法读取本地 Git 仓库',
    })
  }
  const dirtyLines = status.ok ? status.stdout.split('\n').filter(Boolean) : []
  const commits = log.ok
    ? log.stdout
        .split('\n')
        .filter(Boolean)
        .map((line) => {
          const [oid, committedAt, subject] = line.split('\t')
          return { oid, committedAt, subject }
        })
    : []
  return source('git', '运维仓库源码', {
    status: 'fresh',
    collectedAt,
    ageMs: 0,
    ttlMs: TTL.git,
    origin: `git -C ${repoPath}`,
    scope: `${repoPath}（只读，不 fetch、不写）`,
    summary: `${branch.stdout.trim() || 'detached'} @ ${head.stdout.trim().slice(0, 10)}；未提交 ${dirtyLines.length} 项`,
    data: {
      path: repoPath,
      branch: branch.stdout.trim(),
      head: head.stdout.trim(),
      headShort: head.stdout.trim().slice(0, 10),
      dirtyCount: dirtyLines.length,
      dirtyFiles: dirtyLines.slice(0, 20),
      commits,
      durationMs: Date.now() - started,
    },
  })
}

async function ghJson(args, timeoutMs = 20_000) {
  const result = await run('gh', args, { timeoutMs })
  const parsed = parseJson(result.stdout)
  return { result, parsed }
}

async function ghJsonRetry(args, timeoutMs = 20_000, attempts = 2) {
  let last = null
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    last = await ghJson(args, timeoutMs)
    if (last.parsed) return last
    if (attempt < attempts) await new Promise((resolve) => setTimeout(resolve, 400 * attempt))
  }
  return last
}

async function mapLimit(items, limit, fn) {
  const output = new Array(items.length)
  let cursor = 0
  const workers = Array.from({ length: Math.min(limit, Math.max(1, items.length)) }, async () => {
    while (cursor < items.length) {
      const index = cursor
      cursor += 1
      output[index] = await fn(items[index], index)
    }
  })
  await Promise.all(workers)
  return output
}

// Component attribution shared by the eager path and the on-demand PR detail
// route, so both rank changed paths identically.
function rankComponentDetails(counts) {
  const ranked = [...counts.entries()].map(([id, count]) => ({ id, count })).sort((a, b) => b.count - a.count)
  const specific = ranked.filter((row) => !['repo', 'docs', 'tests'].includes(row.id))
  return specific.length > 0 ? specific.slice(0, 4) : ranked.slice(0, 3)
}

async function collectGitHub(repoSlug, { deferPrDetails = false } = {}) {
  const collectedAt = new Date().toISOString()
  const started = Date.now()
  const [issuesRes, prsRes, userRes] = await Promise.all([
    ghJson(['issue', 'list', '-R', repoSlug, '--state', 'all', '--limit', '40', '--json', 'number,title,state,createdAt,updatedAt,url,author,labels,body']),
    ghJson(['pr', 'list', '-R', repoSlug, '--state', 'all', '--limit', '40', '--json', 'number,title,state,isDraft,createdAt,updatedAt,url,headRefName,baseRefName,headRefOid,mergeCommit,mergedAt,body,author']),
    ghJson(['api', 'user', '--jq', '.login'], 10_000),
  ])
  if (!issuesRes.parsed && !prsRes.parsed) {
    return source('github', 'GitHub Issue/PR', {
      status: 'unavailable',
      collectedAt,
      ttlMs: TTL.github,
      origin: `gh -R ${repoSlug}`,
      scope: '只读查询；使用已登录的 gh 身份',
      error: issuesRes.result.stderr || prsRes.result.stderr || 'gh 返回不可解析',
      summary: 'GitHub 不可读',
    })
  }
  const issues = (issuesRes.parsed ?? []).map((issue) => ({
    number: issue.number,
    title: issue.title,
    state: String(issue.state ?? '').toLowerCase(),
    createdAt: issue.createdAt,
    updatedAt: issue.updatedAt,
    url: issue.url,
    author: issue.author?.login ?? null,
    labels: (issue.labels ?? []).map((label) => label.name ?? label),
    body: String(issue.body ?? '').slice(0, 4000),
  }))
  const prs = (prsRes.parsed ?? []).map((pr) => ({
    number: pr.number,
    title: pr.title,
    state: String(pr.state ?? '').toLowerCase(),
    isDraft: Boolean(pr.isDraft),
    createdAt: pr.createdAt,
    updatedAt: pr.updatedAt,
    url: pr.url,
    headRefName: pr.headRefName,
    baseRefName: pr.baseRefName,
    headRefOid: pr.headRefOid,
    mergeCommit: pr.mergeCommit?.oid ?? null,
    mergedAt: pr.mergedAt,
    body: String(pr.body ?? '').slice(0, 4000),
    author: pr.author?.login ?? null,
    files: [],
    components: [],
    testClaims: extractTestClaims(pr.body),
    detailStatus: 'not-fetched',
    detailError: null,
  }))

  const links = linkPrsToIssues(issues, prs)
  const openIssues = issues.filter((issue) => issue.state === 'open')
  const openPrs = prs.filter((pr) => pr.state === 'open')
  const focusCandidate = openIssues.find((issue) => issue.number === 15)
    ?? openIssues.slice().sort((a, b) => (links.get(b.number)?.length ?? 0) - (links.get(a.number)?.length ?? 0))[0]
  const targets = new Set()
  for (const number of links.get(focusCandidate?.number) ?? []) targets.add(number)
  for (const pr of openPrs) targets.add(pr.number)
  for (const issue of openIssues) for (const number of links.get(issue.number) ?? []) targets.add(number)
  const detailTargets = deferPrDetails ? [] : [...targets].slice(0, 10)
  const details = deferPrDetails ? [] : await mapLimit(detailTargets, 4, async (number) => {
    const { parsed, result } = await ghJsonRetry(['pr', 'view', String(number), '-R', repoSlug, '--json', 'files,commits,headRefOid,mergeCommit,mergedAt,state,title,url,body'], 20_000, 2)
    return { number, parsed, stderr: result?.stderr ?? '', exitCode: result?.code ?? null }
  })
  const detailByNumber = new Map(details.map((row) => [row.number, row]))
  for (const pr of prs) {
    const row = detailByNumber.get(pr.number)
    if (!row) continue
    const detail = row.parsed
    if (!detail) {
      pr.detailStatus = 'unavailable'
      pr.detailError = row.stderr || `gh exit ${row.exitCode}`
      continue
    }
    pr.detailStatus = 'ok'
    pr.files = (detail.files ?? []).map((file) => file.path).filter(Boolean)
    const counts = new Map()
    for (const path of pr.files) {
      const id = componentForPath(path)
      counts.set(id, (counts.get(id) ?? 0) + 1)
    }
    pr.fileComponents = [...counts.entries()].map(([id, count]) => ({ id, count })).sort((a, b) => b.count - a.count)
    pr.components = pr.fileComponents.map((row) => row.id)
    pr.headRefOid = detail.headRefOid ?? pr.headRefOid
    pr.mergeCommit = detail.mergeCommit?.oid ?? pr.mergeCommit
    pr.state = String(detail.state ?? pr.state).toLowerCase()
    pr.testClaims = extractTestClaims(detail.body ?? pr.body)
  }

  const enrichedIssues = issues.map((issue) => {
    const linkedNumbers = links.get(issue.number) ?? []
    const linked = prs.filter((pr) => linkedNumbers.includes(pr.number))
    const counts = new Map()
    for (const pr of linked) {
      for (const row of pr.fileComponents ?? []) counts.set(row.id, (counts.get(row.id) ?? 0) + row.count)
    }
    // `repo`, docs and tests are real changed paths but rarely the component a
    // reader must act on. Keep them only when nothing more specific exists.
    const componentDetails = rankComponentDetails(counts)
    return {
      ...issue,
      role: inferIssueRole(issue.title, issue.labels),
      linkedPrs: linked.map((pr) => pr.number),
      components: componentDetails.map((row) => row.id),
      componentDetails,
    }
  })

  const freshness = classifyFreshness(0, TTL.github)
  return source('github', 'GitHub Issue/PR', {
    status: 'fresh',
    collectedAt,
    ageMs: 0,
    ttlMs: TTL.github,
    origin: `gh -R ${repoSlug}`,
    scope: '只读 issue/pr 查询；不评论、不合并、不改标签',
    note: `身份 ${String(typeof userRes.parsed === 'string' ? userRes.parsed : userRes.result?.stdout ?? 'unknown').trim() || 'unknown'}`,
    summary: `${issues.length} 个 Issue（${openIssues.length} 开放），${prs.length} 个 PR（${openPrs.length} 开放）；${deferPrDetails ? '文件清单按需读取（未加载）' : `${detailTargets.length} 个 PR 读了文件清单`}`,
    data: {
      repoSlug,
      account: String(typeof userRes.parsed === 'string' ? userRes.parsed : userRes.result?.stdout ?? 'unknown').trim() || 'unknown',
      issues: enrichedIssues,
      prs,
      freshness,
      durationMs: Date.now() - started,
    },
  })
}

async function collectPlugins(ctx, config = {}) {
  const collectedAt = new Date().toISOString()
  const profileDir = resolveEnvironment(config).profileDir
  try {
    const manifest = JSON.parse(await readFile(join(profileDir, 'package.json'), 'utf8'))
    const deps = Object.keys(manifest.dependencies ?? {})
    const bundles = manifest.dsh?.profile?.bundles ?? []
    const rows = []
    for (const name of deps) {
      const dir = join(profileDir, 'node_modules', name)
      let version = null
      let hasClient = false
      let title = null
      try {
        const pkg = JSON.parse(await readFile(join(dir, 'package.json'), 'utf8'))
        version = pkg.version ?? null
        hasClient = Boolean(pkg.dsh?.client)
        title = pkg.dsh?.title ?? pkg.description?.slice(0, 80) ?? null
      } catch {
        // A dependency link can be absent; report the row instead of dropping it.
      }
      rows.push({ name, version, hasClient, selected: bundles.includes(name), title })
    }
    let liveClientIds = []
    try {
      const graph = ctx?.get?.('clientModules')?.graph?.()
      const ids = graph?.plugins ?? graph?.modules ?? graph?.rows ?? null
      if (Array.isArray(ids)) liveClientIds = ids.map((row) => (typeof row === 'string' ? row : row?.id)).filter(Boolean)
    } catch {
      liveClientIds = []
    }
    return source('plugins', 'DSH 插件', {
      status: 'fresh',
      collectedAt,
      ageMs: 0,
      ttlMs: TTL.plugins,
      origin: `${join(profileDir, 'package.json')}`,
      scope: `profile ${resolveEnvironment(config).profileName}；只读清单`,
      summary: `${deps.length} 个已安装依赖，${bundles.length} 个已选 bundle，${liveClientIds.length} 个实时 client 模块`,
      data: { profile: resolveEnvironment(config).profileName, profileDir, bundles, rows, liveClientIds },
    })
  } catch (error) {
    return source('plugins', 'DSH 插件', {
      status: 'unavailable',
      collectedAt,
      origin: profileDir,
      scope: 'profile 清单',
      error: error.message,
      summary: '无法读取 profile 清单',
    })
  }
}

function parseMarkdownSections(text) {
  const lines = String(text ?? '').split(/\r?\n/)
  const sections = []
  let current = { title: '总览', body: [] }
  for (const line of lines) {
    const heading = /^##\s+(.+?)\s*$/.exec(line)
    if (heading) {
      if (current.body.some((item) => item.trim())) sections.push(current)
      current = { title: heading[1], body: [] }
    } else if (/^#\s+/.test(line) && current.title === '总览') {
      // A document H1 is a title, not a permission section.
    } else {
      current.body.push(line)
    }
  }
  if (current.body.some((item) => item.trim())) sections.push(current)
  return sections.map((section) => {
    const table = []
    const paragraphs = []
    for (const line of section.body) {
      if (/^\s*\|/.test(line)) {
        if (!/^\s*\|[\s:|-]+\|\s*$/.test(line)) table.push(line.trim())
      } else if (line.trim()) {
        paragraphs.push(line.trim())
      }
    }
    return {
      title: section.title,
      paragraphs: paragraphs.slice(0, 4).map((line) => line.slice(0, 700)),
      table: table.slice(0, 10),
    }
  })
}

async function collectPermissions(repoPath) {
  const path = join(repoPath, 'deploy/OPS-ACCOUNT.md')
  const collectedAt = new Date().toISOString()
  try {
    const [text, info] = await Promise.all([readFile(path, 'utf8'), stat(path)])
    const sha256 = createHash('sha256').update(text).digest('hex')
    const sections = parseMarkdownSections(text)
    return source('permissions', '权限边界（OPS-ACCOUNT）', {
      status: 'fresh',
      collectedAt,
      ageMs: 0,
      ttlMs: TTL.permissions,
      origin: path,
      scope: '只读文档；授权以用户当前确认为准',
      note: `文档 mtime ${info.mtime.toISOString()}（${Math.round((Date.now() - info.mtimeMs) / 3_600_000)} 小时前）`,
      summary: `${sections.length} 节；文档 mtime ${info.mtime.toISOString().slice(0, 10)}；sha256 ${sha256.slice(0, 12)}`,
      data: { path, mtime: info.mtime.toISOString(), documentAgeMs: Date.now() - info.mtimeMs, sha256, sections },
    })
  } catch (error) {
    return source('permissions', '权限边界（OPS-ACCOUNT）', {
      status: 'unavailable',
      collectedAt,
      origin: path,
      scope: '只读文档',
      error: error.message,
      summary: '权限文档不可读',
    })
  }
}

function parseSkill(text) {
  const match = /^---\r?\n([\s\S]*?)\r?\n---/.exec(text)
  if (!match) return null
  const meta = {}
  for (const line of match[1].split(/\r?\n/)) {
    const row = /^(name|description):\s*(.+)$/.exec(line)
    if (row) meta[row[1]] = row[2].trim().replace(/^['"]|['"]$/g, '')
  }
  return meta.name ? meta : null
}

async function collectSkills(config = {}) {
  const collectedAt = new Date().toISOString()
  const roots = resolveEnvironment(config).skillDirs.map((dir, index) => ({ dir, source: index === 0 ? '账号技能' : '内置技能' }))
  const rows = []
  for (const root of roots) {
    const entries = await readdir(root.dir, { withFileTypes: true }).catch(() => [])
    for (const entry of entries) {
      if (!entry.isDirectory()) continue
      const file = join(root.dir, entry.name, 'SKILL.md')
      try {
        const [text, info] = await Promise.all([readFile(file, 'utf8'), stat(file)])
        const meta = parseSkill(text)
        if (!meta) continue
        rows.push({
          name: meta.name,
          description: meta.description ?? '',
          source: root.source,
          path: file,
          mtime: info.mtime.toISOString(),
        })
      } catch {
        // A skill directory without SKILL.md is not a skill; skip it.
      }
    }
  }
  rows.sort((a, b) => a.name.localeCompare(b.name))
  return source('skills', '技能场景', {
    status: rows.length > 0 ? 'fresh' : 'unavailable',
    collectedAt,
    ageMs: 0,
    ttlMs: TTL.skills,
    origin: roots.map((root) => root.dir).join('；'),
    scope: '只读 SKILL.md frontmatter',
    summary: `${rows.length} 个技能（${rows.filter((row) => row.source === '账号技能').length} 个账号技能）`,
    data: { skills: rows },
  })
}

async function collectAgents(ctx, config = {}) {
  const collectedAt = new Date().toISOString()
  let count = 0
  try {
    const agents = ctx?.agents ?? ctx?.get?.('agents')
    const list = agents?.list?.()
    count = Array.isArray(list) ? list.length : 0
  } catch {
    count = 0
  }
  let model = null
  let modelSource = 'DSH agentDefaultModel 服务'
  try {
    model = ctx?.get?.('agentDefaultModel')?.currentSelection?.() ?? null
  } catch {
    model = null
  }
  if (!model) {
    try {
      const profileDir = resolveEnvironment(config).profileDir
      const patch = await readFile(join(profileDir, 'cordis.patch.yml'), 'utf8')
      const block = /- id:\s*agent-default-model\s*\n([\s\S]*?)(?=\n- id:|\n- insert:|$)/.exec(patch)?.[1] ?? ''
      const provider = /provider:\s*([^\s#]+)/.exec(block)?.[1] ?? null
      const name = /model:\s*([^\s#]+)/.exec(block)?.[1] ?? null
      if (provider && name) {
        model = { provider, model: name }
        modelSource = `${profileDir}/cordis.patch.yml`
      }
    } catch {
      model = null
    }
  }
  return source('agents', 'Agent 运行时', {
    status: count > 0 ? 'fresh' : 'partial',
    collectedAt,
    ageMs: 0,
    ttlMs: 60_000,
    origin: 'DSH 进程内服务（agents / agentDefaultModel）',
    scope: '只读运行时元数据；不读取会话正文',
    note: count === 0 ? '活动 Agent 计数未从当前上下文暴露；不推断为 0' : '',
    summary: count > 0 ? `${count} 个活动 Agent；默认模型 ${model?.provider ?? '未知'}/${model?.model ?? '未知'}` : `活动 Agent 计数未暴露；默认模型 ${model?.provider ?? '未知'}/${model?.model ?? '未知'}`,
    data: { activeAgents: count, defaultModel: model, modelSource },
  })
}

async function collectHealth(config = {}) {
  const collectedAt = new Date().toISOString()
  const url = resolveEnvironment(config).healthUrl
  const [root, api] = await Promise.all([probe(`${url}/`), probe(`${url}/arch-lens/api/health`)])
  const apiAlive = api.ok && (api.status === 200 || api.status === 401)
  return source('health', 'DSH Web 与插件自身', {
    status: root.ok ? (apiAlive ? 'fresh' : 'partial') : 'unavailable',
    collectedAt,
    ageMs: 0,
    ttlMs: 30_000,
    origin: url,
    scope: '本机回环探测；401 表示鉴权门在工作而非死亡',
    summary: `控制台 HTTP ${root.status}；插件 API HTTP ${api.status}${api.status === 401 ? '（需登录，路由存在）' : ''}`,
    data: { url, root, api, apiAlive },
  })
}

/**
 * Read the baseline ontology and check it against the checkout it describes.
 *
 * Only JSON artefacts are read: the six merged views, the node-level evidence
 * sidecar, the generator's quality/verify/validation reports and — purely as a
 * drift-checking subject — the generated viewer graph. No YAML parser and no
 * new dependency, because `yaml/m5-actor-model.yaml` duplicates what M2
 * `requiredPermissions` already declares mechanically.
 *
 * The 60 anchored source files are measured once (existence + line count) so
 * `gateway/src/auth-store.js:301-324` can be called true or false instead of
 * being echoed as if it had been verified.
 */
async function collectOntology(config = {}) {
  const collectedAt = new Date().toISOString()
  const env = resolveEnvironment(config)
  const root = env.ontologyPath
  if (!root) {
    return source('ontology', '业务本体基线', {
      status: 'unconfigured',
      collectedAt,
      ttlMs: TTL.ontology,
      origin: '未配置 ontologyPath',
      scope: '期望位置：<repoPath>/ontology 或 ~/workspace/ainativeorg-dev/ontology',
      note: '没有可读的本体目录；不渲染空模型，也不补样例数据。',
      summary: '本体未接入',
    })
  }
  const baseline = join(root, 'baseline')
  const readJson = async (relative) => {
    const raw = await readFile(join(baseline, relative), 'utf8')
    return JSON.parse(raw)
  }
  const tryRead = async (relative) => { try { return await readJson(relative) } catch { return null } }

  const models = {}
  for (const key of ONTOLOGY_VIEWS) {
    models[key] = await tryRead(ONTOLOGY_FILES[key].replace(/^baseline\//, ''))
  }
  const loadedViews = Object.values(models).filter(Boolean).length
  if (loadedViews === 0) {
    return source('ontology', '业务本体基线', {
      status: 'unavailable',
      collectedAt,
      ttlMs: TTL.ontology,
      origin: baseline,
      scope: root,
      error: '六个视图都读不到',
      summary: '本体目录存在但 merged/*.json 不可读',
    })
  }

  const [evidence, quality, verify, validation, viewer] = await Promise.all([
    tryRead('merged/_evidence.json'),
    tryRead('quality-report.json'),
    tryRead('verify-report.json'),
    tryRead('yaml/validation-report.json'),
    tryRead('yaml/ontology-model.json'),
  ])

  const anchorIndex = buildAnchorIndex(evidence)

  // One pass over the anchored files: existence + line count. A missing
  // checkout leaves `anchorFiles` null, which the pure layer reports as
  // `unknown` rather than a fabricated failure.
  let anchorFiles = null
  let baselineAt = null
  try { baselineAt = (await stat(join(baseline, 'merged', '_evidence.json'))).mtime.toISOString() } catch {}
  if (env.repoPath) {
    anchorFiles = {}
    await Promise.all(anchorIndex.paths.map(async (path) => {
      try {
        const full = join(env.repoPath, path)
        const text = await readFile(full, 'utf8')
        anchorFiles[path] = { exists: true, lines: text.split('\n').length }
      } catch {
        anchorFiles[path] = { exists: false, lines: 0 }
      }
    }))
  }

  // Source drift: which anchored files are dirty, and how far the modelled
  // subtree has moved past the baseline. Read-only git, same commands the git
  // source already runs.
  let sourceDrift = { status: 'unknown', note: '仓库不可读；不推断源码漂移' }
  if (env.repoPath && anchorFiles) {
    const [statusResult, lastCommit] = await Promise.all([
      run('git', ['-C', env.repoPath, 'status', '--porcelain', '--untracked-files=all', '--', 'gateway/src'], { timeoutMs: 10_000 }),
      run('git', ['-C', env.repoPath, 'log', '-1', '--format=%cI', '--', 'gateway/src'], { timeoutMs: 10_000 }),
    ])
    if (statusResult.ok) {
      const dirty = statusResult.stdout
        .split('\n')
        .map((line) => line.slice(3).trim())
        .filter(Boolean)
      const changedAnchored = anchorIndex.paths.filter((path) => dirty.some((entry) => entry === path || entry.endsWith(`/${path}`)))
      const lastCommitAt = lastCommit.ok ? lastCommit.stdout.trim() || null : null
      const aheadMs = baselineAt && lastCommitAt ? Date.parse(lastCommitAt) - Date.parse(baselineAt) : null
      sourceDrift = {
        status: changedAnchored.length > 0 || (Number.isFinite(aheadMs) && aheadMs > 0) ? 'attention' : 'pass',
        baselineAt,
        lastCommitAt,
        changedAnchored,
        changedCount: changedAnchored.length,
        note: changedAnchored.length > 0
          ? `${changedAnchored.length} 个被本体锚定的文件有未提交改动`
          : '被锚定的文件没有未提交改动',
      }
    }
  }

  const section = buildOntologySection({ models, evidence, quality, verify, validation, viewer, anchorFiles, sourceDrift, collectedAt })
  const counts = section.meta?.counts ?? {}
  return source('ontology', '业务本体基线', {
    status: section.status,
    collectedAt,
    ageMs: 0,
    ttlMs: TTL.ontology,
    origin: baseline,
    scope: `${root}（只读）`,
    note: section.note ?? '',
    summary: section.status === 'unconfigured'
      ? '本体未接入'
      : `${counts.aggregates} 聚合 / ${counts.behaviors} 行为 / ${counts.rules} 规则 / ${counts.events} 事件 / ${counts.scenarios} 场景 / ${counts.reports} 报表；证据锚点 ${counts.anchorRefs}/${counts.anchorFiles} 文件`,
    data: { section, models },
  })
}

/** On-demand node detail for `/arch-lens/api/ontology?id=`. The cold envelope
 *  deliberately carries ids and counts only, so the long prose is fetched per
 *  node exactly like PR detail is. */
export async function ontologyDetail(id, { config = {} } = {}) {
  const env = resolveEnvironment(config)
  if (!env.ontologyPath) return null
  const baseline = join(env.ontologyPath, 'baseline')
  const models = resolveOntologyModels((relative) => JSON.parse(readFileSync(join(baseline, relative), 'utf8')))
  if (Object.values(models).every((view) => !view)) return null
  return buildOntologyDetail(models, id)
}

// The git source object always exists; its 'data' only exists when the
// checkout was actually read. A missing checkout must read as unknown, never
// throw (regression: /snapshot returned 500 with "Cannot read properties of
// null (reading 'branch')" whenever the repo path did not exist).
export function gitState(gitData) {
  if (gitData?.data?.branch) {
    return {
      status: 'verified',
      value: `${gitData.data.branch}@${gitData.data.headShort}`,
      at: gitData.collectedAt,
      source: 'git',
      note: `未提交 ${gitData.data.dirtyCount ?? 0} 项`,
    }
  }
  return {
    status: 'unknown',
    value: null,
    at: null,
    source: 'git',
    note: gitData?.status ? `git 源不可用（${gitData.status}）；不推断源码态` : 'git 源未采集；不推断源码态',
  }
}

function buildComponentState(component, gitData, inventory, controller, github) {
  const expectedService = component.container
    ? component.container.replace(/^ainativeorg-dev-/, '').replace(/-1$/, '').replace(/-$/, '')
    : null
  const container = expectedService
    ? (inventory?.data?.containers ?? []).find((item) => (expectedService.endsWith('*')
        ? item.service?.startsWith(expectedService.replace(/\*$/, ''))
        : item.service === expectedService))
    : null
  const serviceChecks = expectedService && !expectedService.endsWith('*')
    ? controller?.data?.byService?.[expectedService] ?? null
    : null
  const relatedPrs = (github?.data?.prs ?? []).filter((pr) => (pr.components ?? []).includes(component.id))
  const merged = relatedPrs.filter((pr) => pr.state === 'merged').sort((a, b) => String(b.mergedAt).localeCompare(String(a.mergedAt)))[0] ?? null
  const open = relatedPrs.filter((pr) => pr.state === 'open')
  return {
    source: gitState(gitData),
    merged: merged
      ? { status: 'verified', value: `PR #${merged.number} ${merged.mergeCommit?.slice(0, 10) ?? ''}`, at: merged.mergedAt, source: 'github' }
      : { status: 'unknown', value: null, at: null, source: 'github', note: '没有可关联的已合并 PR' },
    built: { status: 'unconfigured', value: null, at: null, source: null, note: '没有镜像标签/构建产物与提交的映射接口' },
    deployed: container
      ? { status: 'stale', value: `${container.service} · ${container.state} · ${String(container.imageId).slice(0, 19)}`, at: inventory?.collectedAt, source: 'inventory', note: '镜像 ID 来自过期巡检，不能证明它包含当前 HEAD' }
      : { status: 'unknown', value: null, at: null, source: 'inventory', note: '没有匹配的运行实例' },
    running: container
      ? { status: 'stale', value: container.state, at: inventory?.collectedAt, source: 'inventory', note: serviceChecks ? `控制层检查 ${serviceChecks.pass} 通过 / ${serviceChecks.fail} 失败` : '控制层无同名服务检查' }
      : { status: 'unknown', value: null, at: null, source: 'controller' },
    openPrs: open.map((pr) => pr.number),
  }
}

export function buildEnvelope({ config, ctx, sources, now = Date.now() }) {
  const byId = Object.fromEntries(sources.map((item) => [item.id, item]))
  const inventory = byId.inventory
  const controller = byId.controller
  const budget = byId.budget
  const git = byId.git
  const github = byId.github
  const plugins = byId.plugins
  const permissions = byId.permissions
  const skills = byId.skills
  const agents = byId.agents
  const health = byId.health
  const ontologySource = byId.ontology
  const ontology = ontologySource?.data?.section ?? null

  const issues = github?.data?.issues ?? []
  const prs = github?.data?.prs ?? []
  const openIssues = issues.filter((issue) => issue.state === 'open')
  const openPrs = prs.filter((pr) => pr.state === 'open' && !pr.isDraft)
  const focusIssue = openIssues.find((issue) => issue.number === 15) ?? openIssues.slice().sort((a, b) => b.linkedPrs.length - a.linkedPrs.length)[0] ?? null

  // Capability attribution is read off the ontology's evidence anchors, not off
  // an ownership metadata feed: it is a declared inference and the UI labels it.
  const anchorIndex = anchorIndexFromEnvelope(ontology?.anchorIndex)
  // Which capability domains a component's anchored files cover. Only anchored
  // files count: an unanchored path contributes nothing rather than a guess.
  const anchoredByComponent = {}
  for (const path of Object.keys(anchorIndex.byPath)) {
    const componentId = componentForPath(path)
    ;(anchoredByComponent[componentId] ?? (anchoredByComponent[componentId] = [])).push(path)
  }
  const components = COMPONENTS.map((component) => {
    const attribution = capabilitiesForPaths(anchoredByComponent[component.id] ?? [], anchorIndex)
    return {
      id: component.id,
      name: component.name,
      layer: component.layer,
      container: component.container ?? null,
      issueNumbers: issues.filter((issue) => (issue.components ?? []).includes(component.id)).map((issue) => issue.number),
      prNumbers: prs.filter((pr) => (pr.components ?? []).includes(component.id)).map((pr) => pr.number),
      capabilities: attribution.caps,
      capabilityFiles: attribution.matched.length,
      state: buildComponentState(component, git, inventory, controller, github),
    }
  })

  const controllerCounts = controller?.data?.counts ?? {}
  const controllerTotal = Object.values(controllerCounts).reduce((sum, value) => sum + value, 0)
  const staleSources = sources.filter((item) => ['stale', 'expired', 'partial'].includes(item.status))
  const failedSources = sources.filter((item) => item.status === 'unavailable' || item.status === 'denied')

  const entryNodes = [
    {
      id: 'entry.dsh',
      layer: 'entry',
      label: 'DSH Web 控制台',
      kind: 'entry',
      status: health?.status ?? 'unknown',
      meta: health?.data?.url,
      summary: health?.data ? `HTTP ${health.data.root.status}（401=鉴权门在工作）` : '未探测',
      sourceId: 'health',
      evidence: [{ kind: 'verified', text: health?.summary ?? '本机回环探测', source: 'health', at: health?.collectedAt }],
    },
    {
      id: 'entry.github',
      layer: 'entry',
      label: 'GitHub 仓库',
      kind: 'entry',
      status: github?.status ?? 'unknown',
      meta: config.repoSlug,
      summary: github?.data ? `${github.data.issues.length} Issue / ${github.data.prs.length} PR` : '不可读',
      sourceId: 'github',
      evidence: [{ kind: 'verified', text: github?.note || '只读 gh 查询', source: 'github', at: github?.collectedAt }],
    },
    {
      id: 'entry.feishu',
      layer: 'entry',
      label: '飞书运维入口',
      kind: 'entry',
      status: 'partial',
      // Nothing here probes the bot channel: the row is a declaration read off
      // the profile's plugin list, so the UI must not render it as a measurement.
      declared: true,
      meta: 'dsh-superagent-feishu',
      summary: '插件已选入 profile；bot 通道未验证',
      sourceId: 'plugins',
      evidence: [
        { kind: 'verified', text: 'profile patch 将 dsh-superagent-feishu 置为 enabled', source: 'plugins', at: plugins?.collectedAt },
        { kind: 'unknown', text: '未做 bot 连通性探测，不能证明消息可达', source: 'plugins', at: plugins?.collectedAt },
      ],
    },
  ]

  const agentNodes = [
    {
      id: 'agent.winston003',
      layer: 'agent',
      label: 'winston003 运维 Agent',
      kind: 'agent',
      status: 'fresh',
      meta: agents?.data?.defaultModel ? `${agents.data.defaultModel.provider}/${agents.data.defaultModel.model}` : '模型未知',
      summary: (() => {
        const model = agents?.data?.defaultModel
        const modelText = model ? `默认模型 ${model.provider}/${model.model}` : '默认模型未读取'
        return agents?.data?.activeAgents > 0
          ? `${agents.data.activeAgents} 个活动 Agent；${modelText}`
          : `活动 Agent 计数未暴露；${modelText}；本会话仍在运行`
      })(),
      sourceId: 'agents',
      evidence: [{ kind: 'verified', text: '进程内 agents 服务计数与默认模型', source: 'agents', at: agents?.collectedAt }],
    },
    {
      id: 'agent.superagent',
      layer: 'agent',
      label: 'superagent 接单/观察',
      kind: 'agent',
      status: 'fresh',
      declared: true,
      meta: 'dsh-superagent',
      summary: 'GitHub 接单与观察插件；权限走固定接口',
      sourceId: 'plugins',
      evidence: [{ kind: 'verified', text: 'profile 依赖与 bundle 清单存在 dsh-superagent', source: 'plugins', at: plugins?.collectedAt }],
    },
  ]

  const pluginRows = plugins?.data?.rows ?? []
  const pluginNodes = [
    {
      id: 'plugin.arch-lens',
      layer: 'plugin',
      label: 'orgdev 架构透镜（本插件）',
      kind: 'plugin',
      status: health?.data?.apiAlive ? 'fresh' : 'partial',
      meta: PLUGIN_VERSION,
      summary: '只读 HTTP 采集 + 侧栏页面；不执行变更',
      sourceId: 'health',
      evidence: [{ kind: 'verified', text: '本插件 API 自检', source: 'health', at: health?.collectedAt }],
    },
    {
      id: 'plugin.superagent',
      layer: 'plugin',
      label: 'superagent 与助理插件',
      kind: 'plugin',
      status: 'fresh',
      meta: `${pluginRows.filter((row) => /superagent|personal-agent|copilot/.test(row.name)).length} 个`,
      summary: pluginRows.filter((row) => /superagent|personal-agent|copilot/.test(row.name)).map((row) => row.name.replace('dsh-plugin-', '')).join('、') || '清单不可读',
      sourceId: 'plugins',
      evidence: [{ kind: 'verified', text: `profile ${plugins?.data?.profile ?? ''} 依赖清单`, source: 'plugins', at: plugins?.collectedAt }],
    },
  ]

  const opsNodes = [
    {
      id: 'ops.controller',
      layer: 'ops',
      label: '控制层检查',
      kind: 'service',
      status: controller?.status ?? 'unknown',
      meta: controller?.data?.at,
      summary: controller?.summary ?? '不可读',
      sourceId: 'controller',
      evidence: [
        { kind: controller?.freshness === 'fresh' ? 'verified' : 'stale', text: `固定 socket GET /status：${controllerTotal} 项`, source: 'controller', at: controller?.collectedAt },
        ...(controllerCounts.fail ? [{ kind: 'verified', text: `失败检查 ${controllerCounts.fail} 项`, source: 'controller', at: controller?.collectedAt }] : []),
      ],
    },
    {
      id: 'ops.inventory',
      layer: 'ops',
      label: '固定巡检快照',
      kind: 'service',
      status: inventory?.status ?? 'unknown',
      meta: inventory?.data?.collectedAt,
      summary: inventory?.status === 'expired' ? `严重过期：采集于 ${localTime(inventory.data.collectedAt)}（本地时间）` : inventory?.summary ?? '不可读',
      sourceId: 'inventory',
      evidence: [
        { kind: inventory?.status === 'fresh' ? 'verified' : 'stale', text: inventory?.summary ?? '巡检快照', source: 'inventory', at: inventory?.collectedAt },
        ...(inventory?.data?.outOfPolicyContainerCount ? [{ kind: 'unknown', text: `${inventory.data.outOfPolicyContainerCount} 个其他账号/范围外容器在巡检中可见，但按权限边界不展示`, source: 'inventory', at: inventory?.collectedAt }] : []),
        { kind: 'unknown', text: 'DEV 内只能 read，不能触发新采集；需要可信侧 publish', source: 'inventory', at: inventory?.collectedAt },
      ],
    },
    {
      id: 'ops.budget',
      layer: 'ops',
      label: '预算租约',
      kind: 'service',
      status: budget?.status ?? 'unknown',
      meta: budget?.data?.expiresAt,
      summary: budget?.summary ?? '不可读',
      sourceId: 'budget',
      evidence: [{ kind: 'verified', text: `只读 /run/orgdev-budget：${budget?.data?.slots ?? '?'} 槽`, source: 'budget', at: budget?.collectedAt }],
    },
    {
      id: 'ops.permissions',
      layer: 'ops',
      label: '权限边界文档',
      kind: 'doc',
      status: permissions?.status ?? 'unknown',
      meta: permissions?.data?.path,
      summary: permissions?.summary ?? '不可读',
      sourceId: 'permissions',
      evidence: [{ kind: 'verified', text: `文件 sha256 ${String(permissions?.data?.sha256 ?? '').slice(0, 12)}`, source: 'permissions', at: permissions?.collectedAt }],
    },
    {
      id: 'ops.repo',
      layer: 'ops',
      label: '运维源码仓库',
      kind: 'repo',
      status: git?.status ?? 'unknown',
      meta: git?.data?.path,
      summary: git?.summary ?? '不可读',
      sourceId: 'git',
      evidence: [{ kind: 'verified', text: `git ${git?.data?.branch ?? ''} @ ${git?.data?.headShort ?? ''}`, source: 'git', at: git?.collectedAt }],
    },
  ]

  // A container row only knows what the fixed snapshot recorded. When that
  // snapshot is expired, stale, unavailable or simply absent, the row must not
  // claim `fresh` — `inventoryStatus` is the single mapping for that.
  const containerStatus = inventoryStatus(inventory?.status)
  const containerNodes = (inventory?.data?.containers ?? [])
    .filter((item) => item.service && ['gateway', 'ops-control', 'converter'].includes(item.service))
    .map((item) => ({
      id: `infra.${item.service}`,
      layer: 'infra',
      label: item.service,
      kind: 'container',
      status: containerStatus,
      meta: String(item.imageId).slice(0, 19),
      summary: `${item.state} · ${item.service} · 注册 ${item.registered}`,
      sourceId: 'inventory',
      evidence: [{ kind: 'stale', text: `容器 ${item.id} 元数据来自 ${inventory?.data?.collectedAt}`, source: 'inventory', at: inventory?.collectedAt }],
    }))

  const workContainers = (inventory?.data?.containers ?? []).filter((item) => item.service?.startsWith('work-'))
  const workNode = {
    id: 'infra.work',
    layer: 'infra',
    label: '工作容器 work-*',
    kind: 'container',
    status: containerStatus,
    meta: `${workContainers.length} 个`,
    summary: workContainers.length
      ? `${workContainers.length} 个授权账号容器 · ${workContainers.filter((item) => item.state === 'running').length} 运行 / ${workContainers.filter((item) => item.state !== 'running').length} 非运行${containerStatus === 'fresh' ? '' : '（快照不是新鲜数据）'}`
      : containerStatus === 'fresh'
        ? '巡检中没有授权账号的工作容器'
        : '巡检快照不可用，本页不知道工作容器状态',
    sourceId: 'inventory',
    evidence: [{ kind: 'stale', text: `工作容器状态来自 ${inventory?.data?.collectedAt} 的巡检快照`, source: 'inventory', at: inventory?.collectedAt }],
  }

  const dshNode = {
    id: 'infra.dsh',
    layer: 'infra',
    label: '原生 DSH 进程',
    kind: 'process',
    status: health?.data?.root?.ok ? 'fresh' : 'unavailable',
    meta: health?.data?.url,
    summary: '本进程；容器巡检不覆盖原生 DSH 健康',
    sourceId: 'health',
    evidence: [{ kind: 'verified', text: `回环 HTTP ${health?.data?.root?.status}`, source: 'health', at: health?.collectedAt }],
  }

  const layers = [
    { id: 'entry', label: '入口', question: '人和任务从哪里进入？', nodes: entryNodes },
    { id: 'agent', label: 'Agent', question: '谁在接单、谁在运维？', nodes: agentNodes },
    { id: 'plugin', label: '插件', question: '能力装在哪里、是否只读？', nodes: pluginNodes },
    { id: 'ops', label: '运维', question: '哪些接口新鲜、哪些已过期？', nodes: opsNodes },
    { id: 'infra', label: '基础设施', question: '服务、容器与权限边界如何对应？', nodes: [...containerNodes, workNode, dshNode] },
  ]

  const edges = [
    { from: 'entry.dsh', to: 'agent.winston003', label: '会话 / 工具', kind: 'verified' },
    { from: 'entry.github', to: 'agent.winston003', label: 'Issue / PR 接单', kind: 'verified' },
    { from: 'agent.winston003', to: 'plugin.superagent', label: '加载', kind: 'verified' },
    { from: 'plugin.superagent', to: 'entry.github', label: 'gh 只读/受权写', kind: 'verified' },
    { from: 'agent.winston003', to: 'ops.controller', label: '固定 socket', kind: 'verified' },
    { from: 'ops.controller', to: 'infra.gateway', label: '服务检查', kind: 'verified' },
    { from: 'ops.controller', to: 'infra.work', label: '服务检查', kind: 'verified' },
    { from: 'infra.gateway', to: 'infra.work', label: '账号路由', kind: 'inferred' },
    { from: 'ops.inventory', to: 'infra.work', label: '元数据快照', kind: 'stale' },
  ]

  const gaps = [
    { id: 'build-map', label: '构建产物 ↔ 提交', status: 'unconfigured', detail: '没有镜像标签、构建记录或产物摘要与 Git 提交的可读映射；不能证明运行镜像包含当前 HEAD。' },
    { id: 'image-source', label: '运行镜像 ↔ 源码', status: 'unconfigured', detail: '巡检只给 imageId 与创建时间，不给 revision；部署态与源码态只能并列，不能画等号。' },
    { id: 'model-live', label: '模型真实可用性', status: 'unconfigured', detail: '只读到默认模型配置；没有实际调用/计费账本，不能证明模型可用或预算未超。' },
    { id: 'feishu', label: '飞书通道', status: 'unconfigured', detail: '插件在 profile 中启用，但未做 bot 连通性探测。' },
    { id: 'other-accounts', label: '其他账号会话/数据', status: 'denied', detail: '按 OPS-ACCOUNT.md 不读取其他账号实例、会话与数据；本插件不采集。' },
    { id: 'fresh-inventory', label: '新鲜巡检采集', status: 'unconfigured', detail: 'DEV 内固定接口只能 read；新采集需可信管理侧 publish，本插件不触发。' },
    { id: 'history', label: '完整历史', status: 'partial', detail: '快照从本插件安装后开始记录；安装前的状态没有快照，不能用今天的数据补造。' },
    {
      id: 'ontology-role-model',
      label: '权限 ↔ 角色映射',
      status: ontology?.declarations ? 'unconfigured' : (ontologySource ? 'partial' : 'unconfigured'),
      detail: '本体 M5 的 actors / roles / permissionGroups 均为空，39 条权限 dataScope 全为 ALL：权限能列出来，但谁被授予哪条权限没有建模，业务授权待人审。透镜不推断角色。',
    },
    {
      id: 'ontology-projection-drift',
      label: '本体投影图 ↔ 权威模型',
      status: ontology?.conformance?.projection?.status === 'fail' ? 'partial' : ontology?.conformance?.projection?.status === 'pass' ? 'fresh' : 'unconfigured',
      detail: ontology?.conformance?.projection?.status === 'fail'
        ? '生成出来的 viewer 关系图与六个权威视图不一致（多出/漏掉边，或并列关联被折叠）。以 merged/*.json 为准，投影图只作校验对象。'
        : '未发现投影图与权威模型的差异；投影图仍不是权威来源。',
    },
  ]

  const summary = {
    state: failedSources.length > 0 ? 'attention' : staleSources.length > 0 ? 'attention' : 'ok',
    headline: failedSources.length > 0
      ? `${failedSources.length} 个数据源不可用；${staleSources.length} 个过期/部分`
      : staleSources.length > 0
        ? `${staleSources.length} 个数据源过期/部分；控制层 ${controllerCounts.fail ?? 0} 失败`
        : '数据源均可读',
    freshCount: sources.filter((item) => item.status === 'fresh').length,
    staleCount: staleSources.length,
    failedCount: failedSources.length,
    inventoryAgeMs: inventory?.ageMs ?? null,
    controllerFail: controllerCounts.fail ?? 0,
    openIssues: openIssues.length,
    openPrs: openPrs.length,
    focusIssue: focusIssue?.number ?? null,
    budgetSlots: budget?.data?.slots ?? null,
    budgetRemainingMs: budget?.data?.remainingMs ?? null,
  }

  const roles = ROLE_IDS.map((id) => ({
    id,
    label: ROLE_LABELS[id],
    question: {
      global: '入口、Agent、插件、运维与基础设施怎样连成一条链？',
      architect: '边界、耦合与共享底座在哪里？',
      developer: '源码、已合并与未复核候选分别到哪一步？',
      ops: '哪些数据新鲜，哪些过期，哪些接口没接？',
      triage: '从问题能否走到受影响组件、原始证据与未知项？',
      supervisor: '哪些是建议、哪些需要人决定，权限边界是什么？',
      ontology: '业务对象、行为、规则、事件、场景各是什么，证据指向哪段源码？模型自身是否自洽？',
    }[id],
    issues: id === 'global' || id === 'supervisor' ? [] : openIssues.filter((issue) => issue.role === id).map((issue) => issue.number).slice(0, 6),
    focusIssue: focusIssue?.number ?? null,
  }))

  return {
    schemaVersion: SCHEMA_VERSION,
    plugin: { name: PLUGIN_NAME, version: PLUGIN_VERSION },
    collectedAt: new Date(now).toISOString(),
    summary,
    sources: sources.map(({ data, ...rest }) => ({ ...rest, data: data ? { keys: Object.keys(data) } : null })),
    layers,
    nodes: layers.flatMap((layer) => layer.nodes),
    edges,
    issues,
    prs,
    components,
    focusIssue: focusIssue?.number ?? null,
    permissions: permissions?.data ? { ...permissions.data, sourceId: 'permissions', collectedAt: permissions.collectedAt } : null,
    ontology,
    // Declared exclusions are not gaps: the domain model says on purpose that it
    // does not build these. Keeping them in their own list stops a reader from
    // scoring an explicit boundary decision as an omission.
    exclusions: ontology?.exclusions ?? [],
    skills: skills?.data?.skills ?? [],
    flow: FLOW_STEPS,
    gaps,
    roles,
    budget: budget?.data ?? null,
    inventory: inventory?.data ? {
      collectedAt: inventory.data.collectedAt,
      status: inventory.status,
      assessment: inventory.data.assessment,
      containers: inventory.data.containers,
      otherContainerCount: inventory.data.otherContainerCount,
      hiddenContainerCount: inventory.data.hiddenContainerCount,
      outOfPolicyContainerCount: inventory.data.outOfPolicyContainerCount,
      cgroup: inventory.data.cgroup,
    } : null,
    controller: controller?.data ? { at: controller.data.at, counts: controller.data.counts, byService: controller.data.byService, exitCode: controller.data.exitCode } : null,
    github: github?.data ? { repoSlug: github.data.repoSlug, account: github.data.account, openIssues: github.data.issues.filter((issue) => issue.state === 'open').map((issue) => issue.number), openPrs: github.data.prs.filter((pr) => pr.state === 'open').map((pr) => pr.number) } : null,
    plugins: plugins?.data ? { profile: plugins.data.profile, bundles: plugins.data.bundles, rows: plugins.data.rows, liveClientIds: plugins.data.liveClientIds } : null,
  }
}

const FLOW_STEPS = [
  { id: 'intake', title: '接单与来源校验', detail: 'GitHub/飞书只提供任务描述；入口不是闸门，权限仍以 OPS-ACCOUNT.md 与用户当前确认为准。', source: 'deploy/OPS-INTAKE.md 二、三', kind: 'doc-summary' },
  { id: 'selfcheck', title: '上岗自检', detail: '仓库/规矩/服务/面板/gh/飞书/健康/Issue 队列逐项检查；缺口进台账并主动报告。', source: 'deploy/OPS-INTAKE.md 五', kind: 'doc-summary' },
  { id: 'readonly', title: '只读巡检与取证', detail: '固定巡检先看 collectedAt 与 assessment；控制器检查分别报告失败、未知和已知缺口。', source: 'deploy/OPS-ACCOUNT.md；orgdev 技能', kind: 'doc-summary' },
  { id: 'candidate', title: '候选与独立审查', detail: '源码/合成测试/权限分开审查；PR 自述不等于独立复核，也不等于用户验收。', source: 'Issue #5 协作约定', kind: 'doc-summary' },
  { id: 'deploy', title: '部署或回滚', detail: '可回退 DEV 操作按预案、串行、恢复点推进；删除、扩权、共享底座、外网暴露、预算变化交人决定。', source: 'deploy/OPS-ACCOUNT.md', kind: 'doc-summary' },
  { id: 'report', title: '回帖与观察', detail: '署名“—— winston003 运维 agent 代发”；区分源码测试、DEV 运行验证与观察期。', source: 'deploy/OPS-INTAKE.md 三', kind: 'doc-summary' },
]

export async function collectAll({ config = DEFAULT_CONFIG, ctx = null, now = Date.now() } = {}) {
  const started = Date.now()
  const [inventory, controller, budget, git, github, plugins, permissions, skills, agents, health, ontology] = await Promise.all([
    collectInventory(config).catch((error) => source('inventory', '固定巡检快照', { status: 'unavailable', error: error.message, summary: '采集异常' })),
    collectController(config).catch((error) => source('controller', '控制层检查', { status: 'unavailable', error: error.message, summary: '采集异常' })),
    collectBudget(config).catch((error) => source('budget', '预算租约', { status: 'unavailable', error: error.message, summary: '采集异常' })),
    collectGit(resolveEnvironment(config).repoPath).catch((error) => source('git', '运维仓库源码', { status: 'unavailable', error: error.message, summary: '采集异常' })),
    collectGitHub(config.repoSlug, { deferPrDetails: config.deferPrDetails !== false }).catch((error) => source('github', 'GitHub Issue/PR', { status: 'unavailable', error: error.message, summary: '采集异常' })),
    collectPlugins(ctx, config).catch((error) => source('plugins', 'DSH 插件', { status: 'unavailable', error: error.message, summary: '采集异常' })),
    collectPermissions(resolveEnvironment(config).repoPath).catch((error) => source('permissions', '权限边界（OPS-ACCOUNT）', { status: 'unavailable', error: error.message, summary: '采集异常' })),
    collectSkills(config).catch((error) => source('skills', '技能场景', { status: 'unavailable', error: error.message, summary: '采集异常' })),
    collectAgents(ctx, config).catch((error) => source('agents', 'Agent 运行时', { status: 'unavailable', error: error.message, summary: '采集异常' })),
    collectHealth(config).catch((error) => source('health', 'DSH Web 与插件自身', { status: 'unavailable', error: error.message, summary: '采集异常' })),
    collectOntology(config).catch((error) => source('ontology', '业务本体基线', { status: 'unavailable', error: error.message, summary: '采集异常' })),
  ])
  const sources = [inventory, controller, budget, git, github, plugins, permissions, skills, agents, health, ontology]
  const envelope = buildEnvelope({ config, ctx, sources, now })
  envelope.durationMs = Date.now() - started
  return redact(envelope)
}

export async function fetchPrDetail(number, { repoSlug, timeoutMs = 20_000 } = {}) {
  const { parsed, result } = await ghJsonRetry(['pr', 'view', String(number), '-R', repoSlug, '--json', 'files,commits,headRefOid,mergeCommit,mergedAt,state,title,url,body'], timeoutMs, 2)
  return { number, parsed, stderr: result?.stderr ?? '', exitCode: result?.code ?? null }
}

// Merge one on-demand PR detail into an already-built envelope: the PR gains
// its file list/components, and every issue linked to it gets its component
// attribution recomputed with the same ranking the eager path uses.
export function enrichEnvelopeWithPrDetail(envelope, detail) {
  if (!envelope || !detail || !Number.isSafeInteger(detail.number)) return null
  const prs = envelope.prs ?? []
  const target = prs.find((pr) => pr.number === detail.number)
  if (!target) return null
  const files = (detail.files ?? []).map((file) => file.path).filter(Boolean)
  const counts = new Map()
  for (const path of files) {
    const id = componentForPath(path)
    counts.set(id, (counts.get(id) ?? 0) + 1)
  }
  const fileComponents = [...counts.entries()].map(([id, count]) => ({ id, count })).sort((a, b) => b.count - a.count)
  // The same changed files, read against the ontology's evidence anchors: which
  // capability domains this PR actually touches. Declared inference, labelled as
  // such in the drawer; a file with no anchor contributes nothing.
  const capabilityRows = capabilitiesForPaths(files, anchorIndexFromEnvelope(envelope.ontology?.anchorIndex))
  const mergedPr = {
    ...target,
    detailStatus: 'ok',
    detailError: null,
    files,
    fileComponents,
    components: fileComponents.map((row) => row.id),
    capabilities: capabilityRows.caps,
    capabilityFiles: capabilityRows.matched.map((row) => ({ path: row.path, caps: row.caps })),
    capabilityAmbiguous: capabilityRows.ambiguous,
    headRefOid: detail.headRefOid ?? target.headRefOid,
    mergeCommit: detail.mergeCommit?.oid ?? target.mergeCommit,
    state: String(detail.state ?? target.state).toLowerCase(),
    testClaims: extractTestClaims(detail.body ?? target.body),
  }
  const nextPrs = prs.map((pr) => (pr.number === target.number ? mergedPr : pr))
  const affected = new Set((envelope.issues ?? []).filter((issue) => (issue.linkedPrs ?? []).includes(target.number)).map((issue) => issue.number))
  const nextIssues = (envelope.issues ?? []).map((issue) => {
    if (!affected.has(issue.number)) return issue
    const linked = nextPrs.filter((pr) => (issue.linkedPrs ?? []).includes(pr.number))
    const issueCounts = new Map()
    for (const pr of linked) for (const row of pr.fileComponents ?? []) issueCounts.set(row.id, (issueCounts.get(row.id) ?? 0) + row.count)
    const componentDetails = rankComponentDetails(issueCounts)
    return { ...issue, components: componentDetails.map((row) => row.id), componentDetails }
  })
  return {
    pr: mergedPr,
    issues: nextIssues.filter((issue) => affected.has(issue.number)),
    envelope: { ...envelope, prs: nextPrs, issues: nextIssues },
  }
}

export { parseMarkdownSections, parseSkill, TTL }
