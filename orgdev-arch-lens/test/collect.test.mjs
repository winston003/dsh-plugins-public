import test from 'node:test'
import assert from 'node:assert/strict'
import { buildEnvelope, parseMarkdownSections, parseSkill, gitState, defaultRepoPath } from '../lib/collect.mjs'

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

test('gitState: returns unknown safely on null, undefined or unavailable data', () => {
  assert.equal(gitState(null).status, 'unknown')
  assert.equal(gitState(undefined).status, 'unknown')
  assert.equal(gitState({ status: 'unavailable', data: null }).status, 'unknown')
  assert.equal(gitState({ status: 'unavailable', data: null }).note, 'git 源不可用（unavailable）；不推断源码态')
  assert.equal(gitState({ data: {} }).status, 'unknown')

  const verified = gitState({ data: { branch: 'main', headShort: '1234567', dirtyCount: 0 }, collectedAt: '2026-11-09' })
  assert.equal(verified.status, 'verified')
  assert.equal(verified.value, 'main@1234567')
})

test('buildEnvelope: tolerates unavailable git source without throwing null branch error', () => {
  const sources = fixtureSources().map((s) => (s.id === 'git'
    ? { ...s, status: 'unavailable', data: null, summary: '无法读取本地 Git 仓库' }
    : s))
  const env = buildEnvelope({ config: { repoSlug: 'ln9527/ainativeorg-dev', repoPath: '/nonexistent/path' }, sources })
  assert.ok(env)
  assert.ok(env.components.length > 0)
  for (const comp of env.components) {
    assert.equal(comp.state.source.status, 'unknown')
  }
})

test('defaultRepoPath: respects DSH_ARCH_LENS_REPO_PATH environment variable override', () => {
  const oldEnv = process.env.DSH_ARCH_LENS_REPO_PATH
  try {
    process.env.DSH_ARCH_LENS_REPO_PATH = '/custom/env/repo'
    assert.equal(defaultRepoPath(), '/custom/env/repo')
  } finally {
    if (oldEnv === undefined) delete process.env.DSH_ARCH_LENS_REPO_PATH
    else process.env.DSH_ARCH_LENS_REPO_PATH = oldEnv
  }
})

