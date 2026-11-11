/** Frozen parallelism policy for dsh-task-board. Single active per agent, no deployment override. */

export const PARALLELISM = Object.freeze({
  maxActivePerAgent: 1,
})

export const PRIORITIES = Object.freeze(['low', 'normal', 'high', 'urgent'])
export const MAX_DESCRIPTION_LENGTH = 8192
export const IMMUTABLE_KEYS = Object.freeze(['id', 'version', 'createdBy', 'createdAt'])
export const PATCH_WHITELIST = Object.freeze([
  'title', 'description', 'priority', 'assignee', 'due', 'status', 'column', 'order', 'dependsOn',
])
