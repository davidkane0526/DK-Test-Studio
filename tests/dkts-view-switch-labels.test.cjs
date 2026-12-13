'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('fs'),path=require('path');
const read=f=>fs.readFileSync(path.join(__dirname,'..','integrations','dkds-native',f),'utf8');
test('every timing table switch reads 偏置 | 段落 (R-20261212-013, R-20261213-001)',()=>{
 const preview=read('panel-preview.js'),waveform=read('panel-waveform.js');
 assert.match(preview,/const names=labels\|\|\[tr\('偏置','Level'\),tr\('段落','Segment'\)\];/);
 assert.doesNotMatch(waveform,/自动边沿|按段编辑|按偏置/);
});
