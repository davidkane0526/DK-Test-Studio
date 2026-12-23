'use strict';
const assert=require('node:assert/strict'),test=require('node:test'),fs=require('node:fs'),path=require('node:path');
const {carryEdits,carriedEdits,dropCarriedEdits}=require('../integrations/dkds-native/workspace-recovery.js').attach({});
const memory=()=>{const rows=new Map();return {getItem:k=>rows.has(k)?rows.get(k):null,setItem:(k,v)=>rows.set(k,String(v)),removeItem:k=>rows.delete(k),rows};};
const step=n=>({state:{n},label:'edit',separate:false,createdAt:n,updatedAt:n});
const scope={projectId:'p',tabId:'t',content:'{"n":3}'},validate=value=>value;
test('undo and redo steps return only to the same project, tab and content',()=>{
 const storage=memory();
 assert.equal(carryEdits(storage,{...scope,past:[step(1),step(2)],future:[step(4)]}),true);
 assert.deepEqual(carriedEdits(storage,{...scope,validate}),{past:[step(1),step(2)],future:[step(4)]});
 for(const other of [{projectId:'x'},{tabId:'x'},{content:'{"n":9}'}])assert.equal(carriedEdits(storage,{...scope,...other,validate}),null);
 dropCarriedEdits(storage);assert.equal(carriedEdits(storage,{...scope,validate}),null);
});
test('an empty history clears an older one; unreadable or oversized old steps are dropped, near steps stay',()=>{
 const storage=memory();
 carryEdits(storage,{...scope,past:[step(1)],future:[]});carryEdits(storage,{...scope,past:[],future:[]});assert.equal(storage.rows.size,0);
 carryEdits(storage,{...scope,past:[step(1),step(2),step(3)],future:[]});
 const kept=carriedEdits(storage,{...scope,validate:value=>{if(value.n===2)throw Error('old schema');return value;}});
 assert.deepEqual(kept.past,[step(3)]);
 const large={...step(1),state:{n:1,text:'x'.repeat(4*1024*1024)}};
 assert.equal(carryEdits(storage,{...scope,past:[large,step(2)],future:[]}),false);
 assert.deepEqual(carriedEdits(storage,{...scope,validate}).past,[step(2)]);
});
test('missing or refusing storage never stops an update',()=>{
 for(const storage of [null,{removeItem(){throw Error('blocked');}}]){
  assert.equal(carryEdits(storage,{...scope,past:[step(1)],future:[]}),false);
  assert.equal(carriedEdits(storage,{...scope,validate}),null);dropCarriedEdits(storage);
 }
});
test('edits made in this session no longer refuse a hot update',()=>{
 const source=fs.readFileSync(path.join(__dirname,'../integrations/dkds-native/plugin.js'),'utf8');
 const refusal=source.slice(source.indexOf('  function hotUpdateRefusal('),source.indexOf('  function prepareMainHotUpdatePreflight('));
 assert.doesNotMatch(refusal,/editHistory/);
 const prepare=source.slice(source.indexOf('  function prepareHotUpdate('),source.indexOf('  // Kept only'));
 assert.ok(prepare.indexOf('measurementRuntime.prepareHotUpdate')<prepare.indexOf('carryEdits'));
});
