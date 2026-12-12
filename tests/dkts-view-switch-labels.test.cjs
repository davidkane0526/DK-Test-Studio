'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('fs'),path=require('path');
const read=f=>fs.readFileSync(path.join(__dirname,'..','integrations','dkds-native',f),'utf8');
test('every timing table switch reads 按偏置 | 按段 (R-20261212-013)',()=>{
 const preview=read('panel-preview.js'),waveform=read('panel-waveform.js');
 assert.match(preview,/const names=labels\|\|\[tr\('按偏置','By level'\),tr\('按段','By segment'\)\];/);
 assert.doesNotMatch(waveform,/自动边沿|按段编辑/);
});
