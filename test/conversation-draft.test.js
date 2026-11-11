import test from 'node:test'
import assert from 'node:assert/strict'
import {loadClientBundle,flatten,textOf} from './client-loader.js'
const {__client:c,__render:r}=loadClientBundle()
const storage=()=>{const values=new Map();return {getItem:k=>values.get(k)??null,setItem:(k,v)=>values.set(k,v),removeItem:k=>values.delete(k),values}}
const make=()=>c.createConversationDraftStore({storage:storage()})
const say=(s,id,text,description='',version=1)=>{s.input(id,text,description,version);s.revise(id,description,version);return s.get(id)}

test('vague feedback keeps exact original wording and leaves unstated facts empty',()=>{
 const s=make(),raw='这个页面我看不懂，下一步在哪里？\n<script>只是原话</script>'
 const d=say(s,'A',raw,'原描述\n保留')
 assert.deepEqual(d.utterances,[raw]);assert.equal(d.fields.check,'');assert.equal(d.fields.result,'');assert.equal(d.fields.scope,'')
 assert.equal(d.baseDescription,'原描述\n保留');assert.ok(c.buildConversationDescription(d).includes(raw))
 assert.equal(s.getSnapshot().changes.some(x=>x.kind==='saved'),false)
})
test('scope correction replaces the same field and keeps both source utterances',()=>{
 const s=make();say(s,'A','范围：改全部页面');const d=say(s,'A','不是全部页面，只改首页')
 assert.equal(d.fields.scope,'不是全部页面，只改首页');assert.equal(d.utterances.length,2)
 assert.equal(s.getSnapshot().changes.at(-1).kind,'changed');assert.equal(Object.keys(s.getSnapshot().drafts).length,1)
 const text=s.apply('A','');assert.equal(s.apply('A',text),text);assert.equal(text.match(/本次对话草稿/g).length,1)
})
test('examples, speculative scope and questions cannot become asserted scope or acceptance',()=>{
 for(const text of ['比如只改首页','可能只改首页就好了','能不能只改首页','只改首页？','如果只改首页','是否只改首页']){
  const s=make(),d=say(s,'A',text);assert.equal(d.fields.scope,'',text);assert.ok(d.fields.unknown.includes(text.replace('？','')));assert.equal(d.fields.check,'')
 }
})
test('withdrawal affects only the candidate and cannot grant or cancel actual execution',()=>{
 const s=make();say(s,'A','范围：改首页');say(s,'B','问题：另一项工作');const b=s.get('B')
 const d=say(s,'A','先别做，只是举例');assert.equal(d.withdrawn,true);assert.equal(s.get('B'),b)
 assert.equal(c.buildConversationDescription(d),null);assert.throws(()=>s.apply('A',''),/WITHDRAWN_DRAFT/)
 assert.equal(say(s,'A','那先改首页').withdrawn,true);assert.match(s.getSnapshot().changes.find(x=>x.kind==='withdrawn').text,/执行状态未改变/)
})
test('negated withdrawal, withdrawal questions and narrower scope do not retract a candidate',()=>{
 for(const text of ['不要撤回这个想法','要不要撤回？','先别做全部，只做首页','我是在说撤回功能']){
  const s=make();say(s,'A','问题：原有候选');assert.equal(say(s,'A',text).withdrawn,false,text)
 }
 for(const text of ['先别做','先别做，只是举例。','只是举例','撤回当前草稿'])assert.equal(say(make(),'A',text).withdrawn,true,text)
})
test('task switching and newer corrections reject late transcripts including switch-away-and-back',()=>{
 const s=make();s.select('A');say(s,'A','原话');const a=s.capture('A','')
 s.select('B');const b=s.get('B');assert.deepEqual(s.accept(a,'迟到文字',''),{ok:false,pending:{target:'A',text:'迟到文字'}});assert.equal(s.getSnapshot().drafts.B,undefined)
 s.select('A');assert.equal(s.accept(a,'迟到文字','').ok,false)
 const current=s.capture('A','');say(s,'A','不是全部页面，只改首页');assert.equal(s.accept(current,'旧范围','').ok,false)
 const fresh=s.capture('A','');assert.equal(s.accept(fresh,'补充文字','').ok,true);assert.equal(s.get('A').input,'补充文字');assert.equal(b.utterances.length,0)
})
test('manual description changes block overwriting and explicit rebase retains provenance',()=>{
 const s=make();say(s,'A','问题：找不到下一步','正式描述',2);const applied=s.apply('A','正式描述')
 s.editor('A',applied+'\n手动补充');assert.throws(()=>s.apply('A',applied+'\n手动补充'),/DRAFT_CHANGED/)
 s.rebase('A','当前正式版本',3);assert.equal(s.get('A').baseVersion,3);assert.deepEqual(s.get('A').utterances,['问题：找不到下一步'])
 assert.ok(s.apply('A','当前正式版本').startsWith('当前正式版本'))
})
test('session refresh restores drafts and summary per task and deletion removes only requested data',()=>{
 const data=storage(),s=c.createConversationDraftStore({storage:data});say(s,'A','问题：原话 A','正式 A',3);say(s,'B','范围：只做 B','正式 B',4)
 const applied=s.apply('A','正式 A');s.correctSummary('补充：还需要核实收益');s.title('新任务标题')
 const restored=c.createConversationDraftStore({storage:data});assert.equal(restored.get('A').editorDescription,applied);assert.equal(restored.get('B').baseVersion,4)
 assert.equal(restored.getSnapshot().summaryCorrection,'补充：还需要核实收益');assert.equal(restored.getSnapshot().newTitle,'新任务标题')
 restored.clear('A');assert.equal(restored.getSnapshot().drafts.A,undefined);assert.ok(restored.getSnapshot().drafts.B)
 restored.clearAll();assert.equal(data.values.size,0);assert.equal(c.createConversationDraftStore({storage:data}).getSnapshot().changes.length,0)
})
test('corrupt storage is not silently overwritten and can be explicitly deleted',()=>{
 for(const raw of ['{broken',JSON.stringify({schemaVersion:1,drafts:{},changes:[{}],summaryCorrection:'',newTitle:''})]){
  const data=storage();data.setItem('draft',raw);const s=c.createConversationDraftStore({storage:data,key:'draft'});assert.match(s.getSnapshot().storageNotice,/未覆盖/)
  say(s,'A','新文字');assert.equal(data.getItem('draft'),raw);s.clearAll();assert.equal(data.getItem('draft'),null)
 }
})
test('quota failure reports memory-only mode and retains text without truncating',()=>{
 const data={getItem:()=>null,setItem:()=>{throw Error('quota')},removeItem(){}};const s=c.createConversationDraftStore({storage:data})
 assert.equal(say(s,'A','完整原话').utterances[0],'完整原话');assert.match(s.getSnapshot().storageNotice,/刷新可能丢失/)
})
test('long descriptions fail closed instead of truncating and editing an unknown field is rejected',()=>{
 const s=make();say(s,'A','长'.repeat(8192));assert.throws(()=>s.apply('A',''),/DESCRIPTION_TOO_LONG/);assert.equal(s.get('A').utterances[0].length,8192)
 assert.throws(()=>s.input('B','长'.repeat(8193)),/DRAFT_LIMIT/);assert.throws(()=>s.edit('A','executionAuthorized','true'),/DRAFT_LIMIT/)
})
test('acknowledged saves migrate a new draft to the real task id without inventing execution',()=>{
 const s=make();say(s,'new','问题：保存后仍先核对');const text=s.apply('new','')
 s.saved('new',{id:'task-real',version:1,description:text},text)
 assert.equal(s.getSnapshot().drafts.new,undefined);assert.equal(s.get('task-real').baseVersion,1)
 assert.ok(s.getSnapshot().changes.every(x=>x.target==='task-real'));assert.match(s.getSnapshot().changes.at(-1).text,/未派发执行/)
 assert.equal(s.get('task-real').lastSavedDescription,text)
})
test('hand corrections and input provenance are reflected as text, never executable HTML',()=>{
 const s=make();say(s,'A','问题：看不懂');s.edit('A','scope','<img src=x onerror=alert(1)>');s.correctSummary('这是补充，不是授权')
 const tree=r.ConversationChanges({store:s,snapshot:s.getSnapshot()});assert.match(textOf(tree),/手动更正 范围/);assert.equal(flatten(tree).some(x=>x.props?.dangerouslySetInnerHTML),false)
 assert.match(textOf(tree),/其他入口的实际执行状态未查询/)
})
test('edit card reuses the exact expected version and existing save action with the new assistant present',()=>{
 let called;const card={id:'A',title:'原任务',description:'正式描述',version:2,dependsOn:[]},s=make()
 const tree=r.CardView(card,{selected:{id:'A',version:2},editTitle:'原任务',editDescription:'仅草稿',draftStore:s,onAction:(...args)=>{called=args}})
 assert.ok(flatten(tree).some(x=>x.type===r.ConversationDraftAssistant&&x.props.target==='A'))
 flatten(tree).find(x=>x.type==='form').props.onSubmit({preventDefault(){}})
 assert.deepEqual(called,['update',{id:'A',expectedVersion:2,patch:{title:'原任务',description:'仅草稿'}}])
})
test('manual typing coalesces one field edit and a committed save stays acknowledged at the summary cap',()=>{
 const s=make();say(s,'A','原话');for(let i=1;i<=200;i++)s.edit('A','scope','字'.repeat(i))
 assert.equal(s.getSnapshot().changes.length,2);assert.equal(s.get('A').fields.scope.length,200)
 const data=storage(),capped={...s.getSnapshot(),changes:Array.from({length:180},()=>({target:'A',kind:'changed',text:'已记录'}))};delete capped.storageNotice
 data.setItem('cap',JSON.stringify(capped));const full=c.createConversationDraftStore({storage:data,key:'cap'});full.saved('A',{id:'A',version:2,description:'已保存'},'')
 assert.equal(full.get('A').baseVersion,2);assert.equal(full.getSnapshot().changes.at(-1).kind,'saved');assert.match(full.getSnapshot().storageNotice,/正式任务已保存/)
})
