/**
 * One source of truth for the plugin identity.
 *
 * The package version used to be hard-coded in four places (the Host entry, the
 * envelope builder, one node's `meta` string and the browser bundle), and they
 * had already drifted apart: `package.json` said 0.3.0-rc.1 while the Host half
 * advertised 0.1.1 and the envelope advertised 0.1.0 on a node. The browser half
 * still keeps its own `CLIENT_VERSION` constant on purpose — comparing the two
 * is how a stale installed bundle becomes visible in the footer — but the Host
 * half must never invent a second number.
 *
 * Reading `package.json` here (instead of importing it with an import assertion)
 * keeps the module loadable by a plain `node --test` run and by the DSH loader
 * on every supported Node version. A failed read degrades to an explicit
 * `unknown` version instead of throwing during plugin registration.
 */
import { readFileSync } from 'node:fs'

function readPackage() {
  try {
    return JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'))
  } catch {
    return null
  }
}

const pkg = readPackage()

export const PLUGIN_NAME = typeof pkg?.name === 'string' && pkg.name ? pkg.name : 'dsh-plugin-orgdev-arch-lens'
export const PLUGIN_VERSION = typeof pkg?.version === 'string' && pkg.version ? pkg.version : 'unknown'

export const PLUGIN = { name: PLUGIN_NAME, version: PLUGIN_VERSION }
