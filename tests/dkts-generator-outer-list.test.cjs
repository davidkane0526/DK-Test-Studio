'use strict';
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const dir=path.join(__dirname,'../integrations/dkds-native/'),mod=new Map(),window={DKDSPluginModules:{define:(o,n,v)=>mod.set(n,v),require:(o,n)=>mod.get(n)}};
for(const f of ['hardware-capabilities.js','measurement-plan.js','model.js','measurement-runtime.js','kxci-measurement.js'])vm.runInNewContext(fs.readFileSync(dir+f,'utf8'),{window,console});
const m=mod.get('model'),r=mod.get('measurementRuntime'),k=mod.get('dkts-kxci-measurement'),cap=mod.get('dkts-capabilities');
const slot=channel=>({family:'SMU',channel,type:'SMU',physicalType:'SMU',physicalIdentityVerified:true,ratingsVerified:true,powerClass:'medium',preamplifier:false});
const hardware={inventory:{physicalModelsVerified:true,hardwareLimitsVerified:true,slots:[1,2,3,4].map(slot)},capabilities:cap};
function make({preset='optimized',formula='-0.5*getx()+0.05',xkind='step',pkind=null,pbody=false,loops=2,dir='forward',fixedG=false}={}){
 let s=m.add(m.validate(m.initial()),pbody?'dualgate':'dualgate-sync');s=m.setIvType(s,preset);
 const p=s.pages.find(row=>row.id===s.activeId), dc=p.dc,terms=dc.terminals;
 Object.assign(terms.G.segments[0],{method:xkind,start:'-0.2',stop:'0.2',step:'0.2',list:'-0.2,0.1,-0.1,0.2'});
 if(pkind){
  Object.assign(terms.D,{role:'P'});Object.assign(terms.D.segments[0],{method:pkind, start:'-0.1',stop:'0.1',step:'0.2',list:'-0.1,0.2,0.1'});
 }else Object.assign(terms.D.segments[0],{method:'constant',value:'-0.04'});
 if(!pbody)Object.assign(terms.B.segments[0],{method:'generator',formula});else Object.assign(terms.B.segments[0],{method:'step',start:'-0.15',stop:'0.15',step:'0.15'});
 if(fixedG)terms.G.segments[0].range='1e-6';
 p.sweep.loops=String(loops);dc.outputs='Id Vd Ig Vg Ib Vb';dc.strategy.direction=dir;dc.strategy.onLimit='skip';
 return p;
}
const {test}=require('node:test'),assert=require('node:assert/strict');
const close=(a,b)=>{assert.ok(Math.abs(a-b)<1e-7,`${a} != ${b}`);};
function rowsExpected(xs,ps,formula,loops){let out=[];for(let c=1;c<=loops;c++)for(const p of ps)for(const [i,x]of xs.entries())out.push({cycle:c,point:i+1,gate:x,drain:p,body:formula(x,p)});return out}
// Independent KXCI command simulator: decode the actual transmitted lists or
// RT/FS and VR1/VP, not the host's generated arrays. Device replies include
// a small known signed readback delta, so planned values cannot masquerade
// as measured quantities. No socket or instrument exists in this fixture.
async function systemCase(p,expected,options={}){
 let input=r.pageToBasicProgram(p,m),result=k.compileSweep(input,hardware),s=result.system;
 const ch=s.channels,def={},fixed={},lists={},ratios={},offsets={},data=[],sent=[];let master=null,pSweep=null,read=[],cycle=0,ready=false;
 const expand=(a,b,d)=>Array.from({length:Math.round((b-a)/d)+1},(_,i)=>i===Math.round((b-a)/d)?b:Number((a+i*d).toPrecision(12)));
 function capture(){
  const masterId=master?.id??Number(Object.keys(def).find(id=>def[id]===1)),pId=Number(Object.keys(def).find(id=>def[id]===2)),vals=lists[masterId]||master?.values;
  assert.ok(vals);const outer=pSweep?.values||[null];let records=[];
  for(const pv of outer)for(const [i,x] of vals.entries()){
   const row={};for(const id of Object.keys(def))row[id]=id==masterId?x:lists[id]?lists[id][i]:id==pId?pv:def[id]===4?ratios[id]*x+offsets[id]:fixed[id];
   records.push(row);
  }
  return records;
 }
 const outcome=await k.executeSystemTask(s,{command:async cmd=>{
  sent.push(cmd);
  let mt=/^CH(\d+),'[^']+','[^']+',1,(\d)$/.exec(cmd);if(mt)def[mt[1]]=+mt[2];
  mt=/^RT ([^,]+),(\d+)$/.exec(cmd);if(mt)ratios[mt[2]]=+mt[1];
  mt=/^FS ([^,]+),(\d+)$/.exec(cmd);if(mt)offsets[mt[2]]=+mt[1];
  mt=/^VC(\d+),([^,]+),/.exec(cmd);if(mt)fixed[mt[1]]=+mt[2];
  if(cmd.startsWith('VR1,')){let [a,b,d]=cmd.split(',').slice(1).map(Number);master={values:expand(a,b,d)};}
  if(cmd.startsWith('VP ')){let [a,b,n]=cmd.slice(3).split(',').map(Number);pSweep={values:Array.from({length:n},(_,i)=>Number((a+i*b).toPrecision(12)))};}
  mt=/^VL(\d+),([01]),[^,]+,(.*)$/.exec(cmd);if(mt){lists[mt[1]]=mt[3].split(',').map(Number);if(mt[2]==='1')master={id:+mt[1]};}
  if(cmd==='ME1'){cycle++;read=capture();ready=true;}
  if(cmd==='SP')return ready?'1':'0';
  mt=/^DO '([VI])(\d+)'$/.exec(cmd);
  if(mt){assert.ok(read.every(row=>Number.isFinite(row[mt[2]])));return read.map((row,i)=>'N'+(mt[1]==='V'?row[mt[2]]+0.000002*Number(mt[2]):(row[mt[2]]+0.5)*1e-9)).join(',');}
  if(cmd==="DO '"+s.timestamp+"'")return read.map((_,i)=>i/10).join(',');
  if(cmd===':ERROR:LAST:GET')return'ACK';return'';
 },wait:async()=>{},cancelled:()=>false,onBatch:batch=>data.push(...batch),onPreview:()=>{}});
 assert.equal(outcome.state,'completed',outcome.error);assert.equal(data.length,expected.length);assert.equal(cycle,options.loops??p.sweep.loops*1);assert.ok(sent.lastIndexOf('ZE')>sent.indexOf('ME1'));
 for(const [i,e] of expected.entries()){const z=data[i];assert.equal(z.cycle,e.cycle);assert.equal(z.point,e.point);
  for(const role of ['gate','body','drain']){close(z[role+'VoltageV'],e[role]+0.000002*ch[role]);close(z[role+'CurrentA'],(e[role]+0.5)*1e-9);}
 }
 console.log('SYSTEM '+JSON.stringify({case:options.name,points:data.length,cycles:cycle,setup:sent.filter(x=>/^(?:VR|VP |VL|RT |FS |VC)/.test(x)),shutdown:outcome.shutdown}));
 return {s,data};
}
const xs=[-.2,0,.2],linear=x=>-.5*x+.05;
test('existing affine signed generator uses native RT/FS; constant formula holds and independent B sweeps remain linear',async()=>{
 await systemCase(make(),rowsExpected(xs,[-.04],linear,2),{name:'native affine'});
 const nativeP=await systemCase(make({pkind:'step'}),rowsExpected(xs,[-.1,.1],linear,2),{name:'native affine with legal linear P'});
 assert.ok(nativeP.s.setup.some(c=>c.startsWith('VP ')));assert.ok(nativeP.s.setup.some(c=>c.startsWith('RT ')));assert.equal(nativeP.s.dcList,null);
 await systemCase(make({formula:'0.05'}),rowsExpected(xs,[-.04],()=>.05,2),{name:'constant formula'});
 const ps=[-.15,0,.15];const e=rowsExpected(xs,ps,(x,p)=>p,2).map(v=>({...v,drain:-.04}));
 await systemCase(make({pbody:true}),e,{name:'independent B'});
});
test('existing native master/follower list sends the exact signed levels in stored order',async()=>{
 await systemCase(make({xkind:'list'}),rowsExpected([-.2,.1,-.1,.2],[-.04],linear,2),{name:'explicit signed X list'});
 const ps=[-.1,.2,.1],f=(x,p)=>-.5*x+p;
 const out=await systemCase(make({pkind:'list',formula:'-0.5*getx()+getp()'}),rowsExpected(xs,ps,f,2),{name:'dynamic getp list'});
 const expect=Array.from({length:2},()=>ps.flatMap(x=>xs.map(()=>x))).flat();
 assert.deepEqual(out.data.map(z=>z.plannedPVoltageV),expect);
});
test('affine or constant generator with explicitly allowed non-linear P list compiles the same indexed native list',async()=>{
 for(const [formula,expected] of [['-0.5*getx()+0.05',linear],['0.05',()=>.05]]){
  const p=make({pkind:'list',formula});const ps=[-.1,.2,.1],want=rowsExpected(xs,ps,expected,2);
  // UI model already accepts this saved list with either formula; exercise the
  // same normal page compiler, not a handcrafted low-level plan.
  assert.doesNotThrow(()=>m.dcSummary(p,p.dc));
  const out=await systemCase(p,want,{name:'affine/constant + P list'});
  assert.equal(out.s.dcList.multiChannel,true);
  assert.deepEqual(out.data.map(z=>z.plannedPVoltageV),want.map(e=>e.drain));
 }
 const p=make({pkind:'step'});const d=p.dc.terminals.D.segments;d.push({...d[0],start:'0.2',stop:'-0.2',step:'-0.2'});
 const expected=rowsExpected(xs,[-.1,.1,.2,0,-.2],linear,2),multi=await systemCase(p,expected,{name:'affine + multi-segment signed P'});
 assert.deepEqual(multi.data.map(z=>z.plannedPVoltageV),expected.map(z=>z.drain));
});

