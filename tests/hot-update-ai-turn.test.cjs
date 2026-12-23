'use strict';
const assert=require('node:assert/strict'),test=require('node:test'),fs=require('node:fs'),path=require('node:path');
const source=fs.readFileSync(path.join(__dirname,'../integrations/dkds-native/ai-workflow.js'),'utf8');
function section(from,to){const a=source.indexOf(from),b=source.indexOf(to,a);assert.ok(a>=0&&b>a);return source.slice(a,b);}
function fixture(){
 const methods=section('  function conversation(){','  function continueConversation(');
 const flush=section('  function flush(){','  function status(){');
 const readiness=source.match(/hotUpdateIdle:\(\)=>!grant&&!live[\s\S]*?simulation\.hotUpdateIdle\(\)&&\(!study\|\|study\.hotUpdateIdle\?\.\(\)===true\)/)?.[0];
 assert.ok(readiness,'actual workflow readiness predicate');
 const create=new Function(`
  let project={id:'A'},serial=0,held=false,grant=null,live=null,approvalPending=null,issuedRequestReceipt=false;
  const pending=new Map(),pendingTurns=new Map(),projectTokens=new Map(),activeJournalTurns=new Map(),settledJournalTurns=new Set();
  const plans=new Map(),legacyRequests=new Map(),manual=new Map();
  const simulation={hotUpdateIdle:()=>true},study={hotUpdateIdle:()=>true};
  const runtime={hotUpdateHeld:()=>held},stored=new Map();
  const projectKey=()=>project,ensureProject=()=>projectKey(),unique=kind=>kind+'-'+(++serial);
  const snapshot=()=>stored.get(project)||{turns:[],runs:[]};
  const history=()=>snapshot().turns,journal=()=>({}),summaryTurn=row=>({role:row.role,content:String(row.content||'')});
  const stamped=row=>({...row}),update=patch=>stored.set(project,{...snapshot(),...patch});
  const append=(field,row,limit)=>update({[field]:[...(snapshot()[field]||[]),stamped(row)].slice(-limit)});
  const continueConversation=()=>{};
  ${methods}
  ${flush}
  return {conversation,scopeMatches,appendTurn,settleTurn,flush,${readiness},projectKey,setProject:p=>project=p,
   history,hold:v=>held=v,grant:v=>grant=v};
 `);
 return create();
}
const user={role:'user',content:'synthetic question'},assistant={role:'assistant',content:'synthetic answer'};
test('passive hidden conversation restores on actual project switches do not own active AI work',()=>{
 const f=fixture(),a=f.projectKey(),first=f.conversation();
 assert.equal(first.journalTurnLifecycle,1);assert.equal(f.hotUpdateIdle(),true);assert.equal(f.scopeMatches(first.token),true);
 const b={id:'B'};f.setProject(b);
 const second=f.conversation();assert.notEqual(first.token,second.token);
 assert.equal(f.hotUpdateIdle(),true);assert.equal(f.scopeMatches(first.token),false);
 f.setProject(a);assert.equal(f.conversation().token,first.token);
 assert.equal(f.hotUpdateIdle(),true);assert.deepEqual(f.history(),[]);
});
test('real journaled user turn inhibits update until matching assistant completion',()=>{
 const f=fixture(),token=f.conversation().token,turnId='real-turn-1';
 assert.equal(f.appendTurn({token,turnId,row:user}),true);
 assert.equal(f.hotUpdateIdle(),false);
 assert.equal(f.appendTurn({token,turnId,row:user}),false);
 assert.equal(f.appendTurn({token,turnId:'wrong',row:assistant}),false);
 assert.equal(f.settleTurn({token,turnId:'wrong'}),false);
 assert.equal(f.hotUpdateIdle(),false);
 assert.equal(f.appendTurn({token,turnId,row:assistant}),true);
 assert.equal(f.hotUpdateIdle(),true);
 assert.equal(f.settleTurn({token,turnId}),true); // provider finally can repeat
 assert.deepEqual(f.history(),[user,assistant]);
 f.grant({active:true});assert.equal(f.hotUpdateIdle(),false); // real non-journal gate preserved
});
test('actual provider cancellation closes only exact active marker, never deletes history or invents reply',()=>{
 const f=fixture(),a=f.projectKey(),token=f.conversation().token,turnId='cancelled-real-turn';
 assert.equal(f.appendTurn({token,turnId,row:user}),true);
 f.setProject({id:'B'});const other=f.conversation().token;
 assert.equal(f.settleTurn({token:other,turnId}),false);
 assert.equal(f.hotUpdateIdle(),false);
 assert.equal(f.settleTurn({token,turnId}),true);
 assert.equal(f.settleTurn({token,turnId}),true);
 assert.equal(f.hotUpdateIdle(),true);
 f.setProject(a);assert.deepEqual(f.history(),[user]);assert.equal(f.scopeMatches(token),true);
 assert.equal(f.appendTurn({token,turnId,row:assistant}),false); // late stale response cannot revive cancelled turn
 f.hold(true);assert.equal(f.appendTurn({token,turnId:'new',row:user}),false);assert.equal(f.settleTurn({token,turnId}),false);
});
test('cross-project reply remains pending until original project flush; legacy real turns still inhibit',()=>{
 const f=fixture(),a=f.projectKey(),token=f.conversation().token,turnId='cross-project';
 assert.equal(f.appendTurn({token,turnId,row:user}),true);
 f.setProject({id:'B'});f.conversation();
 assert.equal(f.appendTurn({token,turnId,row:assistant}),true);
 assert.equal(f.hotUpdateIdle(),false);
 f.setProject(a);f.flush();assert.equal(f.hotUpdateIdle(),true);assert.deepEqual(f.history(),[user,assistant]);
 assert.equal(f.appendTurn({token,row:user}),true);assert.equal(f.hotUpdateIdle(),false);
 assert.equal(f.appendTurn({token,row:assistant}),true);assert.equal(f.hotUpdateIdle(),true);
});
