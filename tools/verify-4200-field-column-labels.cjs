'use strict';
// Two local host trees, no instrument or external network. Temporarily move a real row into independently sized
// inner/outer query containers; exact inclusive thresholds and accessible label/control associations must agree.
const path=require('path'),{chromium}=require('playwright'),assert=require('node:assert/strict');
const {isolate,openTest}=require('./verify-4200-layout.cjs');
async function check(host){
 const browser=await chromium.launch({executablePath:process.env.DKTS_CHROMIUM||undefined,args:['--disable-background-networking']});
 try{const ctx=await browser.newContext({viewport:{width:940,height:627},deviceScaleFactor:1,hasTouch:true});
 const logs=[];await isolate(ctx,path.resolve(host),logs);
 const page=await ctx.newPage();await page.goto('http://127.0.0.1:4200/src/index.html?reactNative=1');await page.locator('#dktsKeithley4200Page [data-dkts-template-tree]').first().waitFor();
 const out=[];
 for(const [kind,wide,limit] of [['arb',false,330],['time',false,300],['time',true,420]]){
  await openTest(page,kind);
  if(kind==='time'&&wide){
   const toggle=page.locator('#dktsKeithley4200Page [data-action-id="dkts-arb-segment-view-1"]').first();await toggle.click();
   await page.waitForFunction(()=>!!document.querySelector('#dktsKeithley4200Page [data-dkts-time-wide]'));
  }
  out.push(...await page.evaluate(({kind,wide,limit})=>{
   const root=document.querySelector('#dktsKeithley4200Page'), row=root.querySelector(kind==='arb'?'.dkts-bias-step-row:not(.dkts-bias-step-header)':'.dkts-time-segment:not(.dkts-time-column-head)');
   if(!row)throw Error('No actual row '+kind);const result=[];
   const colmark=row.getAttribute('data-dkds-field-column-labels'),legacy=row.hasAttribute('data-dkts-legacy-column-labels');
   const scope=document.createElement('div');if(wide)scope.setAttribute('data-dkts-time-wide','');
   const named=document.createElement('div'),inner=document.createElement('div');
   named.style.cssText='container: dkts-pmu-bias dkds-field-label-table / inline-size;';
   inner.style.cssText='container-type:inline-size;';root.append(scope);scope.append(named);named.append(inner);
   const holder=row.parentNode,next=row.nextSibling;inner.append(row);
   for(const n of [limit-1,limit,limit+0.5,limit+1])for(const reversed of [false,true]){
    const other=n<=limit?limit+80:limit-80;
    const outerWidth=reversed?other:n,innerWidth=reversed?n:other;
    named.style.width=outerWidth+'px';inner.style.width=innerWidth+'px';
    const observed=[...row.querySelectorAll('.dkds-field-label-row')].map(el=>{
     const wrap=el.parentElement,c=wrap.querySelector('input,select,textarea,div[role=group]'),label=el.querySelector('label');
     if(!c||!label||!(label.htmlFor===c.id||c.getAttribute('aria-labelledby')===label.id&&label.id))throw Error('Lost field association');
     if(wrap.parentElement!==row)throw Error('Nested genuine field not covered: '+el.outerHTML);
     return [getComputedStyle(el).position,getComputedStyle(el).clipPath,getComputedStyle(el).inlineSize,c.value??c.textContent,label.textContent,c.getAttribute('aria-label')];
    });if(!observed.length)throw Error('No actual field labels for '+kind);
    const expected=(kind==='arb'?outerWidth:innerWidth)<=limit;
    if(observed.some(e=>e[0]!== (expected?'static':'absolute') || e[1]!==(expected?'none':'inset(50%)')))throw Error(JSON.stringify({kind,limit,outerWidth,innerWidth,expected,observed}));
    result.push({kind,limit,outerWidth,innerWidth,expected,colmark,legacy,observed});
   }
   holder.insertBefore(row,next);scope.remove();return result;
  },{kind,wide,limit}));
 }
 return out;}finally{await browser.close();}
}
(async()=>{const [before,after]=process.argv.slice(2);if(!before||!after)throw Error('Usage: node tools/verify-4200-field-column-labels.cjs BEFORE_HOST AFTER_HOST');const b=await check(before),n=await check(after);
 const normalize=l=>l.map(({colmark,legacy,...row})=>row);
 assert.deepEqual(normalize(n),normalize(b));console.log(JSON.stringify({states:n.length,observations:n.reduce((sum,k)=>sum+k.observed.length,0),markers:[...new Set(n.map(x=>x.colmark))],evidence:n}));})().catch(e=>{console.error(e);process.exitCode=1});
