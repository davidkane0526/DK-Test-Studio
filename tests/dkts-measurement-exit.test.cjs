'use strict';

const assert=require('node:assert/strict');
const {test}=require('node:test');
const vm=require('node:vm');
const {patchDesktopQuit,preparePrimaryWindowClose}=require('../tools/dkts-measurement-exit.cjs');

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
 const context={module:{exports:null}};
 vm.runInNewContext(patchDesktopQuit(contract),context);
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
  assert.equal(event.type,'dkts:prepare-to-close');
  event.detail.waitUntil(Promise.resolve().then(()=>{checked=true;return false;}));
 }};
 const webContents={isDestroyed:()=>false,isCrashed:()=>false,getURL:()=> 'file:///DKTS/src/index.html',
  executeJavaScript:script=>vm.runInNewContext(script,{window,CustomEvent})};
 assert.equal(await preparePrimaryWindowClose({isDestroyed:()=>false,webContents}),false);
 assert.equal(checked,true);
});
