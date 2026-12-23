#!/usr/bin/env node
'use strict';
// Offline evidence collector, not a fixture renderer. Use the genuine staged host root or
// the assets/dkds directory extracted from a verified APK. No listener, device or profile.
// node tools/verify-4200-layout.cjs HOST EMPTY-NEW-DIR [REFERENCE-DIR]
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {resolveStaticFile}=require('./preview-server.cjs');
const PLUGIN='com.dkts.keithley-4200',ROOT='#dktsKeithley4200Page',EDITOR=ROOT+' [data-dkts-editor]';
const ORIGIN='http://127.0.0.1:4200';
const KINDS='dc transfer output dualgate dualgate-sync pulse arb pund pe-loop endurance prog-erase time smu-list-pulse pmu-smu-timeline retention cv stress bti hci'.split(' ');
const cases=[
 [940,627,true,'zh-CN','light',KINDS],
 [1920,1080,false,'zh-CN','light',['time','pe-loop','arb','pmu-smu-timeline','smu-list-pulse']],
 [1591,900,false,'en','dark',['dc','time','pe-loop','pmu-smu-timeline','smu-list-pulse']],
 [1440,900,false,'zh-CN','dark',['pulse','retention']],
 [1280,800,false,'en','light',['dc','time','arb','pmu-smu-timeline','smu-list-pulse']],
 [896,600,true,'en','light',['time','pe-loop']],
 [960,640,true,'zh-CN','dark',['time','pund','pe-loop']],
 [1000,650,true,'en','dark',['retention','arb']],
 [1100,700,true,'zh-CN','light',['time','prog-erase']],
 [744,600,true,'zh-CN','light',['time','arb']],
 [390,844,true,'zh-CN','dark',['time','dc','pmu-smu-timeline','smu-list-pulse']]
];
const sha=bytes=>crypto.createHash('sha256').update(bytes).digest('hex');
const write=(file,value)=>fs.writeFileSync(file,JSON.stringify(value,null,2)+'\n',{flag:'wx'});
const read=file=>JSON.parse(fs.readFileSync(file,'utf8'));
async function isolate(context,host,blocked){
 // Abort even an attempted outbound connection. No network fallback, including for updates.
 await context.route('**/*',route=>{
  const r=route.request(),url=new URL(r.url());
  const file=url.origin===ORIGIN&&r.method()==='GET'&&resolveStaticFile(host,url.pathname);
  if(file)return route.fulfill({path:file});
  blocked.push([r.method(),url.origin===ORIGIN?'missing local asset':'other origin',r.resourceType()]);
  return route.abort();
 });
 if(typeof context.routeWebSocket!=='function')throw Error('WebSocket blocking requires Playwright 1.48+');
 await context.routeWebSocket('**/*',socket=>{blocked.push(['WebSocket']);return socket.close();});
}
async function settle(page){
 await page.evaluate(async()=>{await document.fonts.ready;await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));});
 await page.waitForTimeout(350);
}
async function openTest(page,kind){
 if(!KINDS.includes(kind))throw Error('Not a test template');
 const button=page.locator(ROOT+' [data-dkts-template-tree] [data-action-id="library-'+kind+'"]');
 if(!await button.isVisible()){
  const toggle=page.locator('[data-action-id="dkts-project-toggle"]:visible').first();
  if(await toggle.isVisible()){await toggle.evaluate(el=>el.click());await settle(page);}
 }
 await button.waitFor({state:'visible',timeout:2500});
 // Scroll the actual list row, not the whole document. Opening preferences is not Run.
 await button.scrollIntoViewIfNeeded({timeout:2500});
 await button.evaluate(b=>b.click());await settle(page);
 if(!await page.locator(EDITOR).isVisible()){
  const settings=page.locator(ROOT+' [data-dkts-page-select] [data-action-id^="dkts-page-view-"]').last();
  await settings.evaluate(b=>b.click());await settle(page);
 }
 await page.locator(EDITOR).waitFor({state:'visible',timeout:3000});
}
function snapshot({ROOT,PLUGIN}){
 const root=document.querySelector(ROOT),editor=root.querySelector('[data-dkts-editor]');
 const round=x=>Math.round(x*64)/64;
 const visible=n=>n&&n.getClientRects().length>0&&getComputedStyle(n).visibility!=='hidden';
 const box=n=>{const b=n.getBoundingClientRect();return [b.x,b.y,b.width,b.height].map(round);};
 const all=(scope,q)=>[...scope.querySelectorAll(q)].filter(visible);
 const text=s=>(s||'').replace(/[\u2060\u200b]/gu,'').trim().slice(0,80);
 const classes=(n,prefix)=>Array.from(n?.classList||[]).filter(c=>c.startsWith(prefix)).join(' ');
 const unit=n=>{const u=n.closest('[data-dkds-unit-template]'),c=n.closest('[data-dkds-component-identity]');
  return {template:u?.dataset.dkdsUnitTemplate,variant:u?.dataset.dkdsUnitVariant,roles:u?.dataset.dkdsUnitRoles,
   recipe:n.closest('[data-dkds-unit-layout-recipe]')?.dataset.dkdsUnitLayoutRecipe,identity:c?.dataset.dkdsComponentIdentity,
   owner:c?.dataset.dkdsComponentIdentityOwner,material:c?.dataset.dkdsComponentMaterialRole};};
 const controls=all(root,'input,select,textarea,button,[role="tab"],[role="slider"],[role="combobox"],[role="treeitem"],.dkts-dc-terminal-id,.dkts-dc-terminal-field').map(n=>{
  const s=getComputedStyle(n);
  const ancestor=n.closest('[class*="dkts-"]'),label=n.closest('.dkts-native-field')?.querySelector('label,.dkds-field-label');
  return {tag:n.tagName,kind:n.type||n.getAttribute('role'),scope:editor.contains(n)?'editor':'workspace',
   part:classes(ancestor,'dkts-'),group:classes(ancestor?.parentElement?.closest('[class*="dkts-"]'),'dkts-'),
   label:text(label?.textContent||n.ariaLabel||n.title||(n.tagName==='BUTTON'?n.textContent:'')),
   value:n.tagName==='SELECT'?text(n.selectedOptions[0]?.textContent):n.tagName==='INPUT'?text(n.value):undefined,
   selected:n.getAttribute('aria-selected'),pressed:n.getAttribute('aria-pressed'),expanded:n.getAttribute('aria-expanded'),disabled:!!n.disabled,
   invalid:n.getAttribute('aria-invalid')||n.dataset.dktsNumberError,focus:document.activeElement===n,hover:n.matches(':hover'),active:n.matches(':active'),
   box:box(n),color:s.color,background:s.backgroundColor,font:s.fontSize,opacity:s.opacity,unit:unit(n)};
 });
 const groups=all(editor,'[class*="dkts-"]').filter(n=>classes(n,'dkts-')&&(/fields|workspace|reference|terminal|row-actions|timing|preview|segment|grid|header|preset|layout|channel|retention|bias-step/.test(classes(n,'dkts-')))).map(n=>{
  const s=getComputedStyle(n);return {part:classes(n,'dkts-'),box:box(n),scroll:[n.scrollWidth,n.clientWidth,n.scrollHeight,n.clientHeight],
   columns:s.gridTemplateColumns,rows:s.gridTemplateRows,align:s.alignItems,overflowX:s.overflowX,unit:unit(n)};
 });
 const references=all(editor,'.dkts-dc-preset select,.dkts-dc-reference-fields :is(select,input)').map(box);
 const actions=all(editor,'button[data-dkts-segment-icon],.dkts-row-actions button').map(n=>[n.dataset.dktsSegmentIcon,n.disabled,...box(n)]);
 const inventory=Object.create(null);
 for(const n of all(root,'[data-dkds-unit-template]')){
  const k=n.dataset.dkdsUnitTemplate+'/'+n.dataset.dkdsUnitVariant;inventory[k]=(inventory[k]||0)+1;
 }
 const host=window.DKDS_BUILTIN_PLUGINS?.find(p=>p.id===PLUGIN)?.manifest;
 const drawer=all(root,'[data-dkts-nav]')[0];
 return {version:host?.version,apiVersion:host?.apiVersion,width:innerWidth,height:innerHeight,deviceScaleFactor:devicePixelRatio,
  language:document.documentElement.lang||localStorage.getItem('dkds.language'),theme:window.DKDSTheme?.current(),
  pointer:matchMedia('(pointer:coarse)').matches?'touch':'fine',font:getComputedStyle(root).fontFamily,
  editorKind:editor.dataset.dktsEditorKind,editor:visible(editor)?box(editor):null,drawer:drawer?box(drawer):null,
  styles:[...document.styleSheets].filter(s=>s.ownerNode?.getAttribute('data-plugin-id')===PLUGIN).length,
  references,actions,inventory,groups,controls,
  axis:all(root,'svg text').map(n=>[text(n.textContent),...box(n)]),dialogs:all(document,'[role="dialog"],dialog,[popover]:popover-open').map(n=>[n.tagName,box(n)])};
}

