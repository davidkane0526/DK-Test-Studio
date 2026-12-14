#!/usr/bin/env node
'use strict';
// Opt-in observation pass only. Never inject a trace into a release baseline.
// HOST: new-Core, local-preview-only tree. SDK: matching edited SDK visual-contract.js.
const fs=require('node:fs'),path=require('node:path');
const {capture,cases}=require('./verify-4200-layout.cjs');
const {chromium}=require('playwright');
async function run([src,sdk,dir]){
 const host=fs.realpathSync(src),out=path.resolve(dir);
 const manifest=JSON.parse(fs.readFileSync(path.join(host,'DKTS_FRAMEWORK_STAGING.json'),'utf8'));
 if(manifest.upstream?.sourceMode!=='local-preview'||manifest.upstream.verified!==false)throw Error('Run only on a distinct edited-Core preview');
 if(out===host||out.startsWith(host+path.sep))throw Error('Output must be outside the host');
 const {inspectMountedUnitStyles:inspect}=require(fs.realpathSync(sdk));
 if(typeof inspect!=='function')throw Error('A matching SDK with mounted Unit audit is required');
 const results=[],report={devices:[]};
 fs.mkdirSync(out);
 const browser=await chromium.launch({headless:true,executablePath:process.env.DKTS_CHROMIUM||undefined,args:['--disable-background-networking','--disable-sync','--disable-breakpad','--no-first-run']});
 const observe={
  before:page=>page.addInitScript(()=>document.addEventListener('load',event=>{
   if(event.target?.src?.endsWith('/ui-infrastructure.js')&&!window.__dktsAudit)
    window.__dktsAudit=window.DKDSUI?.beginInlineTrace?.();
  },true)),
  done:page=>page.evaluate(()=>window.__dktsAudit?.release()),
  async after(page,{name,ROOT,PLUGIN}){
   const params={ROOT,PLUGIN};
   const audit=await page.evaluate('(({ROOT,PLUGIN})=>('+inspect.toString()+')({root:document.querySelector(ROOT),sheets:Array.from(document.styleSheets).filter(s=>s.ownerNode?.getAttribute("data-plugin-id")===PLUGIN),trace:window.__dktsAudit}))('+JSON.stringify(params)+')');
   results.push({name,...audit});
  }
 };
 try{
  for(const device of cases){
   await capture({browser,host,out,device,report,observe});
   console.log(device[0],results.length,results.at(-1).coverage);
  }
  fs.writeFileSync(path.join(out,'owner-audit.json'),JSON.stringify({version:1,renderer:browser.version(),report,results},null,1)+'\n',{flag:'wx'});
  if(report.devices.some(d=>d.errors.length)||results.some(row=>!row.ok))process.exitCode=1;
 }finally{await browser.close();}
}
run(process.argv.slice(2)).catch(e=>{console.error(e.message);process.exitCode=1;});
