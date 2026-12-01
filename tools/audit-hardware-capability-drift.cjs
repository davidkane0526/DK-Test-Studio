#!/usr/bin/env node
'use strict';
// Read-only audit. Never synchronize legacy execution permissions implicitly.
const path=require('node:path');
const root=path.resolve(__dirname,'..');
function diff(a,b,p='',out=[]){
 if(Object.is(a,b))return out;
 if(a&&b&&typeof a==='object'&&typeof b==='object'&&Array.isArray(a)===Array.isArray(b)){
  for(const k of [...new Set([...Object.keys(a),...Object.keys(b)])].sort())diff(a[k],b[k],p?`${p}.${k}`:k,out);
 }else out.push({path:p,shared:a??null,native:b??null});
 return out;
}
function audit(shared,native){const changes=diff(shared,native);return {schema:'dkts.hardware-drift-audit.v1',sharedVersion:shared.databaseVersion,nativeVersion:native.databaseVersion,changes,policyDifferences:changes.filter(x=>x.path.startsWith('safetyPolicies.')).length};}
if(require.main===module){const shared=require(path.join(root,'src/shared/hardware-capabilities.js')).exportDatabase(),native=require(path.join(root,'integrations/dkds-native/hardware-capabilities.js')).exportDatabase();process.stdout.write(JSON.stringify(audit(shared,native),null,2)+'\n');}
module.exports={audit};
