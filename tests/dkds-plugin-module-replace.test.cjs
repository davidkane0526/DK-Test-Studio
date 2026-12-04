'use strict';
// DKDS keeps a plugin's modules when the plugin is replaced in place (install a
// newer package without restarting, or roll back). Every module the 4200 plugin
// registers must therefore allow the plugin to register it again.
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const DIR=path.join(__dirname,'..','integrations','dkds-native');
function defines(){
 const rows=[];
 for(const file of fs.readdirSync(DIR).filter(name=>name.endsWith('.js'))){
  const text=fs.readFileSync(path.join(DIR,file),'utf8');
  let at=text.indexOf('DKDSPluginModules.define(');
  while(at>=0){
   let depth=0,end=at+'DKDSPluginModules.define'.length;
   for(let quote='';end<text.length;end++){
    const c=text[end];
    if(quote){if(c==='\\')end++;else if(c===quote)quote='';continue;}
    if(c==='"'||c==="'"||c==='`')quote=c;else if(c==='(')depth++;else if(c===')'&&--depth===0)break;
   }
   rows.push({file,call:text.slice(at,end+1)});
   at=text.indexOf('DKDSPluginModules.define(',end);
  }
 }
 return rows;
}
test('every plugin module can be registered again when the plugin is replaced',()=>{
 const rows=defines();
 assert.ok(rows.length>=20,'found the plugin module registrations');
 const missing=rows.filter(row=>!/\{\s*replace\s*:\s*true\s*\}\s*\)$/.test(row.call)).map(row=>row.file+': '+row.call.slice(0,90));
 assert.deepEqual(missing,[]);
});
test('a second load of the plugin modules does not throw',()=>{
 const modules=new Map();
 const define=(id,name,value,{replace=false}={})=>{const key=id+'/'+name;if(modules.has(key)&&!replace)throw Error('Plugin module already defined: '+key);modules.set(key,value);return value;};
 for(let load=0;load<2;load++)for(const row of defines()){
  const name=/define\(\s*[^,]+,\s*'([^']+)'/.exec(row.call)?.[1]||'?';
  const replace=/\{\s*replace\s*:\s*true\s*\}\s*\)$/.test(row.call);
  assert.doesNotThrow(()=>define('com.dkts.keithley-4200',name,{},{replace}),row.file);
 }
});
