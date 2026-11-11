/** The panel id shared by the sidebar entry and the main page entry.
 *
 * Kept in its own module so node-side code can name the panel without executing the browser
 * bundle. The bundle hard-codes the same literal; `test/client-bundle.test.js` asserts they agree.
 */
export const PANEL_ID = 'task-board'
