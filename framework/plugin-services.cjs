'use strict';
// Gives plugins three Core services and makes them declarable in requiresCore. A host without
// them rejects such a plugin by name ("Unknown Core requirement"), so it never half runs.
const fs=require('node:fs'),path=require('node:path');
const SERVICES=[
 {id:'ui.parts',probe:'api?.ui?.parts',script:'core/ui/parts-runtime.js',load:'ui-parts-runtime',use:'ctx\\.ui\\.parts\\b'},
 {id:'recovery',probe:'api?.recovery',script:'core/project/recovery-runtime.js',load:'recovery-runtime',use:'ctx\\.recovery\\b'},
 {id:'packages',probe:'api?.packages',script:'core/plugins/package-check-runtime.js',load:'package-check-runtime',use:'ctx\\.packages\\b'}
];
function hookPluginServices(root,replaceExact,{write=true}={}){
 const api='src/core/plugins/kernel/modules/plugin-api.js';
 if(!fs.existsSync(path.join(root,api)))return;
 replaceExact(api,"        dialogs: window.DKDSUI?.dialogs || null,\n","        dialogs: window.DKDSUI?.dialogs || null,\n        parts: window.DKDSUIParts || null,\n");
 replaceExact(api,"          activate: id => setActiveActivity(id,{invoke:true}),\n","          activate: id => setActiveActivity(id,{invoke:true}),\n          activateEmbedded: id => setActiveActivity(id,{invoke:true,forceEmbedded:true}),\n");
 replaceExact(api,"      modules: moduleScope,\n","      modules: moduleScope,\n      recovery: window.DKDSRecovery || null,\n      packages: window.DKDSPackageCheck?.forPlugin(pluginId) || null,\n");
 replaceExact('src/core/plugins/contract-runtime.js',"    'ui.edit':api=>!!api?.ui?.edit\n",
  "    'ui.edit':api=>!!api?.ui?.edit"+SERVICES.map(row=>",\n    '"+row.id+"':api=>!!"+row.probe).join('')+"\n");
 const tag='  <script src="core/plugins/module-runtime.js"></script>\n';
 replaceExact('src/index.html',tag,tag+SERVICES.map(row=>'  <script src="'+row.script+'"></script>\n').join(''));
 const win='src/plugin-window/runtime.js',line="    'plugin-module-runtime':'../core/plugins/module-runtime.js',\n";
 replaceExact(win,line,line+SERVICES.map(row=>"    '"+row.load+"':'../"+row.script+"',\n").join(''));
 replaceExact(win,"'plugin-contract-runtime','plugin-module-runtime'])","'plugin-contract-runtime','plugin-module-runtime',"+SERVICES.map(row=>"'"+row.load+"'").join(',')+"])");
 // The same names for the plugin tools and the build check.
 for(const schema of ['sdk/plugin-manifest.schema.json','docs/plugin-manifest.schema.json']){
  const file=path.join(root,schema);
  if(!write||!fs.existsSync(file))continue;
  const value=JSON.parse(fs.readFileSync(file,'utf8'));
  value.properties.requiresCore.items.enum.push(...SERVICES.map(row=>row.id));
  fs.writeFileSync(file,JSON.stringify(value,null,2)+'\n','utf8');
 }
 replaceExact('sdk/source-contract.js',"  dialogs:'ui.dialogs',\n","  dialogs:'ui.dialogs',\n  parts:'ui.parts',\n");
 replaceExact('scripts/validate-plugins.js',"['ui.edit',/ctx\\.ui\\.edit\\b/]\n","['ui.edit',/ctx\\.ui\\.edit\\b/]"+
  SERVICES.map(row=>",\n  ['"+row.id+"',/"+row.use+"/]").join('')+"\n");
}
module.exports={hookPluginServices,SERVICES};
