import test from 'node:test'
import assert from 'node:assert/strict'
import { buildEnvelope, DEFAULT_CONFIG, defaultRepoPath, enrichEnvelopeWithPrDetail, gitState, parseMarkdownSections, parseSkill, resolveEnvironment } from '../lib/collect.mjs'

const AT = '2026-11-08T00:00:00.000Z'

function src(id, status, data, extra = {}) {
  return {
    id,
    label: id,
    status,
    freshness: status,
    collectedAt: AT,
    ageMs: 0,
    ttlMs: 60_000,
    scope: 'test scope',
    origin: `test:${id}`,
    note: '',
    error: null,
    summary: `${id} summary`,
    data,
    ...extra,
  }
}

function fixtureSources() {
  return [
    src('inventory', 'expired', {
      collectedAt: '2026-11-06T05:17:24.704Z',
      assessment: { status: 'stale', reason: 'snapshot_expired' },
      containers: [
        { id: 'c1', service: 'gateway', state: 'running', imageId: 'sha256:aaa', registered: 'yes', createdAt: AT },
        { id: 'c2', service: 'work-demo-a', state: 'running', imageId: 'sha256:bbb', registered: 'yes', createdAt: AT },
      ],
      otherContainerCount: 3,
    }, { ageMs: 168_364_874 }),
    src('controller', 'partial', {
      at: AT,
      counts: { pass: 10, fail: 1, unavailable: 0, 'known-gap': 1, other: 0 },
      byService: { gateway: { pass: 3, fail: 1, unavailable: 0, 'known-gap': 0, other: 0, failures: ['container_boundary:fail'] } },
      exitCode: 1,
    }),
    src('budget', 'fresh', { slots: 1, expiresAt: '2026-11-08T00:00:30.000Z', remainingMs: 30_000 }),
    src('git', 'fresh', {
      path: '/workspace/ainativeorg-dev',
      branch: 'superagent-integration',
      head: 'abcdef0123456789',
      headShort: 'abcdef0123',
      dirtyCount: 19,
      dirtyFiles: [],
      commits: [],
    }),
    src('github', 'fresh', {
      repoSlug: 'ln9527/ainativeorg-dev',
      account: 'WarmByteStudio',
      issues: [{
        number: 15,
        title: 'fix(deploy): 退役时拒绝清单身份漂移',
        state: 'open',
        url: 'https://github.com/ln9527/ainativeorg-dev/issues/15',
        createdAt: AT,
        updatedAt: AT,
        author: 'ln9527',
        labels: [],
        body: 'issue body',
        role: 'developer',
        linkedPrs: [36, 28],
        components: ['deploy'],
        componentDetails: [{ id: 'deploy', count: 21 }],
      }],
      prs: [
        { number: 36, title: 'fix(deploy): 事务候选', state: 'open', isDraft: false, mergedAt: null, url: 'https://github.com/ln9527/ainativeorg-dev/pull/36', headRefOid: 'aaa111', mergeCommit: null, files: ['deploy/ops/a.mjs'], components: ['deploy'], testClaims: ['170/170'] },
        { number: 28, title: 'fix(deploy): 身份绑定', state: 'merged', isDraft: false, mergedAt: AT, url: 'https://github.com/ln9527/ainativeorg-dev/pull/28', headRefOid: 'bbb222', mergeCommit: 'ccc333', files: ['deploy/ops/b.mjs'], components: ['deploy'], testClaims: [] },
      ],
    }),
    src('plugins', 'fresh', { profile: 'webnative', bundles: ['dsh-superagent'], rows: [{ name: 'dsh-superagent', version: '1.0.0' }], liveClientIds: [] }),
    src('permissions', 'fresh', {
      path: '/workspace/ainativeorg-dev/deploy/OPS-ACCOUNT.md',
      mtime: AT,
      sha256: 'f'.repeat(64),
      sections: [{ title: '自主范围', paragraphs: ['可回退操作'], table: [] }],
    }),
    src('skills', 'fresh', { skills: [{ name: 'orgdev', description: 'DEV 入口', source: '账号技能', path: '/x', mtime: AT }] }),
    src('agents', 'fresh', { activeAgents: 1, defaultModel: { provider: 'deepseek-official', model: 'deepseek-flash' } }),
    src('health', 'partial', { url: 'http://127.0.0.1:7001', root: { ok: true, status: 401 }, api: { ok: false, status: 404 } }),
  ]
}

