'use strict';
// Hosted diagnosis only: modify disposable staged source, never upstream
// or the retained signed .139 package. No API grant, debugger or data.
const fs=require('node:fs'),path=require('node:path');
const root=path.resolve('dist/dkts-framework-staging');
if(process.env.GITHUB_ACTIONS!=='true'||process.env.RUNNER_ENVIRONMENT!=='github-hosted'||process.env.GITHUB_REF!=='refs/heads/feat/dkts-139-cold-lan-event-diagnostic')throw Error('Hosted diagnostic only');
const stage=JSON.parse(fs.readFileSync(path.join(root,'DKTS_FRAMEWORK_STAGING.json')));
if(stage.appId!=='studio.dk.test'||stage.upstream.commit!=='7b4976ea0e5cf591cddaa0afd8456bf1fa1babcf'||stage.upstream.verified!==true)throw Error('Exact DKTS derived source required');
function replace(file,before,after){
 const p=path.join(root,file),source=fs.readFileSync(p,'utf8').replace(/\r\n?/g,'\n');
 if(source.split(before).length!==2)throw Error('Exact diagnostic source seam mismatch: '+file);
 fs.writeFileSync(p,source.replace(before,()=>after),'utf8');
}
const ui='src/app/modules/floating-docks.js';
const anchor=`$('#lanWebBtn').onclick=async()=>{
  if(window.electronAPI?.isWebClient)return;
  const panel=$('#lanWebPanel');
  if(panel.classList.contains('hidden'))await showLanWebPanel();
  else hideLanWebPanel({announce:false});
};`;
replace(ui,anchor,`const dktsLanDiagnostic=(()=>{
  let remaining=32;
  const panel=$('#lanWebPanel');
  function note(kind,extra={}){
    if(remaining--<=0)return;
    const r=panel.getBoundingClientRect(),style=getComputedStyle(panel);
    console.info('DKTS_LAN_DIAG '+JSON.stringify({kind,ready:document.readyState,hidden:panel.classList.contains('hidden'),displayNone:style.display==='none',width:Math.round(r.width),height:Math.round(r.height),...extra}));
  }
  function hit(event){
    if(!event.isTrusted||remaining<=0)return;
    const hit=document.elementFromPoint(event.clientX,event.clientY);
    const target=event.target?.closest?.('button');
    note(event.type,{lan:target?.id==='lanWebBtn',manage:target?.id==='manageMenuBtn',hitLan:!!hit?.closest?.('#lanWebBtn'),hitManage:!!hit?.closest?.('#manageMenuBtn'),insideMenu:!!hit?.closest?.('#manageMenu'),insideWorkspace:!!hit?.closest?.('#dktsKeithley4200Page'),x:Math.round(event.clientX),y:Math.round(event.clientY)});
  }
  document.addEventListener('pointerdown',hit,true);document.addEventListener('click',hit,true);
  const observer=new MutationObserver(()=>note('panel-class'));
  observer.observe(panel,{attributes:true,attributeFilter:['class']});
  window.addEventListener('pagehide',()=>observer.disconnect(),{once:true});
  note('mounted');return note;
})();
$('#lanWebBtn').onclick=async()=>{
  dktsLanDiagnostic('handler-enter',{webClient:!!window.electronAPI?.isWebClient});
  try{
    if(window.electronAPI?.isWebClient)return;
    const panel=$('#lanWebPanel');
    if(panel.classList.contains('hidden'))await showLanWebPanel();
    else hideLanWebPanel({announce:false});
  }finally{dktsLanDiagnostic('handler-exit');}
};`);
replace('desktop/main.js','  primaryWindow = win;\n  mainHotProduct?.protectWindow(win);',`  primaryWindow = win;
  // Hosted diagnostic fixture only: forward only bounded fixed renderer
  // labels. No bridge, command, listener or real project content.
  let dktsLanDiagnosticRemaining=32;
  win.webContents.on('console-message',(_event,details,legacy)=>{
    const message=typeof details==='object'?details?.message:legacy;
    if(dktsLanDiagnosticRemaining>0&&typeof message==='string'&&message.startsWith('DKTS_LAN_DIAG ')&&message.length<512){
      try{
        const record=JSON.parse(message.slice('DKTS_LAN_DIAG '.length));
        const fixed=['kind','ready','hidden','displayNone','width','height','lan','manage','hitLan','hitManage','insideMenu','insideWorkspace','x','y','webClient'];
        if(!['mounted','pointerdown','click','panel-class','handler-enter','handler-exit'].includes(record.kind)||!['loading','interactive','complete'].includes(record.ready)||Object.keys(record).some(key=>!fixed.includes(key))||Object.entries(record).some(([key,value])=>!['kind','ready'].includes(key)&&typeof value!=='boolean'&&!(typeof value==='number'&&Number.isFinite(value)&&Math.abs(value)<100000)))return;
        dktsLanDiagnosticRemaining--;
        const line='DKTS_LAN_DIAG '+JSON.stringify(record);
        console.log(line);
        if(process.env.GITHUB_ACTIONS==='true'&&process.env.RUNNER_ENVIRONMENT==='github-hosted'&&process.env.RUNNER_TEMP)require('node:fs').appendFileSync(path.join(process.env.RUNNER_TEMP,'dkts-lan-cold-event-diagnostic.jsonl'),line+'\\n','utf8');
      }catch{}
    }
  });
  mainHotProduct?.protectWindow(win);`);
console.log('Fixed-label cold LAN diagnostic instrumented disposable source only.');
