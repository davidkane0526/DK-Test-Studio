'use strict';
// Product-source-owned build adapter. The plugin ZIP supplies only inert data;
// this writes fixed native sources from the verified DKTS checkout into a new stage.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {createHash}=require('node:crypto');
const {TextDecoder}=require('node:util');
const OWNER='com.dkts.keithley-4200';
const SOURCE='integrations/4200a-kult/host-resource-adapter';
const CONTRACT='src-tauri/product-resource-adapter-build.rs';
const TARGET='src-tauri/src/product_resource_adapter';
const MARKER='src-tauri/product-resource-adapter.json';
const PINS=Object.freeze({
  "mod.rs": {
    "bytes": 18756,
    "sha256": "ec07b3b3e1eb923055182be8cbe635d36c86af3091641fa351567ac187cba502"
  },
  "recipe.json": {
    "bytes": 1604,
    "sha256": "9420a3bb8701096f8cc731d9c3b96efd1c00cfcb68d11936811b69e8f7171647"
  },
  "installer.ps1": {
    "bytes": 12327,
    "sha256": "99207476a4f26d1db3f55adbd5eb59e56313b0214e5f047c61541efdd1ab73e2"
  }
});
Object.values(PINS).forEach(Object.freeze);
const digest=raw=>createHash('sha256').update(raw).digest('hex');
function regular(file){
 const stat=fs.lstatSync(file);
 assert(stat.isFile()&&!stat.isSymbolicLink()&&fs.realpathSync(file)===path.join(fs.realpathSync(path.dirname(file)),path.basename(file)),
  'Unexpected linked adapter file');
 return fs.readFileSync(file);
}
function plainDir(dir){
 const info=fs.lstatSync(dir);
 assert(info.isDirectory()&&!info.isSymbolicLink()&&fs.realpathSync(dir)===path.join(fs.realpathSync(path.dirname(dir)),path.basename(dir)),
  'Unexpected linked adapter directory');
}
function stage(target,{dktsRoot=path.resolve(__dirname,'..')}={}){
 target=fs.realpathSync(target);dktsRoot=fs.realpathSync(dktsRoot);
 assert(target!==dktsRoot&&!target.startsWith(dktsRoot+path.sep)&&!dktsRoot.startsWith(target+path.sep),'Adapter staging requires separate source and target');
 regular(path.join(target,CONTRACT));
 const pkgFile=path.join(target,'package.json'),pkg=JSON.parse(regular(pkgFile));
 assert(pkg.name==='dk-test-studio-host'&&pkg.productName==='DK Test Studio'&&pkg.sdkExportIdentity?.appName==='DK Test Studio'&&
  pkg.build?.appId==='studio.dk.test'&&!Object.hasOwn(pkg,'productResourceAdapterRequired'),'Unexpected staged native resource product');
 const manifest=JSON.parse(regular(path.join(target,'src/plugins/dkts-4200a/plugin.json')));
 assert.equal(manifest.id,OWNER,'Native resource owner is not bundled');
 const source=path.join(dktsRoot,SOURCE),out=path.join(target,TARGET),marker=path.join(target,MARKER);
 for(const dir of [source,path.dirname(out),path.dirname(marker)])plainDir(dir);
 assert(!fs.existsSync(out)&&!fs.existsSync(marker),'Native resource adapter stage is not fresh');
 assert.deepEqual(fs.readdirSync(source).sort(),Object.keys(PINS).sort(),'Unexpected adapter source inventory');
 const rows=Object.entries(PINS).map(([name,seal])=>{
  const input=regular(path.join(source,name));
  assert(input.length<=2*seal.bytes,'Oversized adapter source');
  // A Windows Git checkout may use CRLF, but the committed and embedded source bytes are LF.
  const raw=Buffer.from(new TextDecoder('utf-8',{fatal:true}).decode(input).replace(/\r\n/g,'\n'));
  assert(raw.length===seal.bytes&&digest(raw)===seal.sha256,'Owned adapter source differs from pinned source: '+name);
  return [name,raw,seal];
 });
 fs.mkdirSync(out);
 for(const [name,raw] of rows)fs.writeFileSync(path.join(out,name),raw,{flag:'wx'});
 const files=Object.fromEntries(rows.map(([name,,seal])=>[name,seal]));
 const record={schema:1,packageName:pkg.name,appName:pkg.productName,nativeIdentifier:'studio.dk.test.tauripreview',pluginId:OWNER,files};
 fs.writeFileSync(marker,JSON.stringify(record,null,2)+'\n',{flag:'wx'});
 pkg.productResourceAdapterRequired=true;
 fs.writeFileSync(pkgFile,JSON.stringify(pkg,null,2)+'\n');
 return record;
}
module.exports=Object.freeze({stage,CONTRACT});
