/**
 * Isolated UI-contract tests for the arch-lens browser half.
 *
 * These are static contracts over client.js: the stylesheet must stay
 * token-driven (light/dark), the narrow layout must degrade, the graph
 * connector must stay readable (distinct line styles AND direction markers),
 * keyboard navigation must have a pure target function, and evidence wording
 * must stay explicit. They do not render React; they lock the parts that
 * regressions would silently break.
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import vm from 'node:vm'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const source = readFileSync(join(here, '..', 'client.js'), 'utf8')

function styles() {
  const match = source.match(/const STYLES = `([\s\S]*?)`\n/)
  assert.ok(match, 'STYLES template literal must be present')
  return match[1]
}

function cssBlock(heading) {
  const start = styles().indexOf(heading)
  assert.notEqual(start, -1, `stylesheet block ${heading} must exist`)
  const open = styles().indexOf('{', start)
  let depth = 0
  for (let i = open; i < styles().length; i += 1) {
    if (styles()[i] === '{') depth += 1
    if (styles()[i] === '}') {
      depth -= 1
      if (depth === 0) return styles().slice(open + 1, i)
    }
  }
  throw new Error(`unbalanced block ${heading}`)
}

function loadBundle() {
  const sandbox = { console, URL, fetch, captured: null }
  vm.createContext(sandbox)
  vm.runInContext(`const window = { __ModuleLoader__: { load(opts) { globalThis.captured = opts } } };\n${source}`, sandbox)
  const stubReact = {
    createElement: () => null,
    useState: (value) => [value, () => {}],
    useEffect: () => {},
    useLayoutEffect: () => {},
    useMemo: (factory) => factory(),
    useCallback: (fn) => fn,
    useRef: () => ({ current: null }),
  }
  return sandbox.captured.factory((name) => {
    if (name === 'react') return stubReact
    throw new Error(`unexpected require: ${name}`)
  })
}

// ---- dark / light: the stylesheet must stay token-driven -------------------

test('stylesheet uses only herald theme tokens, no raw palette colours', () => {
  const css = styles()
  const known = new Set([
    '--dsw-alias-bg-base', '--dsw-alias-bg-layer-1', '--dsw-alias-bg-layer-2', '--dsw-alias-bg-overlay',
    '--dsw-alias-border-l1', '--dsw-alias-border-l2', '--dsw-alias-brand-primary',
    '--dsw-alias-label-primary', '--dsw-alias-label-secondary',
    '--dsw-alias-state-error-primary', '--dsw-alias-state-idle-primary',
    '--dsw-alias-state-success-primary', '--dsw-alias-state-warn-primary',
    '--dsw-specific-sidebar-fill',
  ])
  const used = [...css.matchAll(/--dsw-[a-z0-9-]+/g)].map((m) => m[0])
  for (const token of used) assert.ok(known.has(token), `unknown theme token ${token}`)
  const hexes = [...css.matchAll(/#[0-9a-fA-F]{3,8}\b/g)].map((m) => m[0].toLowerCase())
  const allowed = new Set(['#fff'])
  for (const hex of hexes) assert.ok(allowed.has(hex), `raw colour ${hex} breaks light/dark theming`)
})

// ---- narrow viewport -------------------------------------------------------

test('narrow viewport collapses layout and hides the connector overlay', () => {
  const block = cssBlock('@media (max-width: 900px)')
  assert.match(block, /\.oal-edge-svg\s*\{\s*display:\s*none/, 'connector overlay hidden when narrow')
  assert.match(block, /\.oal-band\s*\{[^}]*grid-template-columns:\s*1fr/, 'layer bands stack')
  assert.match(block, /\.oal-global-grid\s*\{\s*grid-template-columns:\s*1fr/, 'overview grid stacks')
  assert.match(block, /\.oal-rail\s*\{[^}]*flex-direction:\s*row/, 'perspective rail becomes horizontal')
  assert.match(styles(), /\.oal-node\s*\{[^}]*max-width:100%/, 'node cards never overflow narrow width')
})

// ---- keyboard access -------------------------------------------------------

test('rail keyboard navigation is a deterministic pure function', () => {
  const { railKeyTarget } = loadBundle().__internals
  assert.equal(typeof railKeyTarget, 'function', 'railKeyTarget must be exported for tests')
  assert.equal(railKeyTarget(0, 6, 'ArrowDown'), 1)
  assert.equal(railKeyTarget(5, 6, 'ArrowDown'), 0, 'wraps forward')
  assert.equal(railKeyTarget(0, 6, 'ArrowUp'), 5, 'wraps backward')
  assert.equal(railKeyTarget(2, 6, 'ArrowLeft'), 1)
  assert.equal(railKeyTarget(2, 6, 'ArrowRight'), 3)
  assert.equal(railKeyTarget(-1, 6, 'ArrowDown'), 0)
  assert.equal(railKeyTarget(-1, 6, 'ArrowUp'), 5)
  assert.equal(railKeyTarget(0, 0, 'ArrowDown'), null, 'empty rail has no target')
  assert.equal(railKeyTarget(0, 6, 'Enter'), null, 'only arrow keys move focus')
})

test('focus-visible styling and Escape handlers are wired', () => {
  assert.match(styles(), /\.oal-root button:focus-visible/, 'buttons expose a visible focus ring')
  assert.match(styles(), /\.oal-root summary:focus-visible/, 'disclosure summaries are keyboard reachable')
  const escapes = [...source.matchAll(/event\.key === 'Escape'/g)].length
  assert.ok(escapes >= 2, 'drawer and dialog both close on Escape')
})

// ---- graph line readability ------------------------------------------------

test('edge lines differ by style and carry direction markers', () => {
  const css = styles()
  assert.match(css, /\.oal-edge-line\s*\{[^}]*stroke-width:\s*1\.[6-9]/, 'lines are thick enough to read')
  const verified = cssBlock('.oal-edge-line-verified')
  const inferred = cssBlock('.oal-edge-line-inferred')
  const stale = cssBlock('.oal-edge-line-stale')
  assert.ok(!/stroke-dasharray/.test(verified), 'verified edges stay solid')
  assert.match(inferred, /stroke-dasharray:\s*5 4/, 'inferred edges are dashed')
  assert.match(stale, /stroke-dasharray:\s*2 4/, 'stale edges are dotted differently from inferred')
  assert.match(verified, /stroke:\s*var\(--dsw-alias-brand-primary\)/)
  // Direction must be visible without hovering: one arrow marker per kind.
  const { EDGE_MARKER } = loadBundle().__internals
  for (const kind of ['verified', 'inferred', 'stale']) {
    assert.ok(source.includes(`id: 'oal-arrow-${kind}'`), `missing arrow marker for ${kind}`)
    assert.equal(EDGE_MARKER[kind], `url(#oal-arrow-${kind})`, `edge paths of ${kind} point at their marker`)
  }
  assert.equal(new Set(Object.values(EDGE_MARKER)).size, 3, 'each edge kind has its own marker')
  assert.match(source, /markerEnd:/, 'edge paths expose direction via markerEnd')
})

// ---- evidence labels -------------------------------------------------------

test('evidence labels are explicit and map kinds to wording + hints', () => {
  const { EVIDENCE_LABEL, EDGE_KIND_TEXT, EVIDENCE_HINT } = loadBundle().__internals
  assert.deepEqual({ ...EVIDENCE_LABEL }, {
    verified: '已验证', inferred: '推断', unknown: '未知', stale: '过期', missing: '缺失', doc: '文档',
  })
  assert.deepEqual({ ...EDGE_KIND_TEXT }, {
    verified: '已验证连接', inferred: '推断连接', stale: '过期证据连接',
  })
  assert.ok(EVIDENCE_HINT && typeof EVIDENCE_HINT === 'object', 'each evidence kind carries a hint')
  for (const kind of Object.keys(EVIDENCE_LABEL)) {
    assert.match(String(EVIDENCE_HINT[kind] ?? ''), /\S/, `hint for ${kind} must not be empty`)
  }
  for (const label of [...Object.values(EVIDENCE_LABEL), ...Object.values(EDGE_KIND_TEXT)]) {
    assert.ok(!label.includes('健康'), `evidence wording must not claim health: ${label}`)
  }
})
