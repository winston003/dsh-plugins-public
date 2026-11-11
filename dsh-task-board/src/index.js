/** Public API of dsh-task-board (M3: board-file truth). */

export { TaskBoardError, ReplayError } from './errors.js'
export { STATUSES, TRANSITIONS, canTransition, assertTransition, isStatus } from './state-machine.js'
export { PARALLELISM, PRIORITIES, IMMUTABLE_KEYS, PATCH_WHITELIST } from './constants.js'
export { DEFAULT_COLUMNS, DEFAULT_BOARD } from './board-constants.js'
export {
  createBoard,
  createTask,
  findTask,
  moveTask,
  undoTaskStatus,
  updateTask,
  cancelTask,
  queryTasks,
  reorderColumn,
  assertBoardWithinCap,
  findDependencyCycle,
} from './board.js'
export { createBoardStore, SCHEMA_VERSION } from './store.js'
export {
  handleTaskCreate,
  handleTaskUpdate,
  handleTaskMove,
  handleTaskQuery,
  handleTaskCancel,
  handleTaskUndo,
  buildToolDefinitions,
} from './tools.js'
export { apply, createReadApi, name, inject } from './apply.js'
