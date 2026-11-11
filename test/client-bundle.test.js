import test from 'node:test'
import assert from 'node:assert/strict'
import { loadClientBundle, flatten, textOf } from './client-loader.js'
import { readFileSync } from 'node:fs'
const bundle = loadClientBundle()
const { __view: view, __render: render, __client: client, PANEL_ID, name, inject, apply } = bundle
const board = { id: 'default', columns: ['backlog','todo','in_progress','blocked','review','done','cancelled'].map(id=>({id,name:id,statuses:[id]})) }
const task = (id, overrides={})=>({id,title:`任务 ${id}`,status:'todo',column:'todo',order:0,priority:'normal',assignee:'agent',dependsOn:[],version:1,...overrides})
const document = (revision=0,tasks=[])=>({revision,board,tasks,ui:{transitions:{todo:['in_progress','blocked','cancelled'],review:['done','in_progress']},priorities:['low','normal','high','urgent']}})
const response = (data,status=200)=>({ok:status>=200&&status<300,status,json:async()=>data})
const deferred = ()=>{let resolve;const promise=new Promise(done=>{resolve=done});return {promise,resolve}}
const makeClient = options => client.createBoardClient({timeoutMs:100,pollMs:10000,...options})

test('bundle keeps shared panel identity and only needs slots',async()=>{
 assert.equal((await import('../src/client/panel-id.js')).PANEL_ID,PANEL_ID)
 assert.equal(name,'task-board');assert.deepEqual(inject,['slots'])
})
test('only the development-card owned child slot is registered',()=>{
 const registrations=[],injections=[]
 apply({slots:{inject:(slot,fn)=>{injections.push(slot);fn()},register:(entry,component)=>registrations.push({entry,component})}})
 assert.deepEqual(injections,['development.iteration.tasks'])
 assert.deepEqual(registrations.map(r=>r.entry.name),['development.iteration.tasks'])
 assert.equal(typeof registrations[0].component,'function')
})
test('missing state stays distinct from empty state',()=>{
 assert.match(textOf(render.renderBoard(view.toBoardView(null))),/数据不可用/)
 const empty=render.BoardPanelView(document())
 assert.equal(empty.props['data-phase'],'empty')
 assert.equal(flatten(empty).filter(n=>n.props?.['data-column']).length,3)
 assert.equal(render.BoardPanelView(null).props['data-task-board-panel'],'loading')
})
test('three focused columns merge display statuses and keep blocked visible',()=>{
 const doc=document(2,[task('a',{status:'backlog',column:'backlog'}),task('b'),task('c',{status:'blocked',column:'blocked'}),task('d',{status:'review',column:'review'})])
 const tree=render.BoardPanelView(doc)
 const columns=flatten(tree).filter(n=>n.props?.['data-column'])
 assert.deepEqual(columns.map(n=>n.props['data-column']),['next','active','review'])
 assert.deepEqual(columns.map(n=>n.props['data-count']),[2,1,1])
 assert.match(textOf(tree),/已阻塞/)
 assert.equal(render.S.strip.overflowX,undefined)
 assert.match(render.S.strip.gridTemplateColumns,/min\(100%/)
})
test('title/status/assignee are visible; id and version move into opened details',()=>{
 const doc=document(1,[task('task_abcd',{title:'修复预览',version:4,assignee:'研发'})])
 const closed=render.BoardPanelView(doc)
 assert.match(textOf(closed),/修复预览.*待办.*研发/)
 assert.doesNotMatch(textOf(closed),/task_abcd|v4/)
 const opened=render.BoardPanelView(doc,{selected:{id:'task_abcd',version:4},editTitle:'修复预览'})
 assert.match(textOf(opened),/task_abcd · v4/)
})
test('ended tasks are inside collapsed native details, not extra columns',()=>{
 const tree=render.BoardPanelView(document(1,[task('done',{status:'done',column:'done'}),task('cancel',{status:'cancelled',column:'cancelled'})]))
 const details=flatten(tree).find(n=>n.props?.['data-task-history'])
 assert.equal(details.type,'details');assert.equal(details.props.open,undefined)
 assert.match(textOf(details),/已结束（2）/)
})
test('state actions come from server table, never a duplicated transition policy',()=>{
 const doc=document(1,[task('a')]);doc.ui.transitions.todo=['review']
 const tree=render.BoardPanelView(doc,{selected:{id:'a',version:1},editTitle:'任务 a'})
 const actions=flatten(tree).filter(n=>n.props?.['data-task-action'])
 assert.deepEqual(actions.map(n=>n.props['data-task-action']),['review'])
 assert.equal(client.transitionsFor({},'todo').length,0)
 assert.equal(view.canTransition,undefined)
 assert.deepEqual(Object.keys(view.toBoardView(doc)).sort(),['columns','phase','summary'])
})
test('non-create payloads require an explicit positive expectedVersion',()=>{
 assert.throws(()=>client.mutationRequest('move',{id:'a',toStatus:'review'}),{code:'VERSION_CONFLICT'})
 assert.throws(()=>client.mutationRequest('update',{id:'a',expectedVersion:0}),{code:'VERSION_CONFLICT'})
 assert.deepEqual(client.mutationRequest('move',{id:'a',expectedVersion:2,toStatus:'review'}),{action:'move',args:{id:'a',expectedVersion:2,toStatus:'review'}})
})
test('legacy client sends exact undo identity and retains history in its selected card', async()=>{
 const entry={id:'change-1',kind:'transition',from:{status:'review',version:1},to:{status:'done',version:2},at:'2026-10-26T00:00:00Z',actor:'human:web'};
 const current=task('undo-task',{status:'done',column:'done',version:2,statusHistory:[entry]});
 const doc=document(2,[current]);
 const calls=[];
 const c=makeClient({fetchImpl:async(url,options)=>{
  if(options?.method==='POST') {calls.push(JSON.parse(options.body));return response({ok:true,payload:{...current,status:'review',version:3}})}
  return response(doc)
 }});
 await c.load();
 const tree=render.BoardPanelView(doc,{selected:{id:current.id,version:2},editTitle:current.title,onAction:(action,args)=>{calls.push({action,args})}});
 const undo=flatten(tree).find(n=>n.type==='button'&&textOf(n)==='撤销这次状态变更');
 assert.ok(undo);assert.equal(undo.props.disabled,false);undo.props.onClick();
 assert.deepEqual(calls.pop(),{action:'undo',args:{id:current.id,expectedVersion:2,changeId:entry.id}});
 const args={id:current.id,expectedVersion:2,changeId:entry.id};
 assert.equal((await c.mutate('undo',args)).ok,true);
 assert.deepEqual(calls,[{action:'undo',args}]);c.dispose();
 assert.throws(()=>client.mutationRequest('undo',{id:current.id,changeId:entry.id}),{code:'VERSION_CONFLICT'});
})
test('status and title actions carry the opened version, not silently upgraded revision',()=>{
 let observed
 const doc=document(1,[task('a',{version:3})])
 const tree=render.BoardPanelView(doc,{selected:{id:'a',version:3},editTitle:'新标题',onAction:(...args)=>{observed=args}})
 const move=flatten(tree).find(n=>n.props?.['data-task-action']==='in_progress')
 move.props.onClick();assert.deepEqual(observed,['move',{id:'a',expectedVersion:3,toStatus:'in_progress'}])
 const form=flatten(tree).find(n=>n.type==='form')
 form.props.onSubmit({preventDefault(){}})
 assert.deepEqual(observed,['update',{id:'a',expectedVersion:3,patch:{title:'新标题',description:''}}])
 const stale=render.BoardPanelView(document(2,[task('a',{version:4})]),{selected:{id:'a',version:3},editTitle:'新标题'})
 assert.equal(flatten(stale).find(n=>n.props?.['data-task-action']).props.disabled,true)
 assert.match(textOf(stale),/任务已更新/)
})
test('an acknowledged own mutation advances the matching selection and title for the next action',()=>{
 const selected={id:'a',version:1}
 const next=client.acknowledgeSelection(selected,'旧标题',{ok:true,payload:task('a',{version:2,title:'确认标题'})})
 assert.deepEqual(next,{selected:{id:'a',version:2},editTitle:'确认标题'})
 let observed
 const doc=document(2,[task('a',{version:2,title:'确认标题'})])
 const tree=render.BoardPanelView(doc,{...next,onAction:(...args)=>{observed=args}})
 const move=flatten(tree).find(n=>n.props?.['data-task-action']==='in_progress')
 assert.equal(Boolean(move.props.disabled),false)
 move.props.onClick();assert.equal(observed[1].expectedVersion,2)
})
test('external read updates and unknown or failed results do not advance selection',()=>{
 const selected={id:'a',version:1}
 for(const result of [undefined,{doc:document(2,[task('a',{version:2})])},{ok:false,error:{code:'VERSION_CONFLICT'},payload:task('a',{version:2})},{ok:false,unknown:true},{ok:true,unknown:true,payload:task('a',{version:2})}]){
  const next=client.acknowledgeSelection(selected,'草稿',result)
  assert.equal(next.selected,selected);assert.equal(next.editTitle,'草稿')
 }
})
test('late acknowledgement never changes a different current selection or downgrades its version',()=>{
 const selected={id:'b',version:3}
 for(const payload of [task('a',{version:4}),task('b',{version:2}),task('b',{version:0}),task('b',{version:1.5}),task('b',{version:true}),null]){
  assert.equal(client.acknowledgeSelection(selected,'当前草稿',{ok:true,payload}).selected,selected)
 }
})
test('a GET newer than the acknowledged mutation still leaves details stale',()=>{
 const next=client.acknowledgeSelection({id:'a',version:1},'旧标题',{ok:true,payload:task('a',{version:2,title:'已确认'})})
 const tree=render.BoardPanelView(document(3,[task('a',{version:3})]),next)
 assert.equal(next.selected.version,2)
 assert.equal(flatten(tree).find(n=>n.props?.['data-task-action']).props.disabled,true)
 assert.match(textOf(tree),/任务已更新/)
})
test('network controller loads real document and does not regress on out-of-order revision',async()=>{
 const first=deferred(),second=deferred();let count=0
 const control=makeClient({fetchImpl:()=>++count===1?first.promise:second.promise})
 const a=control.load(),b=control.load()
 await Promise.resolve();second.resolve(response(document(8,[task('new')])));await b
 first.resolve(response(document(7,[task('old')])));await a
 assert.equal(control.getSnapshot().doc.revision,8)
 assert.equal(control.getSnapshot().doc.tasks[0].id,'new');control.dispose()
})
test('failed reads retain old data with explicit stale/error state; fresh failure never creates empty board',async()=>{
 let count=0
 const control=makeClient({fetchImpl:async()=>++count===1?response(document(3,[task('a')])):Promise.reject(new Error('offline'))})
 await control.load();await control.load()
 assert.equal(control.getSnapshot().doc.revision,3)
 assert.equal(control.getSnapshot().errorCode,'NETWORK_ERROR')
 const empty=makeClient({fetchImpl:async()=>{throw new Error('offline')}})
 await empty.load();assert.equal(empty.getSnapshot().doc,null);assert.ok(empty.getSnapshot().error)
 control.dispose();empty.dispose()
})
test('mutation uses JSON human UI channel, follows success with GET, and preserves expectedVersion',async()=>{
 const calls=[]
 const control=makeClient({fetchImpl:async(url,init)=>{calls.push({url,init});return response(url.endsWith('/action')?{ok:true,payload:task('a')}:document(calls.length))}})
 await control.load();await control.mutate('move',{id:'a',expectedVersion:2,toStatus:'review'})
 assert.equal(calls[1].url,'/api/task-board/action')
 assert.equal(calls[1].init.headers['content-type'],'application/json')
 assert.equal(calls[1].init.credentials,'same-origin')
 assert.deepEqual(JSON.parse(calls[1].init.body),{action:'move',args:{id:'a',expectedVersion:2,toStatus:'review'}})
 assert.equal(calls[2].url,'/api/task-board/board');assert.match(control.getSnapshot().notice,/任务已更新/);control.dispose()
})
test('server version conflict is translated and reloaded, with no second POST',async()=>{
 const calls=[]
 const control=makeClient({fetchImpl:async(url)=>{calls.push(url);return url.endsWith('/action')?response({ok:false,error:{code:'VERSION_CONFLICT'}},409):response(document(calls.length))}})
 await control.load();const result=await control.mutate('update',{id:'a',expectedVersion:1,patch:{title:'b'}})
 assert.equal(result.error.code,'VERSION_CONFLICT');assert.match(control.getSnapshot().notice,/其他操作更新/)
 assert.equal(calls.filter(url=>url.endsWith('/action')).length,1);assert.equal(calls.length,3);control.dispose()
})
test('unknown mutation response reconciles via GET and cannot silently retry',async()=>{
 const calls=[]
 const control=makeClient({fetchImpl:async(url)=>{calls.push(url);if(url.endsWith('/action'))throw new Error('response lost');return response(document(calls.length))}})
 await control.load();const result=await control.mutate('create',{title:'新任务'})
 assert.equal(result.unknown,true);assert.equal(control.getSnapshot().uncertain,true)
 assert.match(control.getSnapshot().notice,/不会自动重试/)
 const again=await control.mutate('create',{title:'新任务'});assert.equal(again.blocked,true)
 assert.equal(calls.filter(url=>url.endsWith('/action')).length,1)
 control.acknowledge();assert.equal(control.getSnapshot().uncertain,false);control.dispose()
})
test('fetch deadline is bounded even when fetch ignores AbortSignal',async()=>{
 const control=makeClient({timeoutMs:10,fetchImpl:()=>new Promise(()=>{})})
 await control.load();assert.equal(control.getSnapshot().errorCode,'READ_TIMEOUT');assert.equal(control.getSnapshot().loading,false);control.dispose()
})
test('SSE and fallback poll are cleaned on unmount; aborted reads cannot publish',async()=>{
 let stream,closeCount=0,fetchSignal,reads=0,events=0
 class FakeEvents{constructor(url){assert.equal(url,'/api/task-board/watch');stream=this}addEventListener(name,fn){assert.equal(name,'revision');this.revision=fn}close(){closeCount++}}
 const control=makeClient({EventSourceImpl:FakeEvents,pollMs:5,fetchImpl:(_url,init)=>{reads++;fetchSignal=init.signal;return new Promise(()=>{})}})
 control.subscribe(()=>events++);control.start();await Promise.resolve();await Promise.resolve()
 assert.equal(reads,1);stream.revision();await Promise.resolve();await Promise.resolve();assert.equal(reads,2)
 const before=events;control.dispose();assert.equal(closeCount,1);assert.equal(fetchSignal.aborted,true)
 await new Promise(resolve=>setTimeout(resolve,15));assert.equal(reads,2);assert.equal(events,before)
})
test('empty/missing declarations never invent transition buttons; conflict/WIP messages are human-readable',()=>{
 const noPolicy=document(1,[task('a')]);delete noPolicy.ui
 const tree=render.BoardPanelView(noPolicy,{selected:{id:'a',version:1},editTitle:'任务 a'})
 assert.equal(flatten(tree).filter(n=>n.props?.['data-task-action']).length,0)
 assert.match(textOf(tree),/未取得可用状态/)
 for(const code of ['VERSION_CONFLICT','ILLEGAL_TRANSITION','ACTIVE_LIMIT','WIP_LIMIT'])assert.doesNotMatch(client.describeError(code),/UNKNOWN_ERROR/)
 for(const [code,action] of Object.entries({AUTH_REQUIRED:/重新连接/,AUTH_UNAVAILABLE:/稍后重新连接/,FORBIDDEN:/已认证/,BOARD_IO:/重试读取/,BOARD_FILE_CORRUPT:/备份.*不会自动重建空板/,BOARD_LOCK_BUSY:/稍后刷新/})){
  const message=client.describeError(code);assert.match(message,action);assert.equal(message.includes(code),false);assert.doesNotMatch(message,/\/Users\/|token|api.key/i)
 }
 assert.equal(client.describeError('INTERNAL_PATH_OR_SECRET').includes('INTERNAL_PATH_OR_SECRET'),false)
 const source=readFileSync(new URL('../src/client/index.js',import.meta.url),'utf8')
 for(const forbidden of ['sidebar.footer.action','sidebar.right.pane.tab','sessions.scope','clipboard','setDraft','__prefillInstruction'])assert.equal(source.includes(forbidden),false,forbidden)
})
