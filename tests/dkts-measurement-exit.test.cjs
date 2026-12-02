'use strict';

const assert=require('node:assert/strict');
const {test}=require('node:test');
const vm=require('node:vm');
const guard=require('../framework/files/desktop/main-modules/close-guard.js');
const {hookDesktopQuit}=require('../framework/hooks.cjs');
const {preparePrimaryWindowClose}=guard;

test('staged desktop waits for the stop guard, refuses unknown shutdown, and allows a later verified close',async()=>{
 const contract=`function create({app,
  prepareProjectSafety=()=>{},
  logger=console
 }){
  let shutdownPromise=null;
  const logFailure=(_label,error)=>logger.error(error);
  const requestQuit=(reason='quit')=>{
   if(!shutdownPromise)shutdownPromise=Promise.resolve().then(()=>app.exit(reason));
   return shutdownPromise;
  };
  const beforeQuit=event=>{
   event.preventDefault();return requestQuit('before-quit');
  };
  return {requestQuit,beforeQuit};
 };
 module.exports=create;`;
 const context={module:{exports:null},require:name=>{assert.equal(name,'./close-guard');return guard;}};
 vm.runInNewContext(hookDesktopQuit(contract),context);
 let answer,checks=0,exits=0;
 const runtime=context.module.exports({app:{exit(){exits++;}},prepareToQuit:()=>{checks++;return new Promise(resolve=>{answer=resolve;});}});
 const first=runtime.requestQuit();
 assert.equal(runtime.requestQuit(),first);
 await Promise.resolve();
 assert.equal(checks,1);
 assert.equal(exits,0);
 answer(false);
 assert.equal(await first,false);
 const later=runtime.requestQuit();
 await Promise.resolve();
 assert.equal(checks,2);
 assert.equal(exits,0);
 answer(true);
 await later;
 assert.equal(exits,1);
});

test('trusted desktop renderer reports the asynchronous measurement close verdict',async()=>{
 let checked=false;
 class CustomEvent{constructor(type,opts){this.type=type;this.detail=opts.detail;}}
 const window={dispatchEvent:event=>{
  assert.equal(event.type,'dkds:prepare-to-close');
  event.detail.waitUntil(Promise.resolve().then(()=>{checked=true;return false;}));
 }};
 const webContents={isDestroyed:()=>false,isCrashed:()=>false,getURL:()=> 'file:///DKTS/src/index.html',
  executeJavaScript:script=>vm.runInNewContext(script,{window,CustomEvent})};
 assert.equal(await preparePrimaryWindowClose({isDestroyed:()=>false,webContents}),false);
 assert.equal(checked,true);
});

test('the close check is asked once, and an older plugin is still reached by the older name',async()=>{
 class CustomEvent{constructor(type,opts){this.type=type;this.detail=opts.detail;}}
 const ask=async answers=>{
  const sent=[];
  const window={dispatchEvent(event){sent.push(event.type);if(event.type in answers)event.detail.waitUntil(answers[event.type]);}};
  const webContents={isDestroyed:()=>false,isCrashed:()=>false,getURL:()=>'file:///x/index.html',executeJavaScript:script=>vm.runInNewContext(script,{window,CustomEvent})};
  return [await preparePrimaryWindowClose({isDestroyed:()=>false,webContents},['dkds:prepare-to-close','dkts:prepare-to-close']),sent.length];
 };
 assert.deepEqual(await ask({'dkds:prepare-to-close':true,'dkts:prepare-to-close':false}),[true,1]);
 assert.deepEqual(await ask({'dkts:prepare-to-close':false}),[false,2]);
 assert.deepEqual(await ask({}),[true,2]);
});
