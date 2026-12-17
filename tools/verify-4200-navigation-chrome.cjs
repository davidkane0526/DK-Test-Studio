'use strict';
// Genuine staged renderers only. Local profiles, synthetic plans and native DOM interactions; never click Run.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {chromium}=require('playwright'),{isolate}=require('./verify-4200-layout.cjs');
const ROOT='#dktsKeithley4200Page',PLUGIN='com.dkts.keithley-4200';
const profiles={
 desktop:{width:1591,height:900,language:'en'},
 narrow:{width:620,height:780,language:'en'},
 phone:{width:390,height:844,language:'zh-CN',touch:true},
 rtl:{width:940,height:760,language:'en',rtl:true}
};
const settle=p=>p.evaluate(async()=>{await document.fonts.ready;for(let n=0;n<3;n++)await new Promise(r=>requestAnimationFrame(r));});
const styleChanges=(a,b,key='',out=[])=>{
 if(Object.is(a,b))return out;
 if(a&&b&&typeof a==='object'&&typeof b==='object'){for(const prop of new Set([...Object.keys(a),...Object.keys(b)]))styleChanges(a[prop],b[prop],key+'/'+prop,out);}
 else out.push([key,a??null,b??null]);
 return out;
};
function read({ROOT,PLUGIN}){
 const root=document.querySelector(ROOT),nav=root.querySelector('.dkts-project-navigation'),editor=root.querySelector('.dkts-editor-tabs');
 const drawer=document.querySelector('.dkds-rail-drawer');
 const queries=[
  '.dkts-project-navigation,.dkts-navigation-scroll,.dkts-library-section,.dkts-template-handle,.dkts-test-library',
  '.dkds-tree,.dkds-tree-branch,.dkds-tree-groups,.dkds-tree-group,.dkds-tree-leaves,.dkds-tree-row,.dkds-tree-row>.dkds-list',
  '.dkds-list-item,.dkds-list-item-leading,.dkds-list-item-content,.dkds-list-item-title,.dkds-tree-more,.dkds-tree-view,.dkds-tree-run',
  '[data-dkts-workspace-heading],[data-dkts-workspace-heading] .dkds-surface-title,[data-dkts-workspace-heading] .dkds-surface-actions',
  '.dkts-test-library>button,.dkts-template-toggle,.dkts-template-fold,.dkts-template-icon'
 ].join(',');
 const props=['display','flex-direction','align-items','align-self','justify-content','row-gap','column-gap','flex-grow','flex-shrink','flex-basis',
  'inline-size','block-size','min-inline-size','min-block-size','min-width','min-height','margin','padding','scrollbar-width','overflow-x','overflow-y',
  'position','grid-area','color','background-color','border','box-shadow','outline-style','white-space','text-overflow','text-align',
  'text-decoration-line','text-underline-offset','content','mask-image','mask-size','mask-position','mask-repeat','vertical-align','direction'];
 const round=x=>Math.round(x*64)/64;
 const readProps=(el,keys,pseudo)=>{const cs=getComputedStyle(el,pseudo);return keys.map(k=>cs.getPropertyValue(k));};
 const item=el=>{
  const r=el.getBoundingClientRect();
  return {kind:el.className,id:el.getAttribute('data-action-id')||el.getAttribute('role')||el.id,
   text:/^(?:BUTTON|SPAN|STRONG)$/.test(el.tagName)?el.textContent:null,
   state:['hidden','aria-selected','aria-expanded','aria-label','tabindex','title','role'].map(k=>el.getAttribute(k)),
   focus:el===document.activeElement,focusVisible:el.matches(':focus-visible'),disabled:!!el.disabled,
   bounds:[r.x,r.y,r.width,r.height].map(round),style:readProps(el,props),
   box:[el.clientWidth,el.clientHeight,el.scrollWidth,el.scrollHeight,el.scrollTop,el.scrollLeft],
   before:el.matches('.dkds-tree-row,.dkts-template-toggle,.dkts-template-fold')?readProps(el,['content','display','inset-inline-start'],'::before'):null,
   icon:el.matches('.dkds-list-item-leading,.dkts-template-icon,.dkds-rail-anchor')?getComputedStyle(el).getPropertyValue('--dkds-unit-icon').trim():null};
 };
 const nodes=[nav,...nav.querySelectorAll(queries),editor,...editor.querySelectorAll('.dkts-tab-bar,.dkts-fspro-tablist,[role="tab"]'),...(drawer?[drawer,...drawer.querySelectorAll('button')]:[])];
 const rows=nodes.map(item);
 const owned=nodes.filter(n=>[...n.attributes].some(a=>/^data-dkds-(tree-chrome|nav-rail-header|list-leading-icon|action-list-entry|tabs-chrome)$/.test(a.name))).length;
 const legacy=root.querySelectorAll('[data-dkts-legacy-tree-chrome],[data-dkts-legacy-leading-icon],[data-dkts-legacy-action-entry],[data-dkts-legacy-tabs-chrome]').length;
 const s=window.DKDSPlugins.project.serialize({})[PLUGIN].settings,active=s.pages.find(p=>p.id===s.activeId);
 return {owned,legacy,rows,properties:props,state:{
  rail:root.querySelector('.dkts-main-grid').getAttribute('data-dkds-nav-rail'),
  activeId:active?.id,activeKind:active?.template,activeName:active?.name,
  counts:[s.devices.length,s.routines.length,s.pages.length,s.specs.length],
  settings:active?{sweep:active.sweep,dc:active.dc,terminals:active.terminals,timing:active.timing}:null
 }};
}
function seed({PLUGIN}){
 const m=window.DKDSPluginModules.require(PLUGIN,'model');let s=m.initial();
 for(let i=0;i<18;i++)s=m.add(s,['dc','transfer','cv','time'][i%4]);
 s=m.addSpec(s);s=m.select(s,s.pages.find(p=>p.template==='dc').id);
 s.devices[0].name='Test device with a long navigation label to keep unmodified';
 s.routines[0].name='Synthetic routine: same offline control path';
 s.pages[0].name='Synthetic project test: do not cut its stored name';
 window.DKDSPlugins.project.restore({[PLUGIN]:{settings:m.validate(s)}});
 return {pages:s.pages.length,pageId:s.activeId};
}
function ordinary(){
 const root=document.createElement('div');root.style.cssText='position:fixed;width:330px;visibility:hidden';document.body.append(root);
 const scope=window.DKDSUI.createScope('offline-navigation-unit-fixture',{root}),u=scope.unitTemplates;
 const starter=u.layout.create(root,{variant:'stack-compact'}),tree=window.DKDSUIParts.createTree({units:u});
 const t=tree.root(starter),group=tree.group(tree.groups(t));
 const leaves=tree.leaves(group);leaves.hidden=true;
 const row=tree.row(group),item=u.list.create(row,{variant:'compact'}).item({leading:'◎',title:'Standard'});
 const h=u.header.create(root,{kind:'panel',title:'Standard',actionHost:true});
 const a=u.action.create(root,{id:'ordinary-direct-action',label:'Short action',direct:true});
 const tabs=u.tabs.create(root,{items:[{id:'ordinary-tab',label:'Ordinary'}]});
 const read=(el,keys)=>keys.map(k=>getComputedStyle(el).getPropertyValue(k));
 const now=()=>({group:read(group,['display','flex-direction','min-height']),leaves:read(leaves,['display']),
  h:read(h.actions,['grid-area','margin']),leading:read(item.firstElementChild,['display','mask-size','min-width']),
  entry:read(a.element,['white-space','overflow','text-overflow']),tabs:read(tabs.element,['min-height'])});
 try{
  const before=now();if(!u.layout.treeChrome)return {before};
  u.layout.treeChrome(t,'folding-tree');u.header.railChrome(h,true);u.list.leadingIcon(item,'mask-16');
  u.action.listEntry(a,'single-line');u.tabs.chrome(tabs,{minHeightPx:37,focusUnderlineOffsetPx:4});const after=now();
  u.layout.treeChrome(t,null);u.header.railChrome(h,null);u.list.leadingIcon(item,null);
  u.action.listEntry(a,null);u.tabs.chrome(tabs,null);
  return {before,after,reset:now()};
 }finally{scope.dispose();root.remove();}
}
async function capture(browser,host,profile,key,mode,output){
 const {width,height,language,touch=false,rtl=false}=profile;
 const context=await browser.newContext({viewport:{width,height},locale:language,isMobile:touch,hasTouch:touch,
  deviceScaleFactor:1,colorScheme:'light',serviceWorkers:'block',acceptDownloads:false});
 const blocked=[],errors=[],scenes={},facts={};
 try{
  const p=await context.newPage();p.setDefaultTimeout(21000);p.on('pageerror',e=>errors.push(e.message));
  p.on('console',msg=>{if(msg.type()==='error'&&msg.text().includes('DKDS plugin activation'))errors.push(msg.text());});
  await context.addInitScript(lang=>localStorage.setItem('dkds.language',lang),language);
  await p.clock.setFixedTime(new Date('2026-12-18T00:12:00+08:00'));
  await isolate(context,host,blocked);await p.goto('http://127.0.0.1:4200/src/index.html'+(touch?'?reactNative=1':''));
  const q=s=>p.locator(ROOT+' '+s).first(),act=id=>q('[data-action-id="'+id+'"]');
  const time=()=>settle(p);
  const take=async name=>{
   await time();const {owned,legacy,...result}=await p.evaluate(read,{ROOT,PLUGIN});
   if(mode==='core')assert.ok(owned>10&&!legacy,name+': modern owner '+owned+'/'+legacy);
   if(mode==='fallback')assert.ok(!owned&&legacy>10,name+': pinned owner '+owned+'/'+legacy);
   if(mode==='original')assert.equal(owned+legacy,0,name+': unmodified owner');
   scenes[name]=result;
  };
  const shot=async(name,selector,global=false)=>{
   if(output)await (global?p.locator(selector).first():q(selector)).screenshot({
    path:path.join(output,key+'-'+name+'.png'),animations:'disabled',caret:'hide'});
  };
  const rail=()=>q('.dkts-main-grid').getAttribute('data-dkds-nav-rail');
  const toggle=async target=>{
   if(await rail()!==String(target))await act('dkts-project-toggle').click();
   await p.waitForFunction(({ROOT,target})=>document.querySelector(ROOT+' .dkts-main-grid').dataset.dkdsNavRail===String(target),{ROOT,target});
   await time();
  };
  const press=async(locator,k='Enter')=>{await locator.focus();await p.keyboard.press(k);await time();};
  try{await q('[data-dkts-template-tree]').waitFor({state:'attached'});}
  catch(e){if(errors.length)throw Error(errors.join('\n'),{cause:e});throw e;}
  if(rtl)await p.locator(ROOT).evaluate(n=>n.setAttribute('dir','rtl'));
  const initialRail=await rail();assert.equal(initialRail,String(width<=620));await take('initial');
  const sdk=await p.evaluate(ordinary);
  const fixture=await p.evaluate(seed,{PLUGIN});assert.ok(fixture.pages>=18);
  await p.evaluate(async ({PLUGIN,pageId})=>{
   const D=window.DKDSData,id='table:chromium-navigation-synthetic';
   const artifact=D.createTable({id,name:'Offline synthetic negative control',
    source:{path:'fixtures/navigation-synthetic.csv',name:'navigation-synthetic.csv'},semanticType:'science.transport.iv',
    metadata:{importedSource:true,seriesPath:id,dataAssignments:[PLUGIN],synthetic:true,
     dktsScope:{pageId,pageKind:'dc',pageName:'Offline synthetic',runId:'fixture-navigation',runState:'completed',timestamp:'2026-12-17T16:00:00Z'}},
    columns:[{id:'Vd',name:'Vd',role:'x',unit:'V',dtype:'float64',values:[0,0.25,1.2345678901234567]},
     {id:'Id',name:'Id',role:'y',unit:'A',dtype:'float64',values:[0,1.2345678901234567e-13,3e-12]}]});
   await window.DKDSKernel.call('data.artifacts.upsert',{artifact,label:'Offline synthetic navigation test'});
  },{PLUGIN,pageId:fixture.pageId});
  const groupedCheck=q('.dkts-history-panel .dkds-grouped-check');
  await groupedCheck.waitFor({state:'attached'});
  const groupedState=()=>groupedCheck.evaluate(el=>{
   const c=getComputedStyle(el);return [c.display,c.margin,c.maskImage,el.hasAttribute('data-dkds-list-leading-icon')];
  });
  const beforeCheck=await groupedState();assert.equal(beforeCheck[3],false);
  const main=q('.dkts-main-grid'),nav=q('.dkts-navigation-scroll'),library=q('.dkts-library-section');
  const pageId=fixture.pageId,pageRow=q('[data-dkts-page-select="'+pageId+'"]'),pageItem=pageRow.locator('[data-dkts-page-item]');
  await toggle(false);
  await take('expanded');await shot('expanded','.dkts-project-panel');
  assert.ok(await library.isVisible());
  const expandedWidth=(await main.boundingBox()).width;
  const rargs=()=>nav.evaluate(el=>[el.scrollTop,el.clientHeight,el.scrollHeight]);
  const before=await rargs();assert.ok(before[2]>before[1],'populated real tree should scroll');
  await nav.evaluate(el=>el.scrollTop=74);const prior=await rargs();assert.equal(prior[0],74);
  // The actual open-settings path rebuilds the tree; its local scroll is retained.
  await pageRow.locator('.dkds-tree-view').evaluate(button=>button.click());await time();
  const retained=await rargs();assert.equal(retained[0],74);
  await take('tree-scroll-retained');
  facts.scroll={prior,retained};

  await toggle(true);
  assert.equal(await library.isVisible(),false);assert.equal(await q('.dkts-template-handle').isVisible(),false);
  const railWidth=(await q('.dkts-project-panel').boundingBox()).width;
  assert.ok(railWidth<=48.1&&railWidth<expandedWidth);
  assert.equal(await pageRow.locator('.dkds-tree-view').isVisible(),false);
  assert.equal(await pageRow.locator('.dkds-list-item-content').isVisible(),false);
  await take('rail');await shot('rail','.dkts-project-panel');
  await press(pageItem);
  await p.locator('.dkds-rail-drawer').first().waitFor({state:'visible'});
  assert.equal(await rail(),'true','active rail icon must not expand the navigation');
  assert.equal(await pageItem.getAttribute('aria-expanded'),'true');
  const glyph=await p.locator('.dkds-rail-anchor').first().evaluate(el=>getComputedStyle(el).getPropertyValue('--dkds-unit-icon'));
  assert.match(glyph,/data:image\/svg\+xml/);
  const duringCheck=await groupedState();assert.equal(duringCheck[3],false);
  await p.locator('.dkds-rail-drawer').first().evaluate(async el=>{
   const running=el.getAnimations({subtree:true}).filter(a=>a.playState==='running'&&a.effect.getComputedTiming().iterations!==Infinity);
   await Promise.allSettled(running.map(a=>a.finished));
  });
  facts.groupedCheck={before:beforeCheck,rail:duringCheck};
  await take('rail-menu');await shot('rail-menu','.dkds-rail-drawer',true);
  await p.keyboard.press('Escape');await p.locator('.dkds-rail-drawer').first().waitFor({state:'hidden'});
  assert.equal(await pageItem.getAttribute('aria-expanded'),'false');assert.equal(await rail(),'true');
  await press(pageItem);
  await press(p.locator('[data-action-id="rail-settings-'+pageId+'"]').first());
  assert.equal(await rail(),'true');assert.equal(await q('[data-dkts-editor]').isVisible(),true);
  await take('rail-settings');facts.rail={initialRail,railWidth,iconKept:true,settingsWithoutExpand:true};

  await toggle(false);
  const sheet=act('dkts-toggle-templates');await press(sheet);
  assert.equal(await sheet.getAttribute('aria-expanded'),'false');
  assert.equal(await q('.dkts-template-groups').isVisible(),false);
  assert.equal(await q('.dkts-template-handle').isVisible(),false);await take('library-collapsed');
  await press(sheet);assert.equal(await sheet.getAttribute('aria-expanded'),'true');
  const group=act('dkts-template-toggle-builtIn');await press(group);
  assert.equal(await group.getAttribute('aria-expanded'),'false');
  assert.equal(await q('[data-dkts-template-tree]').isVisible(),false);await take('built-in-folded');
  await press(group);const dcFold=act('dkts-template-category-dc'),transfer=act('library-transfer');
  assert.equal(await dcFold.getAttribute('aria-expanded'),'true');
  await press(dcFold);assert.equal(await transfer.isVisible(),false);await take('dc-derived-folded');
  await press(dcFold,'Space');assert.equal(await transfer.isVisible(),true);await take('dc-derived-expanded');await shot('library','.dkts-library-section');
  await press(transfer);assert.equal(await q('[data-dkts-editor]').isVisible(),true);
  await take('built-in-transfer-opened');assert.equal(scenes['built-in-transfer-opened'].state.activeKind,'transfer');

  const tabBar=q('.dkts-tab-bar'),tabs=tabBar.locator('[role="tab"]'),sweep=tabBar.locator('#sweep'),target=tabBar.locator('#target'),strategy=tabBar.locator('#strategy');
  const tabScroller=q('.dkts-editor-tabs'),scrollState=()=>tabScroller.evaluate(n=>[n.clientWidth,n.scrollWidth,n.scrollLeft,getComputedStyle(n).direction]);
  const beforeScroll=await scrollState();assert.equal(beforeScroll[3],rtl?'rtl':'ltr');
  if(width<=620){
   assert.ok(beforeScroll[1]>beforeScroll[0],'the real narrow editor tab host scrolls');
   await tabScroller.evaluate(n=>n.scrollLeft=19);
   assert.equal((await scrollState())[2],19);
  }
  const manualScroll=await scrollState();
  assert.ok(await tabs.count()>=3);await sweep.focus();await p.keyboard.press('Tab');
  const focused=()=>p.evaluate(()=>[document.activeElement.id,document.activeElement.matches(':focus-visible'),
   getComputedStyle(document.activeElement).textDecorationLine,getComputedStyle(document.activeElement).textUnderlineOffset]);
  assert.deepEqual(await focused(),['target',true,'underline','4px']);
  await take('tab-keyboard-focus');await shot('tab-focus','.dkts-tab-bar');
  await p.keyboard.press('Enter');await time();
  assert.equal(await target.getAttribute('aria-selected'),'true');assert.equal((await focused())[0],'target');
  await take('target-selected');
  assert.equal(await q('.dkts-parameter-content').evaluate(el=>el.scrollTop),0);
  await p.keyboard.press('Tab');assert.equal((await focused())[0],'strategy');
  await p.keyboard.press('Space');await time();assert.equal(await strategy.getAttribute('aria-selected'),'true');
  await take('strategy-selected');
  await p.keyboard.press('Shift+Tab');assert.equal((await focused())[0],'target');
  assert.equal((await focused())[1],true);await take('tab-backward-focus');
  facts.tabs={direction:rtl?'rtl':'ltr',forward:'target',selected:'strategy',backward:'target',
   minHeight:await tabBar.evaluate(el=>getComputedStyle(el).minHeight),beforeScroll,manualScroll,afterKeyboardScroll:await scrollState()};

  // Use the real context menus and prompt; do not seed preferences or mock template commands.
  const save=async(locator,name)=>{
   await locator.click({button:'right'});
   await p.getByRole('menuitem',{name:/^(Save as template|保存为模板)$/}).click();
   const dialog=p.locator('.dkds-dialog-overlay .dkds-dialog:visible').first();
   await dialog.locator('input').fill(name);
   await dialog.locator('[data-dialog-action="confirm"]').click();
   await dialog.waitFor({state:'hidden'});await time();
  };
  const testName='Long test template: original readable name beyond the nav column';
  const routineName='Long routine template: original readable name beyond the column';
  await save(pageItem,testName);
  const routine=q('[data-dkts-routine] > .dkds-tree-row .dkds-list-item');
  await save(routine,routineName);
  const testEntry=act('dkts-user-template-test-0'),routineEntry=act('dkts-user-template-routine-0');
  for(const [el,name] of [[testEntry,testName],[routineEntry,routineName]]) {
   const info=await el.evaluate(n=>{const c=getComputedStyle(n);return [n.textContent,n.clientWidth,n.scrollWidth,c.textOverflow,c.whiteSpace];});
   assert.equal(info[0],name);assert.ok(info[2]>info[1]);assert.deepEqual(info.slice(3),['ellipsis','nowrap']);
   assert.equal(await p.getByRole('button',{name,exact:true}).count(),1,'accessibility name is still full');
  }
  await testEntry.scrollIntoViewIfNeeded();await take('saved-long-labels');await shot('saved-long-templates','.dkts-library-section');
  const countBefore=scenes['saved-long-labels'].state.counts;
  await press(testEntry);await take('saved-test-opened');
  assert.equal(scenes['saved-test-opened'].state.counts[2],countBefore[2]+1);
  assert.equal(await q('[data-dkts-editor]').isVisible(),true);
  await press(routineEntry,'Space');await take('saved-routine-opened');
  assert.equal(scenes['saved-routine-opened'].state.counts[1],countBefore[1]+1);
  assert.equal(await q('[data-dkts-editor]').isVisible(),false);
  facts.saved={testName,routineName,addedTest:true,addedRoutine:true};
  assert.deepEqual(errors,[]);assert.deepEqual(blocked,[]);
  if(sdk.after){assert.deepEqual(sdk.reset,sdk.before);assert.equal(sdk.after.tabs[0],'37px');assert.equal(sdk.after.leaves[0],'none');}
  return {scenes,facts,sdk,profile};
 }finally{await context.close();}
}
async function main(){
 const [before,after,mode,output]=process.argv.slice(2);
 if(!before||!after||!['core','fallback'].includes(mode))throw Error('Usage: verify-4200-navigation-chrome.cjs BEFORE AFTER core|fallback [EVIDENCE_DIR]');
 if(output)for(const side of ['before','after'])fs.mkdirSync(path.join(output,side),{recursive:true});
 const browser=await chromium.launch({headless:true,executablePath:process.env.DKTS_CHROMIUM,args:['--no-sandbox','--disable-dev-shm-usage']});
 const report={mode,profiles:{}};
 try{
  for(const [id,profile] of Object.entries(profiles)){
   if(process.env.DKTS_NAV_VIEW&&id!==process.env.DKTS_NAV_VIEW)continue;
   console.error('navigation',id,'before');
   const a=await capture(browser,path.resolve(before),profile,id,'original',output&&path.join(output,'before'));
   console.error('navigation',id,mode);
   const b=await capture(browser,path.resolve(after),profile,id,mode,output&&path.join(output,'after'));
   const mismatches=styleChanges(a.scenes,b.scenes),factsDiff=styleChanges(a.facts,b.facts),sdkDiff=styleChanges(a.sdk.before,b.sdk.before);
   const rows=Object.values(b.scenes).reduce((s,scene)=>s+scene.rows.length,0);
   report.profiles[id]={profile,names:Object.keys(b.scenes),rows,facts:b.facts,mismatches,factsDiff,sdkDiff};
   console.log(JSON.stringify({id,mode,scenes:Object.keys(b.scenes).length,rows,mismatches:mismatches.length,factsDiff,sdkDiff}));
   if(output)fs.writeFileSync(path.join(output,'receipt.json'),JSON.stringify(report,null,2)+'\n');
   if(mismatches.length)console.error(JSON.stringify(mismatches.slice(0,30),null,1));
  }
 }finally{await browser.close();}
 assert.equal(Object.values(report.profiles).reduce((n,r)=>n+r.mismatches.length+r.factsDiff.length+r.sdkDiff.length,0),0,'navigation parity');
}
main().catch(e=>{console.error(e);process.exitCode=1;});
