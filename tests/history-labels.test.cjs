'use strict';
// R-20261202-018: history names only what the current view cannot tell by itself.
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const source=fs.readFileSync(path.resolve(__dirname,'../integrations/dkds-native/plugin.js'),'utf8').replace(/\r\n/g,'\n');
const from=source.indexOf('  function historyLabeler(s){'),to=source.indexOf('  // Runs of every test, newest first');
const labeler=(scope,s)=>vm.runInNewContext('(plotScope,tr)=>{'+source.slice(from,to)+'return historyLabeler;}')(scope,zh=>zh)(s);
const base=()=>({activeDeviceId:'d1',
 routines:[{id:'r1',deviceId:'d1',name:'测试流程 1'},{id:'r2',deviceId:'d1',name:'老化'}],
 pages:[{id:'p1',routineId:'r1',name:'时间扫描'},{id:'p2',routineId:'r1',name:'时间扫描'},{id:'p3',routineId:'r2',name:'时间扫描'}]});
const run=(pageId,routineId,pageName='时间扫描')=>({pageId,routineId,pageName});
test('a device with several routines names the routine and its number',()=>{
 const label=labeler('device',base());
 assert.equal(label(run('p1','r1')),'测试流程 1 › 时间扫描 (1)');
 assert.equal(label(run('p2','r1')),'测试流程 1 › 时间扫描 (2)');
 assert.equal(label(run('p3','r2')),'流程 2 · 老化 › 时间扫描');
});
test('a routine numbers only its own same-named tests and a test adds nothing',()=>{
 const label=labeler('routine',base());
 assert.equal(label(run('p2','r1')),'时间扫描 (2)');
 assert.equal(labeler('routine',base())(run('p3','r2')),'时间扫描');
 assert.equal(labeler('page',base())(run('p2','r1')),'时间扫描');
});
test('one routine needs no routine name, and equal routine names get a number',()=>{
 const one=base();one.routines.pop();one.pages.pop();
 assert.equal(labeler('device',one)(run('p1','r1')),'时间扫描 (1)');
 const same=base();same.routines[0].name='老化';
 assert.equal(labeler('device',same)(run('p3','r2')),'流程 2 · 老化 › 时间扫描');
});
test('records of removed tests never share a label with a test in the tree',()=>{
 const label=labeler('routine',base());
 assert.equal(label(run('p3','r2')),'时间扫描');
 assert.equal(label(run('gone','r2')),'时间扫描 · 其他');
 assert.equal(label(run('gone2','r2')),'时间扫描 · 其他 2');
});
