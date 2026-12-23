'use strict';
// Actual mounted Core: synthetic projects, no instrument, external network or user profile.
// Fail the Pages job on timing-table composition regressions, not just missing Unit markers.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {isolate,openTest}=require('./verify-4200-layout.cjs');
const ROOT='#dktsKeithley4200Page';
const VIEWS=[[1920,1080,'zh-CN','light',false],[1639,846,'zh-CN','light',false],[940,627,'en','dark',true],[390,844,'zh-CN','light',true]];
// R-20261223-004: one test; the ports chosen in the toolbar turn it into each of its three forms.
const KINDS=[['pmu-smu-timeline','smu-list',{}],['pmu-smu-timeline','steps',{G:'PMU1-1'}],['pmu-smu-timeline','steps',{G:'PMU1-1',D:'PMU1-2'}]];
const settle=page=>page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
async function mapPorts(page,ports){
 const entries=Object.entries(ports);if(!entries.length)return;
 // The toolbar folds into one button a moment after the page is drawn: look once it has stopped changing.
 const button=page.locator(ROOT+' [data-action-id="mobile-port-map"]').first(),toolbar=page.locator(ROOT+' [data-dkts-port-desktop="true"]').first();
 let folded,last;
 for(let i=0,same=0;i<30&&same<4;i++){folded=await button.isVisible()&&!await toolbar.isVisible();same=folded===last?same+1:0;last=folded;await page.waitForTimeout(50);}
 const scope=folded?ROOT+' .dkts-dc-port-popover':ROOT+' [data-dkts-port-desktop="true"]';
 if(folded){await button.evaluate(el=>el.click());await page.locator(scope+' select').first().waitFor({timeout:5000});}
 for(const [role,resource] of entries){
  const done=await page.evaluate(({scope,role,resource})=>{
   const el=document.querySelector(scope+' select[aria-label*="('+role+')"]');
   if(!el||![...el.options].some(option=>option.value===resource&&!option.disabled))return false;
   el.value=resource;el.dispatchEvent(new Event('change',{bubbles:true}));return true;
  },{scope,role,resource});
  if(!done)throw Error('cannot assign '+resource+' to '+role+(folded?' in the port form':' in the toolbar'));
  await settle(page);
 }
 if(folded){await page.locator(scope+' [data-action-id="apply-port-map"]').first().evaluate(el=>el.click());await settle(page);}
 const missing=await page.evaluate(({ROOT,ports})=>{
  const text=[...document.querySelectorAll(ROOT+' [data-dkts-timing-row="header"]')].map(el=>el.textContent).join(' ');
  return Object.values(ports).filter(resource=>!text.includes(resource));
 },{ROOT,ports});
 if(missing.length)throw Error('the table does not show the new ports '+missing.join(', '));
}
function measure({rootSelector,kind,desktop}){
 const fail=message=>{throw Error(kind+': '+message);};
 const root=document.querySelector(rootSelector), editor=root?.querySelector('[data-dkts-editor]');
 const visible=el=>el?.getClientRects().length&&getComputedStyle(el).visibility!=='hidden';
 const exact=(scope,selector)=>{const hit=[...scope.querySelectorAll(selector)].filter(visible);if(hit.length!==1)fail(selector+' expected one visible element; got '+hit.length);return hit[0];};
 const table=exact(editor,'[data-dkts-timing-table="'+kind+'"]');
 const scroll=exact(editor,'[data-dkts-timing-scroll="'+kind+'"]');
 if(!scroll.contains(table))fail('table not inside its dedicated scrolling owner');
 const body=table.closest('[data-dkds-unit-panel-body]');
 if(!body)fail('missing Core headed-panel body');
 const bs=getComputedStyle(body), inset=['paddingTop','paddingBottom','paddingLeft','paddingRight'].map(k=>parseFloat(bs[k]));
 if(inset.some(n=>!Number.isFinite(n)||n<6))fail('panel body lacks standard inset '+inset.join(','));
 const rows=[...table.querySelectorAll('[data-dkts-timing-row]')].filter(visible);
 if(rows.length<3||rows[0].dataset.dktsTimingRow!=='header'||rows.slice(1).some(row=>row.dataset.dktsTimingRow!=='data'))fail('expected a single header and multiple actual data rows');
 const columns=row=>[...row.querySelectorAll('[data-dkts-timing-col]')].filter(cell=>cell.closest('[data-dkts-timing-row]')===row);
 const header=columns(rows[0]), keys=header.map(cell=>cell.dataset.dktsTimingCol);
 if(keys.length<3||new Set(keys).size!==keys.length)fail('missing or duplicate header tracks');
 // One table for both tests: step, start, duration, one column per terminal, what is read, row actions.
 const terminals=keys.filter(key=>/^[GBDS]$/.test(key));
 if(JSON.stringify(keys)!==JSON.stringify(['step','start','duration',...terminals,'acquisition','actions'])||terminals.length<2)fail('wrong timing columns '+keys);
 if(kind==='steps'&&(!terminals.includes('G')||!terminals.includes('D')))fail('G and D columns are always present');
 const rect=el=>el.getBoundingClientRect(), close=(a,b)=>Math.abs(a-b)<=2;
 const track=el=>{const r=rect(el);return [r.x,r.width];};
 const baseline=header.map(track);
 if(baseline.some(([,w])=>w<12))fail('collapsed table column: '+keys.map((key,i)=>key+' '+Math.round(baseline[i][1])).join(', '));
 const actionGeometry=[],readGeometry=[];
 let controls=0;
 for(let i=1;i<rows.length;i++){
  const row=rows[i],cells=columns(row),rowKeys=cells.map(cell=>cell.dataset.dktsTimingCol);
  if(JSON.stringify(rowKeys)!==JSON.stringify(keys))fail('row '+i+' does not retain the header tracks');
  for(let j=0;j<cells.length;j++){
   const [x,w]=track(cells[j]),[hx,hw]=baseline[j];
   if(!close(x,hx)||!close(w,hw))fail('row '+i+' column '+keys[j]+' drifts: '+[x,w,hx,hw].map(Math.round).join(','));
  }
  actionGeometry.push(track(cells.at(-1)));
  // What a step reads is one field with the signal picker of Outputs; its text fits or can be opened in full.
  const cell=cells[keys.indexOf('acquisition')],read=exact(cell,'input[data-dkts-step-read]'),q=rect(read),c=rect(cell);
  if(read.getAttribute('aria-haspopup')!=='dialog')fail('the read field opens no signal list');
  if(q.width<80||q.left<c.left-2||q.right>c.right+2)fail('the read field is clipped: '+[q.width,q.right,c.right].map(Math.round));
  readGeometry.push(track(read));
  for(const control of row.querySelectorAll('input:not([type=hidden]),select,textarea')){
   if(!visible(control))continue;
   controls++;
   const name=control.getAttribute('aria-label')||[...control.labels||[]].map(l=>l.textContent.trim()).join(' ')||
    (control.getAttribute('aria-labelledby')||'').split(/\s+/).map(id=>document.getElementById(id)?.textContent.trim()||'').join(' ');
   if(!name.trim())fail('a visible row input has no accessible label');
   // Visible labels belong in the wide table header. A Core column-label
   // recipe may reveal field labels on genuinely narrow allocations.
   if(desktop&&rect(scroll).width>=640){
    const field=control.closest('.dkds-field');
    const labelRow=field?.querySelector('.dkds-field-label-row');
    if(labelRow&&visible(labelRow)){
     const style=getComputedStyle(labelRow);
     if(style.position!=='absolute'&&style.clipPath!=='inset(50%)'&&rect(labelRow).height>1)
      fail('row input repeats a visible column label on desktop');
    }
   }
  }
 }
 if(!controls)fail('missing actual editable controls');
 for(const [name,tracks] of [['actions',actionGeometry],['acquisition',readGeometry]]){
  if(tracks.length&&tracks.some(([x,w])=>!close(x,tracks[0][0])||!close(w,tracks[0][1])))fail(name+' control track shifts between rows');
 }
 // The table card holds the table only, and the page asks for no measurement mode: the time unit is its one list.
 const outside=[...body.querySelectorAll('input:not([type=hidden]),select')].filter(el=>visible(el)&&!table.contains(el)&&!el.closest('.dkts-segment-footer'));
 if(outside.length)fail('settings inside the table card: '+outside.length);
 const selects=[...editor.querySelectorAll('select')].filter(el=>visible(el)&&!el.closest('[data-dkts-parameter-controls],[data-dkts-iv-controls]')).length;
 if(selects!==1)fail('expected only the time unit list; got '+selects);
 const sb=rect(scroll),bb=rect(body),computed=getComputedStyle(scroll);
 if(sb.left<bb.left-2||sb.right>bb.right+2)fail('scroll owner extends beyond panel');
 if(scroll.scrollWidth>scroll.clientWidth+2&&!['auto','scroll'].includes(computed.overflowX))fail('horizontal overflow is not confined to a table scroller');
 if(innerWidth>=900&&scroll.scrollWidth>scroll.clientWidth+2)fail('a two-terminal table must fit without scrolling: '+scroll.clientWidth+' of '+scroll.scrollWidth);
 if(desktop&&sb.width>=rect(table).width-2&&scroll.scrollWidth>scroll.clientWidth+3)fail('unnecessary desktop overflow');
 return {rows:rows.length,columns:keys,controls,inset,scroll:[scroll.clientWidth,scroll.scrollWidth]};
}
// The opened list of one step: inside the window, clear of its field, every signal readable, chosen ones marked.
function measurePicker(){
 const fail=message=>{throw Error('signal list: '+message);};
 const list=[...document.querySelectorAll('.dkts-outputs-picker')].filter(el=>el.getClientRects().length);
 if(list.length!==1)fail('expected one open list, got '+list.length);
 const box=list[0].getBoundingClientRect();
 if(box.left<0||box.top<0||box.right>innerWidth+1||box.bottom>innerHeight+1)fail('outside the window: '+[box.left,box.top,box.right,box.bottom].map(Math.round));
 const choices=[...list[0].querySelectorAll('[aria-pressed]')];
 if(choices.length<4||choices.length%2)fail('choices: '+choices.length);
 for(const el of choices)if(el.scrollWidth>el.clientWidth+1||el.getBoundingClientRect().height<24)fail('unreadable choice '+el.textContent);
 const look=state=>choices.filter(el=>el.getAttribute('aria-pressed')===state).slice(0,1).map(el=>{const s=getComputedStyle(el);return s.backgroundColor+s.color+s.borderColor;})[0];
 if(look('true')===undefined||look('true')===look('false'))fail('a chosen signal is not marked');
 return choices.map(el=>el.textContent.trim());
}
// The other tabs of a test: every field keeps the inset of its card and stays inside it.
function measureTab({rootSelector}){
 const editor=document.querySelector(rootSelector)?.querySelector('[data-dkts-editor]'),visible=el=>el.getClientRects().length&&getComputedStyle(el).visibility!=='hidden';
 const tab=editor.querySelector('[role=tab][aria-selected=true]')?.textContent.trim(),bodies=[...editor.querySelectorAll('[data-dkds-unit-panel-body]')].filter(visible);
 if(!bodies.length)throw Error(tab+': no card');
 let fields=0;
 for(const body of bodies)for(const el of body.querySelectorAll('input:not([type=hidden]),select,textarea')){
  if(!visible(el)||el.closest('[data-dkds-unit-panel-body]')!==body)continue;
  fields++;
  const b=body.getBoundingClientRect(),q=el.getBoundingClientRect(),name=el.getAttribute('aria-label')||el.dataset.dktsParameterPath||el.tagName;
  if(q.left<b.left+6||innerWidth>=900&&q.right>b.right-6)throw Error(tab+': '+name+' touches the edge of its card '+[q.left-b.left,b.right-q.right].map(Math.round));
 }
 if(!fields)throw Error(tab+': no fields');
 return tab+' '+fields;
}
async function main(){
 const {chromium}=require('playwright');
 const host=fs.realpathSync(process.argv[2]||'');const dir=process.argv[3]&&path.resolve(process.argv[3]);
 if(dir){if(fs.existsSync(dir))throw Error('Use a new evidence directory');fs.mkdirSync(dir,{recursive:true});}
 const browser=await chromium.launch({headless:true,executablePath:process.env.DKTS_CHROMIUM||undefined,args:['--disable-background-networking','--no-sandbox','--disable-sync','--no-first-run']});
 const problems=[];
 try{
  // Every size and test is measured, so one run lists everything that is wrong.
  for(const [width,height,language,theme,touch] of VIEWS)for(const [kind,table,ports] of KINDS){
   const label=[kind,...Object.entries(ports).map(row=>row.join('='))].join(' ');
   const context=await browser.newContext({viewport:{width,height},deviceScaleFactor:1,hasTouch:touch,isMobile:touch,locale:language,colorScheme:theme,serviceWorkers:'block',acceptDownloads:false});
   try{
    const blocked=[],errors=[];await isolate(context,host,blocked);
    await context.addInitScript(({language,theme})=>{localStorage.setItem('dkds.language',language);localStorage.setItem('dkds.appearance.v1',theme);},{language,theme});
    const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));
    await page.goto('http://127.0.0.1:4200/src/index.html'+(touch?'?reactNative=1':''),{waitUntil:'load',timeout:20000});
    await page.locator(ROOT+' [data-dkts-template-tree]').first().waitFor({state:'attached',timeout:10000});
    await openTest(page,kind);await mapPorts(page,ports);
    await page.evaluate(async()=>{await document.fonts.ready;await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));});
    const report=await page.evaluate(measure,{rootSelector:ROOT,kind:table,desktop:!touch});
    assert.deepEqual(errors,[],'Page errors');assert.deepEqual(blocked,[],'Blocked outbound/missing asset requests');
    await page.locator(ROOT+' [data-dkts-step-read]:visible').first().click();
    await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
    report.signals=await page.evaluate(measurePicker);
    assert.deepEqual(errors,[],'Page errors after opening the signal list');
    await page.keyboard.press('Escape');
    report.tabs=[];
    for(const index of [1,2]){
     await page.locator(ROOT+' [data-dkts-editor] [role=tab]').nth(index).evaluate(el=>el.click());
     await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
     report.tabs.push(await page.evaluate(measureTab,{rootSelector:ROOT}));
    }
    assert.deepEqual(errors,[],'Page errors on the other tabs');
    if(dir)await page.screenshot({path:path.join(dir,label.replace(/[^\w=-]+/g,'_')+'-'+width+'.png'),animations:'disabled',caret:'hide'});
    console.log(label,width,JSON.stringify(report));
   }catch(error){problems.push(label+' '+width+'×'+height+': '+error.message.split('\n')[0]);}
   finally{await context.close();}
  }
 }finally{await browser.close();}
 if(problems.length)throw Error('Timing table layout:\n'+problems.join('\n'));
}
module.exports={VIEWS,KINDS,mapPorts,measure,measurePicker,measureTab};
if(require.main===module)main().catch(e=>{console.error(e);process.exitCode=1;});
