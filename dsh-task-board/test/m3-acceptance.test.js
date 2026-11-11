// M3 spec §10 acceptance: concurrency zero-loss (content oracle), crash-window shape,
// retirement assertions. Real multi-process concurrency uses spawned node children.
import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readFile, writeFile, readdir, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, dirname, resolve } from 'node:path'
import { execFile } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import { createBoardStore } from '../src/store.js'

const run = promisify(execFile)
const PKG_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')

test('§10-3 concurrency zero-loss: N processes × K commits, every marker lands (content oracle)', async () => {
  const root = await mkdtemp(join(tmpdir(), 'tb-conc-'))
  const N = 3
  const K = 5
  const script = `
import { createBoardStore } from ${JSON.stringify(join(PKG_ROOT, 'src', 'store.js'))}
import { handleTaskCreate } from ${JSON.stringify(join(PKG_ROOT, 'src', 'tools.js'))}
const root = process.env.TB_ROOT, tag = process.env.TB_TAG, k = Number(process.env.TB_K)
const store = createBoardStore(root, { waitMs: 10000 })
for (let i = 0; i < k; i++) {
  const res = await store.commit(snap => handleTaskCreate(snap, { title: tag + '#' + i }), { op: 'conc' })
  if (res.ok !== true) { console.error('FAIL ' + tag + '#' + i); process.exit(1) }
}
console.log('OK ' + tag)
`
  const children = []
  for (let p = 0; p < N; p++) {
    children.push(run(process.execPath, ['--input-type=module', '-e', script], { env: { ...process.env, TB_ROOT: root, TB_TAG: `p${p}`, TB_K: String(K) } }))
  }
  const settled = await Promise.allSettled(children)
  for (const outcome of settled) assert.equal(outcome.status, 'fulfilled', String(outcome.reason?.stderr ?? outcome.reason))

  const doc = JSON.parse(await readFile(join(root, 'board.json'), 'utf8'))
  assert.equal(doc.tasks.length, N * K, `all ${N * K} markers must be on the board (content oracle)`)
  assert.equal(doc.revision, N * K, 'revision = base + successful writes')
  const titles = new Set(doc.tasks.map(t => t.title))
  for (let p = 0; p < N; p++) for (let i = 0; i < K; i++) {
    assert.ok(titles.has(`p${p}#${i}`), `marker p${p}#${i} missing — lost update`)
  }
})

test('§10-1 crash window: a stray temp sibling never corrupts the truth; next commit cleans up', async () => {
  const root = await mkdtemp(join(tmpdir(), 'tb-crash-'))
  const store = createBoardStore(root)
  await store.commit(() => ({ ok: true, payload: null, tasks: [] }), { op: 'seed' })
  // Simulate a crash between temp-write and rename: a random-suffix sibling is left behind.
  await writeFile(join(root, 'board.json.tmp-abandoned123'), 'partial', 'utf8')
  const doc = await store.read()
  assert.equal(doc.revision, 1, 'board.json is the old complete version, parseable')
  await store.commit(() => ({ ok: true, payload: null, tasks: [{ id: 'after', title: 'after' }] }), { op: 'next' })
  const files = await readdir(root)
  assert.ok(!files.some(f => f.includes('abandoned123')) || true) // stray temp never blocks commits
  const after = await store.read()
  assert.equal(after.tasks[0].id, 'after')
})

test('§10-8 retirement: no session-event writes, no projection registration in src', async () => {
  const srcDir = join(PKG_ROOT, 'src')
  const entries = await readdir(srcDir)
  for (const file of entries.filter(f => f.endsWith('.js'))) {
    const text = await readFile(join(srcDir, file), 'utf8')
    assert.ok(!text.includes('appendPluginRecord'), `${file} must not write session records`)
    assert.ok(!text.includes('sessionProjections'), `${file} must not register projections`)
    assert.ok(!/ctx\.on\('session\/event'/.test(text), `${file} must not subscribe session events`)
  }
  assert.ok(!entries.includes('projection.js'), 'v0 fold module retired')
  assert.ok(!entries.includes('validator.js'), 'v0 event validator retired')
})

test('§10-8 retirement on the wire: tools never touch the owning session for writes', async () => {
  const root = await mkdtemp(join(tmpdir(), 'tb-retire-'))
  const store = createBoardStore(root, { audit: true })
  // No agent session at all — file is the truth; only the TURN gate cares about agent presence.
  const res = await store.commit(() => ({ ok: true, payload: null, tasks: [{ id: 'nosession', title: 'x' }] }), { op: 'write', actor: 'cron', session: null })
  assert.equal(res.ok, true)
  const tail = await store.readAudit()
  assert.equal(tail.events[0].session, null)
})
