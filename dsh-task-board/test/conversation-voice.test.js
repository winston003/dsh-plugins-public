import test from 'node:test'
import assert from 'node:assert/strict'
import {loadClientBundle} from './client-loader.js'
const bundle=loadClientBundle(),{__client:c}=bundle
const deferred=()=>{let resolve;const promise=new Promise(r=>{resolve=r});return {promise,resolve}}
const catalog=()=>({selection:{providerId:'sensevoice-local',language:'auto'},providers:[{id:'sensevoice-local',location:'host-local',preparation:{phase:'standby'}}],maxAudioBytes:4096,maxDurationSeconds:120})
function fixture(t,{catalogValue=catalog(),catalogError=false,startError,startHook,transcribeHook}={}){
 const values=new Map(),storage={getItem:k=>values.get(k)??null,setItem:(k,v)=>values.set(k,v),removeItem:k=>values.delete(k)}
 const store=c.createConversationDraftStore({storage});store.select('A')
 const calls={catalog:0,start:0,stop:0,dispose:0,transcribe:[]};let description='正式描述'
 const remote={async catalog(){calls.catalog++;if(catalogError)throw Error('not connected');return {ok:true,value:catalogValue}},async transcribe(body,signal){calls.transcribe.push({body,signal});return transcribeHook?transcribeHook(body,signal):{ok:true,value:{text:'不是全部页面，只改首页'}}}}
 const recording={async start(){calls.start++;if(startError)throw startError;if(startHook)await startHook()},async stop(){calls.stop++;return new Uint8Array([1,2,3])},async dispose(){calls.dispose++}}
 const voice=c.createConversationVoiceClient({store,target:'A',version:7,getDescription:()=>description,remote:()=>remote,observe:()=>()=>{},createRecording:()=>recording,encode:()=> 'AUDIO-FIXTURE-ONLY',revise:()=>c.reviseConversationTarget(store,'A',description,7,text=>{description=text})})
 t.after(()=>voice.dispose())
 return {store,voice,values,calls,getDescription:()=>description,setDescription:value=>{description=value}}
}
test('local recognition updates the captured task draft and summary without saving or dispatching',async t=>{
 const f=fixture(t);assert.equal(f.calls.start,0);await f.voice.refresh();assert.equal(f.voice.getSnapshot().phase,'ready');assert.equal(f.calls.start,0)
 await f.voice.start();assert.equal(f.voice.getSnapshot().phase,'recording');assert.equal(await f.voice.stop(),true)
 assert.deepEqual(f.store.get('A').utterances,['不是全部页面，只改首页']);assert.equal(f.store.get('A').baseVersion,7);assert.equal(f.store.get('A').fields.scope,'不是全部页面，只改首页')
 assert.equal(f.calls.transcribe.length,1);assert.deepEqual(f.calls.transcribe[0].body,{audioBase64:'AUDIO-FIXTURE-ONLY',providerId:'sensevoice-local',language:'auto'})
 assert.ok(f.calls.dispose>0);assert.ok(f.store.getSnapshot().changes.every(x=>x.kind!=='saved'))
 for(const value of f.values.values())assert.equal(value.includes('AUDIO-FIXTURE-ONLY'),false)
})
test('typed wording waiting to be added survives a voice result, which remains visibly pending',async t=>{
 const f=fixture(t);f.store.input('A','还没有加入草稿的文字','正式描述',7);
 await f.voice.refresh();await f.voice.start();assert.equal(await f.voice.stop(),false);
 assert.equal(f.store.get('A').input,'还没有加入草稿的文字');assert.deepEqual(f.store.get('A').utterances,[]);
 assert.equal(f.voice.getSnapshot().pending,'不是全部页面，只改首页');assert.match(f.voice.getSnapshot().notice,/原话框有未加入的文字/);
 assert.equal(f.getDescription(),'正式描述');assert.equal(f.store.getSnapshot().changes.some(x=>x.kind==='saved'),false);
})
test('unknown, unprepared and cloud recognizers cannot acquire a microphone or upload audio',async t=>{
 for(const value of [{...catalog(),providers:[]},{...catalog(),providers:[{id:'sensevoice-local',location:'cloud',preparation:{phase:'ready'}}]},{...catalog(),providers:[{id:'sensevoice-local',location:'host-local',preparation:{phase:'unprepared'}}]}]){
  const f=fixture(t,{catalogValue:value});await f.voice.refresh();assert.equal(f.voice.getSnapshot().phase,'unavailable');assert.equal(await f.voice.start(),false);assert.equal(f.calls.start,0);assert.equal(f.calls.transcribe.length,0)
 }
 const failed=fixture(t,{catalogError:true});await failed.voice.refresh();assert.equal(failed.voice.getSnapshot().phase,'unavailable');assert.equal(failed.calls.start,0)
})
test('permission refusal releases capture and leaves existing task text and drafts intact',async t=>{
 const f=fixture(t,{startError:{kind:'permission'}});await f.voice.refresh();assert.equal(await f.voice.start(),false)
 assert.match(f.voice.getSnapshot().notice,/权限未获允许/);assert.equal(f.calls.transcribe.length,0);assert.equal(f.store.getSnapshot().drafts.A,undefined);assert.ok(f.calls.dispose>0)
})
test('cancel during a late microphone permission result never starts transcription',async t=>{
 const gate=deferred(),f=fixture(t,{startHook:()=>gate.promise});await f.voice.refresh();const starting=f.voice.start();await f.voice.cancel();gate.resolve();assert.equal(await starting,false)
 assert.equal(f.calls.transcribe.length,0);assert.equal(f.store.getSnapshot().drafts.A,undefined);assert.ok(f.calls.dispose>0)
})
test('cancelled or disposed transcription cannot apply a late result',async t=>{
 for(const action of ['cancel','dispose']){
  const gate=deferred(),f=fixture(t,{transcribeHook:()=>gate.promise});await f.voice.refresh();await f.voice.start();const stopping=f.voice.stop();await new Promise(r=>setImmediate(r))
  await f.voice[action]();assert.equal(f.calls.transcribe[0].signal.aborted,true);gate.resolve({ok:true,value:{text:'旧文字'}});assert.equal(await stopping,false);assert.equal(f.store.getSnapshot().drafts.A,undefined)
 }
})
test('task changes and newer corrections retain a late transcript without overwriting either draft',async t=>{
 for(const change of ['task','correction','description']){
  const gate=deferred(),f=fixture(t,{transcribeHook:()=>gate.promise});await f.voice.refresh();await f.voice.start();const stopping=f.voice.stop();await new Promise(r=>setImmediate(r))
  if(change==='task')f.store.select('B')
  if(change==='correction'){f.store.input('A','范围：只做页尾','正式描述',7);f.store.revise('A','正式描述',7)}
  if(change==='description')f.setDescription('手动修改的描述')
  gate.resolve({ok:true,value:{text:'旧范围'}});assert.equal(await stopping,false);assert.equal(f.voice.getSnapshot().pending,'旧范围');assert.equal(f.store.getSnapshot().drafts.B,undefined)
  assert.equal(f.store.get('A').utterances.includes('旧范围'),false)
 }
})
test('recognition failure releases audio and preserves the text input path',async t=>{
 const f=fixture(t,{transcribeHook:async()=>({ok:false,error:{code:'speech/transcription-failed'}})});await f.voice.refresh();await f.voice.start();assert.equal(await f.voice.stop(),false)
 assert.match(f.voice.getSnapshot().notice,/已有内容保留/);assert.equal(f.store.getSnapshot().drafts.A,undefined);assert.ok(f.calls.dispose>0)
 f.store.input('A','文字仍然可用','正式描述',7);f.store.revise('A','正式描述',7);assert.deepEqual(f.store.get('A').utterances,['文字仍然可用'])
})
test('the reused native encoder emits canonical mono PCM16 WAV without retaining audio',()=>{
 const bytes=c.encodeWave(new Float32Array([-1,0,1])),view=new DataView(bytes.buffer)
 assert.equal(new TextDecoder().decode(bytes.subarray(0,4)),'RIFF');assert.equal(view.getUint32(24,true),16000);assert.equal(view.getUint16(22,true),1);assert.equal(view.getUint16(34,true),16)
 assert.equal(view.getInt16(44,true),-32768);assert.equal(view.getInt16(48,true),32767)
})

