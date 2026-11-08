/**
 * Local, traceable snapshots for the architecture lens.
 *
 * Design boundary (recorded here because it is a delivery decision):
 *  - Location is `$DSH_HOME/state/orgdev-arch-lens/snapshots`, outside every
 *    Git worktree. Frequent observations must never be committed to the
 *    existing orgdev repository.
 *  - A snapshot is written by this plugin only, from the already-redacted
 *    envelope. No environment variables, tokens, cookies, session text or
 *    private keys are part of the envelope in the first place.
 *  - Directory 0700, files 0600, atomic rename, bounded retention (default 30).
 *    A snapshot carries a SHA-256 of its payload so a comparison can prove the
 *    bytes it read are the bytes it shows.
 *  - History is data: an id that does not exist is reported as missing instead
 *    of being synthesized from today's state.
 */
import { createHash } from 'node:crypto'
import { mkdir, readdir, readFile, rename, stat, unlink, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { comparisonFacts, diffSnapshots, snapshotCompleteness } from './model.mjs'

const ID_PATTERN = /^[0-9]{8}T[0-9]{6}Z-[0-9a-f]{8}$/

export function createSnapshotStore({ dir, retention = 30 }) {
  let ready = null

  const ensure = () => {
    ready ??= mkdir(dir, { recursive: true, mode: 0o700 })
    return ready
  }

  const idFor = (collectedAt, payload) => {
    const stamp = new Date(collectedAt).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z')
    const hash = createHash('sha256').update(JSON.stringify(payload)).digest('hex').slice(0, 8)
    return `${stamp}-${hash}`
  }

  const readMeta = async (name) => {
    const file = join(dir, name)
    const info = await stat(file).catch(() => null)
    if (!info) return null
    return { id: name.replace(/\.json$/, ''), size: info.size, mtime: info.mtime.toISOString() }
  }

  return {
    dir,

    async save(envelope) {
      await ensure()
      const payload = {
        schemaVersion: envelope.schemaVersion,
        collectedAt: envelope.collectedAt,
        summary: envelope.summary,
        sources: envelope.sources,
        layers: envelope.layers,
        nodes: envelope.nodes,
        edges: envelope.edges,
        issues: envelope.issues,
        prs: envelope.prs,
        components: envelope.components,
        permissions: envelope.permissions,
        skills: envelope.skills,
        flow: envelope.flow,
        gaps: envelope.gaps,
        budget: envelope.budget,
        inventory: envelope.inventory,
        controller: envelope.controller,
        github: envelope.github,
        git: { branch: envelope.git?.branch, head: envelope.git?.head, dirtyCount: envelope.git?.dirtyCount },
      }
      const id = idFor(payload.collectedAt, payload)
      const body = JSON.stringify({ id, sha256: createHash('sha256').update(JSON.stringify(payload)).digest('hex'), payload }, null, 2)
      const target = join(dir, `${id}.json`)
      const tmp = `${target}.tmp-${process.pid}`
      await writeFile(tmp, body, { mode: 0o600 })
      await rename(tmp, target)
      await this.prune()
      return { id, sha256: JSON.parse(body).sha256, size: Buffer.byteLength(body) }
    },

    async prune() {
      const entries = (await readdir(dir).catch(() => []))
        .filter((name) => ID_PATTERN.test(name.replace(/\.json$/, '')))
        .sort()
      const excess = entries.slice(0, Math.max(0, entries.length - retention))
      for (const name of excess) await unlink(join(dir, name)).catch(() => {})
    },

    async list() {
      const names = (await readdir(dir).catch(() => [])).filter((name) => ID_PATTERN.test(name.replace(/\.json$/, '')))
      const rows = []
      for (const name of names.sort().reverse()) {
        const meta = await readMeta(name)
        if (!meta) continue
        let collectedAt = null
        let completeness = null
        try {
          const parsed = JSON.parse(await readFile(join(dir, name), 'utf8'))
          collectedAt = parsed?.payload?.collectedAt ?? null
          completeness = snapshotCompleteness(parsed?.payload)
        } catch {
          completeness = { recorded: [], missing: ['snapshot:unreadable'], empty: true }
        }
        rows.push({ ...meta, collectedAt, completeness })
        if (rows.length >= 30) break
      }
      return rows
    },

    async read(id) {
      if (!ID_PATTERN.test(String(id ?? ''))) return null
      try {
        const parsed = JSON.parse(await readFile(join(dir, `${id}.json`), 'utf8'))
        return parsed
      } catch {
        return null
      }
    },

    async compare(beforeId, afterId) {
      const [before, after] = await Promise.all([this.read(beforeId), this.read(afterId)])
      if (!before || !after) {
        return {
          ok: false,
          reason: !before ? 'before_missing' : 'after_missing',
          message: '所选快照不在本地历史中；不会用当前状态补造过去。',
        }
      }
      return {
        ok: true,
        before: { id: before.id, collectedAt: before.payload?.collectedAt, completeness: snapshotCompleteness(before.payload) },
        after: { id: after.id, collectedAt: after.payload?.collectedAt, completeness: snapshotCompleteness(after.payload) },
        diffs: diffSnapshots(comparisonFacts(before.payload), comparisonFacts(after.payload)),
      }
    },

    async newestAgeMs() {
      const rows = await this.list()
      if (rows.length === 0) return Infinity
      const newest = rows[0]
      return Date.now() - Date.parse(newest.mtime)
    },
  }
}
