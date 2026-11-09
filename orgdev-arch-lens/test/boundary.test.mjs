/**
 * Permission-boundary snapshot tests.
 *
 * The wall must stay a *documented* model: every claim is verified against the
 * quoted policy document at build time, and the client bundle carries exactly
 * the same snapshot as `lib/boundary.generated.mjs`. If a document changes,
 * `npm test` fails until the boundary is rebuilt — that is the point.
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { readFile, stat } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { BOUNDARY_SNAPSHOT } from '../lib/boundary.generated.mjs'
import { BOUNDARY_MODEL, DOC_PATHS } from '../lib/boundary.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const root = join(here, '..')
const snapshot = BOUNDARY_SNAPSHOT
const repoAvailable = existsSync(join(snapshot.sourceRoot, DOC_PATHS.account))
const docTexts = {}

async function loadDoc(key) {
  if (!docTexts[key]) {
    docTexts[key] = await readFile(join(snapshot.sourceRoot, DOC_PATHS[key]), 'utf8')
  }
  return docTexts[key]
}

test('snapshot carries the declared doors, outside volumes and rules', () => {
  assert.equal(snapshot.version, BOUNDARY_MODEL.version)
  assert.equal(snapshot.doors.length, 5)
  assert.equal(snapshot.outside.length, 3)
  assert.equal(snapshot.rules.length, 6)
  assert.deepEqual(snapshot.doors.map((door) => door.id), BOUNDARY_MODEL.doors.map((door) => door.id))
  assert.ok(snapshot.wall.note.includes('未做实时权限探测'))
  assert.ok(snapshot.snapshotAt)
  assert.ok(!Number.isNaN(Date.parse(snapshot.snapshotAt)))
})

test('documents are readable and their hashes match the snapshot', async (t) => {
  assert.equal(snapshot.docs.length, 3)
  if (!repoAvailable) {
    t.skip(`ops checkout not available at ${snapshot.sourceRoot}; portable snapshot only`)
    return
  }
  for (const doc of snapshot.docs) {
    assert.equal(doc.status, 'fresh', `${doc.key} document must be readable`)
    assert.match(doc.sha256, /^[a-f0-9]{64}$/)
    const absolute = join(snapshot.sourceRoot, DOC_PATHS[doc.key])
    if (!existsSync(absolute)) {
      t.skip(`ops checkout missing at ${snapshot.sourceRoot}`)
      return
    }
    const bytes = await readFile(absolute)
    const hash = createHash('sha256').update(bytes).digest('hex')
    assert.equal(hash, doc.sha256, `${doc.path} changed since the snapshot was built`)
    const info = await stat(absolute)
    assert.equal(doc.mtime, new Date(info.mtimeMs).toISOString(), `${doc.path} mtime changed`)
  }
})

test('every quoted claim still appears verbatim in its document', async (t) => {
  if (!repoAvailable) {
    t.skip(`ops checkout not available at ${snapshot.sourceRoot}; portable snapshot only`)
    return
  }
  const entries = [
    ...snapshot.doors.flatMap((door) => [...door.claims, ...door.evidence]),
    ...snapshot.outside.flatMap((item) => item.evidence),
    ...snapshot.rules,
  ]
  for (const entry of entries) {
    if (entry.impl || entry.doc == null) continue
    assert.ok(entry.quote, `entry must carry a quote: ${JSON.stringify(entry).slice(0, 120)}`)
    let text
    try {
      text = await loadDoc(entry.doc)
    } catch {
      t.skip(`cannot read ${entry.doc}`)
      return
    }
    assert.ok(text.includes(entry.quote), `quote drifted in ${DOC_PATHS[entry.doc]}: ${entry.quote}`)
    assert.equal(entry.verified, true, `entry must be verified: ${entry.quote}`)
  }
})

test('each door has an explicit allow/deny split and an approval route', () => {
  for (const door of snapshot.doors) {
    const allows = door.claims.filter((claim) => claim.kind === 'allow')
    const denies = door.claims.filter((claim) => claim.kind === 'deny')
    assert.ok(allows.length > 0, `${door.id} must say what it can do`)
    assert.ok(denies.length > 0, `${door.id} must say what it cannot do`)
    assert.ok(['none', 'mixed', 'human'].includes(door.approval), `${door.id} approval route`)
    assert.ok(door.summary.length > 0)
    assert.ok(door.side === 'front' || door.side === 'back' || door.side === 'left' || door.side === 'right')
  }
  const human = snapshot.doors.find((door) => door.id === 'human-decision')
  assert.equal(human.approval, 'human')
  const readonly = snapshot.doors.find((door) => door.id === 'fixed-readonly')
  assert.equal(readonly.approval, 'none')
  for (const source of ['inventory', 'controller', 'budget', 'git', 'github', 'plugins', 'skills', 'health', 'agents', 'permissions']) {
    assert.ok(readonly.sources.includes(source), `read-only door must cover source ${source}`)
  }
})

test('outside volumes are explicitly denied', () => {
  for (const item of snapshot.outside) {
    assert.equal(item.status, 'denied')
    assert.ok(item.evidence.length > 0)
    assert.ok(item.summary.length > 0)
  }
})

test('the client bundle embeds exactly the generated snapshot', async () => {
  const source = await readFile(join(root, 'client.js'), 'utf8')
  const marker = source.match(/\/\* BOUNDARY:START \*\/([\s\S]*?)\/\* BOUNDARY:END \*\//)
  assert.ok(marker, 'client.js keeps the BOUNDARY markers')
  const constant = marker[1].match(/const BOUNDARY = ([\s\S]*?)\n/)
  assert.ok(constant, 'client.js keeps the BOUNDARY constant')
  const embedded = JSON.parse(constant[1].trim().replace(/;$/, ''))
  assert.deepEqual(embedded, JSON.parse(JSON.stringify(snapshot)))
})

test('build --check reports no drift against the current documents', () => {
  const output = execFileSync(process.execPath, [join(root, 'scripts', 'build-boundary.mjs'), '--check'], {
    cwd: root,
    encoding: 'utf8',
    env: process.env,
  })
  assert.match(output, /check OK/)
})
