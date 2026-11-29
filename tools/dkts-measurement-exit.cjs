'use strict';

function replaceOnce(source,anchor,replacement){
 if(source.split(anchor).length!==2)throw Error('DKTS staged measurement exit anchor missing or ambiguous: '+anchor);
 return source.replace(anchor,replacement);
}

function patchDesktopQuit(source){
 source=replaceOnce(source,"  prepareProjectSafety=()=>{},","  prepareProjectSafety=()=>{},\n  prepareToQuit=()=>true,");
 source=replaceOnce(source,"  let shutdownPromise=null;","  let shutdownPromise=null,quitCheck=null;");
 source=replaceOnce(source,"  const requestQuit=(reason='quit')=>{","  const finishQuit=(reason='quit')=>{");
 return replaceOnce(source,"  const beforeQuit=event=>{",`  const requestQuit=(reason='quit')=>{
    if(shutdownPromise)return shutdownPromise;
    if(!quitCheck)quitCheck=Promise.resolve().then(()=>prepareToQuit(reason))
      .then(approved=>approved===true?finishQuit(reason):false)
      .catch(error=>{logFailure('measurement-close-check',error);return false;})
      .finally(()=>{quitCheck=null;});
    return quitCheck;
  };

  const beforeQuit=event=>{`);
}

function patchDesktopMain(source){
 return replaceOnce(source,"const shutdownRuntime=createShutdownRuntime({app,",
  "const shutdownRuntime=createShutdownRuntime({app,\n"+
  "  prepareToQuit:()=>require('./dkts-measurement-exit.cjs').preparePrimaryWindowClose(primaryWindow),");
}

async function preparePrimaryWindowClose(win){
 if(!win||win.isDestroyed())return true;
 const contents=win.webContents;
 if(contents.isDestroyed()||contents.isCrashed())return false;
 const url=contents.getURL();
 if(!url||url==='about:blank')return true;
 if(!url.startsWith('file:'))return false;
 return (await contents.executeJavaScript(`(async()=>{
  const checks=[];
  window.dispatchEvent(new CustomEvent('dkts:prepare-to-close',{
   detail:{waitUntil(check){checks.push(Promise.resolve(check));}}
  }));
  return (await Promise.all(checks)).every(result=>result===true);
 })()`))===true;
}

module.exports={patchDesktopQuit,patchDesktopMain,preparePrimaryWindowClose};
