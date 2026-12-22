'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('fs'),path=require('path'),vm=require('vm');
const dir=path.join(__dirname,'../integrations/dkds-native');
const read=name=>fs.readFileSync(path.join(dir,name),'utf8');
const modules=new Map(),window={DKDSPluginModules:{define:(o,n,a)=>modules.set(n,a),require:(_o,n)=>modules.get(n)}};
for(const file of ['hardware-capabilities','measurement-plan','model'])vm.runInNewContext(read(file+'.js'),{window,console});
const m=modules.get('model'),plain=x=>JSON.parse(JSON.stringify(x)),active=s=>s.pages.find(p=>p.id===s.activeId);
test('retired specification metadata does not affect a DC measurement and is retained on edit',()=>{
 const original=m.add(m.initial(),'dc'),withLegacy=plain(original),p=active(withLegacy);
 withLegacy.specs=[{id:'spec-legacy',deviceId:withLegacy.activeDeviceId,name:'Historical spec'}];
 p.associateSpecId='spec-legacy';p.dc.specIds=['spec-legacy'];
 const restored=m.validate(withLegacy);
 assert.deepEqual(plain(m.dcSummary(active(restored))),plain(m.dcSummary(active(original))));
 const edited=m.editPage(restored,{name:'Renamed existing test',note:'New note'});
 assert.deepEqual(plain(edited.specs),plain(withLegacy.specs));
 assert.equal(active(edited).associateSpecId,'spec-legacy');
 assert.deepEqual(plain(active(edited).dc.specIds),['spec-legacy']);
 for(const method of ['addSpec','associateSpec','removeDcSpec'])assert.equal(m[method],undefined);
});
test('every test uses three shared editor tabs; metadata is within Strategy',()=>{
 assert.match(read('plugin.js'),/const PAGE_TABS=\[\['sweep','Sweep'\],\['target','Target'\],\['strategy','Strategy'\]\]/);
 assert.match(read('panel-editor.js'),/const tabs=PAGE_TABS/);
 assert.match(read('panel-editor.js'),/if\(ws\.editorSection==='strategy'\)renderPageInfo\(ws\.parameters,p,s\)/);
 assert.doesNotMatch(read('panel-render.js')+read('panel-settings.js')+read('panel-dc.js'),/model\.(?:addSpec|associateSpec|removeDcSpec)\(/);
});
