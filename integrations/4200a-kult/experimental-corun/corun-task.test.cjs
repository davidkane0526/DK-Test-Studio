'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),{executeCorun,signature}=require('./corun-task.cjs');
const input=()=>({cfg:[1,3,1,1,10,10,10,10,.01,.01,.001,.001,1000000,1000000,.1,2,.001,.0001,1,1,0],wa:[0,.5,.01,0,0,0,.5,.5,.08,2,.01,.02,.5,0,.01,0,0,0],wb:[0,-.3,.02,0,0,0,-.3,-.3,.06,2,.01,.02,-.3,0,.02,0,0,0],opts:[2,1000,.005,.04,3,.015],token:513,npa:128,npb:128});
const describe=signature.split(';').map(x=>x.split(':').join(',')+',,,').join(';');
function fixture(options={}){
 let time=0,started=false,plan,header,polls=0,released=null,stopped=false;
 const commands=[],meta=Array(32).fill(1e22);
 Object.assign(meta,{0:0,2:10,3:2,4:2,5:1,6:1,7:1,8:1,14:0,15:0,16:0,17:0,23:0,24:0,25:0,26:1,27:1,28:0,30:0,31:0});
 if(options.badReceipt)meta[0]=-3;
 const evidence={attemptId:'a',lease:{active:true,exclusive:true,id:'lease',serial:'fixture'},topology:{serial:'fixture',verified:true,pmuCard:1,channels:[{card:1,channel:1,rpm:true},{card:1,channel:2,rpm:true}],smu:3,smuDirect:true,rpmMappedSmu:[1,2],rpmMappingComplete:true}};
 const owner={evidence:()=>evidence,bindPlan(p){plan=p},bindHeader(p,h){assert.equal(p,plan);header=h},
  async exchange(cmd,reply){commands.push(cmd);
    if(options.disconnect&&started){evidence.lease.active=false;throw Error('connection lost')}
    if(cmd==='SP')return started?(options.busyForever||polls++<2?'16':'0'):(options.initialBusy?'16':'0');
    if(cmd===':PMU:TEST:STATUS?')return '0';
    if(cmd==='UL'||cmd==='DE')return '';
    if(cmd===plan.description){if(options.gdReadError)throw Error('GD fixture: peer reset');return options.badSignature?'wrong':describe;}
    if(cmd===plan.execute){assert.equal(reply,false);started=true;if(options.stopAfterEX)stopped=true;return ''}
    if(cmd===plan.metaQuery)return meta.join(';');
    if(cmd===plan.receiptQuery)return options.badReceipt?'513':'513';
    assert(header?.queries.includes(cmd));
    if(cmd==='GP 10 18')return [0,0,.01,.02,1,1,0,-1e-6,1,0,1,.02,.03,1,1,0,.1,1].join(';');
    if(cmd==='GP 12 4')return '.5;-1e-7;.0001;2147483648';
    if(cmd==='GP 14 4')return '-.3;-2e-7;.0002;4294967295';throw Error('unexpected');
  },release(r){released=r}};
 return {commands,get released(){return released},io:{acquire:async()=>owner,now:()=>time,wait:async ms=>{time+=ms},cancelled:()=>stopped}};
}
test('transaction orders known GD, one EX, idle check then exact GP and DE',async()=>{const f=fixture(),r=await executeCorun(input(),f.io);assert.equal(r.state,'completed');assert.equal(r.shutdown,'commands-sent');assert.equal(r.result.pmuB[0][3],4294967295);assert.equal(f.released.uncertain,false);assert.equal(f.commands.filter(s=>s.startsWith('EX ')).length,1);assert(f.commands.indexOf('GP 16 32')>f.commands.indexOf(f.commands.find(s=>s.startsWith('EX '))));assert(!f.commands.some(s=>s==='AB'||s==='ZE'))});
test('cancel after EX defers until full raw data and cleanup; no abort',async()=>{const f=fixture({stopAfterEX:true}),r=await executeCorun(input(),f.io);assert.equal(r.state,'stopped');assert(r.result.complete);assert(!f.commands.includes('AB'));assert.equal(f.released.uncertain,false)});
test('busy, wrong GD, disconnection, timeout and stale receipt never cause second EX or AB',async()=>{for(const opt of [{initialBusy:true},{badSignature:true},{disconnect:true},{busyForever:true},{badReceipt:true}]){const f=fixture(opt),r=await executeCorun(input(),f.io);assert.equal(r.state,'failed');assert(!f.commands.includes('AB'));assert(f.commands.filter(s=>s.startsWith('EX ')).length<=1);if(opt.initialBusy||opt.badSignature)assert(!f.commands.some(s=>s.startsWith('EX ')));else {assert.equal(f.released.uncertain,true);assert(!f.commands.includes('DE'))}}});

for(const [opt,detail] of [[{gdReadError:true},'GD fixture: peer reset'],[{badSignature:true},'不匹配']]){
 test('CoRun GD '+Object.keys(opt)[0]+' gives the real desktop resource route and retains transport diagnostics',async()=>{
  const f=fixture(opt),r=await executeCorun(input(),f.io);assert.equal(r.state,'failed');assert.ok(r.error.includes('GD DKTSCoRunCompile PmusmuCorun'));assert.ok(r.error.includes(detail));
  assert.match(r.error,/4200A 本机/);assert.match(r.error,/插件管理器 → Keithley 4200A/);assert.match(r.error,/远程电脑/);assert.doesNotMatch(r.error,/install-.*\.cmd/i);assert.equal(f.commands.filter(c=>c.startsWith('EX ')).length,0);
  const next=fixture(),ok=await executeCorun(input(),next.io);assert.equal(ok.state,'completed');assert.equal(next.commands.filter(c=>c.startsWith('EX ')).length,1);
 });
}
