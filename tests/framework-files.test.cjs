'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {FILES,copyFiles}=require('../framework/hooks.cjs');
const list=dir=>fs.readdirSync(dir,{recursive:true,withFileTypes:true}).filter(e=>e.isFile()).map(e=>path.join(e.parentPath,e.name));
const read=file=>fs.readFileSync(file,'utf8').replace(/\r\n/g,'\n');

test('framework files are copied as they are and never replace a file of the host',()=>{
 const host=fs.mkdtempSync(path.join(os.tmpdir(),'dkts-framework-'));
 try{
  const files=list(FILES).map(file=>path.relative(FILES,file));
  assert.ok(files.length>=4);
  for(const file of files)fs.mkdirSync(path.dirname(path.join(host,file)),{recursive:true});
  copyFiles(host);
  for(const file of files)assert.equal(read(path.join(host,file)),read(path.join(FILES,file)));
  assert.throws(()=>copyFiles(host),/DKDS now has its own/);
 }finally{fs.rmSync(host,{recursive:true,force:true});}
});

test('framework files hold no 4200A measurement code',()=>{
 for(const file of list(FILES))assert.doesNotMatch(read(file),/4200|dkts-keithley|measurementRuntime/i,file);
});
