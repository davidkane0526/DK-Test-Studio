'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {patchKernel}=require('../tools/dkts-ai-host.cjs');
const source=fs.readFileSync(path.resolve(__dirname,'../tools/dkts-ai-presence.js'),'utf8');
const kernel=`(()=>{
  const text=v=>String(v||''),clone=v=>v&&JSON.parse(JSON.stringify(v)),tools=new Map();
  function list(query={}){
    return [...tools.values()].filter(row=>true);
  }
  function get(id){const row=tools.get(text(id));return row?descriptor(row):null;}
  const descriptor=row=>row;
  async function call(id,args={},context={}){
    const row=tools.get(text(id));if(!row)throw new Error('missing');return row.handler(args);
  }
  window.K={call,tools};
})();`;
function load(){
 const seen=[],window={matchMedia:()=>({matches:false})};
 const context={window,document:{addEventListener(){},visibilityState:'hidden'},setTimeout,clearTimeout,console};
 vm.runInNewContext(patchKernel(kernel),context);
 const real=window.DKTSAiPresence;
 window.DKTSAiPresence={run:(id,args,readOnly,work)=>{seen.push([id,readOnly]);return real.run(id,args,readOnly,work);}};
 window.K.tools.set('ui.action.invoke',{id:'ui.action.invoke',handler:args=>'did '+args.id});
 window.K.tools.set('project.list',{id:'project.list',readOnly:true,handler:()=>'list'});
 window.K.tools.set('core.capabilities.invoke',{id:'core.capabilities.invoke',handler:()=>'open'});
 return {K:window.K,seen};
}
test('AI and MCP calls pass through the presence once and keep their result',async()=>{
 const {K,seen}=load();
 for(const from of ['mcp','ai-agent'])assert.equal(await K.call('ui.action.invoke',{id:'x'},{source:from}),'did x');
 assert.equal(await K.call('project.list',{},{source:'mcp'}),'list');
 assert.deepEqual(seen,[['ui.action.invoke',false],['ui.action.invoke',false],['project.list',true]]);
});
test('user calls show nothing and access checks still apply',async()=>{
 const {K,seen}=load();
 assert.equal(await K.call('ui.action.invoke',{id:'x'}),'did x');
 assert.deepEqual(seen,[]);
 await assert.rejects(K.call('core.capabilities.invoke',{}, {source:'mcp'}),/有类型/);
 await assert.rejects(K.call('nope',{}, {source:'mcp'}),/missing/);
});
test('the overlay cannot take input or hold back a stop',()=>{
 const css=fs.readFileSync(path.resolve(__dirname,'../tools/dkts-ai-presence.css'),'utf8');
 assert.match(css,/\.dkts-ai-presence\{[^}]*pointer-events:none/);
 assert.match(css,/prefers-reduced-motion:reduce/);
 assert.match(source,/STOP\.test/);
});
