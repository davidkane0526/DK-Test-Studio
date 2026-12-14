#!/usr/bin/env node
'use strict';
// Pair independent runs (including A/A). No masking, thresholds or regeneration.
// node tools/compare-4200-evidence.cjs REFERENCE REPEAT NEW_REPORT_JSON
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {compare,cases}=require('./verify-4200-layout.cjs');
const digest=bytes=>crypto.createHash('sha256').update(bytes).digest('hex');
const load=(dir,name)=>JSON.parse(fs.readFileSync(path.join(dir,name+'.json'),'utf8'));
function index(dir){
 const run=load(dir,'report');
 if(run.failures.length||run.devices.length!==cases.length||run.devices.some(d=>d.errors.length))throw Error('Incomplete observation');
 const rows=run.devices.flatMap(d=>d.captures);
 for(const {name,sha256} of rows){
  if(!/^[a-zA-Z0-9-]+$/.test(name)||digest(fs.readFileSync(path.join(dir,name+'.png')))!==sha256)throw Error('Missing or changed screenshot');
 }
 return {env:[run.version,run.platform,run.chromium,run.playwright,run.rendererEntry,!!run.settled],names:rows.map(r=>r.name)};
}
function pair(reference,current){
 const a=index(reference),b=index(current);
 if(JSON.stringify(a)!==JSON.stringify(b))throw Error('Compare only matching environments and scenarios');
 const mismatches=[];
 for(const name of a.names){
  const result=compare(reference,current,name,load(current,name));
  if(result.different)mismatches.push({name,...result});
 }
 return {env:a.env,frames:a.names.length,changedFrames:mismatches.length,
  changedDOM:mismatches.filter(m=>m.changed.length).length,
  changedFull:mismatches.filter(m=>m.images['.png']).length,
  changedDetail:mismatches.filter(m=>m.images['-editor.png']).length,mismatches};
}
if(require.main===module){
 const [reference,current,out]=process.argv.slice(2);
 if(!reference||!current||!out)throw Error('Expected two capture directories and a new report path');
 const result=pair(reference,current);
 fs.writeFileSync(out,JSON.stringify(result,null,1)+'\n',{flag:'wx'});
 console.log(JSON.stringify({...result,mismatches:undefined}));
 if(result.changedFrames)process.exitCode=1;
}
module.exports={pair};
