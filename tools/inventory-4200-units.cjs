#!/usr/bin/env node
'use strict';
// Inventory, not a CSS rewriter. SDK lint, actual runtime observations and
// migration candidates are separate records. None grants a waiver.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {file,pin}=require('./dkds-source.cjs');
const {inspectPluginCss,ruleBlocks}=require(file('sdk/visual-contract.js'));
const native=path.resolve(__dirname,'../integrations/dkds-native');
const sum=bytes=>crypto.createHash('sha256').update(bytes).digest('hex');
const tally=(rows,select)=>rows.reduce((out,r)=>{const k=select(r);out[k]=(out[k]||0)+1;return out;},{});
const owners={
 A:{owner:'DKDS Unit / Theme',target:'existing public role, variant, token or part',action:'keep'},
 B:{owner:'DKTS rule + observed Unit writer',target:'existing Unit Layout track, gap or sizing',action:'review every matching state before removing any override'},
 C:{owner:'DKTS selector near standard controls',target:'verify public variant/parameter or request a generic one',action:'review; a selector alone does not establish a violation'},
 D:{owner:'DKTS domain',target:'DKTS panel/plot or semantic placement',action:'retain pending owner review'},
 E:{owner:'DKTS compatibility candidate',target:'host capability after parity on every supported host',action:'retain pending cross-host tests'}
};
// Only these individual declarations are fallbacks. Do not exempt an entire
// marker selector, other values, or unguarded graph geometry from review.
const compatibilitySlots=new Map([
 ['plot-layout',new Map([
  ['display',['display','flex']],['flexDirection',['flex-direction','column']],
  ['minWidth',['min-width','0']],['minHeight',['min-height','0']],
  ['overflowX',['overflow-x','hidden']],['overflowY',['overflow-y','hidden']],
  ['rowGap',['row-gap','8px','5px']],['columnGap',['column-gap','8px','5px']]
 ])],
 ['port-layout',new Map([
  ['display',['display','flex']],['alignItems',['align-items','center']],['minWidth',['min-width','0']],
  ['rowGap',['row-gap','7px']],['columnGap',['column-gap','7px']]
 ])],
 ['shrink',new Map([['minWidth',['min-width','0']],['minHeight',['min-height','0']]])],
 // Fields the host did not size (no Core size 'content' or widthPolicy); see panel-dc.js legacyFieldSize.
 ['field-size',new Map([['fieldSizing',['field-sizing','content']],
  ['minInlineSize',['min-inline-size','calc(2ch + 2 * var(--dkds-field-control-padding-inline,8px) + 2px)']]])],
 // Title-bar row buttons on hosts before DKDS 3.72.37 (no --dkds-row-button-size); see ui-shell.js markRowButtonSize.
 ['row-button',new Map([['rowGlyph',['--dkds-row-glyph','8px']],['inlineSize',['inline-size','20px']]])]
]);
function classify(selector,prop,value){
 // A repeated plain attribute only restores precedence; it names no other slot.
 const legacy=/^#dktsKeithley4200Page \[data-dkts-legacy-([a-z-]+)~="([a-zA-Z]+)"\](?:\[data-dkts-legacy-\1\])?$/.exec(selector);
 const fallback=legacy&&compatibilitySlots.get(legacy[1])?.get(legacy[2]);
 if(fallback&&fallback[0]===prop&&fallback.slice(1).includes(value))return 'E';
 if(['--dkds-look','--dkds-tone','--dkds-unit-icon'].includes(prop))return 'A';
 // Legacy Layout clears the declared flex alignment. The marker is absent on capable hosts.
 if(selector==='#dktsKeithley4200Page [data-dkts-legacy-segment-align]'&&prop==='align-items'&&value==='center')return 'E';
 // Explicit review shortlist from the mounted 4200 audit, not inferred from
 // a generic rule like "all gap declarations are illegal".
 if(selector==='#dktsKeithley4200Page .dkts-project-plot-area'&&(
   prop==='gap'&&['8px','6px'].includes(value)||prop==='overflow'&&value==='visible'||prop==='min-height'&&value==='360px'))return 'B';
 if(selector==='#dktsKeithley4200Page [data-dkts-view="graph"]'&&prop==='gap'&&value==='5px')return 'B';
 if(prop==='min-height'&&value==='max-content'&&/:dkds\(tree(?:-branch|-groups|-group|-leaves)?\)$/.test(selector))return 'B';
 if(/:dkds\(|\b(?:input|select|button|textarea)\b|\.dkts-(?:native-field|row-actions|terminal-field|tab-bar)/.test(selector))return 'C';
 return 'D';
}
function sourceInventory(){
 const files=[],css=[],calls=[],lint=[];
 for(const name of fs.readdirSync(native).filter(s=>/^(?:panel-.*\.js|plugin\.js|ui-(?:shell|page)\.css)$/.test(s)).sort()){
  const source=fs.readFileSync(path.join(native,name),'utf8');
  const item={name,sha256:sum(source)};files.push(item);
  if(name.endsWith('.css')){
   const blocks=ruleBlocks(source),result=inspectPluginCss(source,{path:name});
   lint.push(...result.issues);
   item.selectorOccurrences=blocks.length;item.declarations=0;
   for(const [index,{selector,declarations}] of blocks.entries()){
    for(const {prop,value} of declarations){
     item.declarations++;
     css.push({name,selectorOccurrence:index+1,selector,prop,value,candidate:classify(selector,prop,value)});
    }
   }
  }else{
   let hits=0;
   for(const [index,line] of source.split(/\r?\n/).entries()){
    if(/^\s*\/\//.test(line))continue;
    const sites=line.match(/\b(?:units\.\w+(?:\.\w+)?|(?:ctx\.ui\.parts|uiParts)\.\w+|popoverWithBody(?=\()|dcLayout|dcPanel|dcSelect|dcInput|dcField|fsproField|numericField|validatedField|markRowButton|spacedXTicks|yLabelRoom|tickLabelWidth)\b/g)||[];
    const classes=[...new Set(line.match(/\b(?:data-)?dkts-[a-z][a-z0-9-]*/g)||[])];
    if(!sites.length&&!classes.length)continue;
    const candidate=sites.some(s=>['spacedXTicks','yLabelRoom','tickLabelWidth'].includes(s))?'E':
     // popoverWithBody is units.popover.create with Core bodyGeometry (R-20261217-018).
     sites.some(s=>/^(?:units\.|uiParts\.|ctx\.ui\.parts\.|popoverWithBody$)/.test(s))?'A':'D';
    calls.push({name,line:index+1,sites,classes,candidate});hits++;
   }
   item.sourceHints=hits;
  }
 }
 return {pin:pin.commit,scope:'Authored declarations per SDK selector occurrence, not unique rules. JS references are lexical hints, not a dynamic call graph.',
  owners,files,css,calls,lint,counts:{css:tally(css,r=>r.candidate),calls:tally(calls,r=>r.candidate)}};
}
function runtimeInventory(dir,owner){
 const read=name=>JSON.parse(fs.readFileSync(path.join(dir,name+'.json'),'utf8'));
 const report=read('report');
 if(report.failures.length)throw Error('Incomplete capture');
 const controls=new Map(),screens=[];
 for(const {name,sha256} of report.devices.flatMap(d=>d.captures)){
  if(!/^[a-zA-Z0-9-]+$/.test(name)||sum(fs.readFileSync(path.join(dir,name+'.png')))!==sha256)throw Error('Missing or changed screenshot');
  const frame=read(name);
  for(const c of frame.controls){
   const key=JSON.stringify([c.scope,c.tag,c.kind,c.part,c.group,c.unit]);
   if(!controls.has(key))controls.set(key,{scope:c.scope,tag:c.tag,kind:c.kind,part:c.part,group:c.group,unit:c.unit,count:0,firstSeen:name});
   const row=controls.get(key);row.count++;
  }
  screens.push({name,sha256,version:frame.version,editor:frame.editor,controls:frame.controls.length,references:frame.references,actions:frame.actions});
 }
 const audit=JSON.parse(fs.readFileSync(owner,'utf8'));
 const signatures=new Map(),all=audit.results.flatMap(row=>row.findings);
 for(const row of audit.results){
  for(const f of row.findings.filter(x=>x.severity==='ERROR')){
   const key=JSON.stringify([f.code,f.selector,f.slot,f.value,f.writer?.value,f.computed]);
   if(!signatures.has(key))signatures.set(key,{...f,count:0,frames:[]});
   const current=signatures.get(key);current.count++;
   if(!current.frames.includes(row.name))current.frames.push(row.name);
  }
 }
 return {scope:'Observed synthetic controls only. The trace is a separate read-only observation pass, not a pixel baseline.',
  screens,controls:[...controls.values()],audit:{states:audit.results.length,complete:audit.results.every(r=>r.complete),
   errors:audit.report.devices.flatMap(d=>d.errors),counts:tally(all,f=>f.code),conflicts:[...signatures.values()]}};
}
function main([dir,owner,out]){
 if(!dir||!owner||!out)throw Error('Expected: CAPTURE_DIR OWNER_AUDIT_JSON NEW_REPORT_JSON');
 const source=sourceInventory(),observations=runtimeInventory(dir,owner);
 fs.writeFileSync(out,JSON.stringify({source,observations},null,1)+'\n',{flag:'wx'});
 console.log(JSON.stringify({files:source.files.length,counts:source.counts,observedGroups:observations.controls.length,
  audit:observations.audit.counts,conflicts:observations.audit.conflicts.length}));
 if(source.lint.length||observations.audit.errors.length||!observations.audit.complete||observations.audit.conflicts.length)process.exitCode=1;
}
if(require.main===module)main(process.argv.slice(2));
module.exports={sourceInventory,runtimeInventory,classify};
