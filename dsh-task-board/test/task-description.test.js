import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtemp,rm,writeFile} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {createBoardStore} from '../src/store.js'
import {createHumanActionApi} from '../src/human-actions.js'
import {createTask,updateTask} from '../src/board.js'
import {buildToolDefinitions} from '../src/tools.js'
import {createExecutionBoardApi} from '../src/apply.js'
import {MAX_DESCRIPTION_LENGTH} from '../src/constants.js'
import {BOARD} from './helpers.js'
async function fixture(t){const root=await mkdtemp(join(tmpdir(),'task-description-'));t.after(()=>rm(root,{recursive:true,force:true}));const store=createBoardStore(root,{audit:true});return {root,store,act:createHumanActionApi(store)}}
test('multiline description survives human create/edit/reload; stale edit preserves truth and empty clears',async t=>{
 const f=await fixture(t),description='第一行\n\n第二行 <script>plain text</script>';
 const task=(await f.act({action:'create',args:{title:'有描述',description}})).body.payload;
 assert.equal((await createBoardStore(f.root).read()).tasks[0].description,description);
 const edited=await f.act({action:'update',args:{id:task.id,expectedVersion:1,patch:{description:'新的\n说明'}}});assert.equal(edited.body.payload.version,2);
 const before=await f.store.read(),stale=await f.act({action:'update',args:{id:task.id,expectedVersion:1,patch:{description:'覆盖'}}});assert.equal(stale.status,409);assert.deepEqual(await f.store.read(),before);
 const clear=await f.act({action:'update',args:{id:task.id,expectedVersion:2,patch:{description:''}}});assert.equal(clear.body.payload.description,'');assert.equal((await createBoardStore(f.root).read()).tasks[0].description,'');
})
test('description bounds/types reject create/update without changing the board',async t=>{
 const f=await fixture(t),created=(await f.act({action:'create',args:{title:'x',description:'x'.repeat(MAX_DESCRIPTION_LENGTH)}})).body.payload;
 assert.equal(created.description.length,MAX_DESCRIPTION_LENGTH);const before=await f.store.read();
 for(const description of [null,12,{},[], 'x'.repeat(MAX_DESCRIPTION_LENGTH+1)]){
  assert.equal((await f.act({action:'create',args:{title:'bad',description}})).body.ok,false);
  assert.equal((await f.act({action:'update',args:{id:created.id,expectedVersion:1,patch:{description}}})).body.ok,false);
  assert.throws(()=>createTask([],BOARD,{title:'bad',description}),{code:'INVALID_FIELD'});
  assert.throws(()=>updateTask([created],BOARD,{id:created.id,expectedVersion:1,patch:{description}}),{code:'INVALID_FIELD'});
 }assert.deepEqual(await f.store.read(),before);
})
test('legacy records remain readable without auto backfill and may later receive a description',async t=>{
 const f=await fixture(t),task=(await f.act({action:'create',args:{title:'旧任务'}})).body.payload;
 const doc=await f.store.read();delete doc.tasks[0].description;await writeFile(f.store.boardPath,JSON.stringify(doc));
 assert.equal(Object.hasOwn((await createBoardStore(f.root).read()).tasks[0],'description'),false);
 assert.equal((await f.act({action:'update',args:{id:task.id,expectedVersion:1,patch:{description:'后来补充'}}})).body.payload.description,'后来补充');
})
test('Agent tool schema and handlers preserve descriptions and original turn guard',async t=>{
 const f=await fixture(t),tools=buildToolDefinitions(f.store),create=tools.find(x=>x.name==='task_create'),update=tools.find(x=>x.name==='task_update');
 assert.equal(create.parameters.description.type,'string');assert.match(update.parameters.patch.description,/description/);
 assert.equal((await create.execute({title:'x',description:'text'},{})).error.code,'TURN_REQUIRED');
 const exec={agent:{session:{id:'session-description'}}},created=await create.execute({title:'x',description:'tool\nbody'},exec);assert.equal(created.payload.description,'tool\nbody');
 assert.equal((await update.execute({id:created.payload.id,expectedVersion:1,patch:{description:'next'}},exec)).payload.description,'next');
})
test('delegated create service keeps original task identity, todo state and session audit',async t=>{
 const f=await fixture(t),api=createExecutionBoardApi(f.store),created=await api.createTask({title:'委托任务',description:'只做这件事',sessionId:'session-real'});
 assert.match(created.id,/^task_/);assert.equal(created.status,'todo');assert.equal(created.description,'只做这件事');assert.equal(created.version,1);assert.equal((await api.readTask(created.id)).id,created.id);
 const event=(await f.store.readAudit()).events[0];assert.equal(event.actor,'agent:development-cycle');assert.equal(event.session,'session-real');
 const before=await f.store.read();await assert.rejects(api.createTask({title:'x',status:'in_progress'}),{code:'INVALID_FIELD'});await assert.rejects(api.createTask({title:'x',description:null}),{code:'INVALID_FIELD'});assert.deepEqual(await f.store.read(),before);
 const withoutSession=await api.createTask({title:'尚无DSH会话',sessionId:null});assert.equal(withoutSession.status,'todo');assert.equal((await f.store.readAudit()).events.at(-1).session,null);
})
