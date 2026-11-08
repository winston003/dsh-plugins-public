import test from 'node:test'
import assert from 'node:assert/strict'
import {
  classifyFreshness,
  componentForPath,
  diffSnapshots,
  extractTestClaims,
  linkPrsToIssues,
  redact,
  snapshotCompleteness,
} from '../lib/model.mjs'

test('freshness bands distinguish stale from expired', () => {
  assert.equal(classifyFreshness(0, 60_000), 'fresh')
  assert.equal(classifyFreshness(60_000, 60_000), 'fresh')
  assert.equal(classifyFreshness(60_001, 60_000), 'stale')
  assert.equal(classifyFreshness(360_001, 60_000), 'expired')
  assert.equal(classifyFreshness(Number.NaN, 60_000), 'unknown')
})

test('redaction removes keyed secrets and credential shapes', () => {
  const input = {
    token: 'ghp_abcdefghijklmnopqrstuvwxyz0123456789',
    nested: { apiKey: 'sk-1234567890abcdef', keep: 'plain' },
    text: 'use ghp_abcdefghijklmnopqrstuvwxyz0123456789 now',
    cookie: 'dsh-auth-secret',
  }
  const out = redact(input)
  assert.equal(out.token, '[redacted]')
  assert.equal(out.nested.apiKey, '[redacted]')
  assert.equal(out.nested.keep, 'plain')
  assert.equal(out.cookie, '[redacted]')
  assert.match(out.text, /\[redacted\]/)
  assert.doesNotMatch(JSON.stringify(out), /ghp_abcdefghijklmnopqrstuvwxyz0123456789/)
})

test('PR to issue linkage does not treat #1 as a prefix of #15', () => {
  const issues = [
    { number: 15, body: 'references PR #28 and PR #32' },
    { number: 17, body: 'no linked pull request' },
  ]
  const prs = [
    { number: 28, body: 'issue: 15\n\nfix' },
    { number: 32, body: 'Fixes #15' },
    { number: 1, body: 'unrelated' },
  ]
  const links = linkPrsToIssues(issues, prs)
  assert.deepEqual(links.get(15), [28, 32])
  assert.deepEqual(links.get(17), [])
})

test('changed paths map to components deliberately', () => {
  assert.equal(componentForPath('deploy/ops/retire-manifest.mjs'), 'ops-control')
  assert.equal(componentForPath('deploy/lib/accounts.mjs'), 'deploy')
  assert.equal(componentForPath('gateway/test/a.test.js'), 'gateway')
  assert.equal(componentForPath('README.md'), 'docs')
  assert.equal(componentForPath('unknown/file.txt'), 'repo')
})

test('test claims are attributed and bounded', () => {
  const claims = extractTestClaims('170/170 测试通过\n- 未动真实账号\n- 验证：合成反例')
  assert.equal(claims.length, 2)
  assert.match(claims[0], /170\/170/)
})

test('snapshot diff reports added and removed fields instead of filling them', () => {
  const diffs = diffSnapshots(
    { a: 1, b: { c: 'old' } },
    { a: 1, b: { d: 'new' } },
  )
  const paths = diffs.map((diff) => `${diff.kind}:${diff.path}`)
  assert.ok(paths.includes('removed:b.c'))
  assert.ok(paths.includes('added:b.d'))
  assert.equal(paths.some((path) => path.startsWith('changed:a')), false)
})

test('completeness names missing sources', () => {
  const result = snapshotCompleteness({ sources: [
    { id: 'git', status: 'fresh' },
    { id: 'github', status: 'unavailable' },
    { id: 'inventory', status: 'expired' },
  ] })
  assert.deepEqual(result.recorded, ['git:fresh', 'inventory:expired'])
  assert.deepEqual(result.missing, ['github:unavailable'])
})
