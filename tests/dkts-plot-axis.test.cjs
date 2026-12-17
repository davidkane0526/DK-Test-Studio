'use strict';
// R-20261213-003: plot axis numbers never overlap each other or the axis titles.
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('fs'),path=require('path');
const dir=path.join(__dirname,'..','integrations','dkds-native');
const read=name=>fs.readFileSync(path.join(dir,name),'utf8');
const preview=read('panel-preview.js');
function grab(name){
 const start=preview.indexOf('  function '+name+'(');assert.ok(start>=0,name);
 let depth=0;for(let i=preview.indexOf('{',start);i<preview.length;i++){
  if(preview[i]==='{')depth++;else if(preview[i]==='}'&&--depth===0)return preview.slice(start,i+1);
 }
 throw Error(name);
}
const helpers=new Function('window',['tickLabelWidth','axisSiFormat','yAxisSiFormat','yLabelRoom','spacedXTicks'].map(grab).join('\n')+
 '\nconst TICK_GAP=8;return {tickLabelWidth,yLabelRoom,spacedXTicks};')({getComputedStyle:()=>({fontSize:'11px'})});
const ticks=(values,width)=>values.map((v,i)=>({__data__:v,parentNode:{getAttribute:()=>`translate(${(i*width/(values.length-1)).toFixed(2)},0)`}}));
test('X ticks are thinned on a narrow plot and keep 0 labelled',()=>{
 const values=Array.from({length:13},(_,i)=>Number((i*0.2).toFixed(1))),fmt=v=>String(v);
 const narrow=ticks(values,150),format=helpers.spacedXTicks(fmt);
 const shown=values.map((v,i)=>format(v,i,narrow)).filter(Boolean);
 assert.ok(shown.length<values.length&&shown.includes('0'),shown.join(' '));
 // Shown labels keep at least 8 px between them (same width estimate as the plugin).
 const xs=values.map((v,i)=>i*150/12),idx=values.map((v,i)=>i).filter(i=>format(values[i],i,narrow));
 for(let n=1;n<idx.length;n++){
  const a=idx[n-1],b=idx[n];
  assert.ok(xs[b]-xs[a]-(helpers.tickLabelWidth(fmt(values[a]),11)+helpers.tickLabelWidth(fmt(values[b]),11))/2>=8);
 }
 const wide=ticks(values,900),all=helpers.spacedXTicks(fmt);
 assert.equal(values.map((v,i)=>all(v,i,wide)).filter(Boolean).length,values.length);
});
test('The Y band widens for wide numbers so they keep clear of the Y title',()=>{
 const room=lo=>helpers.yLabelRoom([{points:[{y:lo},{y:-lo}]}]);
 assert.equal(room(3),58);
 assert.ok(room(0.06)>=70,String(room(0.06)));
 assert.equal(helpers.yLabelRoom([]),58);
});
test('Plan and measurement plots reserve the bottom band and use the thinned X ticks',()=>{
 assert.match(preview,/const PLOT_MARGIN_BOTTOM=50,TICK_GAP=8;/);
 assert.match(preview,/xTickFormat:spacedXTicks\(timeUnit\?timeTick:axisSiFormat\),yTickFormat:yAxisSiFormat,margin,/);
 assert.match(preview,/margin\.left=yLabelRoom\(curves\)/);
 const plots=read('panel-plots.js');
 assert.match(plots,/margin:\{left:62,bottom:app\.PLOT_MARGIN_BOTTOM\|\|58\}/);
 assert.match(plots,/xTickFormat:\(app\.spacedXTicks\|\|\(f=>f\)\)\(scaledTickFormat\(scale,'x'\)\)/);
});
test('Overall review fixes (R-20261213-003)',()=>{
 const css=read('ui-shell.css');
 // A time table with up to 4 fields a row keeps its header down to 300 px.
 assert.match(css,/@container \(max-width:420px\)\{\n #dktsKeithley4200Page \[data-dkts-time-wide\] \.dkts-time-segment/);
 assert.match(css,/@container \(max-width:300px\)\{\n #dktsKeithley4200Page \.dkts-time-segment\{grid-template-columns:repeat\(2,minmax\(0,1fr\)\)\}/);
 assert.match(read('panel-time.js'),/setAttribute\?\.\('data-dkts-time-wide',''\)/);
 // R-20261213-007: the reference bar never wraps; fields keep their own width, Outputs fits its text and the
 // bar scrolls sideways if it ever runs out of room. Ref Node shows the terminal only.
 assert.match(css,/>\.dkts-dc-reference-fields\{flex-wrap:nowrap;column-gap:10px\}/);
 assert.match(read('plugin.js'),/parentElement\?\.parentElement\?\.classList\.contains\('dkts-editor-tabs'\)\)spec\.contentTrack='last-fills'/);
 const look=fs.readFileSync(require('../tools/dkds-source.cjs').file('src/styles/unit/parts-look.css'),'utf8');
 assert.match(look,/data-dkds-field-presentation~="last-fills"\]\{flex:0 0 auto\}/);
 // Outputs is sized by the Core Field (widthPolicy content, min 10ch). Ref (V) also keeps its independent minimum.
 assert.match(read('panel-dc.js'),/key==='outputs'\?\{mode:'content',min:'10ch'\}/);
 assert.doesNotMatch(css,/data-dkts-legacy-field-size/);
 assert.match(css,/\[data-dkts-dc-field="referenceV"\]\{\s*min-inline-size:calc\(2ch/);
 assert.doesNotMatch(css,/>\.dkts-native-field:last-child :is\(input,select\)\{\n field-sizing:content/);
 assert.doesNotMatch(css,/\.dkts-dc-reference-fields\{flex-wrap:wrap/);
 assert.match(read('panel-dc.js'),/timeGroundNodes\(p\)\.map\(node=>\(\{value:node,label:node\}\)\)/);
 // Time settings, retention and stress panels fit on one row; the protection popover uses Core's form grid.
 assert.doesNotMatch(read('panel-time.js'),/持续时间 \(s\)/);
 const conn=read('panel-connection.js');
 assert.match(conn,/variant:'form-grid-2',className:'dkts-protection-limits'/);
 const protection=conn.slice(conn.indexOf('function openInstrumentProtection'),conn.indexOf('function openSmuIntegration'));
 assert.doesNotMatch(protection,/units\.note\.create/);
 // Stored 1e-6 shows as 1E-6 in number fields and the limit table.
 for(const name of ['panel-fields.js','panel-dc.js'])assert.match(read(name),/value=String\(value\)\.replace\('e','E'\)/,name);
 // An empty erase / − width shows the + width it uses.
 assert.match(read('panel-waveform.js'),/'Empty uses the \+ width\.'\),String\(e\.widthUs\?\?''\)\)/);
});
