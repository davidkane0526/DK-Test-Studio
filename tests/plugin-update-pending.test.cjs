'use strict';
// R-20261208-021: an update already installed and waiting for a restart is not offered again,
// and DKDS's "version not newer than the installed one" is shown as "restart DKTS", not as a failure.
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');

const source=fs.readFileSync(path.join(__dirname,'../integrations/dkds-native/plugin-update.js'),'utf8');
const parts=v=>String(v).split('.').map(Number);
const newerVersion=(a,b)=>{const x=parts(a),y=parts(b);for(let i=0;i<Math.max(x.length,y.length);i++){if((x[i]||0)!==(y[i]||0))return (x[i]||0)>(y[i]||0);}return false;};

function load({running,channel,installError}){
 let attach;
 const settings={dismissed:'',pending:''},shown=[],alerts=[],status=[];
 const window={DKDSPluginModules:{define:(id,name,api)=>{attach=api.attach;}}};
 const body=new TextEncoder().encode(JSON.stringify({manifest:{id:'com.dkts.keithley-4200',version:channel}}));
 const info={schema:'dkts-plugin-channel-v1',id:'com.dkts.keithley-4200',version:channel,file:'DKTS-4200A-native-v'+channel+'.dkplugin',bytes:body.length,sha256:'a'.repeat(64)};
 const fetch=async url=>new Response(url.includes('latest.json?')?JSON.stringify(info):body);
 vm.runInNewContext(source,{window,fetch,TextEncoder,TextDecoder,console});
 const app={measurementRuntime:{status:()=>({shutdownUnknown:false})},manifest:{id:'com.dkts.keithley-4200',version:running}};
 const ctx={
  packages:{newerVersion,sha256Hex:async()=>'a'.repeat(64),install:async()=>{if(installError)throw installError;return {requiresRestart:true};}},
  ui:{settings:{define:()=>({get:key=>settings[key],set:patch=>Object.assign(settings,patch)})},
   dialogs:{show:async spec=>{shown.push(spec);return 'install';},alert:async spec=>{alerts.push(spec);}}},
  status:{set:text=>status.push(text)}
 };
 attach({ctx,app,late:{tr:zh=>zh,instrumentIdle:()=>true},ws:{}});
 return {app,settings,shown,alerts,status};
}

test('an update already installed and waiting for a restart says so instead of failing',async()=>{
 const error=new Error('内置插件更新版本必须高于当前有效版本：0.8.121 ≤ 0.8.121');error.code='PLUGIN_VERSION_NOT_NEWER';
 const run=load({running:'0.8.120',channel:'0.8.121',installError:error});
 await run.app.checkPluginUpdate({manual:true});
 assert.equal(run.shown.length,1,'the channel version is newer than the running one, so it is offered once');
 assert.equal(run.alerts.length,1);
 assert.equal(run.alerts[0].title,'需要重启 DKTS');
 assert.match(run.alerts[0].message,/0\.8\.121 已经安装好/);
 assert.equal(run.settings.pending,'0.8.121');
 await run.app.checkPluginUpdate({manual:true});
 assert.equal(run.shown.length,1,'the waiting version is not offered again');
 assert.match(run.status.at(-1),/0\.8\.121 已安装，重启 DKTS 后生效/);
});

test('other install failures are still reported as failures',async()=>{
 const run=load({running:'0.8.120',channel:'0.8.121',installError:new Error('disk full')});
 await run.app.checkPluginUpdate({manual:true});
 assert.equal(run.alerts[0].title,'插件更新失败');
});
