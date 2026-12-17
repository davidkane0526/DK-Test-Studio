'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),path=require('node:path'),fs=require('node:fs');
const base=path.resolve(__dirname,'..');
const dir=path.join(base,'integrations/dkds-native');
const modules=new Map(),window={DKDSPluginModules:{define:(_o,n,a)=>modules.set(n,a),require:(_o,n)=>modules.get(n)}};
for(const file of ['hardware-capabilities','measurement-plan','model','offline-parameters','offline-routine']){
 if(file==='offline-parameters'&&!fs.existsSync(path.join(dir,file+'.js')))continue;
 vm.runInNewContext(fs.readFileSync(path.join(dir,file+'.js'),'utf8'),{window},{filename:file});
}
const model=modules.get('model'),offlineRoutine=modules.get('offlineRoutine');
const page=(template,patch={})=>{
 let s=model.add(model.initial(),template),target=s.pages.find(x=>x.id===s.activeId);
 s=model.editStress(s,s.activeId,{...target.stress,...patch,bias:{...target.stress.bias,...patch.bias}});
 return s.pages.find(x=>x.id===s.activeId);
};
let forbidden=0;
const grid=(p,n=65536)=>offlineRoutine.timingGrid(model,p,()=>{forbidden++;throw Error('unexpected sweepProgram');},n);
for(const template of ['stress','bti','hci'])test(template+' real offlineRoutine.timingGrid: default, edited, invalid and exact budget',()=>{
 const p=page(template),before=JSON.stringify(p),r=grid(p);
 assert.equal(r.compiled,true,JSON.stringify(r.issue));assert.equal(r.points,228);
 assert.equal(r.profile.mode,template);
 assert.equal(r.profile.monitor,template==='hci'?'D':'G');
 assert.equal(r.profile.monitorRows,140);
 assert.equal(r.samples[11].setGV,template==='hci'?1.5:template==='bti'?-2:1);
 assert.equal(r.samples[11].phase,'stress');
 assert.equal(r.samples.at(-1).phase,'measure');
 assert.equal(r.synthetic,true);assert.equal(r.instrumentCompiled,false);
 assert.equal(r.hardwareVerified,false);assert.equal(r.canExecute,false);
 assert.equal(grid(p,227).issue.code,'FIXTURE_LIMIT');
 assert.equal(grid(p,228).points,228);
 assert.equal(JSON.stringify(p),before);
 const changed=page(template,{initial:'off',points:'3',firstS:'1',lastS:'19999',spacing:'linear',bias:{G:'-1.2345678901234567'},monitor:'D',limitA:'2e-4'});
 const q=grid(changed);assert.equal(q.compiled,true,JSON.stringify(q.issue));
 assert.equal(q.points,95);assert.equal(q.profile.monitorRows,62);assert.equal(q.samples[0].monitor,'D');
 assert.equal(q.samples[0].setGV,-1.2345678901234567);
 assert.equal(q.samples.at(-1).plannedTimeS,19999);
 assert.equal(q.samples.filter(s=>s.stageKey==='s2'&&s.segment===3).length,7);
 assert.equal(JSON.stringify(q),JSON.stringify(grid(JSON.parse(JSON.stringify(changed)))));
 changed.stress.monitor='S';assert.equal(grid(changed).issue.path,'stress.monitor');
 assert.equal(forbidden,0);
});
test('real offlineRoutine.timingGrid: 65,536 rows strictly bounded',()=>{
 const p=page('stress',{initial:'off',points:'64',monitorPoints:'1013',firstS:'101.3',lastS:'6483.2',spacing:'linear'});
 const r=grid(p);assert.equal(r.points,65536);assert.equal(r.samples.at(-1).plannedTimeS,6483.2);
 assert.equal(grid(p,65535).issue.code,'FIXTURE_LIMIT');assert.equal(forbidden,0);
});
