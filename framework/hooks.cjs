'use strict';
// Framework code that the product carries until DKDS has it. files/ mirrors the DKDS folders and is
// copied as is; the hooks below are the only edits to existing DKDS files. See README.md.
const fs=require('node:fs'),path=require('node:path');
const FILES=path.join(__dirname,'files');
function exact(s,a,b){if(s.split(a).length!==2)throw Error("Pinned source anchor absent or repeated: "+a.slice(0,100));return s.replace(a,()=>b);}
const lf=source=>source.replace(/\r\n?/g,'\n');

function hookDesktopTcp(source){
 let s=lf(source);
 const patch=(a,b)=>{s=exact(s,a,b);};
 patch("const os=require('os');","const os=require('os');\nconst {isFramed,readFrame}=require('./tcp-frame');");
 patch("    const noReply=payload.noReply===true;","    const noReply=payload.noReply===true;\n    const framed=isFramed(payload,write,noReply);");
 patch("        chunks.push(data);total+=data.length;armIdle();","        chunks.push(data);total+=data.length;\n        if(framed)return readFrame(data,finishOk,finishError);\n        armIdle();");
 patch("      const onClose=()=>{if(total>0)finishOk();else finishError(new Error('TCP session closed before a response was received.'));};","      const onClose=()=>{if(!framed&&total>0)finishOk();else finishError(new Error('TCP session closed before a complete response was received.'));};");
 patch("          if(total>0)return finishOk();","          if(!framed&&total>0)return finishOk();");
 return s;
}
// Android keeps its frame handling inside the Kotlin template: it can only be compiled by a full build.
function hookAndroidTcp(source){
 let s=source.replace(/\r\n?/g,'\n');
 const patch=(a,b)=>{s=exact(s,a,b);};
 patch('      val noReply=p.optBoolean("noReply",false)',`      val noReply=p.optBoolean("noReply",false)
      val framed=p.optString("responseTerminator","")=="nul"
      if(framed && (noReply || bytes.isEmpty() || bytes.last()!=0.toByte() || bytes.indexOf(0.toByte())!=bytes.lastIndex))
        throw IllegalArgumentException("Framed exchange requires one NUL-terminated request and a response.")`);
 patch("      row.socket.soTimeout=readTimeout\n      while(output.size()<maxBytes){\n        try{",`      row.socket.soTimeout=readTimeout
      val deadline=System.nanoTime()+readTimeout.toLong()*1000000L
      var frameComplete=false
      while(output.size()<maxBytes){
        try{
          if(framed){
            val remaining=deadline-System.nanoTime()
            if(remaining<=0L)throw SocketTimeoutException("TCP frame deadline expired")
            row.socket.soTimeout=((remaining+999999L)/1000000L).coerceIn(1L,readTimeout.toLong()).toInt()
          }`);
 patch("          output.write(buffer,0,count)\n          row.socket.soTimeout=idleTimeout",`          output.write(buffer,0,count)
          if(framed){
            val end=(0 until count).firstOrNull{buffer[it]==0.toByte()}
            if(end!=null){
              if(end!=count-1)throw IllegalStateException("TCP received extra bytes after the response terminator.")
              frameComplete=true
              break
            }
          }else row.socket.soTimeout=idleTimeout`);
 patch('          if(output.size()==0)throw IllegalStateException("TCP read timed out before any response; session closed to prevent stale replies.",error)','          if(framed || output.size()==0)throw IllegalStateException("TCP read timed out before a complete response; session closed to prevent stale replies.",error)');
 patch('      if(output.size()>=maxBytes)throw IllegalStateException("TCP response reached the configured byte limit. Session closed.")','      if(framed && !frameComplete)throw IllegalStateException("TCP response is missing its NUL terminator.")\n      if(output.size()>=maxBytes && !frameComplete)throw IllegalStateException("TCP response reached the configured byte limit. Session closed.")');
 return s;
}

