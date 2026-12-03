'use strict';
// Unit: a plugin may size the split handle; unit.css holds the Unit appearance added to Core.
const fs=require('node:fs'),path=require('node:path');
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
 if(fs.existsSync(theme))fs.appendFileSync(theme,'\n'+fs.readFileSync(path.join(__dirname,'unit.css'),'utf8'),'utf8');
}
module.exports={hookUnit};
