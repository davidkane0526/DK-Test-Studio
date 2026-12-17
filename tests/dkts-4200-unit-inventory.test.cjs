'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {cases,isolate,openTest}=require('../tools/verify-4200-layout.cjs');
const {sourceInventory,classify}=require('../tools/inventory-4200-units.cjs');
const native=path.resolve(__dirname,'../integrations/dkds-native');
test('the 715px reference run covers the genuine editor template catalog, not Run actions',async()=>{
 let model;
 vm.runInNewContext(fs.readFileSync(path.join(native,'model.js'),'utf8'),
  {window:{DKDSPluginModules:{define:(_owner,_key,value)=>{model=value;}}}});
 const tablet=cases.find(([w,h])=>w===940&&h===627);
 const visible=model.KINDS.filter(k=>k.id!=='iv');
 const menu=model.testCategories(visible).flatMap(group=>[group.parentKind,...group.kinds]).filter(Boolean);
 assert.deepEqual(tablet[5],Array.from(menu,k=>k.id));
 assert.deepEqual(cases.map(c=>c[0]).sort((a,b)=>a-b),[390,744,896,940,960,1000,1100,1280,1440,1591,1920]);
 for(const kind of ['run','connect','add-test-page','scan','dkts-workspace-protection']){
  await assert.rejects(openTest(null,kind),/Not a test template/);
 }
});
test('browser gate fulfills only local staged files and blocks network, writes, traversal and sockets',async()=>{
 let intercept,socket;
 const context={route:(pattern,handler)=>{intercept=handler;},routeWebSocket:(pattern,handler)=>{socket=handler;}};
 const blocked=[];
 await isolate(context,native,blocked);
 const request=(url,method='GET')=>intercept({
  request:()=>({url:()=>url,method:()=>method,resourceType:()=>'script'}),
  fulfill:({path})=>path,abort:()=>false
 });
 const base='http://127.0.0.1:4200/';
 assert.equal(await request(base+'model.js'),path.join(native,'model.js'));
 for(const [url,method] of [[base+'model.js','POST'],[base+'..%2F..%2Fpackage.json'],[base+'missing'],
  ['https://example.invalid/model.js'],['http://127.0.0.1:4300/model.js']])assert.equal(await request(url,method),false);
 assert.equal(await socket({close:()=>true}),true);
 assert.equal(blocked.length,6);
});
test('authored inventory includes all 4200 panels, both styles and compatibility candidates, not a blanket clearance',()=>{
 const inventory=sourceInventory();
 const names=fs.readdirSync(native).filter(name=>name.startsWith('panel-')&&name.endsWith('.js')).concat(['plugin.js','ui-page.css','ui-shell.css']).sort();
 assert.deepEqual(inventory.files.map(f=>f.name),names);
 assert.equal(inventory.css.length,inventory.files.reduce((n,file)=>n+(file.declarations||0),0));
 assert.ok(inventory.calls.some(c=>c.name==='panel-preview.js'&&c.candidate==='E'));
 const legacy='#dktsKeithley4200Page [data-dkts-legacy-segment-align]';
 assert.deepEqual(inventory.css.filter(c=>c.selector===legacy).map(c=>[c.prop,c.value,c.candidate]),[['align-items','center','E']]);
 assert.notEqual(classify(legacy,'display','flex'),'E');
 assert.equal(classify('#dktsKeithley4200Page .dkts-project-plot-area','gap','8px'),'B');
 assert.equal(classify('.dkts-a-domain-group','gap','8px'),'D');
 assert.equal(classify('.dkts-template-entry','--dkds-look','soft'),'A');
 assert.equal(classify('button','justify-content','center'),'C');
});
test('plot Layout owns each longhand; partial hosts only receive the missing CSS fallback',()=>{
 let ui;
 vm.runInNewContext(fs.readFileSync(path.join(native,'ui-shell.js'),'utf8'),{
  window:{DKDSPluginModules:{define:(_id,_part,value)=>{ui=value;}}}
 });
 const recipe={display:'flex',flexDirection:'column',minWidth:'0px',minHeight:'0px',
  overflowX:'hidden',overflowY:'hidden',rowGap:'0px',columnGap:'0px'};
 const keys=Object.keys(recipe);
 for(let mask=0;mask<2**keys.length;mask++){
  const attrs={},style={...recipe},missing=keys.filter((k,i)=>mask&(1<<i));
  for(const k of missing)style[k]='';
  ui.markMissingPlotGeometry({style:Object.freeze(style),setAttribute:(key,value)=>{attrs[key]=value;}});
  assert.deepEqual(attrs,mask?{'data-dkts-legacy-plot-layout':missing.join(' ')}:{});
 }
 const inventory=sourceInventory();
 const graph=inventory.css.filter(c=>/^#dktsKeithley4200Page (?:\.dkts-project-plot-area|\[data-dkts-view="?graph"?\])$/.test(c.selector));
 assert.ok(graph.length);
 assert.deepEqual(graph.filter(c=>/^(?:min-width|min-height|display|flex(?:-direction)?|(?:row-|column-)?gap|overflow(?:-[xy])?)$/.test(c.prop)),[]);
 const legacy=inventory.css.filter(c=>c.selector.includes('data-dkts-legacy-plot-layout'));
 assert.deepEqual(legacy.map(c=>[c.prop,c.value]),[
  ['display','flex'],['flex-direction','column'],['min-width','0'],['min-height','0'],
  ['overflow-x','hidden'],['overflow-y','hidden'],['row-gap','8px'],['column-gap','8px'],
  ['row-gap','5px'],['column-gap','5px']]);
 for(const c of legacy){
  assert.equal(c.candidate,'E');
  assert.notEqual(classify(c.selector,c.prop,'initial'),'E');
  assert.notEqual(classify(c.selector,'padding',c.value),'E');
 }
});
test('project and library trees retain distinct roots and only supply slots released by each public tree part',()=>{
 let ui;
 vm.runInNewContext(fs.readFileSync(path.join(native,'ui-shell.js'),'utf8'),{
  window:{DKDSPluginModules:{define:(_id,_part,value)=>{ui=value;}}}
 });
 const keys=['display','flexDirection','minHeight','rowGap','columnGap'];
 const layout={display:'flex',flexDirection:'column',minHeight:'0px',rowGap:'4px',columnGap:'4px'};
 const units={},host={},row=()=>{},action=()=>{};
 for(let mask=0;mask<32;mask++){
  const style={...layout},missing=keys.filter((_,i)=>mask&(1<<i));
  for(const key of missing)delete style[key];
  const part=name=>(parent,arg)=>{
   assert.equal(parent,host);assert.equal(arg,'test');
   return {name,style:Object.freeze(style),attrs:{},setAttribute(k,v){this.attrs[k]=v;}};
  };
  const parts={createTree:({units:provided})=>{
   assert.equal(provided,units);
   return {root:part('root'),branch:part('branch'),groups:part('groups'),group:part('group'),leaves:part('leaves'),row,action};
  }};
  const tree=ui.navigationTree(parts,units);
  assert.equal(tree.row,row);assert.equal(tree.action,action);
  assert.deepEqual(tree.root(host,'test').attrs,{}); // library container, not project
  for(const name of ['projectRoot','branch','groups','group','leaves']){
   const element=tree[name](host,'test');
   assert.equal(element.name,name==='projectRoot'?'root':name);
   assert.deepEqual(element.attrs,mask?{'data-dkts-tree-layout':missing.join(' ')}:{});
  }
 }
 const {css}=sourceInventory();
 assert.deepEqual(css.filter(s=>s.candidate==='B'),[]);
 assert.deepEqual(css.filter(s=>s.selector.includes('data-dkts-tree-layout')).map(s=>[s.prop,s.value]),[
  ['display','flex'],['flex-direction','column'],['min-height','max-content'],
  ['row-gap','var(--dkts-tree-gap,4px)'],['column-gap','var(--dkts-tree-gap,4px)']]);
});
test('row, library and data-table fallback markers are independent of the opposite axis',()=>{
 let ui;
 vm.runInNewContext(fs.readFileSync(path.join(native,'ui-shell.js'),'utf8'),{
  window:{DKDSPluginModules:{define:(_id,_part,value)=>{ui=value;}}}
 });
 for(const [apply,attribute,keys] of [
  [ui.markPortRow,'data-dkts-legacy-port-layout',['display','alignItems','minWidth','rowGap','columnGap']],
  [ui.markShrinkBounds,'data-dkts-legacy-shrink',['minWidth','minHeight']],
  [node=>ui.markShrinkBounds(node,true),'data-dkts-legacy-shrink',['minHeight']]
 ]){
  for(let mask=0;mask<2**keys.length;mask++){
   const attrs={},missing=keys.filter((k,i)=>mask&(1<<i));
   const style=Object.freeze(Object.fromEntries(keys.map(key=>[key,missing.includes(key)?'':'0px'])));
   const node={style,setAttribute:(name,value)=>{attrs[name]=value;}};
   assert.equal(apply(node),node);
   assert.deepEqual(attrs,mask?{[attribute]:missing.join(' ')}:{});
  }
 }
 const {css}=sourceInventory();
 const fallbacks=css.filter(s=>/data-dkts-legacy-(?:shrink|port-layout)/.test(s.selector));
 assert.deepEqual(fallbacks.map(s=>[s.prop,s.value]),[
  ['min-width','0'],['min-height','0'],['display','flex'],['align-items','center'],
  ['min-width','0'],['row-gap','7px'],['column-gap','7px']]);
 for(const s of fallbacks){
  assert.equal(s.candidate,'E');
  assert.notEqual(classify(s.selector,s.prop,'initial'),'E');
  assert.notEqual(classify(s.selector,'padding',s.value),'E');
 }
 assert.notEqual(classify('#dktsKeithley4200Page [data-dkts-legacy-port-layout~="rowGap"]','row-gap','8px'),'E');
 assert.notEqual(classify('#dktsKeithley4200Page [data-dkts-legacy-shrink~="display"]','display','flex'),'E');
 for(const row of css){
  if(/ (?:\.dkts-(?:navigation-scroll|library-section)|\[data-dkts-raw-host\])$/.test(row.selector))
   assert.doesNotMatch(row.prop,/^min-(height|width)$/);
  if(/ \.dkts-terminal-(?:control-group|toolbar)$/.test(row.selector))
   assert.doesNotMatch(row.prop,/^(?:display|align-items|min-width|(?:row-|column-)?gap)$/);
 }
});

test('title-bar row button keeps its former plugin size only on a host without Core row-button sizing',()=>{
 // R-20261217-012: DKDS 3.72.37+ sets --dkds-row-button-size on a title-bar row button.
 const frames=[];let ui,size='';
 vm.runInNewContext(fs.readFileSync(path.join(native,'ui-shell.js'),'utf8'),{
  window:{DKDSPluginModules:{define:(_id,_part,value)=>{ui=value;}}},
  getComputedStyle:()=>({getPropertyValue:name=>name==='--dkds-row-button-size'?size:''}),
  requestAnimationFrame:fn=>frames.push(fn)
 });
 const button=connected=>{const attrs={};return {attrs,isConnected:connected,setAttribute:(n,v)=>{attrs[n]=v;}};};
 size=' 20px';const capable=button(true);
 assert.equal(ui.markRowButtonSize(capable),capable);
 assert.deepEqual(capable.attrs,{});
 size='';const legacy=button(true);ui.markRowButtonSize(legacy);
 assert.deepEqual(legacy.attrs,{'data-dkts-legacy-row-button':'rowGlyph inlineSize'});
 // Probed only once the button is in the page; it gives up after a few frames.
 const late=button(false);ui.markRowButtonSize(late);
 assert.deepEqual(late.attrs,{});
 late.isConnected=true;frames.shift()();
 assert.deepEqual(late.attrs,{'data-dkts-legacy-row-button':'rowGlyph inlineSize'});
 const {css}=sourceInventory();
 const fallbacks=css.filter(s=>s.selector.includes('data-dkts-legacy-row-button'));
 assert.deepEqual(fallbacks.map(s=>[s.prop,s.value,s.candidate]),[['--dkds-row-glyph','8px','E'],['inline-size','20px','E']]);
 assert.notEqual(classify(fallbacks[1].selector,'block-size','20px'),'E');
 assert.match(fs.readFileSync(path.join(native,'panel-waveform.js'),'utf8'),/classList\?\.add\('dkts-pmu-port-button'\);\n\s*app\.markRowButtonSize\?\.\(button\);/);
});

test('geometry already in the public Layout vocabulary is written by Core, not by plugin CSS (R-20261217-014)',()=>{
 // Unit stage 3: these were C-class declarations whose values Core accepts through units.layout.apply.
 const read=f=>fs.readFileSync(path.join(native,f),'utf8');
 const shell=read('ui-shell.css'),page=read('ui-page.css');
 assert.doesNotMatch(shell,/\.dkts-sweep-axis :dkds\(surface-header\)\{\n justify-content/);
 assert.doesNotMatch(shell,/\.dkts-sweep-axis :dkds\((?:surface-actions|panel-body)\)\{/);
 // DKDS 3.72.36 drops an explicit alignItems from Layout geometry; the flex title row uses placeItems instead (R-20261217-017).
 assert.doesNotMatch(shell,/\.dkts-sweep-axis :dkds\(surface-title\)\{display:flex/);
 assert.match(read('panel-fields.js'),/geometry\(panel\.header\?\.title,\{display:'flex',placeItems:'center',gap:'7px'\}\)/);
 assert.doesNotMatch(shell,/\.dkts-pmu-port-button\{place-items:center/);
 assert.match(shell,/\.dkts-input-settings>:dkds\(panel-body\)\{\n padding:9px 10px\n\}/);
 assert.match(shell,/\.dkts-dc-input-panel>:dkds\(panel-body\)\{gap:0\}/);
 assert.doesNotMatch(page,/:dkds\(surface-actions\)\{align-self:center/);
 assert.match(page,/\.dkts-dc-input-panel>:dkds\(surface-header\)\{\n z-index:1;/);
 assert.match(read('panel-fields.js'),/geometry\(panel\.header\?\.element,\{justifyContent:'space-between'\}\)/);
 assert.match(read('panel-plan-check.js'),/units\.layout\.apply\(panel\.body,\{variant:'identity',geometry:bodyGeometry\}\)/);
 for(const f of ['panel-dc.js','panel-pulse.js'])
  assert.match(read(f),/bodyGeometry:\{display:'grid'\},headerGeometry:\{position:'relative'\}/);
 for(const f of ['panel-render.js','plugin.js'])
  assert.match(read(f),/geometry:\{alignSelf:'center',margin:'0'\}/);
});

test('batch 10 moves more public Layout geometry from plugin CSS to Core (R-20261217-015)',()=>{
 const read=f=>fs.readFileSync(path.join(native,f),'utf8');
 const shell=read('ui-shell.css');
 assert.doesNotMatch(shell,/\.dkts-editor-tabs>\.dkts-tab-bar\{/);
 assert.match(read('panel-editor.js'),/units\.layout\.apply\(tabBar\.element,\{variant:'identity',geometry:\{flex:'0 0 auto',width:'auto'\}\}\)/);
 assert.match(shell,/:is\(\.dkts-dc-limits,\.dkts-dc-plot,\.dkts-dc-quote,\.dkts-dc-specs\) :dkds\(panel-body\)\{\n display:grid;gap:5px\n\}/);
 assert.equal(read('panel-dc.js').match(/bodyGeometry:\{alignContent:'start'[,}]/g)?.length,4);
 assert.doesNotMatch(shell,/select\.dkts-terminal-field\.dkts-terminal-field\.dkts-terminal-field\{[^}]*flex:none/);
 assert.match(shell,/\.dkts-smu-pulse-options \.dkts-timing-fields :dkds\(field-label-row\)\{margin:0\}/);
 assert.doesNotMatch(shell,/\.dkts-smu-pulse-options \.dkts-timing-fields :dkds\(field-label\)\{white-space:nowrap\}/);
 assert.match(read('panel-pulse.js'),/geometry:\{flex:'none',whiteSpace:'nowrap'\}/);
 assert.match(shell,/>\.dkts-endurance-fields\{\n grid-template-columns:repeat\(auto-fit,minmax\(min\(100%,88px\),1fr\)\)\n\}/);
 assert.equal(read('panel-waveform.js').match(/geometry:\{alignContent:'start'\}/g)?.length,4);
 // The template icon is a Layout node, so Core writes its inline box; the list-item leading slot keeps CSS.
 assert.match(shell,/\[data-dkts-test-icon\]>:dkds\(list-item-leading\)\{display:inline-block\}/);
 for(const f of ['panel-navigation.js','panel-render.js'])
  assert.match(read(f),/className:'dkts-template-icon',geometry:\{display:'inline-block'\}/);
});

test('batch 11: DC panel padding, pulse limit fields and the terminal 参考 overlay are Core Layout geometry (R-20261217-016)',()=>{
 const read=f=>fs.readFileSync(path.join(native,f),'utf8');
 const shell=read('ui-shell.css'),dc=read('panel-dc.js');
 assert.doesNotMatch(shell,/:is\(\.dkts-dc-bottom,\.dkts-dc-target,\.dkts-dc-strategy\) :dkds\(panel-body\)\{/);
 // Every panel that sat under that selector now asks Core for the same 8px 10px.
 assert.equal(dc.match(/padding:'8px 10px'/g)?.length,10);
 assert.match(read('panel-pulse.js'),/'dkts-timing-panel',\{sizing:'fill',bodyGeometry:\{padding:'8px 10px'\}\}/);
 assert.match(read('panel-settings.js'),/units\.layout\.apply\(panel\.body,\{variant:'identity',geometry:bodyGeometry\}\)/);
 assert.doesNotMatch(shell,/\.dkts-dc-limit-row>\.dkts-native-field\{flex:1\}/);
 assert.match(read('panel-pulse.js'),/units\.layout\.apply\(limit\.element,\{variant:'identity',geometry:\{flex:'1'(?:,alignContent:'start')?\}\}\)/);
 assert.match(shell,/\.dkts-dc-terminal-id>\.dkts-native-field\{\n grid-template-columns:minmax\(0,1fr\);max-width:none;inline-size:100%\n\}/);
 assert.match(shell,/>:dkds\(field-label-row\)\{\n inset-inline-start:0;margin:0;/);
 assert.match(shell,/>:dkds\(field-control\)\{\n grid-row:1;max-inline-size:none;text-indent:31px\n\}/);
 assert.match(dc,/geometry\(field\?\.element,\{position:'relative'(?:,alignContent:'start')?\}\);\n   geometry\(field\?\.labelRow,\{position:'absolute'\}\);\n   geometry\(field\?\.control,\{gridColumn:'1\/-1'\}\);/);
 assert.match(dc,/host\?\.classList\?\.contains\?\.\('dkts-dc-terminal-id'\)\?terminalReference/);
});

test('batch 12: flex rows centre with placeItems and editor fields keep align-content in Core (R-20261217-017)',()=>{
 const read=f=>fs.readFileSync(path.join(native,f),'utf8');
 const shell=read('ui-shell.css'),page=read('ui-page.css');
 // An explicit alignItems is lost on DKDS 3.72.36, and placeItems would also centre grid columns, so only flex
 // containers move, and grid fields (参考, SMU pulse timing) keep align-items in CSS.
 assert.match(shell,/\.dkts-smu-pulse-options \.dkts-dc-limits :dkds\(panel-body\)\{\n display:flex;flex-wrap:wrap;\}/);
 assert.match(read('panel-pulse.js'),/\},\{placeItems:'center'\}\);/);
 assert.match(shell,/\.dkts-dc-terminal-id>\.dkts-native-field\{align-items:center\}/);
 assert.match(shell,/\.dkts-timing-fields>\.dkts-native-field\{\n grid-template-columns:auto minmax\(48px,1fr\);grid-auto-flow:column;align-items:center;/);
 assert.doesNotMatch(page,/\.dkts-page-editor \.dkts-native-field\{align-content:start\}/);
 assert.match(read('plugin.js'),/host\?\.closest\?\.\('\.dkts-page-editor'\)\)units\.layout\.apply\(field\.element,\{variant:'identity',geometry:\{alignContent:'start'\}\}\)/);
 // A non-direct Action's element is its wrapper, not the button: no Layout geometry on the sweep × wrapper.
 assert.doesNotMatch(read('panel-fields.js'),/units\.layout\.apply\(remove\.element/);
 // A later Layout write on the same field replaces the first, so those writes carry align-content too.
 assert.match(read('panel-dc.js'),/geometry\(field\?\.element,\{position:'relative',alignContent:'start'\}\)/);
 assert.match(read('panel-pulse.js'),/geometry:\{flex:'1',alignContent:'start'\}/);
 assert.match(read('panel-pulse.js'),/createDisplayField\([^\n]*\n[^\n]*\n    if\(field\?\.element\)units\.layout\.apply\(field\.element,\{variant:'identity',geometry:\{alignContent:'start'\}\}\)/);
});

test('batch 13: popover bodies are laid out by Core popover bodyGeometry, with a fallback on older hosts (R-20261217-018)',()=>{
 const read=f=>fs.readFileSync(path.join(native,f),'utf8');
 const shell=read('ui-shell.css'),plugin=read('plugin.js');
 // Only two body rules stay: the port-scan title bar (not the body) and the outputs picker's 6px padding,
 // which is not in the accepted Layout values.
 assert.deepEqual(shell.match(/[^\n]*:dkds\(popover-body-any\)[^\n]*/g),[
  '.dkts-port-scan-popover>:not(:dkds(popover-body-any)){flex:none}',
  '.dkts-outputs-picker>:dkds(popover-body-any){padding:6px}']);
 assert.match(plugin,/units\.popover\.create\(host,bodyGeometry\?\{\.\.\.spec,bodyGeometry\}:spec\)/);
 assert.match(plugin,/dkdsUnitPopoverBodyGeometry!=='core'\)\{units\.layout\.apply\(pop\.body,\{variant:'identity',geometry:bodyGeometry\}\);pop\.reposition\?\.\(\);\}/);
 for(const f of ['panel-connection.js','panel-dc.js','panel-editor.js','panel-navigation.js','panel-plots.js','panel-preview.js'])
  assert.doesNotMatch(read(f),/units\.popover\.create\(/,f+' creates popovers through popoverWithBody');
 const geometry=[
  ['panel-connection.js',"{display:'grid',alignContent:'start',gap:'8px',padding:'10px 12px',flex:'1 1 auto',minHeight:'0',overflow:'auto'}"],
  ['panel-connection.js',"},{padding:'10px 12px'});"],
  ['panel-dc.js',"},{display:'grid',gap:'0px'});"],
  ['panel-editor.js',"{display:'grid',gap:'12px',padding:'12px'}"],
  ['panel-navigation.js',"},{padding:'10px',display:'grid',gap:'8px'});"],
  ['panel-plots.js',"},{display:'grid',gap:'10px',padding:'10px'});"],
  ['panel-preview.js',"draw?{padding:'10px',display:'grid',gap:'8px'}:undefined"]];
 for(const [f,text] of geometry)assert(read(f).includes(text),f+' '+text);
 assert.equal(read('panel-connection.js').split("},{padding:'10px 12px'});").length,3,'protection and integration popovers');
});
