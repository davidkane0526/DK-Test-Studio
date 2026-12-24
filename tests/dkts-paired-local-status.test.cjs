'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const root=path.join(__dirname,'../integrations/dkds-native');
const manifest=JSON.parse(fs.readFileSync(path.join(root,'plugin.json'),'utf8'));
const source=fs.readFileSync(path.join(root,'plugin.js'),'utf8');
test('official paired local capability reports exactly the live connection boolean without performing hardware IO',()=>{
 const embedded=JSON.parse(source.match(/const manifest=(\{.*\});\n/)[1]);
 assert.deepEqual(embedded,manifest);
 const start=source.indexOf("  ctx.capabilities?.register?.('dkts.paired-status',");
 const end=source.indexOf('\n  const PAGE_TABS=',start);
 assert.ok(start>=0&&end>start);
 let registration,phase='connected',staged=false,reads=0;
 const ctx={capabilities:{register(id,spec){registration={id,spec}}},runtime:{get hotUpdateStaged(){return staged}}};
 const measurementRuntime={status(options){assert.equal(options.summary,true);reads++;return {connection:{phase,sessionId:'private'},rows:[42]}}};
 vm.runInNewContext(source.slice(start,end),{ctx,manifest,measurementRuntime});
 assert.equal(registration.id,'dkts.paired-status');assert.equal(registration.spec.version,manifest.version);assert.equal(registration.spec.remote,false);
 assert.deepEqual(Object.keys(registration.spec.methods),['snapshot']);
 assert.equal(reads,0);
 assert.equal(JSON.stringify(registration.spec.methods.snapshot()),'{"connected":true}');
 for(const value of ['disconnected','connecting','lost']){phase=value;assert.equal(JSON.stringify(registration.spec.methods.snapshot()),'{"connected":false}');}
 staged=true;const previous=reads;assert.throws(()=>registration.spec.methods.snapshot(),/staged update/);assert.equal(reads,previous);
});
