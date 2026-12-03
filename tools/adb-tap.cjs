#!/usr/bin/env node
'use strict';
// Tap the tablet through adb and show the AI light there first.
// Usage: node tools/adb-tap.cjs <device> <x> <y> [app-id]   (screen pixels)
const {spawnSync}=require('node:child_process');
function commands(x,y,app){
 for(const value of [x,y])if(!/^\d{1,5}$/.test(String(value)))throw Error('x and y must be screen pixels');
 if(!/^[a-z][\w]*(\.[a-z][\w]*)+$/i.test(app))throw Error('Bad app id: '+app);
 return [['am','start','-n',app+'/.MainActivity','-a','android.intent.action.VIEW','-d',"'ai-light://tap?x="+x+'&y='+y+"'"],
  ['input','tap',String(x),String(y)]];
}
function main([device,x,y,app='studio.dk.test']){
 if(!device||y===undefined)throw Error('Usage: node tools/adb-tap.cjs <device> <x> <y> [app-id]');
 const [light,tap]=commands(x,y,app),adb=process.env.ADB_PATH||'adb';
 const run=args=>spawnSync(adb,['-s',device,'shell',...args],{encoding:'utf8'});
 // The light is a courtesy: without it the tap still happens.
 const shown=run(light);if(shown.status!==0||/Error/.test(shown.stdout+shown.stderr))console.warn('No AI light: '+(shown.stderr||shown.stdout).trim());
 Atomics.wait(new Int32Array(new SharedArrayBuffer(4)),0,0,650);
 const done=run(tap);if(done.status!==0)throw Error(done.stderr||'tap failed');
}
if(require.main===module){try{main(process.argv.slice(2));}catch(error){console.error(error.message);process.exitCode=1;}}
module.exports={commands};
