#!/usr/bin/env node
'use strict';
// After generate-plugin-index: every retained plugin must have an installable
// ZIP. Compare the 4200A host projection with the independent channel build.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const host=path.resolve(process.argv[2]),dir=path.join(host,'src/generated/plugins');
const profile=require(path.join(host,'DKTS_FRAMEWORK_STAGING.json'));
const {readPluginPackageFile,writePluginPackage}=require(path.join(host,'desktop/plugin-package-reader.js'));
const {normalizePluginPackage}=require(path.join(host,'desktop/plugin-package.js'));
const source=require('../tools/native-plugin-source.cjs').readSource();
const ids=[...profile.included.map(row=>row.id),source.manifest.id].sort();
assert.deepEqual(fs.readdirSync(dir).sort(),ids.map(id=>id+'.dkplugin').sort());
for(const id of ids){
 const file=path.join(dir,id+'.dkplugin'),bytes=fs.readFileSync(file);
 assert.equal(bytes.readUInt32LE(),0x04034b50,id);
 const pkg=readPluginPackageFile(file);
 assert.equal(pkg.manifest.id,id);
 assert.ok(bytes.equals(writePluginPackage(pkg)),'Non-deterministic ZIP: '+id);
 if(id===source.manifest.id){
  assert.deepEqual(pkg.files,source.files);
  // The native host supplies the empty window script list when not declared.
  assert.deepEqual(normalizePluginPackage(pkg).manifest,normalizePluginPackage(source).manifest);
 }
}
console.log('DKTS generated ZIPs verified:',ids.length,'including',source.manifest.id,source.manifest.version);
