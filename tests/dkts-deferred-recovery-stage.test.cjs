'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {stageWorkspace}=require('../integrations/dkds-native/workspace-recovery.js').attach({});
function fixture(rows=[]){
 const live=new Map(rows.map(x=>[x.id,x])),edits=[];
 const api={get:id=>live.get(id),add:(row,opts)=>{
  assert.deepEqual(opts,{replace:false});
  if(live.has(row.id))throw Error('would replace an original');
  edits.push(['add',row.id]);live.set(row.id,row);return row.id;
 },remove:id=>{edits.push(['remove',id]);return live.delete(id);}};
 return {live,edits,api,ctx:{data:{model:{validateArtifact:value=>({ok:value.rows!==null,errors:['invalid raw']})},artifacts:{batch:fn=>fn(api)}}}};
}
const a={id:'a',kind:'data.table',rows:[-1,NaN],metadata:{scope:'first'}};
const note={id:'bench-b',kind:'data.annotation',payload:{diagnostics:[{command:'X?',reply:'2'}]},metadata:{owner:'b'}};
test('preview staging does not publish; same-ID rows and evidence are never overwritten',()=>{
 for(const conflict of [{...a,rows:[7,8]},{...note,payload:{diagnostics:[{command:'X?',reply:'3'}]}}]){
  const f=fixture([conflict]),p=stageWorkspace(f.ctx);
  for(const row of [{id:'fresh',rows:[7]},a,note])p.staged.data.artifacts.publish(row);
  assert.deepEqual(f.edits,[]);
  assert.throws(()=>p.commit({check(){},withIdentity(){assert.fail('identity must not change before conflict check')},applyState(){assert.fail('partial live save')},rollbackState(){}}),/Conflicting existing/);
  assert.equal(f.live.get(conflict.id),conflict);assert.deepEqual(f.edits,[]);
 }
 const f=fixture([a,note]),p=stageWorkspace(f.ctx);
 p.staged.data.artifacts.publish({...a,createdAt:'restored-now'});
 p.staged.data.artifacts.publish({...note,createdAt:'restored-now'});
 p.staged.data.artifacts.publish({id:'fresh',rows:[7]});
 assert.equal(p.commit({check(){},applyState(){assert.equal(f.live.size,3)},rollbackState(){}}),true);
 assert.deepEqual(f.edits,[['add','fresh']]);
 assert.equal(f.live.get('a'),a);assert.equal(f.live.get(note.id),note);
});
test('later invalid raw or scope shift cannot publish staged records; failed commit removes only its own additions',()=>{
 const f=fixture([a]),p=stageWorkspace(f.ctx);
 p.staged.data.artifacts.publish({id:'new-1',rows:[1]});
 assert.throws(()=>p.staged.data.artifacts.publish({id:'corrupt',rows:null}),/invalid raw/);
 assert.deepEqual(f.edits,[]);
 p.staged.data.artifacts.publish({id:'new-2',rows:[2]});
 let count=0;
 const aborted=()=>{if(++count===2)throw Error('switched project')};
 assert.throws(()=>p.commit({check:aborted,applyState(){},rollbackState(){}}),/switched project/);
 assert.deepEqual(f.edits,[]);
 assert.throws(()=>p.commit({check(){},applyState(){throw Error('storage')},rollbackState(){}}),/storage/);
 assert.deepEqual(f.edits,[['add','new-1'],['add','new-2'],['remove','new-2'],['remove','new-1']]);
 assert.equal(f.live.size,1);assert.equal(f.live.get('a'),a);
});
