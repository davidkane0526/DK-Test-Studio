'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('fs'),path=require('path');
const css=fs.readFileSync(path.join(__dirname,'..','integrations','dkds-native','ui-shell.css'),'utf8');
const chrome=fs.readFileSync(require('../tools/dkds-source.cjs').file('src/styles/unit/parts-base.css'),'utf8');
test('Android tablet layout keeps panels on one row (R-20261213-001)',()=>{
 // −/+ stay at the compact field height, not the 44 px touch minimum.
 assert.match(chrome,/\[data-dkds-row-action-chrome="cluster"\]\{align-self:end;justify-content:end;min-block-size:28px\}/);
 assert.doesNotMatch(css,/\.dkts-row-actions\{[^}]*--dkds-field-control-min-height/);
 // Switch: 26 px in the 34 px header.
 assert.match(css,/\.dkts-view-switch\{[^}]*--dkds-field-control-min-height:22px/);
 // Timing table and preview share a row from 600 px.
 assert.match(css,/@container dkts-dc-page \(min-width:600px\)\{\n #dktsKeithley4200Page \.dkts-bias-step-layout\[data-dkts-bias-timing=true\]\{/);
 assert.match(css,/@container dkts-dc-page \(min-width:600px\)\{\n #dktsKeithley4200Page \.dkts-time-workspace\{grid-template-columns:minmax\(0,1\.4fr\)/);
 assert.match(css,/@container dkts-pulse-page \(min-width:600px\)\{\n #dktsKeithley4200Page \.dkts-arb-workspace\{grid-template-columns:minmax\(0,1\.65fr\)/);
 // Fields go down to 96 px (88 px in a program / erase card, 92 px for PMU channel settings).
 assert.match(css,/\.dkts-timing-fields:not\([^)]*\.dkts-endurance-fields\)\{grid-template-columns:repeat\(auto-fit,minmax\(min\(100%,96px\),1fr\)\)\}/);

 const waveform=fs.readFileSync(path.join(__dirname,'..','integrations','dkds-native','panel-waveform.js'),'utf8');
 assert.match(waveform,/units\.layout\.fieldGrid\(node,\{minCellPx:88,wide:\{atOrAbovePx:850,columns:'four-or-five'\}\}\)/);
 assert.match(css,/\.dkts-pulse-channel-panel \.dkts-pulse-channel-fields\{\n grid-template-columns:repeat\(auto-fit,minmax\(min\(100%,92px\),1fr\)\)/);
 assert.doesNotMatch(css,/minmax\(min\(100%,155px\),1fr\)/);
 // The bias-step table keeps its column header until its own 330 px breakpoint.
 assert.match(css,/\.dkts-time-column-head:not\(\.dkts-bias-step-header\)\{display:none\}/);
});
test('cycle timing rows show disabled − / + and disabled buttons are dimmed (R-20261213-002)',()=>{
 const read=f=>fs.readFileSync(path.join(__dirname,'..','integrations','dkds-native',f),'utf8');
 const waveform=read('panel-waveform.js');
 assert.doesNotMatch(waveform,/if\(cycleSeries\)return;/);
 assert.equal((waveform.match(/canRemove:false,canAdd:false/g)||[]).length,2);
 assert.match(chrome,/\[data-dkds-row-action-chrome="cell"\]:has\(>button:disabled\)\{opacity:\.4\}/);
});

function segmentControls(){
 const modules=new Map(),app={actionPresentation(action,preset){action.element.attrs.chrome=preset;return action;},units:{
  layout:{create(parent,spec){
   const style=Object.freeze({alignItems:spec.geometry?.alignItems||''});
   const element={spec,children:[],style,dataset:{},attrs:{},setAttribute(k,v){this.attrs[k]=v;}};parent.children.push(element);return element;
  },
  // Unit stage 3: geometry on an existing node (the −/+ button) also goes through public Layout.
  apply(node,spec){node.applied=spec;return node;},
  rowActionChrome(node,part){node.attrs['data-dkds-row-action-chrome']=part;return node;}},
  action:{create(parent,spec){
   const element={spec,attrs:{},setAttribute(k,v){this.attrs[k]=v;}};
   parent.children.push(element);return {element};
  }}
 }};
 const ctx={ui:{parts:{markRowButton(element,kind){element.kind=kind;}}}};
 const late={tr:(_,en)=>en,dcLayout:(parent,className)=>app.units.layout.create(parent,{variant:'identity',className})};
 const window={DKDSPluginModules:{define(_id,key,module){modules.set(key,module);}}};
 for(const key of ['fields','controls']){
  const file=path.join(__dirname,'..','integrations','dkds-native','panel-'+key+'.js');
  require('node:vm').runInNewContext(fs.readFileSync(file,'utf8'),{window},{filename:file});
  modules.get(key+'Panel').attach({app,ctx,late,ws:{}});
 }
 return app;
}
function buttonContract(row,cells){
 assert.equal(row.children.length,1);
 const group=row.children[0];
 assert.equal(group.spec.variant,'identity');
 assert.equal(group.spec.className,cells?'dkts-dc-segment-actions dkts-row-actions':'dkts-dc-segment-actions');
 const base={display:'flex',alignItems:'center'};
 assert.deepEqual({...group.spec.geometry},{...base,minWidth:'0',...(cells?{}:{justifyContent:'center'})});
 assert.equal(group.children.length,2);
 return group.children.map((child,index)=>{
  if(cells){
   assert.equal(child.spec.className,'dkts-row-action-cell');
   assert.equal(child.spec.variant,'identity');
   assert.deepEqual({...child.spec.geometry},base);
   assert.equal(child.children.length,1);
  }
  const button=cells?child.children[0]:child;
  assert.equal(button.kind,index?'add':'remove');
  assert.equal(button.attrs.chrome,'compact-row');
  assert.equal(button.attrs['data-dkts-segment-icon'],index?'plus':'minus');
  assert.equal(button.spec.variant,'secondary');
  assert.equal(button.spec.direct,true);
  assert.equal(button.spec.label,'');
  assert.equal(JSON.stringify(button.applied),JSON.stringify({variant:'identity',geometry:{placeItems:'center'}}));
  return button;
 });
}
test('sweep −/+ delegates geometry to Layout without changing insertion target, limits or accessible labels',()=>{
 const app=segmentControls(),remove=()=>{},add=()=>{};
 for(const [rows,index,allowAdd,editable] of [[1,0,true,true],[3,0,true,true],[3,2,true,true],[3,0,false,true],[4,2,true,false],[16,14,true,true]]){
  const row={children:[]};
  app.sweepSegmentActions(row,{removeId:'remove-'+index,addId:'add',index,rows,allowAdd,editable,blockedTitle:'blocked',remove,add});
  const [minus,plus]=buttonContract(row,false);
  assert.equal(minus.spec.id,'remove-'+index);
  assert.equal(plus.spec.id,index===rows-1?'add':'add-after-'+index);
  assert.equal(minus.spec.onInvoke,remove);assert.equal(plus.spec.onInvoke,add);
  assert.equal(minus.spec.enabled,editable&&rows>1);
  assert.equal(plus.spec.enabled,editable&&allowAdd&&rows<16);
  assert.equal(minus.attrs['aria-label'],'Remove sweep segment');
  assert.equal(minus.spec.title,minus.attrs['aria-label']);
  assert.equal(plus.attrs['aria-label'],'Add sweep segment');
  assert.equal(plus.spec.title,allowAdd?'Add sweep segment':'blocked');
 }
});
test('timing −/+ preserves the two disabled-capable cells and only enables permitted callbacks',()=>{
 const app=segmentControls(),remove=()=>{},add=()=>{};
 for(const [canRemove,canAdd,callbacks] of [[false,false,true],[false,true,true],[true,true,true],[true,true,false]]){
  const row={children:[]};
  const group=app.controls4200.rowActions(row,{id:'event-1',removeTitle:'− event',addTitle:'+ event',canRemove,canAdd,...(callbacks?{onRemove:remove,onAdd:add}:{})});
  assert.equal(group,row.children[0]);
  const [minus,plus]=buttonContract(row,true);
  assert.equal(minus.spec.id,'event-1-remove');assert.equal(plus.spec.id,'event-1-add');
  assert.equal(minus.spec.onInvoke,callbacks?remove:undefined);
  assert.equal(plus.spec.onInvoke,callbacks?add:undefined);
  assert.equal(minus.spec.enabled,canRemove&&callbacks);assert.equal(plus.spec.enabled,canAdd&&callbacks);
  assert.equal(minus.attrs['aria-label'],'− event');assert.equal(plus.attrs['aria-label'],'+ event');
 }
});
test('standard timing buttons attach cluster and cell Chrome only to their own Layout nodes',()=>{
 const app=segmentControls(),row={children:[]};
 app.sweepSegmentActions(row,{removeId:'rm',addId:'add',index:0,rows:1,allowAdd:true,editable:true});
 const group=app.controls4200.rowActions(row,{id:'evt',removeTitle:'−',addTitle:'+'});
 for(const node of [row.children[0],group,...group.children]){
  assert.equal(node.spec.geometry.alignItems,'center');
  assert.equal(node.style.alignItems,'center');
  assert.deepEqual(node.dataset,{});
  const part=node===row.children[0]?null:node===group?'cluster':'cell';
  assert.deepEqual(node.attrs,part?{'data-dkds-row-action-chrome':part}:{});
 }
});
test('the pair has no second layout writer; retain both container gaps and the independent spec row',()=>{
 for(const rule of css.matchAll(/([^{}]+)\{([^{}]+)\}/g)){
  if(/\.dkts-(?:dc-segment-actions|row-action-cell)(?=[,:)\s\[]|$)/.test(rule[1].trim())&&!/\.dkts-dc-segment-actions\s+(?:button|:dkds)/.test(rule[1])){
   assert.doesNotMatch(rule[2],/(?:^|;)\s*(?:display|min-width|justify-content|align-items|place-items)\s*:/);
  }
 }
 assert.match(css,/\.dkts-dc-segment-actions\{gap:5px\}/);
 assert.doesNotMatch(css,/data-dkts-legacy-segment-align/);
 assert.match(css,/@container dkts-dc-page \(max-width:560px\)\{[^@]*?\.dkts-dc-segment-actions\{gap:3px\}/);
 assert.match(css,/\.dkts-dc-spec-row\{[^}]*display:flex;gap:5px;align-items:center;min-width:0;justify-content:space-between/);
});
