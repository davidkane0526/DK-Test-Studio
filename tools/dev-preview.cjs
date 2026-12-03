#!/usr/bin/env node
'use strict';
// Local same-source preview that refreshes itself while UI source is edited.
// Uses the read-only pinned DKDS cache. Offline only: no instrument connection.
const fs=require('node:fs'),path=require('node:path'),http=require('node:http');
const {spawn,spawnSync}=require('node:child_process');
const {createServer}=require('./preview-server.cjs');
const ROOT=path.resolve(__dirname,'..');
const PIN='20f056851a61d2144e9524c3ed568628d4b8557c';
const UPSTREAM_URL='https://github.com/davidkane0526/DK-Data-Studio.git';
const PLUGIN=path.join(ROOT,'integrations/dkds-native');
const THEME=path.join(ROOT,'framework/unit/buttons.css');
// Two previews (two AI chats) must not share an output folder.
const PORT=Number(process.env.PORT||process.argv[2]||4173)||4173;
const OUT=path.join(ROOT,'dist','dev-preview'+(PORT===4173?'':'-'+PORT)),HOST=path.join(OUT,'host');
const APPEARANCE='src/styles/theme/component-appearance.css';
const CLIENT=`(()=>{
 const layoutStyle=css=>[...document.querySelectorAll('style')].find(n=>n.textContent.includes(css));
 let css=null;
 const load=()=>fetch('/__dev/ui-shell.css',{cache:'no-store'}).then(r=>r.text());
 load().then(v=>{css=v});
 const events=new EventSource('/__dev/events');
 events.addEventListener('css',async()=>{
  const next=await load(),node=css&&layoutStyle(css);
  if(!node){location.reload();return;}
  node.textContent=node.textContent.replace(css,()=>next);css=next;
 });
 events.addEventListener('reload',()=>location.reload());
 events.addEventListener('failed',e=>console.error('[dev-preview]',JSON.parse(e.data)));
})();
`;
function git(args,cwd){
 const result=spawnSync('git',args,{cwd,encoding:'utf8'});
 if(result.error)throw result.error;
 if(result.status!==0)throw Error('git '+args.join(' ')+' failed: '+result.stderr);
 return result.stdout.trim();
}
function ensureSource(){
 const override=String(process.env.DKTS_DKDS_SOURCE||'').trim();
 const source=override?path.resolve(override):path.join(ROOT,'.dkts-cache/dkds-pinned',PIN);
 if(!override&&!fs.existsSync(path.join(source,'.git'))){
  fs.mkdirSync(source,{recursive:true});
  git(['init'],source);git(['config','core.autocrlf','false'],source);
  git(['fetch','--depth=1',UPSTREAM_URL,PIN],source);git(['checkout','--detach','FETCH_HEAD'],source);
 }
 const head=git(['rev-parse','HEAD'],source);
 if(head!==PIN)throw Error('DKDS source must be pinned at '+PIN+', received '+head);
 return source;
}
// Same refresh class for every edited file: 'css' swaps in place, 'reload' reloads.
function classify(files){
 return files.length&&files.every(file=>file==='ui-shell.css')?'css':'reload';
}
function syncPlugin(files){
 for(const name of files){
  const from=path.join(PLUGIN,name),to=path.join(HOST,'src/plugins/dkts-4200a',name);
  if(fs.existsSync(from)&&fs.statSync(from).isFile())fs.copyFileSync(from,to);
  else fs.rmSync(to,{force:true,recursive:true});
 }
 const result=spawnSync(process.execPath,['scripts/generate-plugin-index.js'],{cwd:HOST,encoding:'utf8'});
 if(result.status!==0)throw Error(result.stderr||result.stdout);
}
function injectClient(html){
 if(!html.includes('</body>'))throw Error('Preview page has no body end');
 return html.replace('</body>',' <script src="/__dev/client.js"></script>\n <script src="/__dev/demo-data.js"></script>\n</body>');
}
function createDevServer(hostRoot,{baseAppearance,pluginDir=PLUGIN,themeFile=THEME}){
 const inner=createServer(hostRoot,{}),clients=new Set();
 const send=(res,type,body)=>{res.writeHead(200,{'Content-Type':type+'; charset=utf-8','Cache-Control':'no-store'});res.end(body);};
 const server=http.createServer((req,res)=>{
  const pathname=new URL(req.url||'/','http://127.0.0.1').pathname;
  if(req.method!=='GET')return inner.emit('request',req,res);
  if(pathname==='/__dev/events'){
   res.writeHead(200,{'Content-Type':'text/event-stream','Cache-Control':'no-store'});res.write(': ok\n\n');
   clients.add(res);req.on('close',()=>clients.delete(res));return;
  }
  if(pathname==='/__dev/demo-data.js')return send(res,'text/javascript',fs.readFileSync(path.join(__dirname,'dev-preview-demo.js'),'utf8'));
  if(pathname==='/__dev/client.js')return send(res,'text/javascript',CLIENT);
  if(pathname==='/__dev/ui-shell.css')return send(res,'text/css',require('../framework/files/src/core/ui/look.js').expand(fs.readFileSync(path.join(pluginDir,'ui-shell.css'),'utf8')));
  if(pathname==='/src/index.html')return send(res,'text/html',injectClient(fs.readFileSync(path.join(hostRoot,'src/index.html'),'utf8')));
  if(pathname==='/'+APPEARANCE)return send(res,'text/css',baseAppearance+'\n'+fs.readFileSync(themeFile,'utf8'));
  inner.emit('request',req,res);
 });
 const broadcast=(event,data='')=>{for(const c of clients)c.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);};
 return {server,broadcast,close(){for(const c of clients)c.end();clients.clear();server.close();}};
}
function watch(onFiles){
 const pending=new Set();let timer;
 const queue=name=>{pending.add(name);clearTimeout(timer);timer=setTimeout(()=>{const files=[...pending];pending.clear();onFiles(files);},120);};
 fs.watch(PLUGIN,(_,name)=>{if(name&&/\.(?:js|css|json)$/i.test(name))queue(name);});
 // Watch the folder: editors that replace a file would detach a file watch.
 fs.watch(path.dirname(THEME),(_,name)=>{if(name===path.basename(THEME))queue('@theme');});
}
async function main(){
 const port=PORT;
 const source=ensureSource();
 console.log('Building the same-source preview…');
 const built=await new Promise((resolve,reject)=>{
  const child=spawn(process.execPath,[path.join(__dirname,'build-same-source-preview.cjs'),source,OUT],{stdio:['ignore','ignore','inherit']});
  child.on('error',reject);child.on('exit',resolve);
 });
 if(built!==0)throw Error('Same-source preview build failed');
 const appearance=fs.readFileSync(path.join(source,APPEARANCE),'utf8');
 const dev=createDevServer(HOST,{baseAppearance:appearance});
 dev.server.on('error',error=>{console.error('Preview server error:',error.message);process.exit(1);});
 dev.server.listen(port,'127.0.0.1',()=>{
  console.log(`Desktop: http://127.0.0.1:${port}/src/index.html`);
  console.log(`Tablet:  http://127.0.0.1:${port}/src/index.html?reactNative=1`);
  console.log('Demo data: shown by default; add ?demo=0 to hide it. Local preview only.');
  console.log('Instrument output: disabled.');
 });
 watch(files=>{
  const started=Date.now();
  try{
   const plugin=files.filter(name=>name!=='@theme');
   if(plugin.length)syncPlugin(plugin);
   dev.broadcast(classify(files));
   console.log(`Updated ${files.join(', ')} (${Date.now()-started} ms)`);
  }catch(error){console.error('Update failed:',error.message);dev.broadcast('failed',error.message);}
 });
}
if(require.main===module)main().catch(error=>{console.error(error.message);process.exitCode=1;});
module.exports={classify,injectClient,createDevServer};