test('task board observes the existing speech service with both required injections and releases it on withdrawal',async t=>{
 let activate,cleanup;const calls={catalog:0,start:0};
 bundle.apply({inject(deps,fn){assert.deepEqual(deps,['remote','remote.speech']);activate=fn},slots:{inject(){}}});
 const store=c.createConversationDraftStore({storage:null});store.select('A');
 const voice=c.createConversationVoiceClient({store,target:'A',version:1,getDescription:()=>'',createRecording:()=>{calls.start++;throw Error('must be user initiated')}});t.after(()=>voice.dispose());
 await voice.refresh();assert.equal(voice.getSnapshot().phase,'unavailable');
 activate({remote:{speech:{async catalog(){calls.catalog++;return {ok:true,value:catalog()}}}},effect(fn){cleanup=fn()}});
 await new Promise(r=>setImmediate(r));assert.equal(voice.getSnapshot().phase,'ready');assert.equal(calls.start,0);assert.equal(calls.catalog,1);
 cleanup();await new Promise(r=>setImmediate(r));assert.equal(voice.getSnapshot().phase,'unavailable');assert.equal(calls.start,0);
});

test('voice withdrawal uses the same revision path as text and only restores an unsaved applied description',async t=>{
 const f=fixture(t,{transcribeHook:async()=>({ok:true,value:{text:'先别做，只是举例'}})});
 const s=f.store;s.input('A','只改首页','正式描述',7);s.revise('A','正式描述',7);const applied=s.apply('A','正式描述');f.setDescription(applied);
 await f.voice.refresh();await f.voice.start();assert.equal(await f.voice.stop(),true);assert.equal(f.getDescription(),'正式描述');assert.equal(s.get('A').withdrawn,true);assert.equal(s.get('A').utterances.length,2);
 const saved=c.createConversationDraftStore({storage:null});saved.select('A');saved.input('A','只改首页','正式描述',7);saved.revise('A','正式描述',7);const submitted=saved.apply('A','正式描述');saved.saved('A',{id:'A',description:submitted,version:8},submitted);saved.input('A','先别做，只是举例',submitted,8);let changes=0;c.reviseConversationTarget(saved,'A',submitted,8,()=>{changes++});assert.equal(changes,0);assert.equal(saved.get('A').lastSavedDescription,submitted);
});
