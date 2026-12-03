'use strict';

const assert=require('node:assert/strict');
const {test}=require('node:test');
const vm=require('node:vm');
const guard=require(require('../tools/dkds-source.cjs').file('desktop/main-modules/close-guard.js'));
const {preparePrimaryWindowClose}=guard;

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
