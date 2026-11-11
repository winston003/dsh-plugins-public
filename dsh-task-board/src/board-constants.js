/** Default Kanban board definition (7 columns, 1:1 status mapping). */

export const DEFAULT_COLUMNS = Object.freeze([
  Object.freeze({ id: 'backlog', name: 'Backlog', statuses: Object.freeze(['backlog']) }),
  Object.freeze({ id: 'todo', name: 'Todo', statuses: Object.freeze(['todo']) }),
  Object.freeze({ id: 'in_progress', name: 'In progress', statuses: Object.freeze(['in_progress']) }),
  Object.freeze({ id: 'blocked', name: 'Blocked', statuses: Object.freeze(['blocked']) }),
  Object.freeze({ id: 'review', name: 'Review', statuses: Object.freeze(['review']) }),
  Object.freeze({ id: 'done', name: 'Done', statuses: Object.freeze(['done']) }),
  Object.freeze({ id: 'cancelled', name: 'Cancelled', statuses: Object.freeze(['cancelled']) }),
])

export const DEFAULT_BOARD = Object.freeze({
  id: 'default',
  columns: DEFAULT_COLUMNS,
})
