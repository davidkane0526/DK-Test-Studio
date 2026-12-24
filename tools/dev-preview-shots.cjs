#!/usr/bin/env node
'use strict';
// Screenshot every main page of the running dev preview at desktop and tablet size.
// Usage: node tools/dev-preview-shots.cjs [label] [page-name-substring...]
// Optional: DKTS_SHOT_SCHEME=dark, DKTS_SHOT_ACTION='<async page script>'.
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {spawn}=require('node:child_process');
const ROOT=path.resolve(__dirname,'..');
const BASE=process.env.DKTS_PREVIEW_URL||'http://127.0.0.1:4173';
const DEVICES=[
 {name:'desktop',width:1440,height:900,scale:1,query:''},
 // Bench tablet: 2520x1680 at 420 dpi = 960x640 CSS px, landscape.
 {name:'tablet',width:960,height:640,scale:2.625,query:'?reactNative=1',touch:true}
];
const TESTS=['DC 测试','转移特性','输出特性','PUND','耐久性','保持特性','时间扫描','Pulse I–V','C–V 扫描'];
const CHROME=[process.env.CHROME_PATH,'C:/Program Files/Google/Chrome/Application/chrome.exe',
 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe','/usr/bin/google-chrome','/usr/bin/chromium'];
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
async function launch(){
 const executable=CHROME.find(file=>file&&fs.existsSync(file));
 if(!executable)throw Error('Chrome or Edge not found; set CHROME_PATH');
 const profile=fs.mkdtempSync(path.join(os.tmpdir(),'dkts-shots-'));
 const child=spawn(executable,['--headless=new','--remote-debugging-port=0','--user-data-dir='+profile,
  '--no-first-run','--hide-scrollbars','--lang=zh-CN','about:blank'],{stdio:'ignore'});
 const portFile=path.join(profile,'DevToolsActivePort');
 for(let i=0;i<100&&!fs.existsSync(portFile);i++)await sleep(100);
 await sleep(200);
 const [port,wsPath]=fs.readFileSync(portFile,'utf8').trim().split('\n');
 const ws=new WebSocket(`ws://127.0.0.1:${port}${wsPath}`);
 await new Promise((resolve,reject)=>{ws.onopen=resolve;ws.onerror=()=>reject(Error('Cannot reach Chrome'));});
 let id=0;const waiting=new Map();
 ws.onmessage=event=>{
  const message=JSON.parse(event.data),row=waiting.get(message.id);
  if(!row)return;
  waiting.delete(message.id);
  message.error?row.reject(Error(message.error.message)):row.resolve(message.result);
 };
 const send=(method,params={},sessionId)=>new Promise((resolve,reject)=>{
  waiting.set(++id,{resolve,reject});ws.send(JSON.stringify({id,method,params,sessionId}));
 });
 return {send,async close(){
  await send('Browser.close').catch(()=>{});
  if(child.exitCode===null)await Promise.race([new Promise(resolve=>child.once('exit',resolve)),sleep(5000)]);
  try{fs.rmSync(profile,{recursive:true,force:true,maxRetries:5,retryDelay:200});}catch{}
 }};
}
async function openPage(browser,device){
 // A new context per page gives every screenshot the same clean project.
 const {browserContextId}=await browser.send('Target.createBrowserContext');
 const {targetId}=await browser.send('Target.createTarget',{url:'about:blank',browserContextId});
 const {sessionId}=await browser.send('Target.attachToTarget',{targetId,flatten:true});
 const send=(method,params)=>browser.send(method,params,sessionId);
 await send('Emulation.setDeviceMetricsOverride',{width:device.width,height:device.height,deviceScaleFactor:device.scale,mobile:!!device.touch});
 if(device.touch)await send('Emulation.setTouchEmulationEnabled',{enabled:true});
 await send('Emulation.setEmulatedMedia',{features:[{name:'prefers-color-scheme',value:process.env.DKTS_SHOT_SCHEME||'light'},{name:'prefers-reduced-motion',value:'reduce'}]});
 await send('Page.navigate',{url:BASE+'/src/index.html'+device.query});
 const evaluate=async expression=>{
  const result=await send('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});
  if(result.exceptionDetails)throw Error(result.exceptionDetails.exception?.description||result.exceptionDetails.text);
  return result.result.value;
 };
 const until=async(expression,what)=>{
  for(let i=0;i<100;i++){
   try{if(await evaluate(expression))return;}catch{}
   await sleep(100);
  }
  throw Error('Timed out waiting for '+what);
 };
 const settle=async()=>{await evaluate('document.fonts.ready.then(()=>true)');await sleep(500);};
 await until(`!!document.querySelector('#dktsKeithley4200Page [data-dkts-nav]')?.offsetWidth&&[...document.querySelectorAll('#dktsKeithley4200Page button')].some(b=>(b.ariaLabel||b.title||'').startsWith('设置 · '))`,'the 4200A workspace');
 await settle();
 return {evaluate,until,settle,
  async shot(file){const {data}=await send('Page.captureScreenshot',{format:'png'});fs.writeFileSync(file,Buffer.from(data,'base64'));},
  close:()=>browser.send('Target.disposeBrowserContext',{browserContextId})};
}
const EDITOR=`document.querySelector('#dktsKeithley4200Page [data-dkts-editor]')`;
async function openTest(page,name){
 await page.evaluate(`(()=>{
  const root=document.querySelector('#dktsKeithley4200Page');
  const button=[...root.querySelectorAll('button')].filter(b=>b.textContent.replace(/\\u2060/g,'').trim()===${JSON.stringify(name)}&&b.offsetWidth).pop();
  if(!button)throw Error('No template button: ${name}');
  button.click();
 })()`);
 await page.settle();
 // Adding a template can leave the plot area in front: open its settings.
 if(!await page.evaluate(`!!${EDITOR}?.offsetWidth`))await page.evaluate(`(()=>{
  const rows=[...document.querySelectorAll('#dktsKeithley4200Page button')].filter(b=>(b.ariaLabel||b.title||'').startsWith('设置 · '));
  rows.at(-1).click();
 })()`);
 await page.until(`!!${EDITOR}?.offsetWidth`,name+' settings');
 await page.settle();
}
async function main(){
 const [label='latest',...filters]=process.argv.slice(2);
 if(!/^[\w.-]+$/.test(label)||/^\.+$/.test(label))throw Error('Label may use letters, digits, dot, dash and underscore');
 const out=path.join(ROOT,'dist/dev-shots',label);
 const names=['首页',...TESTS].filter(name=>!filters.length||filters.some(part=>name.includes(part)));
 if(!names.length)throw Error('No page matches: '+filters.join(', '));
 fs.mkdirSync(out,{recursive:true});
 const browser=await launch();let failed=0;
 try{
  for(const device of DEVICES)for(const name of names){
   let page;
   try{
    page=await openPage(browser,device);
    if(name!=='首页')await openTest(page,name);
    // DKTS_SHOT_ACTION: page script run before the shot (choose a type, press +), e.g. to show a second terminal.
    if(process.env.DKTS_SHOT_ACTION){const out=await page.evaluate(`(async()=>{${process.env.DKTS_SHOT_ACTION}})()`);await page.settle();if(out!==undefined)console.log(device.name,name,JSON.stringify(out));}
    const file=path.join(out,`${device.name}-${name.replace(/\s+/g,'')}.png`);
    await page.shot(file);console.log(path.relative(ROOT,file));
   }catch(error){failed++;console.error(`${device.name} ${name}: ${error.message}`);}
   finally{if(page)await page.close();}
  }
 }finally{await browser.close();}
 if(failed)process.exitCode=1;
}
if(require.main===module)main().catch(error=>{console.error(error.message);process.exitCode=1;});