const PANEL=['interactive-tcp.js','interactive-tcp-panel.js'];
function hookTcpPanel(source){
 let s=lf(source);
 const begin="    let tcpSession='',tcpBusy=false;",end='    // ---- SMB file manager';
 const start=s.indexOf(begin),stop=s.indexOf(end,start);
 if(start<0||stop<0||s.indexOf(begin,start+begin.length)!==-1)throw Error('Pinned DKDS compatibility mismatch: interactive TCP console');
 s=s.slice(0,start)+"    const tcpPanel=ctx.modules.require('interactiveTcpPanel').attach({ctx,dom,te,tcp,tcpOverlay});\n    const {openTcp}=tcpPanel;\n\n"+s.slice(stop);
 s=exact(s,"'ui.status-bar','ui.workspace'];","'ui.status-bar','ui.workspace','events','modules'];");
 s=exact(s,'"ui.status-bar","ui.workspace"],"entry":"plugin.js"','"ui.status-bar","ui.workspace","events","modules"],"entry":"plugin.js","scripts":'+JSON.stringify([...PANEL,'plugin.js']));
 s=exact(s,'"network.interface.generic"]','"network.interface.generic","network.tcp.interactive"]');
 return exact(s,'void closeTcp();tcpOverlay.remove()','void tcpPanel.dispose().catch(()=>{});tcpOverlay.remove()');
}
function hookTcpPanelManifest(manifest){
 manifest.requiresCore.push('events','modules');
 manifest.capabilities.push('network.tcp.interactive');
 const out={};
 for(const key of Object.keys(manifest)){out[key]=manifest[key];if(key==='entry')out.scripts=[...PANEL,'plugin.js'];}
 return out;
}

function hookDesktopQuit(source){
 let s=source;
 s=exact(s,"  prepareProjectSafety=()=>{},","  prepareProjectSafety=()=>{},\n  prepareToQuit=()=>true,");
 s=exact(s,"  const requestQuit=(reason='quit')=>{","  const finishQuit=(reason='quit')=>{");
 return exact(s,"  const beforeQuit=event=>{","  const requestQuit=require('./close-guard').createQuitGate({isQuitting:()=>shutdownPromise,prepareToQuit,finishQuit,logFailure});\n\n  const beforeQuit=event=>{");
}
// olderEvents: names that plugins already installed still answer, from the product file.
function hookDesktopMain(source,olderEvents=[]){
 return exact(source,"const shutdownRuntime=createShutdownRuntime({app,",
  "const shutdownRuntime=createShutdownRuntime({app,\n"+
  "  prepareToQuit:()=>require('./main-modules/close-guard').preparePrimaryWindowClose(primaryWindow,"+JSON.stringify(['dkds:prepare-to-close',...olderEvents]).replace(/"/g,"'")+"),");
}

// Copies the framework files whose target folder exists. A file DKDS already has is never replaced.
function copyFiles(root){
 const copied=[];
 const walk=dir=>{
  for(const entry of fs.readdirSync(path.join(FILES,dir),{withFileTypes:true})){
   const relative=path.posix.join(dir,entry.name);
   if(entry.isDirectory()){walk(relative);continue;}
   const target=path.join(root,relative);
   if(!fs.existsSync(path.dirname(target)))continue;
   if(fs.existsSync(target))throw Error('DKDS now has its own '+relative+'; remove the copy here');
   fs.writeFileSync(target,lf(fs.readFileSync(path.join(FILES,relative),'utf8')),'utf8');copied.push(relative);
  }
 };
 walk('');
 return copied;
}
module.exports={...require('./page-styles.cjs'),FILES,copyFiles,hookDesktopTcp,hookAndroidTcp,hookTcpPanel,hookTcpPanelManifest,hookDesktopQuit,hookDesktopMain,
 AI_STYLES:path.join(__dirname,'ai/presence.css'),
 ...require('./ai/kernel.cjs'),...require('./ai/mobile.cjs'),...require('./mobile-plugin-override.cjs'),
 ...require('./update.cjs'),...require('./fixes.cjs'),...require('./language.cjs'),...require('./shell.cjs'),...require('./unit.cjs'),...require('./plugin-services.cjs')};
