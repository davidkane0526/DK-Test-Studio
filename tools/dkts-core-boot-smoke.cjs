'use strict';
// Injected into the DKTS-owned staging copy only. Smoke cannot output to 4200A.
const fs=require('node:fs'),path=require('node:path');
module.exports=function start({app,BrowserWindow,APP_ROOT}){
 if(process.env.DKTS_CORE_BOOT_SMOKE!=='1')return;
 const dir=process.env.DKTS_CORE_SMOKE_DIR||path.join(APP_ROOT,'dist/core-boot-smoke');
 fs.mkdirSync(dir,{recursive:true});
 let busy=false,complete=false,attempts=0,lastProbe=null,lastProbeError='',phoneEvidence=null;
 const started=Date.now();
 const fail=error=>{
  if(complete)return;
  complete=true;
  const report={ok:false,error:String(error?.message||error),
   attempts,elapsedMs:Date.now()-started,lastProbe,lastProbeError};
  fs.writeFileSync(path.join(dir,'report.json'),JSON.stringify(report,null,2)+'\n');
  console.error('DKTS Core host smoke FAIL:',JSON.stringify(report));
  app.exit(1);
 };
 const probe=async()=>{
  if(busy||complete)return;
  busy=true;attempts++;
  try{
   const win=BrowserWindow.getAllWindows().find(x=>!x.isDestroyed()&&
    !x.webContents.isDestroyed()&&x.webContents.getURL().includes('index.html'));
   if(!win||win.webContents.isLoadingMainFrame())return;
   const state=await win.webContents.executeJavaScript(`(()=>{
    const ids=(window.DKDS_BUILTIN_PLUGINS||[]).map(p=>p.id);
    const superState=window.DKDSPlugins?.workspace?.super?.()||null;
    // The native window now honors the actual monitor work area. Verify the
    // existing DKTS responsive geometry rather than assuming a wide monitor.
    const probeScopedGeometry=()=>{
     const root=document.querySelector('#dktsKeithley4200Page .dkts-main-grid');
     const nav=document.querySelector('#dktsKeithley4200Page [data-dkts-nav]');
     const narrow=matchMedia('(max-width:1120px), (max-width:1366px) and (pointer:coarse)').matches;
     if(!root||!nav)return {ready:false,narrow};
     const style=getComputedStyle(root);
     const token=style.getPropertyValue('--dkds-unit-project-width').trim();
     const configured=token===''?(narrow?200:270):token.endsWith('px')?Number.parseFloat(token):NaN;
     const expected=narrow?Math.max(180,Math.min(configured,220)):Math.max(240,configured);
     const columns=style.gridTemplateColumns.trim().split(' ').filter(Boolean);
     const tracks=columns.map(value=>value.endsWith('px')?Number.parseFloat(value):NaN);
     const sidebar=nav.getBoundingClientRect().width;
     const ready=style.display==='grid'&&Number.isFinite(expected)&&tracks.length===3&&
      tracks.every(Number.isFinite)&&Math.abs(tracks[0]-expected)<=1&&
      Math.abs(tracks[1]-5)<=1&&tracks[2]>0&&Math.abs(sidebar-expected)<=1;
     return {ready,narrow,token,expected,tracks,sidebar,viewport:window.innerWidth};
    };
    const geometry=probeScopedGeometry();
    return {
     readyState:document.readyState,title:document.title,
     selectedSuper:superState?.pluginId||'',
     superAvailable:superState?.available===true,
     activeActivity:window.DKDSPlugins?.activities?.active?.()||'',
     neutralMainVisible:document.body?.innerText?.includes('尚未指定 / 当前主界面不可用')===true,
     startup:window.DKDSPlugins?.startupState?.()||null,
     manager4200:window.DKDSPlugins?.manager?.get?.('com.dkts.keithley-4200')||null,
     brand:document.querySelector('.brand-full')?.textContent||'',
     hasCoreShell:!!document.getElementById('primaryActivityBar'),
     hasStatusBar:!!document.querySelector('[id*="statusBar"],footer,.statusbar'),
     has4200Workspace:ids.includes('com.dkts.keithley-4200'),
     hasInitialGraph:!!document.querySelector('#dktsKeithley4200Page [data-dkts-view="graph"]:not([hidden]) .dkts-history-panel'),
     hasInitialEditorHidden:!!document.querySelector('#dktsKeithley4200Page [data-dkts-editor][hidden]'),
     hasRedundant4200Header:[...document.querySelectorAll('.analysis-page-header')]
      .some(node=>node.textContent.trim()==='4200A'&&
       node.getBoundingClientRect().height>0),
     hasDeviceNavigation:!!document.querySelector('#dktsKeithley4200Page [data-dkts-nav] [data-dkts-device]'),
     scopedGeometryLoaded:geometry.ready,scopedGeometry:geometry,
      projectSidebarWidth:(()=>{
       const node=document.querySelector('#dktsKeithley4200Page [data-dkts-nav]');
       return node?Math.round(node.getBoundingClientRect().width):0;
      })(),
     terminalGrid:(()=>{
      const grid=document.querySelector('#dktsKeithley4200Page [data-dkts-port-desktop]');
      if(!grid)return {found:false,rows:0,columns:0};
      const style=getComputedStyle(grid);
      const coords=[...grid.querySelectorAll('select')]
       .map(node=>({x:Math.round(node.getBoundingClientRect().x),
        y:Math.round(node.getBoundingClientRect().y),
        w:Math.round(node.getBoundingClientRect().width)}));
      return {found:true,connected:grid.isConnected,display:style.display,
       gridTemplateColumns:style.gridTemplateColumns,
       gridWidth:Math.round(grid.getBoundingClientRect().width),
       rows:new Set(coords.filter(p=>p.w>0).map(p=>p.y)).size,
       columns:Math.max(0,...[...new Set(coords.map(p=>p.y))].map(
        y=>coords.filter(p=>p.y===y&&p.w>0).length)),
       coords,
       labels:[...grid.querySelectorAll('select')].map(node=>node.getAttribute('aria-label')||'')};
     })(),
     nativePlotGroupCount:document.querySelectorAll('#dktsKeithley4200Page [data-dkts-plot-group="four-independent-frames"]').length,
     nativePlotViewCount:document.querySelectorAll('#dktsKeithley4200Page [data-dkts-plot-frame]').length,
     nativePlotHeaderCount:document.querySelectorAll('#dktsKeithley4200Page [data-dkts-plot-header]').length,
     keptDataCenter:ids.includes('builtin.data-center'),
     keptConnectivity:ids.includes('builtin.connectivity-center'),
     keptTheme:ids.some(x=>x.startsWith('com.dkds.theme.')),
     keptPixel:ids.filter(id=>id==='com.dkds.theme.pixel').length===1&&
      window.DKDSTheme?.listProfiles?.().some(row=>row.id==='com.dkds.theme.pixel:default'&&row.owner==='com.dkds.theme.pixel'),
     removedAnalysis:!ids.includes('builtin.pulse-analysis')&&
      !ids.includes('builtin.ter-analysis'),
     pluginCount:ids.length
    };
   })()`,true);
   lastProbe=state;
   if(attempts===4){
    // Keep real Electron pixels even when a changed UI acceptance predicate fails.
    const diagnostic=await win.webContents.capturePage();
    if(!diagnostic.isEmpty())fs.writeFileSync(path.join(dir,'core-host-diagnostic.png'),diagnostic.toPNG());
   }
   // A failed plugin activation is deterministic; fail fast and report the
   // actual Core error instead of making developers wait for a generic timeout.
   if(attempts>=3&&state.manager4200?.status==='error')
    throw Error('4200A runtime activation rejected: '+state.manager4200.error);
   if(state.readyState!=='complete'||!state.hasCoreShell||
       !state.has4200Workspace||!state.keptDataCenter||
       !state.keptConnectivity||!state.keptTheme||!state.keptPixel||!state.removedAnalysis||
       state.brand!=='DK Test Studio'||
       state.selectedSuper!=='com.dkts.keithley-4200'||!state.superAvailable||
       state.activeActivity!=='dkts-keithley-4200'||state.neutralMainVisible||
       !state.hasInitialGraph||!state.hasInitialEditorHidden||
       !state.hasDeviceNavigation||state.hasRedundant4200Header||
       state.nativePlotGroupCount!==1||state.nativePlotViewCount!==4||
       state.nativePlotHeaderCount!==4||!state.scopedGeometryLoaded||
       Math.abs(state.projectSidebarWidth-state.scopedGeometry.expected)>1||
       state.terminalGrid.rows!==1||state.terminalGrid.columns!==4||
       !['S','D','G','B'].every(key=>state.terminalGrid.labels.some(label=>label.includes('('+key+')'))))return;
   const img=await win.webContents.capturePage();
   if(img.isEmpty())throw Error('Empty Electron screen capture');
   const size=img.getSize(),bitmap=img.toBitmap(),unique=new Set();
   for(let y=0;y<size.height;y+=Math.max(1,Math.floor(size.height/23))){
    for(let x=0;x<size.width;x+=Math.max(1,Math.floor(size.width/31))){
     const pos=(y*size.width+x)*4;
     unique.add(bitmap.readUInt32LE(pos));
    }
   }
   if(unique.size<8)throw Error('Electron app screenshot is blank/flat');
   fs.writeFileSync(path.join(dir,'core-host.png'),img.toPNG());
   // Secondary responsive proof runs on real Electron renderer, not a static
   // HTML screenshot. This is not a substitute for Android device testing.
   const oldMin=win.getMinimumSize(),oldSize=win.getSize();
   let narrowSize=null;
   try{
    win.setMinimumSize(640,400);
    win.setSize(744,600);
    await new Promise(resolve=>setTimeout(resolve,450));
    const narrow=await win.webContents.capturePage();
    if(narrow.isEmpty())throw Error('Responsive Core screenshot is empty');
    narrowSize=narrow.getSize();
    if(narrowSize.width>850||narrowSize.width<630)
     throw Error('Responsive Core screenshot width out of expected range');
    fs.writeFileSync(path.join(dir,'core-host-narrow.png'),narrow.toPNG());
     // Navigation is a permanent column; the toggle collapses it to an icon rail.
     // Unit Action.element is a container, not necessarily the interactive button.
     // Keep the real renderer interaction and assert both directions of the toggle.
     const navButtonProbe=`(()=>{
      const buttons=[...document.querySelectorAll('#dktsKeithley4200Page button[data-dkts-nav-toggle], #dktsKeithley4200Page [data-dkts-nav-toggle] button')];
      return buttons.find(button=>{
       const rect=button.getBoundingClientRect(),style=getComputedStyle(button);
       return !button.disabled&&button.getAttribute('aria-disabled')!=='true'&&rect.width>0&&rect.height>0&&
        style.display!=='none'&&style.visibility!=='hidden'&&style.visibility!=='collapse';
      })||null;
     })()`;
     const clickNavToggle=async()=>{
      const clicked=await win.webContents.executeJavaScript(`(()=>{
       const button=${navButtonProbe};
       if(!button)return false;
       button.click();return true;
      })()`,true);
      if(!clicked)throw Error('No visible enabled Core navigation toggle button');
     };
     const measureNav=()=>win.webContents.executeJavaScript(`(()=>{
      const nav=document.querySelector('#dktsKeithley4200Page [data-dkts-nav]');
      const shell=document.querySelector('#dktsKeithley4200Page [data-dkts-shell]');
      const work=document.querySelector('#dktsKeithley4200Page [data-dkts-work]');
      const toggle=${navButtonProbe};
      if(!nav||!shell||!work)return {ready:false};
      const n=nav.getBoundingClientRect(),s=shell.getBoundingClientRect(),w=work.getBoundingClientRect();
      return {ready:true,navWidth:Math.round(n.width),navLeft:Math.round(n.left-s.left),
       workLeft:Math.round(w.left-s.left),workWidth:Math.round(w.width),shellWidth:Math.round(s.width),
       collapsed:shell.getAttribute('data-dkds-nav-rail'),toggleVisible:!!toggle};
     })()`,true);
     let expanded=await measureNav();
     if(expanded.ready&&expanded.collapsed==='true'){
      await clickNavToggle();
      await new Promise(resolve=>setTimeout(resolve,250));
      expanded=await measureNav();
     }
     if(!expanded.ready||expanded.collapsed!=='false'||expanded.navWidth<120||expanded.navWidth>240||
        expanded.workLeft<expanded.navWidth||!expanded.toggleVisible)
      throw Error('Narrow Core navigation must stay a visible column beside the workbench: '+JSON.stringify(expanded));
     await clickNavToggle();
     await new Promise(resolve=>setTimeout(resolve,250));
     const rail=await measureNav();
     if(!rail.ready||rail.collapsed!=='true'||rail.navWidth>60||rail.workWidth<rail.shellWidth-70)
      throw Error('Collapsed Core navigation must shrink to an icon rail and free graph width: '+JSON.stringify(rail));
     await clickNavToggle();
     await new Promise(resolve=>setTimeout(resolve,250));
     const reopened=await measureNav();
     if(!reopened.ready||reopened.collapsed!=='false'||reopened.navWidth<120||reopened.navWidth>240||
        reopened.workLeft<reopened.navWidth||!reopened.toggleVisible)
      throw Error('Core navigation must restore its expanded column after reopening: '+JSON.stringify(reopened));
   }finally{
    win.setSize(...oldSize);
    win.setMinimumSize(...oldMin);
   }
   // Real Core Page activation (not a static web DOM picture).
   const pageClicked=await win.webContents.executeJavaScript(`(()=>{
    const button=document.querySelector('#dktsKeithley4200Page button[data-dkts-page-item]');
    if(!button)return false;
    button.click();
    const graph=document.querySelector('#dktsKeithley4200Page [data-dkts-view="graph"]:not([hidden])');
    if(!graph?.querySelector('.dkts-history-panel'))return false;
    button.dispatchEvent(new MouseEvent('dblclick',{bubbles:true}));
    return true;
   })()`,true);
   if(!pageClicked)throw Error('FS-Pro Page navigation item unavailable in real Electron DOM');
   await new Promise(resolve=>setTimeout(resolve,350));
   // Verify the DC Source/Drain/Gate/Body mapping and scan editor against
   // the sample project's GNDU / SMU1 / SMU2 / None configuration.
   const configured=await win.webContents.executeJavaScript(`(()=>{
    const toolbar=document.querySelector('#dktsKeithley4200Page [data-dkts-port-desktop]');
    const ports=toolbar?[...toolbar.querySelectorAll('select')]:[];
    if(ports.length!==4)return false;
    const labels=ports.map(node=>node.getAttribute('aria-label')||'');
    return ports.map(node=>node.value).join(',')==='GNDU,SMU1,SMU2,None'&&
     ['S','D','G','B'].every(key=>labels.some(label=>label.includes('('+key+')')));
   })()`,true);
   if(!configured)throw Error('FS-Pro DC Terminal strip must expose Source/Drain/Gate/Body as GNDU/SMU1/SMU2/None');
   await new Promise(resolve=>setTimeout(resolve,220));
   const pageEditor=await win.webContents.executeJavaScript(`(()=>{
    const tabs=[...document.querySelectorAll('#dktsKeithley4200Page .dkts-tab-bar')];
    const tabButtons=tabs[0]?[...tabs[0].querySelectorAll('[role=tab]')]:[];
    const required=[['扫描','Sweep'],['目标','Target'],['策略','Strategy']];
    const visible=tabs.some(el=>el.getBoundingClientRect().width>60&&el.getBoundingClientRect().height>0)&&
     required.every(names=>tabButtons.some(button=>names.includes(button.textContent.trim())));
    const graph=document.querySelector('#dktsKeithley4200Page [data-dkts-view="graph"]');
    const back=document.querySelector('#dktsKeithley4200Page .dkds-tree-view[aria-label^="数据图"], #dktsKeithley4200Page .dkds-tree-view[aria-label^="Data plots"]');
    const terminalRows=[...document.querySelectorAll('#dktsKeithley4200Page [data-dkts-dc-terminal]')];
    const ground=terminalRows.find(el=>el.getAttribute('data-dkts-dc-terminal')==='S');
    const groundDetail=ground?.querySelector('.dkts-dc-ground-detail');
    const editableTerminalRows=['D','G'].map(key=>{
     const el=terminalRows.find(node=>node.getAttribute('data-dkts-dc-terminal')===key);
     const ref=el?.querySelector('select[data-dkts-dc-field="ref"]');
     const mode=el?.querySelector('select[data-dkts-dc-field="mode"]');
     const method=el?.querySelector('select[data-dkts-dc-field="method"]');
     const primary=el?.querySelectorAll('[data-dkts-dc-primary]').length||0;
     const editable=node=>!!node&&!node.disabled&&node.getAttribute('aria-disabled')!=='true';
     return {key,primary,referenceEditable:editable(ref),modeEditable:editable(mode),methodEditable:editable(method)};
    });
    const xPanel=[...document.querySelectorAll('#dktsKeithley4200Page [data-dkds-unit-template="panel-v2"]')]
     .find(el=>el.textContent.includes('Xsweep'));
    const backPaint=back&&getComputedStyle(back,'::after');
    const backButton=!!back&&!back.disabled&&back.getBoundingClientRect().width>0&&
     back.getAttribute('data-dkts-tree-glyph')==='plots'&&backPaint?.maskImage?.startsWith('url(')&&
     backPaint.width==='14px'&&backPaint.height==='14px'&&backPaint.backgroundColor!=='rgba(0, 0, 0, 0)';
    return {visible,tabCount:tabButtons.length,backButton,
     graphVisible:!!graph&&graph.getBoundingClientRect().height>0,
     dcEditorVisible:!!document.querySelector('#dktsKeithley4200Page [data-dkts-dc-editor="sweep"]'),
     dcTerminalCount:terminalRows.length,dcTerminalIds:terminalRows.map(el=>el.getAttribute('data-dkts-dc-terminal')).sort(),
     groundSummary:!!ground&&ground.getAttribute('data-dkts-dc-ground-summary')==='true',
     groundSummaryVisible:!!groundDetail&&groundDetail.getBoundingClientRect().width>0&&groundDetail.getBoundingClientRect().height>0,
     groundSummaryText:groundDetail?.textContent.trim()||'',
     groundIdentity:ground?.textContent.includes('GNDU')===true,
     groundEditors:ground?.querySelectorAll('input[data-dkts-dc-field],select[data-dkts-dc-field],textarea[data-dkts-dc-field]').length??-1,
     editableTerminalRows,
     dcPrimaryRows:document.querySelectorAll('#dktsKeithley4200Page [data-dkts-dc-primary]').length,
     dcSelectCount:document.querySelectorAll('#dktsKeithley4200Page select[data-dkts-dc-field]').length,
     xSweepVisible:!!xPanel,
     desktopPortToolbarVisible:(()=>{const el=document.querySelector('#dktsKeithley4200Page [data-dkts-port-desktop]');return !!el&&el.getBoundingClientRect().width>0;})(),
     plotHeaders:document.querySelectorAll('#dktsKeithley4200Page [data-dkts-plot-header]').length};
   })()`,true);
   if(!pageEditor.visible||pageEditor.tabCount!==3||!pageEditor.backButton||pageEditor.graphVisible||
      !pageEditor.dcEditorVisible||pageEditor.dcTerminalCount!==3||pageEditor.dcTerminalIds.join(',')!=='D,G,S'||
      !pageEditor.groundSummary||!pageEditor.groundSummaryVisible||!pageEditor.groundIdentity||pageEditor.groundEditors!==0||
      !['Common · Condition · Constant · 参考 GND · 0 V','Common · Condition · Constant · Ref GND · 0 V'].includes(pageEditor.groundSummaryText)||
      pageEditor.dcPrimaryRows!==2||!pageEditor.editableTerminalRows.every(row=>row.primary===1&&row.referenceEditable&&row.modeEditable&&row.methodEditable)||
      pageEditor.dcSelectCount<3||!pageEditor.xSweepVisible||!pageEditor.desktopPortToolbarVisible||
      pageEditor.plotHeaders!==4)
    throw Error('FS-Pro Page editor hierarchy invalid: '+JSON.stringify(pageEditor));
   const pageImage=await win.webContents.capturePage();
   if(pageImage.isEmpty())throw Error('Core Page editor screenshot empty');
   fs.writeFileSync(path.join(dir,'core-host-page.png'),pageImage.toPNG());
   // Phone-width Page editor: the four desktop DC selectors (including Body)
   // must collapse into one Core popover action instead of clipping the strip.
   const phoneOldSize=win.getSize();
   try{
    win.setMinimumSize(320,400);
    win.setSize(390,844);
    await new Promise(resolve=>setTimeout(resolve,500));
    const phone=await win.webContents.executeJavaScript(`(()=>{
     const desktop=document.querySelector('#dktsKeithley4200Page [data-dkts-port-desktop]');
     const mobile=document.querySelector('#dktsKeithley4200Page [data-dkts-port-mobile]');
     const visible=node=>!!node&&node.getBoundingClientRect().width>0&&getComputedStyle(node).display!=='none';
     return {desktopVisible:visible(desktop),mobileVisible:visible(mobile),
      width:window.innerWidth,height:window.innerHeight};
    })()`,true);
    if(phone.width>430||phone.width<320||phone.desktopVisible||!phone.mobileVisible)
     throw Error('Phone titlebar must use the compact port action: '+JSON.stringify(phone));
    const phoneImage=await win.webContents.capturePage();
    if(phoneImage.isEmpty())throw Error('Phone Page editor screenshot empty');
    fs.writeFileSync(path.join(dir,'core-host-phone-page.png'),phoneImage.toPNG());
    const opened=await win.webContents.executeJavaScript(`(()=>{
     const wrapper=document.querySelector('#dktsKeithley4200Page [data-dkts-port-mobile]');
     const button=wrapper?.querySelector('button')||wrapper;
     if(!button)return false;
     // The action toggles; a retried probe must not close an already open popover.
     const open=[...document.querySelectorAll('[role="dialog"]')].some(node=>node.querySelector('select[aria-label*="(S)"]'));
     if(!open)button.click();return true;
    })()`,true);
    if(!opened)throw Error('Phone port mapping action missing');
    await new Promise(resolve=>setTimeout(resolve,180));
    const popover=await win.webContents.executeJavaScript(`(()=>{
     const popover=[...document.querySelectorAll('[role="dialog"]')]
      .find(node=>node.querySelector('select[aria-label*="(S)"]'));
     if(!popover)return false;
     return ['S','D','G'].every(key=>popover.querySelector('select[aria-label*="('+key+')"]'))&&
      [...popover.querySelectorAll('button')].some(button=>['应用','Apply'].includes(button.textContent.trim()));
    })()`,true);
    if(!popover)throw Error('Phone port mapping popover does not expose Source/Drain/Gate');
    phoneEvidence={...phone,popover:true,threeTerminalRoles:true};
    const popImage=await win.webContents.capturePage();
    if(popImage.isEmpty())throw Error('Phone port mapping Popover screenshot empty');
    fs.writeFileSync(path.join(dir,'core-host-phone-port-popover.png'),popImage.toPNG());
   }finally{win.setSize(...phoneOldSize);}
   const report={ok:true,kind:'DKTS-derived-real-DKDS-Electron-host',
    pageEditor,
    phoneEvidence,
    narrowScreenshot:narrowSize,
    ...state,screenSize:size,uniqueSampleColors:unique.size,
    previewOnly:true,hasOutputVerification:false,attempts,elapsedMs:Date.now()-started};
   fs.writeFileSync(path.join(dir,'report.json'),JSON.stringify(report,null,2)+'\n');
   console.log('DKTS real Core host boot/screenshot PASS:',JSON.stringify(report));
   complete=true;
   app.exit(0);
  }catch(error){lastProbeError=String(error?.stack||error);if(attempts>=24||lastProbe?.manager4200?.status==='error')fail(error);}
  finally{busy=false;}
 };
 app.whenReady().then(()=>{
  const timer=setInterval(()=>{
   if(complete){clearInterval(timer);return;}
   if(Date.now()-started>110000){clearInterval(timer);fail('Core host did not reach fully initialized UI');return;}
   void probe();
  },1500);
 }).catch(fail);
};