test('real point-by-point runner sends each changed generated level before reading all three signed channels; cycles and fixed selected range retained',async()=>{
 const p=make({preset:'point-by-point',pkind:'list',formula:'0.5*sin(getx())+getp()',fixedG:true});
 const input=r.pageToBasicProgram(p,m),compiled=k.compileSweep(input,hardware),channels=compiled.channels;
 const voltages={},sent=[],expected=rowsExpected(xs,[-.1,.2,.1],(x,p)=>.5*Math.sin(x)+p,2);
 let begins=0;
 const controller={status:()=>({phase:'connected'}),beginSystemProgram(){},endSystemProgram(){},async measurementExchange(cmd){
  sent.push(cmd);
  let mt=/^DV(\d+),0,([^,]+),/.exec(cmd);
  if(mt)voltages[mt[1]]=+mt[2];
  if(cmd==='SP')return '0';
  if(cmd===':ERROR:LAST:GET')return 'ACK';
  mt=/^(TI|TV)(\d+)$/.exec(cmd);
  if(mt){const ch=+mt[2];assert.ok(Number.isFinite(voltages[ch]),'read without a source command');const v=voltages[ch],letter='ABCDEFGHIJKLMNOPQRSTUVWXYZ'[ch-1];
   return 'N'+letter+(mt[1]==='TI'?'I':'V')+(mt[1]==='TI'?(v+.5)*1e-9:v+2e-6*ch).toExponential(8);
  }
  return 'ACK';
 }};
 const runner=k.createRunner({controller,execution:{begin(){begins++;return {end(){}};}},wait:async()=>{}});
 runner.start(input,hardware,'CONFIRM_WIRING_AND_OUTPUT');
 await runner.waitForCompletion();const result=runner.status(0);
 assert.equal(result.state,'completed',result.error);assert.equal(begins,1);assert.equal(result.rows.length,18);
 for(const [i,e] of expected.entries()){const row=result.rows[i];assert.equal(row.cycle,e.cycle);assert.equal(row.point,e.point);
  for(const role of ['gate','body','drain']){close(row[role+'VoltageV'],e[role]+2e-6*channels[role]);close(row[role+'CurrentA'],(e[role]+.5)*1e-9);}
  close(row.plannedBodyVoltageV,e.body);close(row.plannedPVoltageV,e.drain);assert.equal(row.measurementCompleteness,'complete');
 }
 assert.ok(sent.some(cmd=>cmd.startsWith('RI '+channels.gate+',')));assert.ok(sent.filter(cmd=>cmd.startsWith('DV'+channels.body+',')).length>6);
 console.log('USER '+JSON.stringify({points:result.rows.length,cycles:2,bodySourceCommands:sent.filter(cmd=>cmd.startsWith('DV'+channels.body+',')).length,bodyReadbacks:sent.filter(cmd=>cmd==='TV'+channels.body).length,shutdown:result.shutdown}));
});
