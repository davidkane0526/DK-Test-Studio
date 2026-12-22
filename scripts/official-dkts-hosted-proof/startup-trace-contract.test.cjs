'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {recordState,rendererState,nativeState,renderMarks}=require('./startup-trace-contract.cjs');
const candidate={index:Buffer.from(JSON.stringify({id:'com.dkts.keithley-4200',version:'0.8.260'})).toString('base64'),signature:'opaque-format-only',archive:'not returned'};
const selection={selected:candidate,previous:null,trial:true,watermark:null};
test('fixture diagnostic only emits fixed record states, never raw signed metadata',()=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'dkts-trace-test-')),file=path.join(root,'selected.json');
 try{
  assert.equal(recordState(file),'missing');
  const write=value=>fs.writeFileSync(file,JSON.stringify(value));
  write(selection);assert.equal(recordState(file),'trial-selected');
  write({...selection,trial:false,watermark:{index:candidate.index,signature:candidate.signature}});assert.equal(recordState(file),'kept-selected');
  write({...selection,trial:false,selected:null});assert.equal(recordState(file),'rolled-back');
  for(const invalid of [{...selection,selected:null},{...selection,trial:false},{...selection,selected:{...candidate,index:'!!!'}},{...selection,selected:{...candidate,index:Buffer.from('{"id":"arbitrary","version":"0.8.260"}').toString('base64')}},{...selection,unknown:'secret'}]){
   write(invalid);assert.equal(recordState(file),'invalid');
  }
  fs.writeFileSync(file,'invalid JSON');assert.equal(recordState(file),'invalid');
  fs.truncateSync(file,30*1024*1024+1);assert.equal(recordState(file),'invalid');
 }finally{fs.rmSync(root,{force:true,recursive:true});}
});
test('native and renderer diagnostics are bounded, exact finite labels only',()=>{
 const trace='fixture-official-list-enter\t0\t1\nraw archive=SECRET\t0\t1\nfixture-official-list-read-ok\t2\t1\nfixture-official-list-enter-other\t3\t1\n';
 assert.deepEqual(nativeState(trace),['fixture-official-list-enter','fixture-official-list-read-ok']);
 const good={phases:['scan-enter','load-ok','keep-ok'],registry:'override-260-active'};
 assert.deepEqual(rendererState(good),good);
 for(const value of [{...good,registry:'private'}, {...good,secret:'x'}, {...good,phases:['load-ok','load-ok']}, {...good,phases:['unknown']}, {...good,phases:renderMarks.concat('unknown')}])assert.equal(rendererState(value),null);
});
