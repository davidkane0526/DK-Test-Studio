'use strict';
const assert=require('node:assert/strict'),test=require('node:test'),fs=require('node:fs'),path=require('node:path');
const read=name=>fs.readFileSync(path.join(__dirname,'../integrations/dkds-native',name),'utf8');
const plugin=read('plugin.js');
function section(source,start,end){
 const a=source.indexOf(start),b=source.indexOf(end,a);
 assert.ok(a>=0&&b>a,'production source section available');
 return source.slice(a,b);
}
const helper=section(plugin,'  function hotUpdateDraftsDirty(','  function prepareHotUpdate(');
const dirty=new Function(helper+'\nreturn hotUpdateDraftsDirty;')();
const maps=()=>({dc:new Map(),time:new Map(),timing:new Map(),stress:new Map(),field:new Map(),segment:new Map()});
test('actual panel render caches are clean, changed input and legacy/invalid drafts defer',()=>{
 const drafts=maps(),ws={};
 const dcDraft=new Function('dcDrafts',section(read('panel-dc.js'),'  function dcDraft(p){','  function redrawDc(')+'\nreturn dcDraft;')(drafts.dc);
 const stressDraft=new Function('stressDrafts',section(read('panel-dc.js'),'  function stressDraft(p){','  function commitStress')+'\nreturn stressDraft;')(drafts.stress);
 const timeDraft=new Function('timeDrafts','model',section(read('panel-time.js'),'  function timeDraft(p){','  function smuIntegrationPresets(')+'\nreturn timeDraft;')(drafts.time,{isLegacyNativeTime:()=>false});
 const plannedTimingDraft=new Function('timingDrafts',section(read('panel-pulse.js'),'  function plannedTimingDraft(p){','  function terminalInputRow(')+'\nreturn plannedTimingDraft;')(drafts.timing);
 // Real renderEditor initialization called unconditionally by renderPanel.
 const init=section(read('panel-editor.js'),'  function renderEditor(p,s){','   ws.parameterStatus=null;')+'\n}';
 const renderEditor=new Function('ws','closeTimeTimingTip','dcDraft','timeDraft','plannedTimingDraft',init+'\nreturn renderEditor;')(ws,()=>{},dcDraft,timeDraft,plannedTimingDraft);
 const pages=[
  {id:'dc',kind:'dc',dc:{start:0,stop:1,range:'auto'}},
  {id:'time',kind:'time',template:'smu-list-pulse',timing:{mode:'native-list',events:[{value:0}]},timeline:{turn:2}},
  {id:'pulse',kind:'pulse',timing:{steps:[{value:1}]},stress:{enabled:true,seconds:1}}];
 for(const p of pages)renderEditor(p,{pages});stressDraft(pages[2]);
 assert.ok(drafts.dc.size&&drafts.time.size&&drafts.timing.size&&drafts.stress.size);
 assert.equal(dirty({pages},drafts),false);
 drafts.dc.get('dc').settings={range:'auto',stop:1,start:0};assert.equal(dirty({pages},drafts),false);
 drafts.dc.get('dc').settings.stop=2;assert.equal(dirty({pages},drafts),true);
 assert.equal(pages[0].dc.stop,1);drafts.dc.get('dc').settings.stop=1;
 drafts.time.get('time').legacyPending=true;assert.equal(dirty({pages},drafts),true);delete drafts.time.get('time').legacyPending;
 drafts.time.get('time').legacyRanges={G:2};assert.equal(dirty({pages},drafts),true);delete drafts.time.get('time').legacyRanges;
 drafts.timing.get('pulse').settings.steps[0].value=2;assert.equal(dirty({pages},drafts),true);drafts.timing.get('pulse').settings.steps[0].value=1;
 drafts.stress.get('pulse').seconds=2;assert.equal(dirty({pages},drafts),true);drafts.stress.get('pulse').seconds=1;
 drafts.field.set('dc',new Map([['v',{value:'-'}]]));assert.equal(dirty({pages},drafts),true);drafts.field.clear();
 drafts.segment.set('dc',new Map());assert.equal(dirty({pages},drafts),false);
 drafts.dc.set('missing',{settings:{}});assert.equal(dirty({pages},drafts),true);
});
function restoreHarness(){
 let currentOwner={projectId:'A',tabId:'a'},fresh=true,load=()=>Promise.resolve(null),generation=1,rendered=0,logs=[];
 const code=section(plugin,'  async function restoreWorkspace(generation,retry){','  function patchStore(');
 const factory=new Function('ctx','owner','isCurrent','freshWorkspace','recovery','render','refreshData','recoveryLog',`
  let recoveryStopped=false,recoveryGeneration=1,activeRecovery=null,recoveryReady=false,recoveryFailed=false,recoveryPendingOtherProject=false,recoveryPendingOwner=null,recoveryRetryOrigin=null;
  const tr=(a,b)=>a;
  ${code}
  return {restoreWorkspace,active:()=>activeRecovery,state:()=>({recoveryReady,recoveryFailed,recoveryPendingOtherProject,recoveryPendingOwner}),generation:n=>recoveryGeneration=n};
 `);
 const h=factory({project:{current:()=>currentOwner},status:{set:()=>{}},ui:{dom:{}}},()=>currentOwner,o=>o.projectId===currentOwner.projectId&&o.tabId===currentOwner.tabId,()=>fresh,{loadDeferred:()=>load()},()=>{rendered++;},()=>{},e=>logs.push(e));
 return {...h,owner:o=>currentOwner=o,fresh:v=>fresh=v,load:f=>load=f,logs,rendered:()=>rendered};
}
test('actual recovery switches generation without latching cancellation or overwriting foreign snapshot',async()=>{
 const h=restoreHarness();let settle;
 h.load(()=>new Promise(resolve=>settle=resolve));
 const first=h.restoreWorkspace(1,false);
 h.owner({projectId:'B',tabId:'b'});h.active().controller.abort();settle(null);
 assert.equal(await first,'cancelled');assert.equal(h.state().recoveryFailed,false);assert.equal(h.state().recoveryReady,false);assert.equal(h.active(),null);
 h.generation(2);h.fresh(false);h.load(()=>Promise.resolve({projectId:'A',artifactIds:['synthetic']})); // must not restore or save
 assert.equal(await h.restoreWorkspace(2,true),'pending-other');
 assert.equal(h.state().recoveryReady,false);assert.equal(h.state().recoveryPendingOtherProject,true);
 h.owner({projectId:'C',tabId:'c'});h.generation(3);h.load(()=>Promise.resolve(null));
 assert.equal(await h.restoreWorkspace(3,true),'ready');assert.equal(h.state().recoveryReady,true);assert.equal(h.state().recoveryPendingOtherProject,false);
 assert.equal(h.logs.length,0);
});
test('real recovery read failure remains failed even if owner changed concurrently',async()=>{
 const h=restoreHarness();let reject;
 h.load(()=>new Promise((_,r)=>reject=r));
 const first=h.restoreWorkspace(1,false);
 h.owner({projectId:'B',tabId:'b'});h.active().controller.abort();reject(Error('synthetic storage error'));
 assert.equal(await first,'failed');assert.equal(h.state().recoveryFailed,true);assert.equal(h.state().recoveryReady,false);assert.equal(h.logs.length,1);
});

