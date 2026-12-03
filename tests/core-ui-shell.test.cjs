'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const root=path.resolve(__dirname,'../integrations/dkds-native');
test('DKTS project navigation is a permanent column that collapses to an icon rail',()=>{
 let shellModule;
 const nodes=[];
 function el(){
  const attrs={},events={};
  const node={attrs,events,setAttribute:(k,v)=>attrs[k]=v,
   addEventListener:(k,cb)=>events[k]=cb,
   removeEventListener:(k,cb)=>{if(events[k]===cb)delete events[k]},
   remove:()=>{node.removed=true}};
  nodes.push(node);return node;
 }
 const host=el(),nav=el();const layouts=[];
 const units={layout:{create:(parent,spec)=>{layouts.push(spec.variant);return el();}}};
 const sandbox={window:{DKDSPluginModules:{define:(id,name,api)=>{
  assert.equal(id,'com.dkts.keithley-4200');assert.equal(name,'uiShell');shellModule=api;
 }}}};
 vm.runInNewContext(fs.readFileSync(path.join(root,'ui-shell.js'),'utf8'),sandbox);
 assert(shellModule&&typeof shellModule.attach==='function');
 const shell=shellModule.attach(units,host,nav);
 assert.equal(layouts.length,0,'no overlay scrim is created');
 assert.equal(host.attrs['data-dkts-shell'],'true');
 assert.equal(nav.attrs['data-dkts-nav'],'true');
 assert.equal(host.attrs['data-dkds-nav-rail'],'false');
 shell.toggle();assert.equal(host.attrs['data-dkds-nav-rail'],'true');
 shell.close();assert.equal(host.attrs['data-dkds-nav-rail'],'true','selection no longer dismisses the column');
 shell.toggle();assert.equal(host.attrs['data-dkds-nav-rail'],'false');
 shell.close();assert.equal(host.attrs['data-dkds-nav-rail'],'false');
 shell.collapse();assert.equal(shell.isCollapsed(),true);
 shell.expand();assert.equal(shell.isCollapsed(),false);
 const shellCss=fs.readFileSync(path.join(root,'ui-shell.css'),'utf8');
 assert.match(shellCss,/\.dkts-main-grid\[data-dkds-nav-rail="true"\]\{--dkts-nav-width:48px;grid-template-columns:var\(--dkts-nav-width\) 0 minmax\(0,1fr\)\}/);
 assert.doesNotMatch(shellCss,/translateX\(-105%\)/,'the overlay drawer is gone');
 const manifest=JSON.parse(fs.readFileSync(path.join(root,'plugin.json'),'utf8'));
 assert.deepEqual(manifest.styles,['ui-shell.css','ui-page.css']);
 const css=['ui-shell.css','ui-page.css'].map(name=>fs.readFileSync(path.join(root,name),'utf8')).join('');
 const page=fs.readFileSync(path.join(root,'ui-page.css'),'utf8');
 assert(css.includes('#dktsKeithley4200Page [data-dkts-shell]'));
 const plugin=require('./workbench-source.cjs').workbenchSource();
 assert.match(plugin,/variant:'identity',className:'dkts-main-grid'/);
 assert.match(css,/grid-template-columns:var\(--dkts-nav-width\) 5px minmax\(0,1fr\)/);
 assert.doesNotMatch(css+page,/!important/,'the page layer sits above the Core theme, so nothing needs priority');
 assert.match(page,/\[data-dkts-port-mobile\]\{display:none\}/);
 assert.match(page,/@media\(max-width:990px\)[\s\S]*\[data-dkts-port-desktop\]\{display:none\}/);

 assert(page.includes('max-width:900px'));
 assert(css.includes('data-dkts-nav-toggle'));
 assert(css.includes('data-dkts-plot-group'));
 assert(css.includes('data-dkts-port-mobile'));
 assert(css.includes('--dkds-grid-auto-rows:minmax(var(--dkts-plot-row-min,158px),1fr)'));
 const smoke=fs.readFileSync(path.join(__dirname,'../tools/dkts-core-boot-smoke.cjs'),'utf8');
 assert(smoke.includes('core-host-phone-page.png'));
 assert(smoke.includes('core-host-phone-port-popover.png'));
 assert(smoke.includes('threeTerminalRoles:true'));
 const runner=fs.readFileSync(path.join(__dirname,'../tools/run-core-host-smoke.cjs'),'utf8');
 assert(runner.includes('result.phoneEvidence?.popover!==true'));
 assert(runner.includes('core-host-phone-port-popover.png'));
 assert(css.includes('.dkts-sweep-segment'));
 assert(css.includes('.dkts-parameter-content'));
 assert(css.includes('prefers-reduced-motion'));
 assert.doesNotMatch(css,/body\s*\{|\.dkds-plugin-workspace/,'plugin paint must stay scoped to the DKTS workbench');
 assert(!css.includes('height:calc(100dvh'),'viewport/status bar remains DKDS-owned');
});
