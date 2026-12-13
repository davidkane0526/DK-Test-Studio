#!/usr/bin/env node
'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {DATABASE,exportDatabase}=require('../integrations/dkds-native/hardware-capabilities.js');
const defaultFile=path.join(__dirname,'..','dist','DKTS-4200A-Hardware-Capability-Database-v1.json');
function verify(file=defaultFile){
 const data=JSON.parse(fs.readFileSync(file,'utf8'));
 assert.equal(data.schema,'dkts.4200a.hardware-capabilities.v1');
 assert.match(data.databaseVersion,/^\d+\.\d+\.\d+$/);
 assert.equal(data.databaseVersion,DATABASE.databaseVersion,'Capability database version differs from runtime');
 assert.ok(Object.keys(data.modules||{}).length&&Object.keys(data.safetyPolicies||{}).length&&
  Array.isArray(data.sources)&&data.sources.length,'Incomplete capability database');
 assert.deepStrictEqual(data,JSON.parse(JSON.stringify(DATABASE)),'Capability database differs from runtime');
 return data;
}
function write(file=defaultFile){
 fs.mkdirSync(path.dirname(file),{recursive:true});
 fs.writeFileSync(file,JSON.stringify(exportDatabase(),null,2)+'\n','utf8');
 return verify(file);
}
if(require.main===module){
 const checkOnly=process.argv[2]==='--verify';
 const file=path.resolve(process.argv[checkOnly?3:2]||defaultFile);
 const data=(checkOnly?verify:write)(file);
 console.log((checkOnly?'Verified ':'Exported and verified ')+data.schema+' '+data.databaseVersion+
  ' ('+Object.keys(data.modules).length+' modules): '+file);
}
module.exports={write,verify};
