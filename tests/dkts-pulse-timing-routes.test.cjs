'use strict';
// R-20261223-004: one pulse timing test. The assigned ports and the table decide which instrument commands it becomes.
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const {mount,model:m,runtime:r,modules,plain}=require('./fixtures-step-table.cjs');
const k=modules.get('dkts-kxci-measurement'),A='pmu-smu-timeline',ALL=['S','G','B','D'];
const page=s=>s.pages.find(row=>row.id===s.activeId);
const wire=(s,ports)=>{for(const role of ALL)s=m.edit(s,role,{resource:'None'});for(const [role,resource] of Object.entries({S:'GNDU',G:'None',B:'None',D:'None',...ports}))s=m.edit(s,role,{resource});return s;};
const made=ports=>wire(m.add(m.initial(),A),ports);
const rows=(...list)=>list.map(([durationUs,G,B,D,read])=>({durationUs:String(durationUs),G:String(G),B:String(B),D:String(D),read}));
const levels=p=>p.kind==='time'?p.timing.segments.map(x=>[Number(x.durationS)*1e6,x.bias.G,x.bias.B,x.bias.D,x.read]):p.timing.steps.rows.map(x=>[Number(x.durationUs),x.G,x.B,x.D,x.read]);
const SMU={G:'SMU1',B:'SMU2',D:'SMU3'},MIX={G:'PMU1-1',B:'PMU1-2',D:'SMU3'},PAIR={G:'PMU1-1',D:'PMU1-2'};
test('the ports alone choose how the table runs',()=>{
 const seen=ports=>{const s=made(ports),p=page(s);return [m.timelineRoute(p).route,m.timelineRoute(p).columns.join(''),p.kind,m.displayTemplateOf(p),m.stepIssue(p)];};
 assert.deepEqual(plain(seen(SMU)),['smu','GBD','time',A,null]);
 assert.deepEqual(plain(seen({D:'SMU1'})),['smu','D','time',A,null]);
 assert.deepEqual(plain(seen(MIX)),['pmu-smu','GBD','pulse',A,null]);
 assert.deepEqual(plain(seen({G:'PMU1-1',D:'SMU3'})),['pmu-smu','GD','pulse',A,null]);
 assert.deepEqual(plain(seen(PAIR)),['pmu','GD','pulse',A,null]);
 assert.deepEqual(plain(seen({D:'PMU1-2'})),['pmu','D','pulse',A,null]);
 assert.deepEqual(plain(seen({G:'PMU1-1',B:'PMU1-2'})),['pmu','GB','pulse',A,null]);
});
test('a wiring no instrument path can do names the port to change, in both languages',()=>{
 const {file}=require('../tools/dkds-source.cjs'),{create}=require(file('src/core/ui/language-translate.js'));
 let words;vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../integrations/dkds-native/language-en.js'),'utf8'),{window:{DKDSPluginModules:{define:(_id,_name,value)=>{words=value;}}}});
 const language=create();language.build([words]);
 for(const [ports,field] of [[{},'port.D'],[{...SMU,S:'PMU2-1'},'port.S'],[{...MIX,S:'None'},'port.S'],[{G:'PMU1-1',B:'PMU1-2',D:'PMU2-1'},'port.D'],[{G:'PMU1-1',D:'PMU2-1'},'port.D'],
  [{G:'PMU1-1',B:'SMU1',D:'SMU3'},'port.B'],[{B:'PMU1-1',D:'SMU3'},'port.G'],[{G:'SMU1',D:'PMU1-1'},'port.G']]){
  const p=page(made(ports)),found=m.stepIssue(p);
  assert.equal(found?.field,field,JSON.stringify(ports));assert.throws(()=>m.resolveSteps(p),error=>error.field===field);
  assert.doesNotMatch(language.translate(found.message),/[㐀-鿿]/,found.message);
 }
 const short=m.editSteps(made(MIX),{rows:rows([500,.5,0,.1,'Ig'],[20000,0,0,.1,'Id'])}),text=m.stepIssue(page(wire(short,SMU))).message;
 assert.match(text,/^第 1 步：只用 SMU 时，每步要是整毫秒/);assert.doesNotMatch(language.translate(text),/[㐀-鿿]/);
});
test('one table survives every change of ports and back',()=>{
 let s=made(MIX);s=m.editSteps(s,{loops:'3',rows:rows([100000,1,.5,.1,'Ig, Vb'],[200000,0,0,.1,'Id'],[300000,-1,0,.1,''])});
 const table=levels(page(s));
 for(const ports of [SMU,PAIR,{G:'PMU1-1',D:'SMU3'},SMU,{G:'PMU1-1',B:'SMU1',D:'SMU3'},{D:'PMU1-1'},MIX]){s=wire(s,ports);assert.deepEqual(plain(levels(page(s))),plain(table),JSON.stringify(ports));}
 assert.equal(page(s).timing.steps.loops,'3');assert.equal(m.stepIssue(page(s)),null);assert.equal(page(s).template,'pmu-smu-hybrid');
 s=wire(s,SMU);assert.equal(page(s).timing.cycles,'3');assert.equal(m.stepIssue(page(s)),null);
 // Settings that only the SMU form knows come back with it.
 let own=made({...SMU,S:'SMU4'});const t=plain(page(own).timing);t.segments[0].bias.S='0.2';t.segments[0].read='Ig, Is';t.integrationPreset='short';
 own=m.editTiming(own,t);own=wire(wire(own,MIX),{...SMU,S:'SMU4'});
 assert.equal(page(own).timing.segments[0].bias.S,'0.2');assert.equal(page(own).timing.segments[0].read,'Ig, Is');assert.equal(page(own).timing.integrationPreset,'short');
 assert.deepEqual(plain(page(m.validate(plain(own)))),plain(page(own)),'saving and opening again changes nothing');
});
test('D keeps its current limit whichever instrument drives it',()=>{
 let s=made(MIX);assert.equal(page(s).timing.sequenceDrainBias.complianceA,'0.001');
 s=m.editSteps(s,{rows:rows([50000,.5,0,.1,'Ig'],[50000,0,0,.1,'Id']),timing:{sequenceDrainBias:{complianceA:'0.0001'}}});
 s=wire(s,SMU);assert.equal(page(s).terminals.find(x=>x.logical==='D').compliance,'0.0001');
 s=m.edit(s,'D',{compliance:'0.00001',complianceMode:'custom'});
 s=wire(s,MIX);assert.equal(page(s).timing.sequenceDrainBias.complianceA,'0.00001');assert.equal(m.stepIssue(page(s)),null);
 s=wire(s,PAIR);s=wire(s,MIX);assert.equal(page(s).timing.sequenceDrainBias.complianceA,'0.00001');
});
test('an untouched example follows the ports; an edited table never does',()=>{
 assert.deepEqual(plain(levels(page(made(SMU)))),[[200000,'0.5','0','0.1','Ig, Id'],[200000,'0','0','0.1','Ig, Id']]);
 assert.deepEqual(plain(levels(page(made(MIX)))),[[1000,'0.5','0','0.1','Ig, Ib'],[20000,'0','0','0.1','Id']]);
 assert.deepEqual(plain(levels(page(made(PAIR)))),[[1000,'0.5','0','0.1','Ig, Id'],[1000,'0','0','0.1','Ig, Id']]);
 let s=m.editSteps(made(MIX),{rows:rows([1000,.6,0,.1,'Ig'],[20000,0,0,.1,'Id'])});s=wire(s,PAIR);
 assert.deepEqual(plain(levels(page(s))),[[1000,'0.6','0','0.1','Ig'],[20000,'0','0','0.1','Id']]);
});
const inventory={physicalModelsVerified:true,hardwareLimitsVerified:true,slots:[{family:'PMU',channel:1,type:'PMU',physicalType:'PMU',rpmCount:0,rpmChannels:[],physicalIdentityVerified:true,ratingsVerified:true}]};
function pulseWire(s){
 const p=m.resolveSteps(page(s)),v=p.timing,at=key=>p.terminals.find(row=>row.logical===key).resource;
 assert.equal(v.sequenceDrainBias,null);assert.equal(r.pageToBasicProgram.length>0,true);
 return k.compileSweep({executionMode:'pulse',settings:v,resource:at(v.terminal),wiringConfirmed:true,
  ...(v.arbPartner?{arbPartner:{settings:{...v,...v.arbPartner,rateHz:v.rateHz,arbPartner:null,secondary:null},resource:at(v.arbPartner.terminal),wiringConfirmed:true}}:{})},{inventory,capabilities:modules.get('dkts-capabilities')});
}
test('G and D on one PMU card become one two-channel waveform: D may step, and is read during a short pulse',()=>{
 const s=m.editSteps(made(PAIR),{loops:'5',rows:rows([100,1,0,.1,'Ig, Id'],[200,0,0,.2,'Id'],[100,0,0,0,''])});
 assert.equal(m.stepIssue(page(s)),null);
 const c=pulseWire(s),v=page(s).timing;
 assert.equal(c.canExecute,true);assert.deepEqual(Array.from(c.active),['gate','drain']);assert.equal(c.userReads,undefined);
 assert.deepEqual([v.terminal,v.channel,v.arbPartner.terminal,v.arbPartner.channel,v.arb.blocks[0].loops],['G','1','D','2','5']);
 assert.deepEqual([...new Set(v.arbPartner.arb.blocks[0].segments.map(x=>x.stopV))],['0.1','0.2','0']);
 assert.equal(v.arb.blocks[0].segments.reduce((n,x)=>n+Number(x.durationUs),0),400);
 // No SMU command and no other channel.
 assert.ok(c.pulse.setup.every(line=>/^(SS|ZE|:PMU:)/.test(line)),c.pulse.setup.join());
});
test('a single PMU terminal needs neither a second channel nor an SMU',()=>{
 const s=m.editSteps(made({D:'PMU1-2'}),{rows:rows([100,9,9,1,'Id, Vd'],[100,9,9,0,'Id'])}),c=pulseWire(s);
 assert.equal(page(s).timing.arbPartner,null);assert.equal(page(s).timing.terminal,'D');assert.deepEqual(Array.from(c.active),['drain']);
 assert.ok(!c.pulse.setup.some(line=>/ 1,/.test(line)&&/OUTPUT/.test(line)));
 assert.equal(Math.max(...page(s).timing.arb.blocks[0].segments.map(x=>Number(x.stopV))),1,'levels of unassigned terminals are not used');
});
test('with SMUs only a step too short for them is kept and named; once fixed the test runs on the SMUs',()=>{
 let s=wire(m.editSteps(made(MIX),{rows:rows([500,.5,0,.1,'Ig'],[50000,0,0,.1,'Id'])}),SMU);
 assert.equal(page(s).kind,'pulse');assert.equal(m.stepIssue(page(s)).field,'steps.rows.0.durationUs');assert.deepEqual(plain(m.stepColumns(page(s))),['G','B','D']);
 s=m.editSteps(s,{rows:rows([50000,.5,0,.1,'Ig'],[50000,0,0,.1,'Id'])});
 assert.equal(page(s).kind,'time');assert.deepEqual(plain(r.pageToBasicProgram(page(s),m).smuTimed.channels.map(x=>x.role)),['gate','body','drain']);
});
test('tests saved by 0.8.261 open as the joined test and keep their commands',()=>{
 for(const ports of [SMU,{G:'SMU1',D:'SMU3'}]){
  const s=plain(made(ports)),p=page(s);delete p.timeline;p.name='SMU 脉冲时序';const before=JSON.stringify(r.pageToBasicProgram(p,m)),q=page(m.validate(s));
  assert.ok(q.timeline);assert.equal(q.name,'SMU 脉冲时序');assert.equal(JSON.stringify(r.pageToBasicProgram(q,m)),before);
 }
 const mixed=plain(made(MIX)),old=page(mixed);delete old.timeline;const timing=plain(old.timing),next=page(m.validate(mixed));
 assert.deepEqual(plain(next.timing),timing);assert.ok(next.timeline);
 // G sat on a PMU and was left out: its hidden level must not become a pulse.
 const s=plain(made({G:'SMU1',D:'SMU3'})),p=page(s);delete p.timeline;
 for(const each of s.pages)each.terminals.find(x=>x.logical==='G').resource='PMU1-1';if(s.portMapping)s.portMapping.G='PMU1-1';
 const q=page(m.validate(s));assert.equal(q.kind,'pulse');assert.deepEqual(plain(q.timing.steps.rows.map(x=>x.G)),['0','0']);
});
test('a copy and a saved template stay the joined test',()=>{
 for(const ports of [SMU,MIX,PAIR]){
  const s=made(ports),p=page(s);
  for(const next of [m.duplicateSetup(s,'test',p.id),m.insertSetup(s,m.templateSnapshot(s,'test',p.id))]){
   const q=page(next);assert.notEqual(q.id,p.id);assert.equal(q.template,p.template);assert.ok(q.timeline);assert.deepEqual(plain(q.timing),plain(p.timing));assert.equal(m.stepIssue(q),null);
  }
 }
});
test('the page shows the assigned ports as columns and asks for no mode',()=>{
 const keys=f=>f.headers().map(([key])=>key),mid=(...list)=>['step','start','duration',...list,'acquisition','actions'];
 for(const [ports,columns] of [[SMU,['G','B','D']],[MIX,['G','B','D']],[{G:'PMU1-1',D:'SMU3'},['G','D']],[PAIR,['G','D']],[{D:'PMU1-2'},['D']]]){
  const f=mount(A,{ports:{S:'GNDU',G:'None',B:'None',D:'None',...ports}});assert.deepEqual(keys(f),mid(...columns));assert.equal(f.selects().length,1,'the time unit only');assert.deepEqual(f.warnings(),[]);
  assert.equal(f.headers()[3][1],columns[0]+' · '+ports[columns[0]]+' (V)');
  for(const section of ['target','strategy','sweep'])f.section(section);
 }
 const f=mount(A,{ports:{S:'GNDU',...PAIR}});
 assert.ok(f.texts().some(text=>/^G、D 都由 PMU 输出和采集/.test(text)));assert.equal(f.cell('steps.sampleMs'),undefined);
 assert.deepEqual(plain(f.plan().curves.filter(x=>x.legend!==false).map(x=>x.id)),['G','D']);
 f.section('strategy');assert.ok(!f.texts().includes('限流 (A)'));assert.equal(f.cell('sequenceDrainBias.complianceA'),undefined);
 // Lengthening the short step on the page turns it into the SMU form at once.
 const g=mount(A,{ports:{S:'GNDU',...SMU},change:s=>{const next=wire(m.editSteps(wire(m.validate(s),MIX),{rows:rows([500,.5,0,.1,'Ig'],[50000,0,0,.1,'Id'])}),SMU);Object.assign(s,plain(next));}});
 assert.equal(g.active().kind,'pulse');assert.match(g.warnings().join(),/每步要是整毫秒/);
 g.cell('steps.rows.0.durationUs').onCommit('50000');
 assert.equal(g.active().kind,'time');assert.deepEqual(keys(g),mid('G','B','D'));assert.deepEqual(g.warnings(),[]);
});
test('any change of ports is accepted with any table, and what runs compiles',()=>{
 const G=['None','SMU1','PMU1-1'],B=['None','SMU2','PMU1-2'],D=['None','SMU3','PMU2-1','PMU1-2'],all=[];
 for(const g of G)for(const b of B)for(const d of D)if(b!==d||b==='None')all.push({G:g,B:b,D:d});
 const list=[rows([100000,.5,.2,.1,'Ig, Id'],[100000,-.5,0,.1,'Vd']),rows([50.5,1,1,1,'Ig, Ib, Id']),rows(['',1,'x',1,'Zz']),rows([2e8,1,0,.1,''],[1e6,0,0,.1,'Id, Vd'])];
 const ran={};
 for(const table of list){
  let s=m.editSteps(made({G:'PMU1-1',D:'SMU3'}),{rows:table});const want=plain(levels(page(s)));
  for(let i=0;i<all.length;i++)for(const ports of [all[i],all[(i*7+3)%all.length]]){
   s=wire(s,ports);const p=page(s),{route}=m.timelineRoute(p);
   assert.deepEqual(plain(levels(p)),want,JSON.stringify(ports));
   if(m.stepIssue(p))continue;
   ran[route]=(ran[route]||0)+1;
   if(route==='smu')r.pageToBasicProgram(p,m);else m.resolveSteps(p);
  }
 }
 for(const route of ['smu','pmu-smu','pmu'])assert.ok(ran[route]>0,route);
});
test('the assistant sees the table of the present ports and previews only what can run',()=>{
 const window={DKDSPluginModules:{define:(_,name,value)=>modules.set(name,value),require:(_,name)=>modules.get(name)}};
 for(const file of ['kxci-protocol','offline-routine'])if(!modules.has(file==='offline-routine'?'offlineRoutine':file))
  vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../integrations/dkds-native/'+file+'.js'),'utf8'),{window,console});
 const params=modules.get('offlineParameters'),offline=modules.get('offlineRoutine');
 const at=ports=>{const s=made(ports),p=page(s),paths=params.fields(m,p).map(x=>x.path);return {s,p,paths,grid:offline.timingGrid(m,p,()=>r.pageToSweepProgram(p,m))};};
 const mix=at(MIX),pair=at(PAIR),smu=at(SMU);
 const levelsOf=x=>['G','B','D'].filter(key=>x.paths.some(path=>path==='timing.steps.rows.0.'+key));
 assert.deepEqual(levelsOf(mix),['G','B','D']);assert.deepEqual(levelsOf(pair),['G','D']);
 assert.ok(mix.paths.includes('timing.sequenceDrainBias.complianceA'));assert.ok(!pair.paths.some(path=>/sequenceDrainBias|sampleMs|readLoops/.test(path)));
 for(const each of [mix,pair,smu])assert.equal(each.grid.compiled,true,JSON.stringify(each.grid.issue));
 assert.deepEqual(plain(pair.grid.profile.channels.map(x=>x.terminal)),['G','D']);
 assert.deepEqual([mix,pair,smu].map(x=>m.catalogTemplateOf(x.p)),['pmu-smu-hybrid',A,'smu-list-pulse']);
 const blocked=at({G:'PMU1-1',B:'PMU1-2',D:'PMU2-1'}).grid;
 assert.equal(blocked.compiled,false);assert.match(JSON.stringify(blocked.issue),/不能同时接 PMU/);
});
test('the advice for a wrong wiring can be followed',()=>{
 const say=ports=>m.timelineRoute(page(made(ports))).message;
 assert.match(say({G:'PMU1-1',B:'SMU2'}),/把它接到同一张 PMU 卡，或设为未分配/);
 assert.match(say({G:'PMU1-1',B:'SMU2',D:'PMU1-2'}),/两路已用完，请在上方把 B 设为未分配/);
 assert.match(say({G:'SMU1',B:'SMU2',D:'PMU1-2'}),/其中一个接到同一张 PMU 卡，另一个设为未分配/);
 // Following it gives a wiring that runs.
 for(const ports of [{G:'PMU1-1',B:'PMU1-2'},PAIR,{G:'PMU1-1',D:'PMU1-2'}])assert.equal(m.stepIssue(page(made(ports))),null);
});
test('the preview names and orders its lines alike for every wiring',()=>{
 for(const [ports,ids] of [[SMU,['G','B','D']],[MIX,['G','B','D']],[PAIR,['G','D']]]){
  const f=mount(A,{ports:{S:'GNDU',G:'None',B:'None',D:'None',...ports}}),curves=f.plan().curves.filter(x=>x.legend!==false);
  assert.deepEqual(plain(curves.map(x=>[x.id,x.label])),ids.map(x=>[x,x]));
 }
});
test('a terminal that sourced current goes to the pulse form at 0 V and comes back as it was',()=>{
 const s=plain(made({G:'SMU1',D:'SMU3'})),p=page(s);
 p.timing.sourceModes.D='current';p.timing.voltageLimitsV={...p.timing.voltageLimitsV,D:'1'};for(const row of p.timing.segments)row.currentBias.D='1e-6';
 const set=m.validate(s),pulse=wire(set,{G:'PMU1-1',D:'SMU3'});
 assert.deepEqual(plain(page(pulse).timing.steps.rows.map(row=>[row.G,row.D])),[['0.5','0'],['0','0']]);
 const back=page(wire(pulse,{G:'SMU1',D:'SMU3'}));
 assert.equal(back.timing.sourceModes.D,'current');assert.deepEqual(plain(back.timing.segments.map(row=>row.currentBias.D)),['1e-6','1e-6']);
});
