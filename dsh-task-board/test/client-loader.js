// Loads the real browser bundle in node through a simulated module loader, so the frame
// assertions run against exactly the file the web client will serve (one source of truth).
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const bundlePath = fileURLToPath(new URL('../src/client/index.js', import.meta.url))
const registered = new Map()
let loaded = null

/** Minimal React stand-in: element trees, no rendering, no hooks. */
const reactStub = {
  createElement: (type, props, children) => ({
    type,
    props: props ?? {},
    children: children === undefined ? [] : Array.isArray(children) ? children : [children],
  }),
  cloneElement: (element, extra) => ({ ...element, props: { ...element.props, ...extra } }),
}

/**
 * Execute the bundle once, capturing what it registers on window.__ModuleLoader__.
 * @returns bundle exports (the object the factory returned).
 */
export function loadClientBundle() {
  if (loaded) return loaded
  globalThis.window = {
    __ModuleLoader__: {
      load: ({ id, factory }) => { registered.set(id, factory) },
    },
  }
  const source = readFileSync(bundlePath, 'utf8')
  const run = new Function('window', `${source}\n//# sourceURL=client-bundle.js`)
  run(globalThis.window)
  const id = [...registered.keys()][0]
  const factory = registered.get(id)
  loaded = factory((specifier) => {
    if (specifier === 'react') return reactStub
    throw new Error(`unexpected external require: ${specifier}`)
  })
  return loaded
}

/** Flatten an element tree into a list of {type, props, text} for assertions. */
export function flatten(element, out = []) {
  if (element === null || element === undefined || element === false) return out
  if (Array.isArray(element)) { for (const child of element) flatten(child, out); return out }
  if (typeof element === 'string' || typeof element === 'number') { out.push({ text: String(element) }); return out }
  const node = { type: element.type, props: element.props, children: element.children ?? [] }
  out.push(node)
  for (const child of node.children) flatten(child, out)
  return out
}

/** All text content of a tree, in document order. */
export function textOf(element) {
  return flatten(element).filter(node => 'text' in node).map(node => node.text).join(' ')
}
