'use strict';
const {createHash}=require('node:crypto');
const {readSource}=require('../tools/native-plugin-source.cjs');
const {file}=require('../tools/dkds-source.cjs');
const {writePackage}=require(file('tools/sdk/plugin-package-codec.js'));
const digest=bytes=>createHash('sha256').update(bytes).digest('hex');

function nativeZip(){
 const source=readSource(),{id,version,apiVersion}=source.manifest;
 const bytes=writePackage(source);
 const info={schema:'dkts-plugin-channel-v1',id,version,apiVersion,packageFormat:2,
  file:'DKTS-4200A-native-v'+version+'.dkplugin',bytes:bytes.length,sha256:digest(bytes)};
 const args={packageBase64:bytes.toString('base64'),version,apiVersion,sha256:info.sha256};
 return {source,bytes,info,args};
}
module.exports={nativeZip,digest};
