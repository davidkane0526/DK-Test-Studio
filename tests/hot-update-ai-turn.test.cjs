'use strict';
const assert=require('node:assert/strict'),test=require('node:test'),fs=require('node:fs'),path=require('node:path');
const source=fs.readFileSync(path.join(__dirname,'../integrations/dkds-native/ai-workflow.js'),'utf8');
function section(from,to){const a=source.indexOf(from),b=source.indexOf(to,a);assert.ok(a>=0&&b>a);return source.slice(a,b);}
function fixture(){
 const methods=section('  function conversation(){','  function continueConversation(');
 const flush=section('  function flush(){','  function status(){');
 const readiness=section('  function hotUpdateIdle(){','  function retireHotUpdateHistory(){');
 const create=new Function(`
  let project={id:'A'},serial=0,held=false,grant=null,live=null,approvalPending=null,journalFault=false,grantDialogs=0,pairedControl=null;
  const PAIRED_SOURCE='paired-selected-routine';
  const pending=new Map(),pendingTurns=new Map(),projectTokens=new Map(),activeJournalTurns=new Map(),settledJournalTurns=new Set();
  const plans=new Map(),requests=new Map(),manual=new Map();
  const simulation={hotUpdateIdle:()=>true},study={hotUpdateIdle:()=>true};
  const runtime={hotUpdateHeld:()=>held,status:()=>({run:{running:false}})},stored=new Map(),options={};
  const savedReceipts=()=>new Map(),terminalReceipt=()=>false;
  const projectKey=()=>project,ensureProject=()=>projectKey(),unique=kind=>kind+'-'+(++serial);
  const snapshot=()=>stored.get(project)||{turns:[],runs:[]};
  const history=()=>snapshot().turns,journal=()=>({}),summaryTurn=row=>({role:row.role,content:String(row.content||'')});
  const stamped=row=>({...row}),update=patch=>stored.set(project,{...snapshot(),...patch});
  const append=(field,row,limit)=>update({[field]:[...(snapshot()[field]||[]),stamped(row)].slice(-limit)});
  const continueConversation=()=>{};
  ${methods}
  ${flush}
  ${readiness}
  return {conversation,scopeMatches,appendTurn,settleTurn,flush,hotUpdateIdle,projectKey,setProject:p=>project=p,
   history,hold:v=>held=v,grant:v=>grant=v,paired:v=>pairedControl=v};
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

test('paired native callback readiness is a separate additional gate, not a historical AI turn blocker',()=>{
 const f=fixture(),token=f.conversation().token;
 f.paired({hotUpdateIdle:()=>false});assert.equal(f.hotUpdateIdle(),false);
 f.paired({hotUpdateIdle:()=>true});assert.equal(f.hotUpdateIdle(),true);
 assert.equal(f.appendTurn({token,turnId:'actual',row:user}),true);
 assert.equal(f.hotUpdateIdle(),false);
 f.appendTurn({token,turnId:'actual',row:assistant});
 assert.equal(f.hotUpdateIdle(),true);
});
