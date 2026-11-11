import { DEFAULT_BOARD } from '../src/board-constants.js'
import { PARALLELISM } from '../src/constants.js'

export const BOARD = DEFAULT_BOARD
export { PARALLELISM }

export function task(id, overrides = {}) {
  return {
    id,
    title: `task ${id}`,
    status: 'todo',
    column: 'todo',
    order: 0,
    priority: 'normal',
    assignee: 'agent',
    dependsOn: [],
    version: 1,
    createdBy: 'agent',
    createdAt: '2026-10-21T00:00:00.000Z',
    updatedAt: '2026-10-21T00:00:00.000Z',
    ...overrides,
  }
}
