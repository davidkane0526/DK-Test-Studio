'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const modules=new Map(),window={DKDSPluginModules:{define:(_,name,v)=>modules.set(name,v),require:(_,id)=>modules.get(id)}};
for(const file of ['hardware-capabilities','kxci-protocol','identity-core','model','language-en'])
 vm.runInNewContext(fs.readFileSync(require.resolve('../integrations/dkds-native/'+file+'.js'),'utf8'),{window,console,atob,btoa},{filename:file});
const model=modules.get('model'),copy=v=>JSON.parse(JSON.stringify(v));
const before=()=>model.setRoutineLoops(model.addDevice(model.addRoutine(model.add(model.initial(),'retention'))),'routine-1','7');
test('rename changes one display name only, including an inactive routine with children; full serialization round-trips',()=>{
 for(const kind of ['test','routine']){
  const s=before(),key=kind==='routine'?'routines':'pages',id=s[key][0].id,expected=copy(s);
  assert.notEqual(id,kind==='routine'?s.activeRoutineId:s.activeId);
  const name='实验 🌱 / 1',original=JSON.stringify(s);
  expected[key][0].name=name;
  assert.deepEqual(copy(model.renameTreeItem(s,kind,id,' '+name+' ')),expected);
  assert.deepEqual(copy(model.validate(JSON.parse(JSON.stringify(model.renameTreeItem(s,kind,id,name))))),expected);
  assert.equal(JSON.stringify(s),original);
 }
});
test('tree renames reject blank, long, malformed, stale and same-parent duplicate names without mutating the source',()=>{
 const s=before(),raw=JSON.stringify(s),english=modules.get('languageEn');
 for(const kind of ['test','routine']){
  const rows=kind==='test'?s.pages:s.routines,parent=kind==='test'?'routineId':'deviceId',r=rows[0],other=rows.find(x=>x[parent]===r[parent]&&x.id!==r.id&&x.name!==r.name);
  for(const invalid of [null,'','    ','long'.repeat(17),'abc\ndef','bad\u2028line','oops\ud800','x\u007fy',' '+other.name+' ']){
   assert.throws(()=>model.renameTreeItem(s,kind,r.id,invalid),e=>Object.hasOwn(english,e.message));
  }
  assert.throws(()=>model.renameTreeItem(s,kind,'gone',r.name),e=>Object.hasOwn(english,e.message));
  assert.deepEqual(copy(model.renameTreeItem(s,kind,r.id,r.name)),copy(s));
  const otherParent=rows.find(x=>x[parent]!==r[parent]);
  const x=model.renameTreeItem(s,kind,otherParent.id,'duplicate only across parents');
  assert.equal(model.renameTreeItem(x,kind,r.id,'duplicate only across parents')[kind==='test'?'pages':'routines'][0].name,'duplicate only across parents');
 }
 assert.equal(JSON.stringify(s),raw);
});
