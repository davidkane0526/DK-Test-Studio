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
const read=f=>fs.readFileSync(path.join(native,f),'utf8');
const core=f=>fs.readFileSync(require('../tools/dkds-source.cjs').file('src/styles/unit/'+f),'utf8');
const shell=()=>read('ui-shell.css'),page=()=>read('ui-page.css'),plugin=()=>read('plugin.js');
const inventory=()=>sourceInventory();
const retired=/data-dkts-(?:legacy-|tree-layout)|\b(?:markMissingPlotGeometry|markPortRow|markShrinkBounds|markRowButtonSize)\b/;
test('the complete 4200 inventory has no parallel Core UI writer',()=>{
 const {css,counts,files,calls,lint}=inventory();
 const names=fs.readdirSync(native).filter(name=>name.startsWith('panel-')&&name.endsWith('.js')).concat(['plugin.js','ui-page.css','ui-shell.css']).sort();
 assert.deepEqual(files.map(f=>f.name),names);
 assert.equal(css.length,files.reduce((n,file)=>n+(file.declarations||0),0));
 // Four old handle-only selectors (including two rail cases) are gone; the
 // existing list/button geometry is now the only row layout owner.
 assert.ok(!css.some(row=>row.selector.includes('dkts-tree-sort-grip')));
 // The 19 additional layout declarations belong only to the compact fixed
 // DC ground summary and inline (home) SMU timing preview.
 // In .276 six domain glyph masks use Core's registered unit-icon token and
 // one icon-current look. They add no local paint writer or live instrument code.
 const glyphProps=css.filter(row=>(row.selector.includes('data-dkts-tree-glyph')||
  row.selector.includes('.dkts-template-toggle,.dkts-template-fold'))&&row.prop.startsWith('--'));
 assert.deepEqual(glyphProps.map(row=>[row.candidate,row.prop]).sort(),[
  ['A','--dkds-look'],...Array.from({length:6},()=>['A','--dkds-unit-icon'])
 ]);
 assert.deepEqual(counts.css,{A:188,D:1247});assert.deepEqual(lint,[]);
 const compact=css.filter(row=>row.selector.includes('data-dkts-dc-ground-summary')||
  row.selector.includes('dkts-dc-ground-detail')||
  row.selector.includes('.dkts-time-workspace>.dkts-plan-plot-card[data-placement="home"]'));
 assert.equal(compact.length,19);
 // Scientific tick formatting is active and may be local. It is not a fallback writer for retired Core.
 assert.ok(calls.some(c=>c.name==='panel-preview.js'&&c.candidate==='E'));
 for(const file of [...JSON.parse(read('plugin.json')).scripts,'ui-page.css','ui-shell.css'])
  assert.doesNotMatch(read(file),retired,file);
 assert.equal(classify('#dktsKeithley4200Page .dkts-project-plot-area','gap','8px'),'B');
 assert.equal(classify('.dkts-a-domain-group','gap','8px'),'D');
 assert.equal(classify('.dkts-template-entry','--dkds-look','soft'),'A');
 assert.equal(classify('button','justify-content','center'),'C');
});

test('4200 requires the full presentation contract before activation',()=>{
 const manifest=JSON.parse(read('plugin.json'));
 assert.equal(manifest.requiresCore.filter(id=>id==='ui.unit-templates.presentation').length,1);
 const {pin,file}=require('../tools/dkds-source.cjs');
 assert.equal(JSON.parse(fs.readFileSync(file('package.json'),'utf8')).version,pin.version);
 assert.match(fs.readFileSync(file('src/core/plugins/contract-runtime.js'),'utf8'),/'ui\.unit-templates\.presentation'/);
 assert.ok(JSON.parse(fs.readFileSync(file('sdk/plugin-manifest.schema.json'),'utf8')).properties.requiresCore.items.enum.includes('ui.unit-templates.presentation'));
});

