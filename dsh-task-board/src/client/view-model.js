/** Node-side adapter over the browser bundle's view model.
 *
 * The single implementation lives in `src/client/index.js` because the web client loads that
 * file directly through `window.__ModuleLoader__` and cannot import node modules. This adapter
 * executes that same bundle with a React stand-in and re-exports its view functions, so node
 * tests and any node-side consumer share one implementation instead of a drifting copy.
 */
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const bundlePath = fileURLToPath(new URL('./index.js', import.meta.url))

function load() {
  const registered = new Map()
  const windowStub = {
    __ModuleLoader__: {
      load: ({ id, factory }) => { registered.set(id, factory) },
    },
  }
  const source = readFileSync(bundlePath, 'utf8')
  new Function('window', `${source}\n//# sourceURL=dsh-task-board-client.js`)(windowStub)
  const factory = [...registered.values()][0]
  const reactStub = {
    createElement: (type, props, children) => ({ type, props: props ?? {}, children }),
    cloneElement: (element, extra) => ({ ...element, props: { ...element.props, ...extra } }),
  }
  return factory(specifier => {
    if (specifier === 'react') return reactStub
    throw new Error(`unexpected external require in client bundle: ${specifier}`)
  })
}

const bundle = load()

export const {
  toBoardView, toColumns, toColumn, toCard, toSummary, toPhase,
  shortId, isProjectionMissing, isEmptyBoard,
} = bundle.__view

export { PANEL_ID } from './panel-id.js'
