#!/usr/bin/env node
'use strict';
// plugin.json is authoritative. Use --sync-manifest after changing its metadata.
const fs=require('node:fs'),path=require('node:path');
const {readSource}=require('./native-plugin-source.cjs');
const root=path.resolve(__dirname,'..');
function build(rootDir=root){
 const pkg=readSource(rootDir),{manifest}=pkg;
 const dist=path.join(rootDir,'dist');fs.mkdirSync(dist,{recursive:true});
 const artifact=path.join(dist,'DKTS-4200A-native-v'+manifest.version+'.dkplugin');
 const {writePackage}=require(require('./dkds-source.cjs').file('tools/sdk/plugin-package-codec.js'));
 fs.writeFileSync(artifact,writePackage(pkg));
 return {artifact,manifest};
}
if(require.main===module){
 if(process.argv[2]==='--sync-manifest'){
  const {manifest}=readSource(root,{sync:true});
  console.log('Synchronized native manifest '+manifest.version+'; no package built');
 }else{
  const {manifest,artifact}=build();
  console.log('DKTS-generated DKDS Plugin API '+manifest.apiVersion+' ZIP package: '+artifact);
 }
}
module.exports={build};
