'use strict';
// Checks layout specs against the pinned Core's own accepted values, so a panel that Core would
// refuse to mount fails here and not first in the browser.
const assert=require('node:assert/strict');
const core=name=>require(require('../tools/dkds-source.cjs').file('src/core/ui/modules/composition/'+name));
const {ACCEPTED_LAYOUT_GEOMETRY_VALUES:VALUES,ACCEPTED_LAYOUT_BREAKPOINTS:BREAKPOINTS}=core('unit-template-geometry-values.js');
const {LAYOUT_VARIANTS}=core('unit-template-layout-spec.js');
const {allocateContentRow}=core('unit-content-width.js');
const GAPS=[0,4,5,6,7,8,9,10,12,14];
function geometry(spec){
 for(const [key,value] of Object.entries(spec||{})){
  const css=key.replace(/[A-Z]/g,ch=>'-'+ch.toLowerCase());
  assert.ok(VALUES[css]?.includes(String(value)),'Core refuses '+css+':'+value);
 }
}
function checkLayout(spec){
 assert.ok([...LAYOUT_VARIANTS].includes(spec.variant),'unknown layout variant '+spec.variant);
 geometry(spec.geometry);
 for(const row of spec.responsiveGeometry||[]){
  for(const at of [row.minWidth,row.maxWidth])if(at!==undefined)assert.ok(BREAKPOINTS.map(Number).includes(at),'breakpoint '+at);
  geometry(row.geometry);
 }
 if(spec.variant==='content-row'){
  assert.ok(spec.widthPolicy?.items?.length>0&&spec.widthPolicy.items.length<=24,'content-row needs items');
  for(const gap of [spec.widthPolicy.gap,spec.widthPolicy.rowGap])if(gap!==undefined)assert.ok(GAPS.includes(gap),'gap '+gap);
 }
}
const allocate=(policy,width)=>allocateContentRow(width,policy.items,{gap:policy.gap,rowGap:policy.rowGap,overflow:policy.overflow});
module.exports={checkLayout,allocate};