function compare(oldDir,out,name,actual){
 const old=read(path.join(oldDir,name+'.json'));
 const checkKeys=['version','apiVersion','width','height','deviceScaleFactor','language','theme','pointer','font'];
 if(checkKeys.some(k=>old[k]!==actual[k]))throw Error('Incompatible capture condition: '+name);
 const changed=[...new Set([...Object.keys(old),...Object.keys(actual)])].filter(k=>JSON.stringify(old[k])!==JSON.stringify(actual[k]));
 const images={};
 for(const suffix of ['.png','-editor.png']){
  const current=path.join(out,name+suffix),reference=path.join(oldDir,name+suffix);
  if(!fs.existsSync(current)&&!fs.existsSync(reference))continue;
  if(!fs.existsSync(current)||!fs.existsSync(reference)){images[suffix]='missing';continue;}
  const left=fs.readFileSync(reference),right=fs.readFileSync(current);
  if(left.equals(right)){images[suffix]=0;continue;}
  const {PNG}=require('pngjs');
  const a=PNG.sync.read(left),b=PNG.sync.read(right);
  if(a.width!==b.width||a.height!==b.height){images[suffix]='dimensions';continue;}
  let count=0;const bounds=[a.width,a.height,-1,-1];
  for(let i=0;i<a.data.length;i+=4){
   if(a.data.readUInt32LE(i)===b.data.readUInt32LE(i))continue;
   count++;const x=(i/4)%a.width,y=Math.floor(i/4/a.width);
   bounds[0]=Math.min(bounds[0],x);bounds[1]=Math.min(bounds[1],y);
   bounds[2]=Math.max(bounds[2],x);bounds[3]=Math.max(bounds[3],y);
  }
  images[suffix]=count?{pixels:count,bounds}:0;
 }
 return {changed,images,different:!!(changed.length||Object.values(images).some(Boolean))};
}
async function capture({browser,host,out,oldDir,device,report,observe}){
 const [width,height,touch,language,theme,kinds]=device;
 const id=[width,height,language,theme].join('-'),entry=resolveStaticFile(host,'/src/index.html')?'/src/index.html':'/index.html';
 const context=await browser.newContext({viewport:{width,height},deviceScaleFactor:1,hasTouch:touch,isMobile:touch,locale:language,
  colorScheme:theme,serviceWorkers:'block',acceptDownloads:false});
 try{
  const state={id,blocked:[],errors:[],captures:[]};report.devices.push(state);
  await isolate(context,host,state.blocked);
  await context.addInitScript(({language,theme})=>{
   localStorage.setItem('dkds.language',language);
   localStorage.setItem('dkds.appearance.v1',theme);
  },{language,theme});
  const page=await context.newPage();page.setDefaultTimeout(4000);
  if(report.settled)await page.clock.setFixedTime(new Date('2026-12-14T04:00:00.000Z'));
  page.on('pageerror',e=>{if(state.errors.length<10)state.errors.push(String(e.message).slice(0,180));});
  if(observe)await observe.before(page);
  await page.goto(ORIGIN+entry+(touch?'?reactNative=1':''),{waitUntil:'load',timeout:20000});
  await page.locator(ROOT+' [data-dkts-template-tree]').first().waitFor({state:'attached',timeout:10000});await settle(page);
  const shot=async(label,region=false)=>{
   // Optional second observation: wait for the native touch chart tools to
   // finish their real hide timer. Never hide a widget or mask a diff.
   if(report.settled)await page.waitForFunction(()=>!document.querySelector('.dkds-scientific-nav-tools.is-touch-visible'));
   const name=id+'-'+label;
   const actual=await page.evaluate(snapshot,{ROOT,PLUGIN});
   if(!actual.version||actual.styles!==2)throw Error('Genuine 4200 assets not mounted');
   if(observe)return observe.after(page,{name,ROOT,PLUGIN,actual});
   write(path.join(out,name+'.json'),actual);
   const options={animations:'disabled',caret:'hide'};
   const png=await page.screenshot({...options,path:path.join(out,name+'.png')});
   if(region&&actual.editor){
    const [x,y,w,h]=actual.editor;
    const left=Math.max(x,0),top=Math.max(y,0);
    const clip={x:left,y:top,width:Math.min(x+w,width)-left,height:Math.min(y+h,height)-top};
    if(clip.width>0&&clip.height>0){
     const file=path.join(out,name+'-editor.png');
     if(!report.settled)await page.screenshot({...options,path:file,clip});
     else{
      // Use the same frame for the detail and full view, not a second repaint.
      const {PNG}=require('pngjs'),full=PNG.sync.read(png),x0=Math.floor(left),y0=Math.floor(top);
      const crop=new PNG({width:Math.ceil(left+clip.width)-x0,height:Math.ceil(top+clip.height)-y0});
      PNG.bitblt(full,crop,x0,y0,crop.width,crop.height,0,0);
      fs.writeFileSync(file,PNG.sync.write(crop),{flag:'wx'});
     }
    }
   }
   const sample={name,version:actual.version,apiVersion:actual.apiVersion,editor:actual.editor,controls:actual.controls.length,
    top:actual.references,sha256:sha(png),comparison:oldDir?compare(oldDir,out,name,actual):undefined};
   state.captures.push(sample);
  };
  if(!observe)await shot('home');
  for(const kind of kinds){
   await openTest(page,kind);await shot(kind,['time','pe-loop','arb','dc','retention','pulse'].includes(kind));
  }
  if(observe){await observe.done?.(page);return;}
  if([940,1280,390].includes(width)){
   await openTest(page,'time');
   const close=page.locator(ROOT+' [data-action-id="close-project-drawer"]:visible').first();
   if(await close.isVisible()){await close.evaluate(n=>n.click());await settle(page);await shot('time-closed',true);}
   const field=page.locator(EDITOR+' .dkts-time-grid-fields input:not(:disabled)').first();
   if(touch){
    await field.tap();await settle(page);
    state.pad=await page.locator('.dkds-numeric-pad:visible').count();
    await shot('time-touch-focus');
   }else{
    await field.hover();await shot('time-hover');
    await page.mouse.down();await shot('time-pressed');await page.mouse.up();
    await field.fill('1E-');await settle(page);
    state.invalid=await field.evaluate(n=>n.getAttribute('data-dkts-number-error')||n.getAttribute('data-dkds-numeric-state'));
    await shot('time-invalid');
   }
  }
 }finally{await context.close();}
}
async function main(args){
 if(args.length<2||args.length>3)throw Error('Expected: HOST NEW-EVIDENCE-DIR [REFERENCE-DIR]');
 const [src,dir,ref]=args,host=fs.realpathSync(src),out=path.resolve(dir),oldDir=ref&&fs.realpathSync(ref);
 if(!resolveStaticFile(host,'/src/index.html')&&!resolveStaticFile(host,'/index.html'))throw Error('Expected a staged host or an extracted DKTS APK assets/dkds directory');
 if(out===host||out.startsWith(host+path.sep))throw Error('Do not put evidence into the renderer');
 const {chromium}=require('playwright');
 const browser=await chromium.launch({headless:true,executablePath:process.env.DKTS_CHROMIUM||undefined,
  args:['--disable-background-networking','--disable-features=Translation','--disable-sync','--disable-breakpad','--no-first-run']});
 const report={scope:'Offline synthetic project. No instrument, no user settings. Not a native renderer or an approved reference.',
  version:1,settled:process.env.DKTS_LAYOUT_SETTLED==='1',chromium:browser.version(),platform:process.platform,playwright:require('playwright/package.json').version,
  rendererEntry:resolveStaticFile(host,'/src/index.html')?'staged browser':'APK web assets',devices:[],failures:[]};
 try{
  if(oldDir){
   const old=read(path.join(oldDir,'report.json'));
   if(report.settled!==Boolean(old.settled))throw Error('Incompatible capture phase');
   for(const k of ['platform','chromium','playwright','rendererEntry','version'])if(report[k]!==old[k])throw Error('Incompatible reference: '+k);
   if(old.failures.length||old.devices.length!==cases.length)throw Error('Incomplete reference');
  }
  fs.mkdirSync(out); // never overwrite evidence, even when a run failed
  for(const device of cases){
   try{
    await capture({browser,host,out,oldDir,device,report});
    const state=report.devices.at(-1);
    if(state.errors.length)throw Error('Uncaught page errors');
    console.log(device[0],state.captures.length,'captures');
   }catch(e){const problem=String(e.message).slice(0,360);report.failures.push([device[0],problem]);console.error(device[0],problem);}
  }
  write(path.join(out,'report.json'),report);
  if(report.failures.length||report.devices.some(d=>d.captures.some(c=>c.comparison?.different)))process.exitCode=1;
 }finally{await browser.close();}
}
module.exports={cases,capture,compare,openTest,snapshot,isolate};
if(require.main===module)main(process.argv.slice(2)).catch(error=>{console.error(error.message);process.exitCode=1;});
