'use strict';
const test=require('node:test'),assert=require('node:assert'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {file}=require('../tools/dkds-source.cjs');
const plugin=path.join(__dirname,'../integrations/dkds-native');
const {create}=require(file('src/core/ui/language-translate.js'));
function tables(){
 const out={};
 const window={DKDSLanguage:{register:(id,table)=>{out[id]=table;}},DKDSPluginModules:{define:(id,name,table)=>{out[name]=table;}}};
 for(const name of [...['language-en.js','language-en-2.js','language-en-plugins.js'].map(name=>file('src/core/ui/'+name)),path.join(plugin,'language-en.js')])
  vm.runInNewContext(fs.readFileSync(name,'utf8'),{window});
 return out;
}
test('every table is in English and keeps its values',()=>{
 for(const [id,table] of Object.entries(tables()))for(const [zh,en] of Object.entries(table)){
  assert.doesNotMatch(en,/[㐀-鿿]/,id+' '+zh);
  assert.equal(en.split('§').length,zh.split('§').length,id+' '+zh);
 }
});
test('text with values and text put together from phrases is translated',()=>{
 const language=create();language.build(Object.values(tables()));
 assert.equal(language.translate('导出失败：磁盘已满x'),'Export failed: 磁盘已满x');
 assert.equal(language.translate('3 列 · 就绪'),'3 columns · Ready');
 assert.doesNotMatch(language.translate('SMU 电压超过该模块 ±210 V 理论边界'),/[㐀-鿿]/);
 assert.equal(language.translate('Plain text'),'Plain text');
});
test('the 4200A has no language switch of its own',()=>{
 const source=fs.readFileSync(path.join(plugin,'plugin.js'),'utf8');
 assert.doesNotMatch(source,/dkts-workspace-language/);
 assert.match(source,/ctx\.ui\.parts\.language/);
});
test('pinch zoom lives in the framework only',()=>{
 for(const name of fs.readdirSync(plugin).filter(entry=>entry.endsWith('.js')))
  assert.doesNotMatch(fs.readFileSync(path.join(plugin,name),'utf8'),/touchstart|touchmove/,name);
});
test('SMU and CoRun GD diagnostics translate the real local action while keeping the raw command and cause',()=>{
 const {kultInterfaceError}=require('../integrations/dkds-native/corun-task.js'),language=create();language.build(Object.values(tables()));
 for(const [cmd,mismatch] of [['GD DKTSsmu Smutimed',false],['GD DKTSCoRunCompile PmusmuCorun',true]]){
  const english=language.translate(kultInterfaceError(cmd,mismatch,mismatch?undefined:Error('GD fixture: peer reset')).message);
  assert.doesNotMatch(english,/[㐀-鿿]/);assert.ok(english.includes(cmd));assert.match(english,/Plugin Manager → Keithley 4200A/);assert.match(english,/A remote computer/);assert.match(english,/EX was not sent/);if(!mismatch)assert.match(english,/GD fixture: peer reset/);
 }
});
test('old-host v2 missing-module guidance keeps the exact GD and explains the local desktop update in English',()=>{
 const {kultInterfaceError}=require('../integrations/dkds-native/corun-task.js'),language=create();language.build(Object.values(tables()));
 for(const mismatch of [false,true]){
  const cmd='GD DKTSsmuRangeV2 Smutimed',en=language.translate(kultInterfaceError(cmd,mismatch,mismatch?undefined:Error('fixture module absent')).message);
  assert.ok(en.includes(cmd));assert.match(en,/EX was not sent/);assert.match(en,/Update that desktop app through its normal update channel/);assert.match(en,/the old resource cannot substitute for it/i);assert.doesNotMatch(en,/[㐀-鿿]/);
 }
});
