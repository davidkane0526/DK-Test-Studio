'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {execFileSync}=require('node:child_process');
test('release capability JSON matches native runtime database exactly',()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'dkts-hardware-export-'));
 try{
  const output=path.join(dir,'capabilities.json');
  execFileSync(process.execPath,[path.resolve(__dirname,'../tools/export-hardware-capabilities.cjs'),output]);
  const exported=JSON.parse(fs.readFileSync(output,'utf8'));
  const native=require('../integrations/dkds-native/hardware-capabilities.js').exportDatabase();
  assert.deepEqual(exported,native);
 }finally{fs.rmSync(dir,{recursive:true,force:true});}
});
