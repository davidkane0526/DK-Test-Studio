'use strict';
// The interface language as a Core service: one switch in the status bar for Core, every plugin
// and the Android shell. See framework/files/src/core/ui/language-runtime.js.
const fs=require('node:fs'),path=require('node:path');
const SCRIPTS=['language-translate','language-runtime','language-en','language-en-plugins'];
function hookLanguage(root,replaceExact){
 const has=(file,text='')=>fs.existsSync(path.join(root,file))&&fs.readFileSync(path.join(root,file),'utf8').includes(text);
 const html='src/index.html',win='src/plugin-window/runtime.js',page='src/plugin-window/index.html';
 if(has(html,'frame-scheduler.js')){
  const tag='  <script src="core/ui/frame-scheduler.js"></script>\n';
  replaceExact(html,tag,SCRIPTS.map(name=>'  <script src="core/ui/'+name+'.js"></script>\n').join('')+tag);
 }
 if(has(win)&&has(page,'frame-scheduler.js')){
  const tag='  <script src="../core/ui/frame-scheduler.js"></script>\n';
  replaceExact(page,tag,SCRIPTS.map(name=>'  <script src="../core/ui/'+name+'.js"></script>\n').join('')+tag);
 }
 const status='src/plugins/status-monitor/plugin.js';
 if(has(status))replaceExact(status,"    const themePanel=ctx.ui.dom.create('aside'",`    const language=window.DKDSLanguage;
    if(language){
      const row=()=>language.current()==='en'?{label:'中文',title:'Switch to Chinese'}:{label:'EN',title:'切换为英文'};
      const languageItem=ctx.ui.statusBar.add({id:'language',side:'right',order:11,icon:'',state:'',className:'compact',...row(),onClick:()=>language.toggle()});
      language.subscribe(()=>languageItem.update(row()));
    }
    const themePanel=ctx.ui.dom.create('aside'`);
 const mobile='src/core/host/mobile-host-runtime.js';
 if(has(mobile))replaceExact(mobile,"payload:{protocol:VERSION}});announceReady();\n","payload:{protocol:VERSION}});announceReady();\n  window.DKDSLanguage?.mirror(row=>post({kind:'event',event:'language',payload:row}));\n");
 const bridge='mobile/src/host/useHostBridge.ts';
 if(has(bridge)&&has('mobile/index.ts')){
  replaceExact(bridge,"import { HOST_CHANNEL, shellState } from './protocol';","import { HOST_CHANNEL, shellState } from './protocol';\nimport { applyLanguage } from './language';");
  replaceExact(bridge,"    if (req.kind === 'event' && req.event === 'state') {","    if (req.kind === 'event' && req.event === 'language') {\n      applyLanguage(req.payload);\n      return true;\n    }\n    if (req.kind === 'event' && req.event === 'state') {");
  replaceExact('mobile/index.ts',"import { registerRootComponent } from 'expo';","import './src/host/language';\nimport { registerRootComponent } from 'expo';");
  fs.copyFileSync(path.join(__dirname,'language.ts'),path.join(root,'mobile/src/host/language.ts'));
  fs.copyFileSync(path.join(__dirname,'files/src/core/ui/language-translate.js'),path.join(root,'mobile/src/host/languageTranslate.js'));
 }
 const native='mobile/src/components/NativeStatusBar.tsx';
 if(has(native))replaceExact(native,"  if (/theme|主题/.test(key)) return 300;","  if (row.id === 'language') return 300;\n  if (/theme|主题/.test(key)) return 300;");
}
module.exports={hookLanguage};
