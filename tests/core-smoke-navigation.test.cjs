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