test('envelope keeps the real issuer chain and marks every state separately', () => {
  const env = buildEnvelope({ config: { repoSlug: 'ln9527/ainativeorg-dev', repoPath: '/workspace/ainativeorg-dev' }, sources: fixtureSources() })
  assert.equal(env.focusIssue, 15)
  assert.equal(env.layers.length, 5)
  assert.equal(env.nodes.length > 10, true)
  assert.equal(env.issues.length, 1)
  assert.equal(env.issues[0].number, 15)
  assert.equal(env.components.find((c) => c.id === 'deploy').state.built.status, 'unconfigured')
  assert.equal(env.components.find((c) => c.id === 'deploy').state.merged.value, 'PR #28 ccc333')
  assert.equal(env.components.find((c) => c.id === 'gateway').state.deployed.status, 'stale')
  assert.match(env.components.find((c) => c.id === 'gateway').state.deployed.value, /gateway/)
  assert.equal(env.gaps.find((g) => g.id === 'other-accounts').status, 'denied')
  assert.equal(env.gaps.find((g) => g.id === 'build-map').status, 'unconfigured')
  assert.equal(env.summary.focusIssue, 15)
  assert.equal(env.summary.controllerFail, 1)
  assert.equal(env.budget.slots, 1)
})

test('a missing GitHub source produces no issues instead of sample data', () => {
  const sources = fixtureSources().map((source) => (source.id === 'github'
    ? { ...source, status: 'unavailable', data: null, error: 'gh failed' }
    : source))
  const env = buildEnvelope({ config: { repoSlug: 'ln9527/ainativeorg-dev', repoPath: '/workspace/ainativeorg-dev' }, sources })
  assert.equal(env.issues.length, 0)
  assert.equal(env.focusIssue, null)
  assert.equal(env.summary.failedCount, 1)
  assert.equal(env.summary.state, 'attention')
})

test('source envelope never ships raw data payloads', () => {
  const env = buildEnvelope({ config: { repoSlug: 'x', repoPath: '/x' }, sources: fixtureSources() })
  for (const source of env.sources) {
    assert.equal(Object.hasOwn(source, 'data'), true)
    assert.deepEqual(Object.keys(source.data).sort(), ['keys'])
  }
})

test('markdown sections keep tables for the permission view', () => {
  const sections = parseMarkdownSections('# 标题\n\n## 自主范围\n\n可以检查。\n\n| 主体 | 权限 |\n| --- | --- |\n| 运维 | 只读 |\n\n## 交给人决定\n\n删除账号。')
  assert.equal(sections.length, 2)
  assert.equal(sections[0].title, '自主范围')
  assert.equal(sections[0].table.length, 2)
  assert.equal(sections[1].title, '交给人决定')
})

test('skill frontmatter is parsed without executing it', () => {
  const meta = parseSkill('---\nname: orgdev\ndescription: 本地或 DEV 内的 orgdev 运维入口\n---\n\n# body')
  assert.deepEqual(meta, { name: 'orgdev', description: '本地或 DEV 内的 orgdev 运维入口' })
})

test('on-demand PR detail enriches the PR and re-ranks its linked issues', () => {
  const envelope = {
    issues: [
      { number: 15, linkedPrs: [36], components: [], componentDetails: [] },
      { number: 16, linkedPrs: [40], components: [], componentDetails: [] },
    ],
    prs: [
      { number: 36, title: 'gateway picker', state: 'open', detailStatus: 'not-fetched', files: [], components: [], fileComponents: [] },
      { number: 40, title: 'unrelated', state: 'open', detailStatus: 'not-fetched', files: [], components: [], fileComponents: [] },
    ],
  }
  const enriched = enrichEnvelopeWithPrDetail(envelope, {
    number: 36,
    files: [{ path: 'gateway/server/route.mjs' }, { path: 'gateway/server/route.mjs' }, { path: 'docs/readme.md' }],
    headRefOid: 'sha123',
    mergeCommit: null,
    state: 'OPEN',
    body: 'verified: node deploy/inspect-stack.mjs',
  })
  assert.ok(enriched, 'known PR number must enrich')
  assert.equal(enriched.pr.detailStatus, 'ok')
  assert.deepEqual([...enriched.pr.files], ['gateway/server/route.mjs', 'gateway/server/route.mjs', 'docs/readme.md'])
  assert.deepEqual([...enriched.pr.components], ['gateway', 'docs'], 'the PR carries every changed-path component')
  assert.equal(enriched.pr.headRefOid, 'sha123')
  assert.deepEqual([...enriched.issues.map((issue) => issue.number)], [15], 'only linked issues are patched')
  assert.deepEqual([...enriched.issues[0].components], ['gateway'])
  assert.equal(enriched.envelope.prs.find((pr) => pr.number === 40).detailStatus, 'not-fetched', 'other PRs untouched')
  assert.equal(enrichEnvelopeWithPrDetail(envelope, { number: 999, files: [] }), null, 'unknown PR is not invented')
})

