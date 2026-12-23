'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const source=fs.readFileSync(path.join(__dirname,'../tools/dkts-core-boot-smoke.cjs'),'utf8');
const probe=source.match(/const navButtonProbe=`([\s\S]*?)`;/)?.[1];
assert.ok(probe,'Electron smoke must have a real navigation button probe');
function button({disabled=false,ariaDisabled=null,width=20,height=20,display='inline-flex',visibility='visible'}={}){
 return {disabled,getAttribute:key=>key==='aria-disabled'?ariaDisabled:null,
  getBoundingClientRect:()=>({width,height}),style:{display,visibility}};
}
function run(buttons){
 return vm.runInNewContext(probe,{document:{querySelectorAll:selector=>{
  assert.match(selector,/button\[data-dkts-nav-toggle\]/);
  assert.match(selector,/\[data-dkts-nav-toggle\] button/);
  return buttons;
 }},getComputedStyle:element=>element.style});
}
test('Core smoke targets the visible native action, not its wrapper',()=>{
 const active=button();
 assert.equal(run([button({disabled:true}),button({ariaDisabled:'true'}),button({width:0}),button({height:0}),button({display:'none'}),button({visibility:'hidden'}),active]),active);
});
test('Core smoke refuses to click when no usable navigation action exists',()=>{
 assert.equal(run([]),null);
 assert.equal(run([button({visibility:'collapse'}),button({disabled:true})]),null);
});
test('Core smoke retains real collapse and reopen geometry assertions',()=>{
 assert.match(source,/rail\.collapsed!=='true'\|\|rail\.navWidth>60\|\|rail\.workWidth<rail\.shellWidth-70/);
 assert.match(source,/reopened\.collapsed!=='false'\|\|reopened\.navWidth<120\|\|reopened\.navWidth>240/);
 assert.match(source,/button\.click\(\);return true/);
 assert.match(source,/if\(!clicked\)throw Error/);
});

const geometryProbe=source.match(/const probeScopedGeometry=(\(\)=>\{[\s\S]*?\n    \});/)?.[1];
assert.ok(geometryProbe,'Electron smoke must measure the actual responsive grid');
function geometry({viewport=1200,coarse=false,token='',columns='270px 5px 925px',sidebar=270,display='grid',present=true}={}){
 const root={style:{display,gridTemplateColumns:columns,getPropertyValue:key=>{assert.equal(key,'--dkds-unit-project-width');return token;}}};
 const nav={getBoundingClientRect:()=>({width:sidebar})};
 return vm.runInNewContext('('+geometryProbe+')()',{
  document:{querySelector:selector=>present?(selector.endsWith('.dkts-main-grid')?root:nav):null},
  matchMedia:query=>{assert.equal(query,'(max-width:1120px), (max-width:1366px) and (pointer:coarse)');return {matches:viewport<=1120||(viewport<=1366&&coarse)};},
  getComputedStyle:node=>node.style,window:{innerWidth:viewport}
 });
}
test('Core smoke requires the wide layout and accepts the exact responsive desktop geometry',()=>{
 assert.equal(geometry().ready,true);
 const ci=geometry({viewport:1000,token:'270px',columns:'220px 5px 775px',sidebar:220});
 assert.equal(ci.ready,true);assert.equal(ci.narrow,true);assert.equal(ci.expected,220);
 assert.equal(geometry({viewport:1200,columns:'220px 5px 975px',sidebar:220}).ready,false);
 assert.equal(geometry({viewport:1000,columns:'200px 5px 795px',sidebar:200}).ready,true);
 assert.equal(geometry({viewport:1300,coarse:true,token:'270px',columns:'220px 5px 1075px',sidebar:220}).ready,true);
});
test('Core smoke fails closed for missing style, invalid tracks, token or mismatched sidebar',()=>{
 for(const params of [{present:false},{display:'flex'},{columns:'270px 930px'},{columns:'270px 0px 930px'},
  {columns:'270px 5px 0px'},{sidebar:220},{token:'unknown'},{viewport:1000,columns:'270px 5px 725px'}])assert.equal(geometry(params).ready,false);
 assert.match(source,/state\.nativePlotHeaderCount!==4\|\|!state\.scopedGeometryLoaded/);
 assert.match(source,/Math\.abs\(state\.projectSidebarWidth-state\.scopedGeometry\.expected\)>1/);
 assert.match(source,/unique\.size<8\)throw Error\('Electron app screenshot is blank\/flat'\)/);
});
