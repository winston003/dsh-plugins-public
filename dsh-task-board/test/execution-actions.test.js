import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createExecutionBoardApi } from '../src/apply.js'
import { createBoardStore } from '../src/store.js'
import { handleTaskCreate } from '../src/tools.js'

async function setup(t) {
  const root = await mkdtemp(join(tmpdir(), 'tb-execution-'))
  t.after(() => rm(root, {recursive:true, force:true}))
  const store = createBoardStore(root)
  const added = await store.commit(snapshot => handleTaskCreate(snapshot, {title:'Delegated plugin fix', status:'todo'}, true))
  assert.equal(added.ok, true)
  return { store, api:createExecutionBoardApi(store), task:added.payload }
}
test('execution service uses the original task identity and advances only through the board state machine', async t => {
  const {api,store,task} = await setup(t)
  const running = await api.moveTask({id:task.id, expectedVersion:task.version, toStatus:'in_progress'})
  assert.equal(running.id, task.id)
  await assert.rejects(api.moveTask({id:task.id, expectedVersion:running.version, toStatus:'done'}), {code:'ILLEGAL_TRANSITION'})
  const review = await api.moveTask({id:task.id, expectedVersion:running.version, toStatus:'review'})
  assert.equal((await store.read()).tasks[0].status, 'review')
  assert.equal((await api.readTask(task.id)).version, review.version)
})
test('execution service requires an exact version and never retries another writer conflict', async t => {
  const {api,store,task} = await setup(t)
  await assert.rejects(api.moveTask({id:task.id, toStatus:'in_progress'}), {code:'VERSION_REQUIRED'})
  await api.moveTask({id:task.id, expectedVersion:task.version, toStatus:'in_progress'})
  const before = await store.read()
  await assert.rejects(api.moveTask({id:task.id, expectedVersion:task.version, toStatus:'review'}), {code:'VERSION_CONFLICT'})
  assert.deepEqual(await store.read(), before)
})
test('execution service retains the original WIP cap across different task identities', async t => {
  const {api,store,task} = await setup(t)
  const second = await store.commit(snapshot => handleTaskCreate(snapshot, {title:'Another task', status:'todo'}, true))
  await api.moveTask({id:task.id, expectedVersion:task.version, toStatus:'in_progress'})
  await assert.rejects(api.moveTask({id:second.payload.id, expectedVersion:second.payload.version, toStatus:'in_progress'}))
  assert.equal((await api.readTask(second.payload.id)).status, 'todo')
})