test('environment knobs default to this deployment and accept overrides', () => {
  const saved = {
    DSH_HOME: process.env.DSH_HOME,
    DSH_PROFILE: process.env.DSH_PROFILE,
    DSH_PROFILE_DIR: process.env.DSH_PROFILE_DIR,
    DSH_WEB_URL: process.env.DSH_WEB_URL,
    DSH_ROOT: process.env.DSH_ROOT,
  }
  process.env.DSH_HOME = '/tmp/dsh-home'
  delete process.env.DSH_PROFILE
  delete process.env.DSH_PROFILE_DIR
  delete process.env.DSH_ROOT
  process.env.DSH_WEB_URL = 'http://127.0.0.1:9999'
  try {
    const env = resolveEnvironment({})
    assert.equal(env.dshHome, '/tmp/dsh-home')
    assert.equal(env.profileName, 'webnative')
    assert.equal(env.profileDir, '/tmp/dsh-home/profiles/webnative')
    assert.equal(env.opsClientDir, '/opt/orgdev-ops-client')
    assert.equal(env.budgetGrantPath, '/run/orgdev-budget/grant.json')
    assert.equal(env.healthUrl, 'http://127.0.0.1:9999')
    assert.deepEqual([...env.workAccounts], ['winston003', 'demo-director', 'demo-a', 'demo-b'])
    assert.deepEqual([...env.skillDirs], ['/tmp/dsh-home/skills', '/opt/dsh/node_modules/@deepseek-ai/dsh-agent-preset/skills'])

    const other = resolveEnvironment({
      dshHome: '/srv/native-dsh',
      profileName: 'web',
      opsClientDir: '/opt/other-ops',
      budgetGrantPath: '/run/other/grant.json',
      workAccounts: ['alice'],
      healthUrl: 'http://127.0.0.1:8080',
      skillDirs: ['/skills/account'],
    })
    assert.equal(other.profileDir, '/srv/native-dsh/profiles/web')
    assert.equal(other.opsClientDir, '/opt/other-ops')
    assert.equal(other.budgetGrantPath, '/run/other/grant.json')
    assert.deepEqual([...other.workAccounts], ['alice'])
    assert.deepEqual([...other.skillDirs], ['/skills/account'])
    assert.equal(other.healthUrl, 'http://127.0.0.1:8080')

    // An explicit empty allowlist means "no account filter" for other deployments.
    assert.deepEqual([...resolveEnvironment({ workAccounts: [] }).workAccounts], [])
  } finally {
    for (const [key, value] of Object.entries(saved)) {
      if (value === undefined) delete process.env[key]
      else process.env[key] = value
    }
  }
})

test('gitState keeps an unavailable checkout as unknown instead of throwing', () => {
  const verified = gitState({ status: 'fresh', collectedAt: AT, data: { branch: 'main', headShort: 'abc1234', dirtyCount: 3 } })
  assert.equal(verified.status, 'verified')
  assert.equal(verified.value, 'main@abc1234')
  assert.match(verified.note, /3 项/)
  // The reported crash: a source row exists but its data never loaded.
  for (const broken of [null, undefined, { status: 'unavailable', data: null }, { status: 'unavailable', data: {} }]) {
    const state = gitState(broken)
    assert.equal(state.status, 'unknown', 'no fabricated source state')
    assert.equal(state.value, null)
    assert.ok(!/verified/.test(state.note))
  }
})

test('a missing checkout no longer breaks the whole envelope (regression)', () => {
  const sources = fixtureSources().map((source) => (source.id === 'git'
    ? { ...source, status: 'unavailable', data: null, error: 'git checkout not found' }
    : source))
  const envelope = buildEnvelope({ config: DEFAULT_CONFIG, ctx: null, sources, now: Date.parse(AT) })
  const components = envelope.components ?? []
  assert.ok(components.length > 0, 'components still build from the remaining sources')
  for (const component of components) {
    assert.equal(component.state.source.status, 'unknown', 'source row reads unknown, not verified')
    assert.match(component.state.source.note, /git 源不可用/)
  }
  assert.equal(envelope.sources.find((source) => source.id === 'git').status, 'unavailable')
})

test('repo path honours the explicit override, env var, then a directory probe', () => {
  const saved = process.env.DSH_ARCH_LENS_REPO_PATH
  try {
    process.env.DSH_ARCH_LENS_REPO_PATH = '/tmp/explicit-repo'
    assert.equal(resolveEnvironment({}).repoPath, '/tmp/explicit-repo')
    assert.equal(resolveEnvironment({ repoPath: '/config/repo' }).repoPath, '/config/repo', 'plugin config wins over env')
    delete process.env.DSH_ARCH_LENS_REPO_PATH
    // The probe returns the first existing candidate; this workstation has the container path.
    assert.ok(typeof defaultRepoPath() === 'string' && defaultRepoPath().length > 0)
    assert.equal(resolveEnvironment({}).repoPath, defaultRepoPath())
  } finally {
    if (saved === undefined) delete process.env.DSH_ARCH_LENS_REPO_PATH
    else process.env.DSH_ARCH_LENS_REPO_PATH = saved
  }
})
