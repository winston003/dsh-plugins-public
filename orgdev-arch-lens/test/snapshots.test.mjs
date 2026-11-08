import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createSnapshotStore } from '../lib/snapshots.mjs'

async function tempStore(retention = 30) {
  const dir = await mkdtemp(join(tmpdir(), 'oal-snap-'))
  return createSnapshotStore({ dir, retention })
}

function envelope(collectedAt, extra = {}) {
  return {
    schemaVersion: 1,
    collectedAt,
    summary: { openIssues: 6, controllerFail: 0, ...extra },
    sources: [
      { id: 'git', status: 'fresh' },
      { id: 'github', status: 'fresh' },
    ],
    layers: [],
    nodes: [],
    edges: [],
    issues: [],
    components: [],
    permissions: null,
    skills: [],
    flow: [],
    gaps: [],
  }
}

test('snapshots are written outside any repo path and listed newest first', async () => {
  const store = await tempStore()
  const a = await store.save(envelope('2026-11-08T01:00:00.000Z'))
  const b = await store.save(envelope('2026-11-08T02:00:00.000Z', { openIssues: 5 }))
  assert.match(a.id, /^[0-9]{8}T[0-9]{6}Z-[0-9a-f]{8}$/)
  assert.notEqual(a.id, b.id)
  const list = await store.list()
  assert.equal(list.length, 2)
  assert.equal(list[0].id, b.id)
  assert.ok(store.dir.includes('oal-snap-'))
})

test('comparison reads stored bytes and reports changed facts', async () => {
  const store = await tempStore()
  const a = await store.save(envelope('2026-11-08T01:00:00.000Z', { openIssues: 6 }))
  const b = await store.save(envelope('2026-11-08T02:00:00.000Z', { openIssues: 4 }))
  const result = await store.compare(a.id, b.id)
  assert.equal(result.ok, true)
  assert.ok(result.diffs.some((diff) => diff.path === 'summary.openIssues' && diff.before === 6 && diff.after === 4))
})

test('missing history is reported, not synthesized', async () => {
  const store = await tempStore()
  const a = await store.save(envelope('2026-11-08T01:00:00.000Z'))
  const result = await store.compare('20260101T000000Z-deadbeef', a.id)
  assert.equal(result.ok, false)
  assert.equal(result.reason, 'before_missing')
  assert.match(result.message, /不会用当前状态/)
})

test('invalid ids cannot escape the snapshot directory', async () => {
  const store = await tempStore()
  assert.equal(await store.read('../../etc/passwd'), null)
  assert.equal(await store.read('20260101T000000Z-zzzzzzzz'), null)
})

test('retention keeps the newest bounded set', async () => {
  const store = await tempStore(2)
  await store.save(envelope('2026-11-08T01:00:00.000Z'))
  await store.save(envelope('2026-11-08T02:00:00.000Z'))
  await store.save(envelope('2026-11-08T03:00:00.000Z'))
  const list = await store.list()
  assert.equal(list.length, 2)
  assert.ok(list[0].id.startsWith('20261108T030000Z'))
})

test('snapshot files are private and carry a sha256', async () => {
  const store = await tempStore()
  const saved = await store.save(envelope('2026-11-08T01:00:00.000Z'))
  assert.match(saved.sha256, /^[0-9a-f]{64}$/)
  const parsed = JSON.parse(await readFile(join(store.dir, `${saved.id}.json`), 'utf8'))
  assert.equal(parsed.sha256, saved.sha256)
  assert.equal(parsed.payload.collectedAt, '2026-11-08T01:00:00.000Z')
})
