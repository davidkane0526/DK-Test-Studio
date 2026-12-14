#!/usr/bin/env node
'use strict';
// Extra reachability checks for R-20261213-007. No connection, scan, output,
// calibration, compensation, setting change or project import is invoked.
const fs=require('node:fs'),path=require('node:path');
const {isolate,openTest}=require('./verify-4200-layout.cjs');
const {chromium}=require('playwright');
const root='#dktsKeithley4200Page',origin='http://127.0.0.1:4200';
async function collect(browser,host,width,height,out){
 const touch=width<1200;
 const context=await browser.newContext({viewport:{width,height},deviceScaleFactor:1,isMobile:touch,hasTouch:touch,
  colorScheme:'light',locale:'zh-CN',serviceWorkers:'block',acceptDownloads:false});
 const row={width,height,blocked:[],errors:[]};
 try{
  await isolate(context,host,row.blocked);
  const page=await context.newPage();page.setDefaultTimeout(5000);
  page.on('pageerror',e=>row.errors.push(String(e.message).slice(0,140)));
  await page.clock.setFixedTime(new Date('2026-12-14T04:00:00.000Z'));
  const entry=fs.existsSync(path.join(host,'src/index.html'))?'/src/index.html':'/index.html';
  await page.goto(origin+entry+(touch?'?reactNative=1':''),{waitUntil:'load',timeout:20000});
  await page.locator(root+' [data-dkts-template-tree]').waitFor({state:'attached',timeout:10000});
  await page.evaluate(()=>document.fonts.ready.then(()=>true));
  await openTest(page,'time');
  await page.waitForFunction(()=>!document.querySelector('.dkds-scientific-nav-tools.is-touch-visible'));
  row.header=await page.evaluate(root=>{
   const e=document.querySelector(root+' [data-dkts-editor]');
   const box=n=>{const {x,y,width,height}=n.getBoundingClientRect();return [x,y,width,height];};
   const c=[...e.querySelectorAll('.dkts-dc-preset select,.dkts-dc-reference-fields :is(select,input)')].filter(b=>b.offsetWidth);
   if(c.length!==4)throw Error('Expected four live reference controls');
   const output=c.at(-1),visible=()=>{
    const r=output.getBoundingClientRect();
    return document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)===output;
   };
   const parents=[];
   for(let p=output.parentElement;p&&p!==e.parentElement;p=p.parentElement){
    const style=getComputedStyle(p);
    if(p.scrollWidth>p.clientWidth&&['scroll','auto'].includes(style.overflowX))parents.push(p);
   }
   const start=c.map(box),before=visible(),containers=[];
   for(const p of parents){
    p.scrollLeft=p.scrollWidth;
    containers.push({class:p.className,client:p.clientWidth,scroll:p.scrollWidth,moved:p.scrollLeft});
   }
   const ctx=document.createElement('canvas').getContext('2d'),style=getComputedStyle(output);
   ctx.font=style.font;
   const samplePx=ctx.measureText('Vd, Id, R').width,inner=output.clientWidth-parseFloat(style.paddingLeft)-parseFloat(style.paddingRight);
   return {editor:box(e),start,before,end:c.map(box),after:visible(),containers,outputWidth:{samplePx,inner,fits:samplePx<=inner},
    inputRow:[...e.querySelectorAll('.dkts-time-grid-fields :is(select,input),.dkts-time-terminal :is(select,input)')].filter(n=>n.offsetWidth).map(box)};
  },root);
  const screenshot=label=>page.screenshot({path:path.join(out,width+'-'+label+'.png'),animations:'disabled',caret:'hide'});
  await screenshot('header');
  const protection=page.locator('button:visible').filter({hasText:/^\s*保护\s*$/}).first();
  row.protectionAvailable=await protection.isVisible();
  if(row.protectionAvailable){
   await protection.evaluate(n=>n.click());
   const dialog=page.locator('.dkts-instrument-protection-popover:visible').first();
   await dialog.waitFor({state:'visible'});await page.waitForTimeout(200);
   row.protection=await dialog.evaluate(d=>{
    const box=n=>{const {x,y,width,height}=n.getBoundingClientRect();return [x,y,width,height];};
    const rect=d.getBoundingClientRect();
    return {box:box(d),inside:rect.x>=0&&rect.y>=0&&rect.right<=innerWidth&&rect.bottom<=innerHeight,
     controls:[...d.querySelectorAll('input,select,button')].filter(n=>n.offsetWidth).map(n=>[n.tagName,n.type,n.disabled,box(n)])};
   });
   await screenshot('protection');
  }
  return row;
 }finally{await context.close();}
}
async function main([src,dir]){
 const host=fs.realpathSync(src),out=path.resolve(dir);
 if(out===host||out.startsWith(host+path.sep))throw Error('Output must be outside the host');
 fs.mkdirSync(out);
 const browser=await chromium.launch({headless:true,executablePath:process.env.DKTS_CHROMIUM||undefined,args:['--disable-background-networking','--disable-sync','--no-first-run']});
 const rows=[];
 try{
  for(const [width,height] of [[940,627],[390,844],[1591,900]])rows.push(await collect(browser,host,width,height,out));
  fs.writeFileSync(path.join(out,'interactions.json'),JSON.stringify({renderer:browser.version(),rows},null,1)+'\n',{flag:'wx'});
  if(rows.some(r=>r.errors.length||!r.header.after||!r.header.outputWidth.fits||!r.protection?.inside))process.exitCode=1;
 }finally{await browser.close();}
}
main(process.argv.slice(2)).catch(e=>{console.error(e.message);process.exitCode=1;});
