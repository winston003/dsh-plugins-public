/** TaskBoard error vocabulary. Both errors share the { code, detail } shape. */

export class TaskBoardError extends Error {
  constructor(code, detail = {}) {
    super(code)
    this.name = 'TaskBoardError'
    this.code = code
    this.detail = detail
  }
}

export class ReplayError extends Error {
  constructor(code, detail = {}) {
    super(code)
    this.name = 'ReplayError'
    this.code = code
    this.detail = detail
  }
}
