#!/usr/bin/env node
'use strict';
// R-20261201-002: install a locally built DKTS plugin on the tablet without
// manual file transfer or taps. Uses MCP dkts_plugin_install when the running
// plugin provides it; otherwise (--bootstrap) drives the in-app update dialog
// over ADB. Restarts the app over ADB and verifies the active version.
//
//   DKTS_MCP_TOKEN=<token> node tools/dev-plugin-install.cjs --adb 10.0.0.5:37123 [--bootstrap]
//
// Options: --adb host:port (wireless debugging, connected first), --serial <id>,
// --mcp <url> (default http://<adb host>:8766/mcp), --token <t> (or DKTS_MCP_TOKEN),
// --package <file> (default dist/DKTS-4200A-native-v<plugin.json version>.dkplugin),
// --channel (install latest GitHub Pages build instead of a local file),
// --bootstrap (fallback via in-app update dialog), --no-restart, --app <android package>.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {execFileSync}=require('node:child_process');

const ROOT=path.join(__dirname,'..');
const PLUGIN_ID='com.dkts.keithley-4200';
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const log=(...args)=>console.log('[dkts-install]',...args);

function parseArgs(argv){
 const out={restart:true,app:'studio.dk.test'};
 for(let i=0;i<argv.length;i++){
  const key=argv[i],next=()=>argv[++i];
  if(key==='--adb')out.adb=next();
  else if(key==='--serial')out.serial=next();
  else if(key==='--mcp')out.mcp=next();
  else if(key==='--token')out.token=next();
  else if(key==='--package')out.package=next();
  else if(key==='--app')out.app=next();
  else if(key==='--channel')out.channel=true;
  else if(key==='--bootstrap')out.bootstrap=true;
  else if(key==='--no-restart')out.restart=false;
  else throw Error('Unknown option '+key);
 }
 out.token=out.token||process.env.DKTS_MCP_TOKEN||'';
 if(!out.mcp&&out.adb)out.mcp='http://'+out.adb.split(':')[0]+':8766/mcp';
 if(!out.mcp)throw Error('Pass --mcp <url> or --adb <host:port>');
 if(!out.token)throw Error('Set DKTS_MCP_TOKEN or pass --token');
 return out;
}

function adbPath(){
 const sdk=process.env.ANDROID_HOME||process.env.ANDROID_SDK_ROOT||(process.env.LOCALAPPDATA&&path.join(process.env.LOCALAPPDATA,'Android','Sdk'));
 const candidate=sdk&&path.join(sdk,'platform-tools',process.platform==='win32'?'adb.exe':'adb');
 return candidate&&fs.existsSync(candidate)?candidate:'adb';
}
function makeAdb(opts){
 const bin=adbPath(),serial=opts.serial||opts.adb;
 const run=(args,{binary=false}={})=>execFileSync(bin,serial?['-s',serial,...args]:args,{encoding:binary?'buffer':'utf8',maxBuffer:64<<20,stdio:['ignore','pipe','pipe']});
 return {
  connect(){if(opts.adb){const out=execFileSync(bin,['connect',opts.adb],{encoding:'utf8'}).trim();log('adb connect:',out);if(!/connected/.test(out))throw Error(out);}},
  shell:(...args)=>run(['shell',...args]),
  restart(app){
   run(['shell','am','force-stop',app]);
   run(['shell','monkey','-p',app,'-c','android.intent.category.LAUNCHER','1']);
  },
  dump(){
   run(['shell','uiautomator','dump','/sdcard/dkts-ui.xml']);
   return run(['shell','cat','/sdcard/dkts-ui.xml']);
  },
  tap:(x,y)=>run(['shell','input','tap',String(x),String(y)])
 };
}

function findNode(xml,pattern){
 for(const match of xml.matchAll(/<node [^>]*>/g)){
  const node=match[0],label=(/ text="([^"]*)"/.exec(node)||[])[1]||(/ content-desc="([^"]*)"/.exec(node)||[])[1]||'';
  const bounds=/bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"/.exec(node);
  if(bounds&&pattern.test(label.trim())){
   const [x1,y1,x2,y2]=bounds.slice(1).map(Number);
   return {label,x:Math.round((x1+x2)/2),y:Math.round((y1+y2)/2)};
  }
 }
 return null;
}
async function tapWhenVisible(adb,pattern,timeoutMs){
 const end=Date.now()+timeoutMs;
 while(Date.now()<end){
  const node=findNode(adb.dump(),pattern);
  if(node){adb.tap(node.x,node.y);log('tapped',JSON.stringify(node.label));return node;}
  await sleep(2000);
 }
 throw Error('UI element not found: '+pattern);
}