test('plot Layout owns each longhand without overriding its original graph locations',()=>{
 const graph=inventory().css.filter(c=>/^#dktsKeithley4200Page (?:\.dkts-project-plot-area|\[data-dkts-view="?graph"?\])$/.test(c.selector));
 assert.ok(graph.length);
 assert.deepEqual(graph.filter(c=>/^(?:min-width|min-height|display|flex(?:-direction)?|(?:row-|column-)?gap|overflow(?:-[xy])?)$/.test(c.prop)),[]);
 assert.match(plugin(),/className:'dkts-project-plot-area',geometry:\{display:'flex',flexDirection:'column',\s*minWidth:'0',minHeight:'0',flex:'1 1 auto',overflow:'hidden',gap:'0px'\}/);
});

test('project and library roots keep their distinct Core parts',()=>{
 let ui;
 vm.runInNewContext(read('ui-shell.js'),{window:{DKDSPluginModules:{define:(_id,_part,value)=>{ui=value;}}}});
 const calls=[],host={},root=(parent)=>({parent,role:null}),branch=()=>{},groups=()=>{},group=()=>{},leaves=()=>{},row=()=>{},action=()=>{};
 const parts={createTree:({units:provided})=>{assert.equal(provided,units);return {root,branch,groups,group,leaves,row,action};}};
 const units={layout:{treeChrome:(node,role)=>{calls.push(role);node.role=role;return node;}},
  list:{leadingIcon:(node,mode)=>{calls.push(mode);node.icon=mode;return node;}}};
 const tree=ui.navigationTree(parts,units);
 for(const [name,same] of Object.entries({branch,groups,group,leaves,row,action}))assert.equal(tree[name],same);
 assert.deepEqual(tree.projectRoot(host),{parent:host,role:'scroll-tree'});
 assert.deepEqual(tree.root(host),{parent:host,role:'folding-tree'});
 const node=root(host);assert.equal(tree.icon(node),node);assert.equal(node.icon,'mask-16');
 assert.deepEqual(calls,['scroll-tree','folding-tree','mask-16']);
 assert.equal(tree.icon(null),null);
});

test('both shared-port rows request Core block alignment; no port/viewport shrink CSS writer remains',()=>{
 const editor=read('panel-editor.js');
 assert.match(editor,/const centeredRow=\{variant:'row',geometry:\{placeItems:'center'\}\}/);
 for(const name of ['control-group','toolbar'])assert(editor.includes("{...centeredRow,className:'dkts-terminal-"+name+"'}"));
 for(const row of inventory().css){
  if(/ (?:\.dkts-(?:navigation-scroll|library-section)|\[data-dkts-raw-host\])$/.test(row.selector))
   assert.doesNotMatch(row.prop,/^min-(height|width)$/);
  if(/ \.dkts-terminal-(?:control-group|toolbar)$/.test(row.selector))
   assert.doesNotMatch(row.prop,/^(?:display|align-items|min-width|(?:row-|column-)?gap)$/);
 }
});

test('the title-bar native ± button remains 20 px with the 8 px glyph',()=>{
 assert.match(read('panel-waveform.js'),/classList\?\.add\('dkts-pmu-port-button'\);/);
 assert.match(read('panel-waveform.js'),/ctx\.ui\.parts\.markRowButton\(button,kind\);/);
 assert.match(core('parts-state.css'),/--dkds-row-button-size:var\(--dkds-header-row-button-size,20px\);--dkds-row-glyph:8px/);
});

test('Layout and Panel own the standard header/body styling; DC stacking remains local',()=>{
 const s=shell(),p=page(),fields=read('panel-fields.js');
 assert.doesNotMatch(s,/\.dkts-sweep-axis :dkds\((?:surface-actions|panel-body)\)\{/);
 assert.match(fields,/geometry\(panel\.header\?\.title,\{display:'flex',placeItems:'center',gap:'7px'\}\)/);
 assert.match(fields,/geometry\(panel\.header\?\.element,\{justifyContent:'space-between'\}\)/);
 assert.match(fields,/app\.panelHeaderChrome\(panel\.header,\{minHeightPx:40,paddingPx:\[6,10\],wrap:'viewport-620'\}\)/);
 assert.match(read('panel-settings.js'),/app\.panelBodyBox\(input\.body,\{paddingPx:\[9,10\]\}\)/);
 assert.match(p,/\.dkts-dc-input-panel>:dkds\(surface-header\)\{\s*z-index:1;/);
 assert.match(read('panel-plan-check.js'),/units\.layout\.apply\(panel\.body,\{variant:'identity',geometry:bodyGeometry\}\)/);
 for(const f of ['panel-dc.js','panel-pulse.js'])assert.match(read(f),/bodyGeometry:\{display:'grid'\},headerGeometry:\{position:'relative'\}/);
 for(const f of ['panel-render.js','plugin.js'])assert.match(read(f),/geometry:\{alignSelf:'center',margin:'0'\}/);
});

test('editor tabs, compact panel body, and Endurance choose standard layouts',()=>{
 assert.doesNotMatch(shell(),/\.dkts-editor-tabs>\.dkts-tab-bar\{/);
 assert.match(read('panel-editor.js'),/units\.layout\.apply\(tabBar\.element,\{variant:'identity',geometry:\{flex:'0 0 auto',width:'auto'\}\}\)/);
 const dc=read('panel-dc.js'),wave=read('panel-waveform.js');
 assert.equal(dc.match(/bodyGeometry:\{alignContent:'start'[,}]/g)?.length,3);
 assert.match(wave,/units\.layout\.apply\(node,\{variant:'identity',geometry:\{alignContent:'start'\}\}\)/);
 assert.match(wave,/units\.layout\.fieldGrid\(node,\{minCellPx:88,wide:\{atOrAbovePx:850,columns:'four-or-five'\}\}\)/);
 assert.deepEqual([...wave.matchAll(/enduranceFields\((\w+)\)/g)].map(m=>m[1]),['cycle','gate','timing','reading']);
 assert.match(read('panel-pulse.js'),/geometry:\{flex:'none',whiteSpace:'nowrap'\}/);
 assert.doesNotMatch(shell(),/select\.dkts-terminal-field\.dkts-terminal-field\.dkts-terminal-field\{[^}]*flex:none/);
 for(const f of ['panel-navigation.js','panel-render.js'])assert.match(read(f),/className:'dkts-template-icon',geometry:\{display:'inline-block'\}/);
});

test('DC padding, pulse limit Field and terminal reference overlay retain their exact scoped ownership',()=>{
 const dc=read('panel-dc.js'),pulse=read('panel-pulse.js'),s=shell();
 assert.doesNotMatch(s,/:is\(\.dkts-dc-bottom,\.dkts-dc-target,\.dkts-dc-strategy\) :dkds\(panel-body\)\{/);
 assert.equal(dc.match(/padding:'8px 10px'/g)?.length,9);
 assert.match(pulse,/'dkts-timing-panel',\{sizing:'fill',bodyGeometry:\{padding:'8px 10px'\}\}/);
 assert.doesNotMatch(s,/\.dkts-dc-limit-row>\.dkts-native-field\{flex:1\}/);
 assert.match(pulse,/units\.layout\.apply\(limit\.element,\{variant:'identity',geometry:\{flex:'1'(?:,alignContent:'start')?\}\}\)/);
 assert.match(page(),/\.dkts-dc-terminal-id>\.dkts-native-field>:dkds\(field-label-row\)\{--dkds-look:line-right\}/);
 assert.match(dc,/app\.fieldContainerFit\(field\?\.element,\{kind:'accessory',maxEditorWidthPx:440,basisPx:118\}\)/);
 assert.match(dc,/host\?\.classList\?\.contains\?\.\('dkts-dc-terminal-id'\)\?terminalReference/);
 assert.match(plugin(),/if\(overlay\)spec\.leadingInset=\{blockPx:14,paddingPx:\[7,5\],textIndentPx:31\}/);
});

test('row and Field state use only their corresponding Layout APIs',()=>{
 const p=plugin(),pulse=read('panel-pulse.js');
 assert.match(pulse,/\},\{placeItems:'center'\}\);/);
 assert.match(pulse,/bodyRowFlow\(limits,\{gapPx:5,atOrAbovePx:560,expandedGapPx:8\}\)/);
 assert.match(pulse,/geometry:\{flex:'1',alignContent:'start'\}/);
 assert.match(pulse,/createDisplayField\([^\n]*\n[^\n]*\n    if\(field\?\.element\)units\.layout\.apply\(field\.element,\{variant:'identity',geometry:\{alignContent:'start'\}\}\)/);
 assert.doesNotMatch(page(),/\.dkts-page-editor \.dkts-native-field\{align-content:start\}/);
 assert.match(p,/host\?\.closest\?\.\('\.dkts-page-editor'\)\)units\.layout\.apply\(field\.element,\{variant:'identity',geometry:\{alignContent:'start'\}\}\)/);
 assert.match(p,/inlineLabel:\{controlMinPx:48,singleRow:true\},track:\{basisPx:180,atOrAbovePx:560,expanded:\{basisPx:0\}\}/);
 assert.doesNotMatch(read('panel-fields.js'),/units\.layout\.apply\(remove\.element/,'non-direct action element is the wrapper');
});

test('exact popover body layout and ownership are specified once',()=>{
 assert.doesNotMatch(shell(),/:dkds\(popover-body-any\)/);
 assert.match(plugin(),/units\.popover\.create\(host,bodyGeometry\?\{\.\.\.spec,bodyGeometry\}:spec\)/);
 assert.match(plugin(),/if\(chrome&&pop\?\.element\)units\.popover\.chrome\(pop,chrome\)/);
 for(const f of ['panel-connection.js','panel-dc.js','panel-editor.js','panel-navigation.js','panel-plots.js','panel-preview.js'])
  assert.doesNotMatch(read(f),/units\.popover\.create\(/,f+' creates popovers through popoverWithBody');
 for(const [f,text] of [
  ['panel-connection.js',"{display:'grid',alignContent:'start',gap:'8px',padding:'10px 12px',flex:'1 1 auto',minHeight:'0',overflow:'auto'}"],
  ['panel-dc.js',"},{display:'grid',gap:'0px'},{stack:'foreground-picker',compactBody:true});"],
  ['panel-editor.js',"{display:'grid',gap:'12px',padding:'12px'}"],
  ['panel-navigation.js',"},{padding:'10px',display:'grid',gap:'8px'});"],
  ['panel-plots.js',"},{display:'grid',gap:'10px',padding:'10px'},{stack:'foreground-picker'});"],
  ['panel-preview.js',"draw?{padding:'10px',display:'grid',gap:'8px'}:undefined"]])
  assert(read(f).includes(text),f+' '+text);
 assert.equal(read('panel-connection.js').split("},{padding:'10px 12px'});").length,3);
});

test('responsive Field labels and the size ramps keep exact numeric and container scope',()=>{
 assert.match(plugin(),/units\.field\.columnLabels\(row,\{revealAtOrBelowPx:px,scope\}\)/);
 assert.equal((read('panel-waveform.js').match(/app\.fieldColumnLabels\(row,330,'table'\)/g)||[]).length,2);
 assert.match(shell(),/container:dkts-pmu-bias dkds-field-label-table dkds-field-fit-table \/ inline-size/);
 assert.match(read('panel-time.js'),/fieldColumnLabels\(line,wideColumns\?420:300\)/);
 assert.match(plugin(),/visibility='container-below-621'/);assert.match(plugin(),/visibility='viewport-below-621'/);
 assert.match(plugin(),/preset:Object\.freeze\(\{minPx:136,maxPx:210,capAtParent:true\}\)/);
 assert.match(plugin(),/has\('dkts-segment-footer'\)\)Object\.assign\(spec,\{inlineSizePx:85,minWidthPx:0\}\)/);
 assert.match(plugin(),/units\.field\.selectFit\(field,policy\)/);
});

test('Field native queries retain original ancestor semantics and domain terminal/retention grid',()=>{
 const s=shell();
 assert.match(s,/\[data-dkts-editor-kind="pulse"\]\{container-name:dkts-dc-page dkts-pulse-page dkds-field-fit-editor dkds-unit-editor-flow dkds-unit-field-grid-editor\}/);
 assert.match(read('panel-waveform.js'),/fieldContainerFit\(row,\{kind:'table-row',maxTableWidthPx:330,minEditorWidthPx:600\}\)/);
 assert.match(s,/@container dkts-dc-page \(max-width:440px\)\{\s*#dktsKeithley4200Page \.dkts-dc-terminal\{grid-template-columns:minmax\(0,1fr\);grid-template-rows:auto\}/);
 assert.match(s,/#dktsKeithley4200Page \.dkts-dc-terminal-modes\{grid-area:2\/1\/3\/2;grid-template-rows:none;padding-block:4px 8px\}/);
 assert.match(s,/#dktsKeithley4200Page \.dkts-dc-segments\{grid-area:3\/1\/4\/2;padding:4px 10px 10px\}/);
 assert.match(s,/@container \(max-width:560px\)\{\s*#dktsKeithley4200Page \.dkts-dc-bottom\{grid-template-columns:minmax\(0,1fr\)\}/);
 assert.match(s,/@container dkts-dc-page \(max-width:620px\)\{\s*#dktsKeithley4200Page \.dkts-retention-workspace\{grid-template-columns:minmax\(0,1fr\)\}/);
});

test('Panel title/body standard APIs are opt-in; domain Psweep, DC layering and populated history stay correct',()=>{
 const css=inventory().css,p=plugin();
 assert.equal(css.filter(r=>r.candidate==='D'&&r.selector.includes('[data-dkts-psweep-off]>:dkds(panel-body)')&&r.prop==='display'&&r.value==='none').length,1);
 assert.equal(css.filter(r=>r.candidate==='D'&&r.selector.includes('.dkts-dc-input-panel>:dkds(surface-header)')&&r.prop==='z-index').length,1);
 assert.equal(css.filter(r=>r.selector.includes('data-dkts-workspace-heading] :dkds(surface-heading-stack)')).length,0);
 assert.match(p,/host\.closest\?\.\('\[data-dkts-dc-editor="sweep"\]'\)/);
 assert.match(p,/\.panelChrome\(header,spec\)/);assert.match(p,/\.bodyBox\(body,spec\)/);
 assert.match(read('panel-history.js'),/panelBodyBox\?\.\(panel\.body,\{paddingPx:0,scroll:'local'\}\)/);
});

test('native navigation rail, leading mask, user template name and focus remain scoped',()=>{
 assert.match(plugin(),/units\.layout\.treeChrome\(main,'rail'\)/);
 assert.match(plugin(),/units\.layout\.treeChrome\(ws\.nav,'panel'\)/);
 assert.match(read('panel-render.js'),/units\.header\.railChrome\(projectHeader,true\)/);
 assert.match(read('panel-navigation.js'),/units\.action\.listEntry\(action,'single-line'\)/);
 const look=core('parts-look.css');
 assert.match(look,/\.dkds-list-item-leading:not\(\.dkds-grouped-check\)\{margin:0\}/);
 assert.match(look,/mask:var\(--dkds-unit-icon\) center\/16px 16px no-repeat/);
 assert.match(look,/\[data-dkds-action-list-entry="single-line"\][\s\S]{0,420}text-overflow:ellipsis/);
 assert.match(read('panel-editor.js'),/focusUnderlineOffsetPx:4/);
});

test('Field normal labels and read-only appearance change no terminal topology or native choice badge',()=>{
 const {css}=inventory();
 const p=plugin();
 assert.match(p,/spec\.sharedRows='two-stack-through-620'/);
 assert.match(p,/if\(input&&inside\('#'\+PAGE\)\)spec\.readonlyAppearance='muted-plain'/);
 assert.match(p,/spec\.contentTrack='last-fills'/);
 assert.match(core('parts-look.css'),/data-dkds-field-presentation~="last-fills"\]\{flex:0 0 auto\}/);
 assert.ok(css.some(r=>r.candidate==='D'&&r.selector.includes('dc-mode-fields')&&r.prop==='grid-column'));
 assert.ok(css.some(r=>r.candidate==='D'&&r.selector.includes('dc-terminal-label')&&r.prop==='margin-block-start'&&r.value==='12px'));
 assert.ok(css.some(r=>r.candidate==='D'&&r.selector.endsWith(' .dkts-input-reference')&&r.prop==='padding-inline'));
 assert.ok(css.some(r=>r.candidate==='D'&&r.selector.includes('terminal-choice')&&r.prop==='pointer-events'));
});

test('ordinary plot/overlay/action chrome is standard; retain the exact 68-row domain audit',()=>{
 const {css}=inventory();
 for(const [part,prop,value] of [
  ['.dkts-sweep-axis :dkds(surface-title)::before','content','attr(data-dkts-axis)'],
  ['.dkts-bias-step-table .dkts-bias-step-row>.dkts-row-actions:last-child','grid-row','1/3'],
  ['.dkts-dc-input-panel>:dkds(surface-header)','z-index','1']])
  assert.ok(css.some(r=>r.candidate==='D'&&r.selector.endsWith(part)&&r.prop===prop&&r.value===value));
 const text=fs.readFileSync(path.join(native,'../../docs/unit-closeout-ledger.csv'),'utf8').trim().split('\n');
 assert.deepEqual(text.slice(1).map(s=>s.split(',')[0]),Array.from({length:68},(_,i)=>'C'+String(i+1).padStart(2,'0')));
 assert.match(plugin(),/units\.panel\.fillColumn\(graphic\.body,true\);/);
 assert.match(plugin(),/units\.plotView\.legendChrome\(view,'fixed-items'\);/);
});

test('new timing-table layouts require mounted desktop and compact geometry checks before Pages upload',()=>{
 const {VIEWS,KINDS}=require('../tools/verify-4200-timing-layout.cjs');
 assert.deepEqual(KINDS,[['pmu-smu-timeline','smu-list',{}],['pmu-smu-timeline','steps',{G:'PMU1-1'}],['pmu-smu-timeline','steps',{G:'PMU1-1',D:'PMU1-2'}]],'the one test in each form its ports give it');
 assert.ok(VIEWS.some(v=>v[0]===1639&&v[1]===846&&!v[4]));
 assert.ok(VIEWS.some(v=>v[0]===940&&v[4])&&VIEWS.some(v=>v[0]===390&&v[4]));
 for(const id of KINDS.map(k=>k[0])){
  assert.ok(cases.some(c=>c[0]>=1591&&c[5].includes(id)));
  assert.ok(cases.some(c=>c[0]===390&&c[5].includes(id)));
 }
 const pages=fs.readFileSync(path.resolve(__dirname,'../.github/workflows/core-pages.yml'),'utf8');
 assert.ok(pages.indexOf('node tools/verify-4200-timing-layout.cjs dist/core-preview/host')>pages.indexOf('Build the same-source Core preview'));
 assert.ok(pages.indexOf('node tools/verify-4200-timing-layout.cjs dist/core-preview/host')<pages.indexOf('Assemble legacy and signed recovery-compatible official plugin lanes'));
});
