import test from 'node:test'
import assert from 'node:assert/strict'
import {loadClientBundle,flatten,textOf} from './client-loader.js'
const {__client:client,__render:render,__view:view}=loadClientBundle()
const deferred=()=>{let resolve;const promise=new Promise(r=>{resolve=r});return {resolve,promise}}
const context=id=>({taskId:id,goal:'原目标 '+id,scope:'原范围',constraints:['原限制'],acceptance:['原验收'],stopWhen:'停止',budget:['预算'],sessionIds:['session-'+id],hasDelivery:true,source:'development-cycle'})
const response=(data,status=200)=>({ok:status===200,status,json:async()=>data})
const card=(id,extra={})=>view.toCard({id,title:'任务 '+id,status:'todo',version:1,dependsOn:[],...extra})
test('keyboard-native title links a focusable labelled region and legacy absence remains explicit',()=>{
 let selected,closed;const c=card('a'),tree=render.CardView(c,{selected:{id:'a',version:1},editTitle:c.title,onSelect:x=>{selected=x},onClose:id=>{closed=id}}),nodes=flatten(tree);
 const title=nodes.find(n=>n.props?.['aria-label']==='查看任务：任务 a'),region=nodes.find(n=>n.props?.role==='region');
 assert.equal(title.type,'button');title.props.onClick();assert.equal(selected.id,'a');assert.equal(title.props['aria-controls'],region.props.id);assert.equal(region.props['aria-labelledby'],title.props.id);assert.equal(region.props.tabIndex,-1);
 region.props.onKeyDown({key:'Escape',preventDefault(){}});assert.equal(closed,'a');assert.match(textOf(tree),/未填写描述/);assert.equal(nodes.find(n=>n.type==='textarea').props.maxLength,8192);
})
test('plain multiline description is submitted with the exact selected version',()=>{
 let observed;const c=card('a',{description:'第一行\n<script>text</script>'}),tree=render.CardView(c,{selected:{id:'a',version:1},editTitle:'新标题',editDescription:'新\n描述',onAction:(...args)=>{observed=args}});
 assert.match(textOf(tree),/第一行\n<script>text<\/script>/);assert.equal(flatten(tree).some(n=>n.props?.dangerouslySetInnerHTML),false);
 flatten(tree).find(n=>n.type==='form').props.onSubmit({preventDefault(){}});assert.deepEqual(observed,['update',{id:'a',expectedVersion:1,patch:{title:'新标题',description:'新\n描述'}}]);
})
test('late A context cannot replace B and the old transport is aborted',async()=>{
 const a=deferred(),b=deferred(),calls=[],control=client.createTaskContextClient({fetchImpl:(url,init)=>{calls.push({url,init});return url.endsWith('=A')?a.promise:b.promise;}});
 const pa=control.select('A');await Promise.resolve();const pb=control.select('B');await Promise.resolve();assert.equal(calls[0].init.signal.aborted,true);
 b.resolve(response({ok:true,context:context('B')}));await pb;a.resolve(response({ok:true,context:context('A')}));await pa;
 assert.equal(control.getSnapshot().context.taskId,'B');assert.equal(calls[1].init.credentials,'same-origin');control.dispose();
})
test('missing service, wrong task and timeout never substitute latest-task context',async()=>{
 for(const [fetchImpl,phase] of [[async()=>response({},404),'unlinked'],[async()=>response({ok:true,context:context('OTHER')}),'unavailable'],[()=>new Promise(()=>{}),'unavailable']]){
  const c=client.createTaskContextClient({fetchImpl,timeoutMs:5});await c.select('A');assert.equal(c.getSnapshot().phase,phase);assert.equal(c.getSnapshot().context,null);c.dispose();
 }
})
test('read-only project requirements and delivery event carry only the exact task id',()=>{
 const tree=render.ProjectContextView({taskId:'A',phase:'ready',context:context('A')},'A');assert.match(textOf(tree),/原项目要求（只读）/);assert.match(textOf(tree),/原验收/);assert.equal(flatten(tree).some(n=>['input','textarea'].includes(n.type)),false);
 let event;class Event{constructor(type,init){this.type=type;this.detail=init.detail}}
 assert.equal(client.openTaskDelivery('A',{CustomEvent:Event,dispatchEvent:e=>{event=e}}),true);assert.equal(event.type,'dsh-development-task-open');assert.deepEqual(event.detail,{taskId:'A'});
})
test('disposed detail request cannot publish a late response',async()=>{
 const late=deferred(),c=client.createTaskContextClient({fetchImpl:()=>late.promise});let writes=0;c.subscribe(()=>writes++);const pending=c.select('A');await Promise.resolve();c.dispose();const count=writes;late.resolve(response({ok:true,context:context('A')}));await pending;assert.equal(writes,count);
})