function makeMcp(url,token){
 let session='',id=0;
 async function post(body){
  const headers={'content-type':'application/json',accept:'application/json, text/event-stream','x-dkds-token':token,'mcp-protocol-version':'2025-06-18'};
  if(session)headers['mcp-session-id']=session;
  const response=await fetch(url,{method:'POST',headers,body:JSON.stringify(body)});
  session=response.headers.get('mcp-session-id')||session;
  const textBody=await response.text();
  if(!response.ok)throw Error('MCP HTTP '+response.status+': '+textBody.slice(0,300));
  if(!textBody.trim())return null;
  const json=/^\s*[{[]/.test(textBody)?textBody:textBody.split('\n').filter(line=>line.startsWith('data:')).map(line=>line.slice(5)).pop();
  const message=JSON.parse(json);
  if(message.error)throw Error('MCP '+(message.error.message||JSON.stringify(message.error)));
  return message.result;
 }
 const request=(method,params={})=>post({jsonrpc:'2.0',id:++id,method,params});
 return {
  async init(){
   await request('initialize',{protocolVersion:'2025-06-18',capabilities:{},clientInfo:{name:'dkts-dev-install',version:'1'}});
   await post({jsonrpc:'2.0',method:'notifications/initialized'});
  },
  async tools(){return ((await request('tools/list'))?.tools||[]).map(tool=>tool.name);},
  async call(name,args){
   const result=await request('tools/call',{name,arguments:args});
   const text=(result?.content||[]).map(row=>row.text||'').join('\n');
   if(result?.isError)throw Error(name+': '+text);
   try{return JSON.parse(text);}catch{return text;}
  }
 };
}

async function connectMcp(opts,timeoutMs=90000){
 const end=Date.now()+timeoutMs;let last;
 while(Date.now()<end){
  try{const mcp=makeMcp(opts.mcp,opts.token);await mcp.init();return mcp;}
  catch(error){last=error;await sleep(3000);}
 }
 throw Error('MCP not reachable at '+opts.mcp+': '+(last?.message||last));
}
async function activeVersion(mcp){
 const list=await mcp.call('dkds_plugin_list',{});
 const rows=Array.isArray(list)?list:list?.plugins||[];
 const row=rows.find(item=>(item.id||item.manifest?.id)===PLUGIN_ID);
 return row?.version||row?.manifest?.version||null;
}

async function main(){
 const opts=parseArgs(process.argv.slice(2));
 const adb=(opts.adb||opts.serial)?makeAdb(opts):null;
 adb?.connect();
 const manifest=JSON.parse(fs.readFileSync(path.join(ROOT,'integrations/dkds-native/plugin.json'),'utf8'));
 const file=opts.package||path.join(ROOT,'dist',`DKTS-4200A-native-v${manifest.version}.dkplugin`);
 const args={allowDowngrade:false};
 let target=null;
 if(opts.channel)args.channel=true;
 else{
  const bytes=fs.readFileSync(file);
  args.packageText=bytes.toString('utf8');
  args.sha256=crypto.createHash('sha256').update(bytes).digest('hex');
  target=JSON.parse(args.packageText).manifest.version;
  log('package',path.basename(file),'v'+target,args.sha256.slice(0,12));
 }
 let mcp=await connectMcp(opts,15000);
 const before=await activeVersion(mcp);
 log('active plugin before:',before);
 if(target&&before===target){log('already active: v'+target);return;}
 if((await mcp.tools()).includes('dkts_plugin_install')){
  // Right after app start the port scan keeps the instrument "busy"; retry briefly.
  let result;
  for(let attempt=1;;attempt++){
   try{result=await mcp.call('dkts_plugin_install',args);break;}
   catch(error){if(attempt>=6||!/测量进行中/.test(error.message))throw error;log('instrument busy, retrying in 5 s');await sleep(5000);}
  }
  log('installed:',JSON.stringify(result));
  target=target||result.installedVersion;
 }else{
  if(!opts.bootstrap||!adb)throw Error('Running plugin has no dkts_plugin_install. Re-run with --adb and --bootstrap to install the published channel build through the in-app dialog.');
  log('bootstrap: restarting app to trigger the in-app update check');
  adb.restart(opts.app);
  await tapWhenVisible(adb,/^(安装更新|Install update)$/,90000);
  await tapWhenVisible(adb,/^(确定|好|知道了|OK|关闭)$/,60000).catch(error=>log('no confirmation dialog:',error.message));
 }
 if(!opts.restart||!adb){log('restart DKTS to activate the new plugin');return;}
 log('restarting',opts.app);
 adb.restart(opts.app);
 await sleep(8000);
 mcp=await connectMcp(opts);
 const after=await activeVersion(mcp);
 log('active plugin after:',after);
 if(target&&after!==target)throw Error('Expected v'+target+' after restart, found v'+after);
 log('done');
}

if(require.main===module)main().catch(error=>{console.error('[dkts-install] FAILED',error.message||error);process.exit(1);});
module.exports={findNode,parseArgs};
