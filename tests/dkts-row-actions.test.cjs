'use strict';
// R-20261212-008: timing tables end each row with the DC − / + pair, the view switch is plain text,
// exponents use a capital E.
const test=require('node:test'),assert=require('node:assert'),fs=require('node:fs'),path=require('node:path');
const DIR=path.join(__dirname,'../integrations/dkds-native');
const read=name=>fs.readFileSync(path.join(DIR,name),'utf8');
test('every timing table uses the shared − / + row pair and no bottom add button',()=>{
 const controls=read('panel-controls.js');
 assert.match(controls,/function rowActions\(/);
 assert.match(controls,/ctx\.ui\.parts\.markRowButton\(element,kind\)/,'the pair is the DKDS row button');
 const sources={waveform:read('panel-waveform.js'),time:read('panel-time.js'),pulse:read('panel-pulse.js')};
 for(const id of ['dkts-level-','dkts-arb-','dkts-arb-block','dkts-endurance-phase'])
  assert.ok(sources.waveform.includes("rowActions(")&&sources.waveform.includes("id:'"+id),id);
 assert.match(sources.time,/rowActions\(line,\{id:'time-segment-'/);
 assert.match(sources.time,/rowActions\(row,\{id:'time-event-'/);
 assert.match(sources.pulse,/rowActions\(row,\{id:'dkts-retention-stage-'/);
 for(const [name,text] of Object.entries(sources))
  for(const old of ["label:'＋ '","'dkts-arb-block-add'","'dkts-arb-block-remove'","'dkts-level-add'","'dkts-arb-add'",
   "'dkts-endurance-phase-add'","'dkts-retention-stage-add'","'add-time-event'","'add-time-segment'"])
   assert.ok(!text.includes(old),name+' still has '+old);
});
test('a + inserts after its own row',()=>{
 assert.match(read('panel-time.js'),/settings\.segments\.splice\(index\+1,0,/);
 assert.match(read('panel-pulse.js'),/values\.timeline\.slice\(0,i\+1\),\{kind:'off',durationS:'1'\}/);
 assert.match(read('panel-waveform.js'),/rows\.slice\(0,i\+1\),\{level:/);
});
test('the timing table view switch is text only, with no hover tip',()=>{
 const preview=read('panel-preview.js');
 assert.match(preview,/'dkts-view-switch'/);
 assert.ok(!preview.includes('dkts-segment-view-tip')&&!preview.includes('dkts-segment-view-icon'));
});
test('exponents are written with a capital E',()=>{
 assert.match(read('panel-preview.js'),/toExponential\(\)\.toUpperCase\(\)/);
 const scientific=read('panel-controls.js').match(/function scientificText\(value\)\{([^}]*)\}/)[1];
 const fn=new Function('value',scientific);
 assert.equal(fn('1e+7'),'1E+7');assert.equal(fn('2.5e-9'),'2.5E-9');assert.equal(fn('12'),'12');
});
