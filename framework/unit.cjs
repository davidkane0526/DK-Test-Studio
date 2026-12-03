'use strict';
// Unit: a plugin may size the split handle; unit.css holds the Unit appearance added to Core.
const fs=require('node:fs'),path=require('node:path');
const LAYERS=['base','look','state'];
function hookUnit(root,replaceExact){
 // Keep the Core splitter's touch and capture behavior while sizing the
 // instance with tokens consumed by the Core-owned seam and grip.
 const splitStyles='src/styles/structure/super-top-contract.css';
 if(fs.existsSync(path.join(root,splitStyles))){
  replaceExact(splitStyles,'.dkds-split-handle[data-axis="y"]{height:8px;',
   '.dkds-split-handle[data-axis="y"]{height:var(--dkds-split-handle-size,8px);');
  replaceExact(splitStyles,'.dkds-split-handle[data-axis="x"]{width:8px;',
   '.dkds-split-handle[data-axis="x"]{width:var(--dkds-split-handle-size,8px);');
  replaceExact(splitStyles,'left:50%;top:3px;width:44px;height:2px;',
   'left:50%;top:var(--dkds-split-grip-inset,3px);width:var(--dkds-split-grip-length,44px);height:2px;');
  replaceExact(splitStyles,'left:3px;top:50%;width:2px;height:44px;',
   'left:var(--dkds-split-grip-inset,3px);top:50%;width:2px;height:var(--dkds-split-grip-length,44px);');
 }
 const theme=path.join(root,'src/styles/theme/component-appearance.css');
 if(fs.existsSync(theme))fs.appendFileSync(theme,'\n'+fs.readFileSync(path.join(__dirname,'unit/buttons.css'),'utf8'),'utf8');
}
function hookUnitParts(root,replaceExact){
 const core='src/core.css',motion=path.join(root,'src/styles/motion/recipes.css');
 if(!fs.existsSync(motion))return;
 // Three places in the cascade: below the structure, above the theme, above everything but [hidden].
 replaceExact(core,'@layer dkds.foundation, dkds.plugin,','@layer dkds.foundation, dkds.unit-base, dkds.plugin,');
 replaceExact(core,'dkds.theme, dkds.plugin-page,','dkds.theme, dkds.unit-look, dkds.plugin-page,');
 replaceExact(core,'dkds.window, dkds.utility;','dkds.window, dkds.unit-state, dkds.utility;');
 const last='@import url("./styles/utility/visibility.css") layer(dkds.utility);';
 replaceExact(core,last,LAYERS.map(name=>'@import url("./styles/unit/parts-'+name+'.css") layer(dkds.unit-'+name+');\n').join('')+last);
 fs.mkdirSync(path.join(root,'src/styles/unit'),{recursive:true});
 for(const name of LAYERS)fs.copyFileSync(path.join(__dirname,'unit/parts-'+name+'.css'),path.join(root,'src/styles/unit/parts-'+name+'.css'));
 fs.appendFileSync(motion,'\n'+fs.readFileSync(path.join(__dirname,'unit/motion.css'),'utf8'),'utf8');
}
module.exports={hookUnit,hookUnitParts};
