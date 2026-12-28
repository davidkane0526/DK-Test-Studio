'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),crypto=require('node:crypto');
const root=path.join(__dirname,'../integrations/dkds-native'),mods=new Map(),window={DKDSPluginModules:{define:(_o,n,a)=>mods.set(n,a),require:(_o,n)=>mods.get(n)}};
for(const f of ['hardware-capabilities','measurement-plan','corun-wire','corun-task','model','measurement-runtime','kxci-measurement'])
 vm.runInNewContext(fs.readFileSync(path.join(root,f+'.js'),'utf8'),{window,console});
const m=mods.get('model'),cap=mods.get('dkts-capabilities'),r=mods.get('measurementRuntime'),k=mods.get('dkts-kxci-measurement');
function plan(type,level,limit=.001,identity=true,mode='voltage'){
 const data=cap.getModuleCapability(type),pre=data.preamplifier;let s=m.add(m.validate(m.initial()),'time');
 const p=s.pages.at(-1),t=p.timing;t.cycles='1';t.sampleStepS='1';t.segments[0].durationS='1';
 t.sourceModes.D=mode;
 if(mode==='voltage'){t.segments[0].bias.D=String(level);p.terminals.find(x=>x.logical==='D').compliance=String(limit);}
 else{t.segments[0].currentBias.D=String(level);t.voltageLimitsV.D=String(limit);}
 t.events=['Voltage','Current'].map(quantity=>({...t.events[0],terminal:'D',quantity}));
 const slot=channel=>({family:'SMU',channel,type,physicalType:type,physicalIdentityVerified:identity,ratingsVerified:identity,powerClass:data.powerClass,preamplifier:pre});
 const hardware={capabilities:cap,inventory:{physicalModelsVerified:identity,hardwareLimitsVerified:identity,slots:[slot(1),slot(2)]}};
 const input=r.pageToBasicProgram(p,m,'medium',()=>pre);return {input,hardware,compiled:k.compileSweep(input,hardware)};
}
const types=['SMU','SMUPA','HPSMU','HPSMUPA'];
function decoded(p){
 const got=/^EX ([A-Za-z0-9]+) Smutimed\((.*)\)$/.exec(p.moduleExecute);assert.ok(got);const parts=got[2].split(',');
 const cfg=parts[0].split(';').map(Number),seg=parts[2].split(';').map(Number);return {library:got[1],cfg,seg};
}
test('v1 embedded resource remains immutable and v2 is only an independently named single compiled module',()=>{
 const hash=x=>crypto.createHash('sha256').update(x).digest('hex');
 assert.equal(hash(fs.readFileSync(path.join(root,'resources/kult-v1.json'))),'e6f0496f02083b563d78eabdf1c52d95f5ad22b8a61b42bf05bb33eecadaa0dd');
 const raw=fs.readFileSync(path.join(root,'resources/kult-v2.json')),v=JSON.parse(raw);
 assert.equal(v.recipe,'keithley-4200-kult-v2');assert.deepEqual(v.libraries,[{name:'DKTSsmuRangeV2',modules:['Smutimed']}]);
 assert.equal(v.files.length,1);const f=v.files[0],source=fs.readFileSync(path.join(root,'../4200a-kult/range-v2/Smutimed.c'));
 assert.equal(f.name,'Smutimed.c');assert.deepEqual(Buffer.from(f.text),source);assert.equal(f.bytes,source.length);assert.equal(f.sha256,hash(source));
 assert.equal(hash(fs.readFileSync(path.join(root,'../4200a-kult/Smutimed.c'))),'a2ee4ebe71c2d3d1b3bf5d4b41494d18f724e8d905aeefffb0e6ad274aad9e0e');
});
test('all four actual module types: both signed source endpoints use v2 only above nominal while preserving original range, current limits and voltage',()=>{
 for(const type of types)for(const [nom,mid,edge] of [[.2,.205,.21],[2,2.05,2.1],[20,20.5,21]])for(const sign of [-1,1])for(const level of [nom,mid,edge]){
  const p=plan(type,sign*level).compiled.smuPulse,out=decoded(p),name=level===nom?'DKTSsmu':'DKTSsmuRangeV2';
  assert.equal(out.library,name);assert.equal(p.description,'GD '+name+' Smutimed');assert.equal(p.reads[0],p.description);
  assert.equal(out.cfg[0],1);assert.equal(out.cfg[1],0);assert.equal(out.cfg[3],.001);assert.equal(out.cfg[4],nom);assert.equal(out.seg[3],sign*level);
 }
});
test('current mode keeps the old path; electrical protection and 200V interlock are not widened',()=>{
 for(const type of types){assert.equal(decoded(plan(type,1e-6,.2,true,'current').compiled.smuPulse).library,'DKTSsmu');
   for(const sign of [-1,1])assert.throws(()=>plan(type,sign*21.0001),/互锁/);
   assert.throws(()=>plan(type,20.5,type.startsWith('HP')?1.05:.105),/限流|量程/);
   assert.throws(()=>plan(type,.205,.001,false),/实装/);
   assert.throws(()=>plan(type,.2100000000001),/档范围/);
 }
});
test('old local host or missing newer module: the actual runner diagnoses the required supported resource; it never sends EX or replays a measurement',async()=>{
 const {input,hardware,compiled}=plan('SMU',.205),p=compiled.smuPulse,sent=[];
 const controller={status(){return {phase:'connected'};},beginSystemProgram(){},endSystemProgram(){},async measurementExchange(cmd){sent.push(cmd);if(cmd==='SP')return'0';if(cmd===p.description)throw Error('fixture module absent');if(cmd===':ERROR:LAST:GET')return'ACK';return'ACK';}};
 const runner=k.createRunner({controller,execution:{begin(){return {end(){}};}},wait:async()=>{}});
 runner.start(input,hardware,'CONFIRM_WIRING_AND_OUTPUT');await runner.waitForCompletion();
 const out=runner.status(0);assert.equal(out.state,'failed');assert.match(out.error,/GD DKTSsmuRangeV2 Smutimed/);assert.match(out.error,/支持 v2 资源/);assert.match(out.error,/未发送 EX/);assert.equal(out.totalRows,0);assert.equal(sent.filter(x=>x===p.description).length,1);assert.ok(!sent.some(x=>x.startsWith('EX ')));
});
