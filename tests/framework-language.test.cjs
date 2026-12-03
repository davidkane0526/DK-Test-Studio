'use strict';
const test=require('node:test'),assert=require('node:assert'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const ui=path.join(__dirname,'../framework/files/src/core/ui'),plugin=path.join(__dirname,'../integrations/dkds-native');
const {create}=require('../framework/files/src/core/ui/language-translate.js');
function tables(){
 const out={};
 const window={DKDSLanguage:{register:(id,table)=>{out[id]=table;}},DKDSPluginModules:{define:(id,name,table)=>{out[name]=table;}}};
 for(const file of [path.join(ui,'language-en.js'),path.join(ui,'language-en-plugins.js'),path.join(plugin,'language-en.js')])
  vm.runInNewContext(fs.readFileSync(file,'utf8'),{window});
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
test('a name somebody typed stays as it is',()=>{
 const language=create();language.build([{'测试':'Test'}]);
 assert.equal(language.translate('小王的样品测试'),'小王的样品测试');
});
test('the 4200A has no language switch of its own',()=>{
 const source=fs.readFileSync(path.join(plugin,'plugin.js'),'utf8');
 assert.doesNotMatch(source,/dkts-workspace-language/);
 assert.match(source,/ctx\.ui\.parts\.language/);
});
test('pinch zoom lives in the framework only',()=>{
 for(const name of fs.readdirSync(plugin).filter(file=>file.endsWith('.js')))
  assert.doesNotMatch(fs.readFileSync(path.join(plugin,name),'utf8'),/touchstart|touchmove/,name);
 assert.match(fs.readFileSync(path.join(ui,'plot-pinch.js'),'utf8'),/DKDSPlotPinch/);
});
