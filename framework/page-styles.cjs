'use strict';
// A plugin stylesheet named *-page.css goes into the layer dkds.plugin-page. It sits above the
// Core theme, so a plugin can dress its own page without !important. Other sheets are unchanged.
const fs=require('node:fs'),path=require('node:path');
const PAGE=name=>"String("+name+").endsWith('-page.css')";
function hookPageStyles(root,replaceExact){
 const panels='src/core/plugins/kernel/modules/pages/panels.js',packages='src/core/plugins/kernel/modules/package-runtime.js';
 const win='src/plugin-window/runtime.js';
 if(!fs.existsSync(path.join(root,packages)))return;
 replaceExact('src/core.css','dkds.theme, dkds.motion,','dkds.theme, dkds.plugin-page, dkds.motion,');
 replaceExact(panels,"const layer=requestedLayer==='dkds.plugin-platform'?'dkds.plugin-platform':'dkds.plugin';",
  "const layer=['dkds.plugin-platform','dkds.plugin-page'].includes(requestedLayer)?requestedLayer:'dkds.plugin';");
 replaceExact(packages,'api.ui.styles.add(`package-style-${i}`,css);',
  "if("+PAGE('file')+")addStyle(manifest.id,`package-style-${i}`,css,{layer:'dkds.plugin-page'});else api.ui.styles.add(`package-style-${i}`,css);");
 replaceExact(packages,'api.ui.styles.add(`builtin-style-${i}`,source.css);',
  "if("+PAGE('source.file')+")addStyle(id,`builtin-style-${i}`,source.css,{layer:'dkds.plugin-page'});else api.ui.styles.add(`builtin-style-${i}`,source.css);");
 replaceExact(win,"const resolvedLayer=String(layer||'')==='dkds.plugin-platform'?'dkds.plugin-platform':'dkds.plugin';",
  "const resolvedLayer=['dkds.plugin-platform','dkds.plugin-page'].includes(layer)?layer:'dkds.plugin';");
 replaceExact(win,"`${spec.pluginId}/${row.file}`,'dkds.plugin')",
  "`${spec.pluginId}/${row.file}`,"+PAGE('row.file')+"?'dkds.plugin-page':'dkds.plugin')");
 // A sheet names the look it wants (--dkds-look); Core fills it in. See core/ui/look.js.
 replaceExact(panels,"const css = String(cssText || '');","const css = window.DKDSLook.expand(cssText || '');");
 replaceExact(win,"{\\n${String(source||'')}\\n}","{\\n${window.DKDSLook.expand(source||'')}\\n}");
 const tag='  <script src="core/plugins/module-runtime.js"></script>\n';
 replaceExact('src/index.html',tag,'  <script src="core/ui/look.js"></script>\n'+tag);
 const line="    'plugin-module-runtime':'../core/plugins/module-runtime.js',\n";
 replaceExact(win,line,"    'ui-look':'../core/ui/look.js',\n"+line);
 replaceExact(win,"'plugin-contract-runtime','plugin-module-runtime'","'ui-look','plugin-contract-runtime','plugin-module-runtime'");
}
module.exports={hookPageStyles};