test('startup coordinator starts next generation only after prior cancelled job settles',async()=>{
 const code=section(plugin,'  function startRecovery(){','  function showOfflineStatus(');
 let activeOwner={projectId:'A',tabId:'a'},listener,journalChecks=0,aborts=0,jobs=[];
 const factory=new Function('ctx','measurementRuntime','isCurrent','listen','checkJournal','recoveryLog','owner','jobs','abort',`
  let recoveryStopped=false,recoveryGeneration=0,recoveryRetry=false,recoveryPendingOwner=null,recoveryPendingOtherProject=false,recoveryRetryOrigin=null,recoveryFailed=false,recoveryReady=false,startup=null,activeRecovery=null;
  function restoreWorkspace(generation,retry){
   activeRecovery={scope:owner(),controller:{abort}};
   return new Promise(resolve=>jobs.push({generation,retry,finish(result){
    activeRecovery=null;
    if(result==='failed')recoveryFailed=true;
    if(result==='ready')recoveryReady=true;
    resolve(result);
   }}));
  }
  ${code}
  return {startRecovery};
 `);
 factory({project:{current:()=>activeOwner}},{hotUpdateStaged:()=>false},scope=>scope===activeOwner,
  (_event,handler)=>listener=handler,()=>journalChecks++,()=>{},()=>activeOwner,jobs,()=>aborts++);
 assert.equal(jobs.length,1);assert.equal(jobs[0].generation,1);
 activeOwner={projectId:'B',tabId:'b'};listener();
 assert.equal(aborts,1);assert.equal(jobs.length,1);
 jobs[0].finish('cancelled');await Promise.resolve();await Promise.resolve();
 assert.equal(jobs.length,2);assert.equal(jobs[1].generation,2);assert.equal(jobs[1].retry,true);
 jobs[1].finish('ready');await Promise.resolve();await Promise.resolve();
 assert.equal(journalChecks,1);
});
