// M1.5 mount probe: mounted through the real DSH profile loader in the isolated instance.
// It delegates to the real plugin, then records what the live context contains — at apply time
// and again after boot settles — so "the loader mounted it" (and "who else is in the registry")
// becomes a file we can diff instead of the absence of an error message.
import { writeFileSync } from 'node:fs'
import * as taskBoard from '../src/index.js'

export const name = 'task-board-m1-probe'
export const inject = ['tools', 'sessionProjections']

export function apply(ctx) {
  taskBoard.apply(ctx)

  const snapshot = phase => ({
    phase,
    at: new Date().toISOString(),
    cwd: process.cwd(),
    pluginName: taskBoard.name,
    pluginInject: taskBoard.inject,
    tools: ctx.tools.schemas().map(schema => schema.name).sort(),
    hasProjectionService: typeof ctx.sessionProjections?.register === 'function',
    hasToolsService: typeof ctx.tools?.register === 'function',
    hasEventBus: typeof ctx.on === 'function',
  })

  const out = process.env.M1_PROBE_OUT ?? '/tmp/m1-probe'
  // NOTE: the `apply` snapshot is taken from this plugin's own fiber scope, so it shows this
  // plugin's tools plus globally-registered ones — NOT the sibling plugins' tools (each plugin
  // registers into its own layer; visibility is scope-chain based). Judge coexistence from the
  // agent-side request/header instead, which is what scripts/verify-m1-isolated.mjs reads.
  const early = snapshot('apply')
  writeFileSync(`${out}-early.json`, `${JSON.stringify(early, null, 2)}\n`)

  const flush = () => {
    try { writeFileSync(`${out}-late.json`, `${JSON.stringify(snapshot('settled'), null, 2)}\n`) } catch {}
  }
  setTimeout(flush, 2000).unref?.()
  process.on('exit', flush)
}
