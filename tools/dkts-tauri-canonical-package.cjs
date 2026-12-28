'use strict';
// DKTS-brand build-time only: preserve published native bundle bytes without
// changing Core package registration, parsing or installed override behavior.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),{createHash}=require('node:crypto');
const id='com.dkts.keithley-4200',resource='resources/kult-v1.json';
const lockedResource='e6f0496f02083b563d78eabdf1c52d95f5ad22b8a61b42bf05bb33eecadaa0dd';
const canonicalFile='src-tauri/dkts-tauri-canonical.dkplugin';
const digest=b=>createHash('sha256').update(b).digest('hex');
const pins=Object.freeze({'0.8.259':'46f2cd90db930a256ad081e0df5fa6080040864cff3841592eb49f572e2c64b5','0.8.271':'353aa554f579005dc12af67d85f5ca989c19fb3e73c0e503eda490d5835e157c','0.8.272':'23e62ffe79ec6d5282fb6b1ee91689ca98f288565f0db92d127a7fd5a5963add','0.8.275':'d65c09fc988a935d539866c3007cee023145f8e964ab5795db44bb9463c5a301','0.8.276':'386bbc59effa6ce24df53cf53e8e19f83fd942c6c355f812a414c8aa396cb406','0.8.277':'8b91dd47a7a86ae136da39a858d6f2eb0a6f21cdae47dc6894d0cc3f073b202d','0.8.278':'761f31b734699cfd76d6bd0d70466cbf065a3a8af338ddd96a0f3f5b65c1cdba','0.8.290':'5a4566f303ab2ba649543667307b559d519fd11a382fa07f97cb928145fa8cf7','0.8.291':'ffc5a52f3dfa5851b8dc158bdf2eeb3284e62673f4e4b8e366d46bceec72fd29','0.8.292':'a3bbd881904d03b6c254198dbba58249592f111c6853cfab3171a1aae7b3ff83'});
function moduleFor(root){return require(path.join(root,'desktop/plugin-package-reader.js'));}
function verifySdk(root,bytes,version){
 const sha256=digest(bytes);
 if(pins[version])assert.equal(sha256,pins[version],'Branded bundle differs from published DKTS package bytes');
 if(version==='0.8.275')assert.equal(bytes.length,2072642,'Signed recovery 0.8.275 archive length changed');
 if(version==='0.8.276')assert.equal(bytes.length,2074804,'Signed recovery 0.8.276 archive length changed');
 if(version==='0.8.277')assert.equal(bytes.length,2075125,'Signed recovery 0.8.277 archive length changed');
 if(version==='0.8.278')assert.equal(bytes.length,2077260,'Signed recovery 0.8.278 archive length changed');
 if(version==='0.8.290')assert.equal(bytes.length,2166198,'Signed recovery 0.8.290 archive length changed');
 if(version==='0.8.291')assert.equal(bytes.length,2198713,'Signed recovery 0.8.291 archive length changed');
 if(version==='0.8.292')assert.equal(bytes.length,2208988,'Signed recovery 0.8.292 archive length changed');
 const codec=moduleFor(root);
 const pkg=codec.readPinnedPluginPackage(bytes,{id,version,apiVersion:'1.19.0',packageFormat:2,bytes:bytes.length,sha256});
 assert.ok(typeof pkg.files[resource]==='string','Sanctioned bundled KULT resource is absent');
 if(version==='0.8.259')assert.equal(digest(pkg.files[resource]),lockedResource,'Published DKTS 0.8.259 resource changed');
 assert.ok(codec.writePluginPackage(pkg).equals(bytes),'Branded bundle did not round-trip through the SDK codec');
 return pkg;
}
function stageCanonical(root,pkg){
 assert.equal(pkg?.manifest?.id,id);
 const bytes=moduleFor(root).writePluginPackage(pkg);
 assert.deepEqual(verifySdk(root,bytes,pkg.manifest.version),pkg);
 const input=path.join(root,canonicalFile);
 fs.mkdirSync(path.dirname(input),{recursive:true});
 fs.writeFileSync(input,bytes,{flag:'wx'});
 const helper=path.join(root,'scripts/dkts-tauri-canonical-package.cjs');
 fs.copyFileSync(__filename,helper,fs.constants.COPYFILE_EXCL);
 const generator=path.join(root,'scripts/prepare-tauri-desktop.cjs');
 const source=fs.readFileSync(generator,'utf8');
 const anchor='  stageBuiltinPluginExports(root,temp,dist);';
 if(source.split(anchor).length!==2)throw Error('Pinned Core bundled export seam changed');
 fs.writeFileSync(generator,source.replace(anchor,anchor+
  "\n  require('./dkts-tauri-canonical-package.cjs').replaceCanonical(root,dist);"));
}
function inventory(dist){
 const index=path.join(dist,'tauri-builtin-plugin-export.tsv'),bin=path.join(dist,'tauri-builtin-plugin-export.bin');
 const all=fs.readFileSync(bin),seen=new Set();
 let offset=0;
 const rows=fs.readFileSync(index,'utf8').trimEnd().split(/\r?\n/).map(line=>{
  const [key,n,sha,...extra]=line.split('\t'),size=Number(n);
  assert.ok(/^[a-z0-9][a-z0-9._-]*$/i.test(key)&&!seen.has(key.toLowerCase())&&extra.length===0&&
   /^[1-9][0-9]*$/.test(n)&&size<=10485760&&offset+size<=all.length,'Invalid native package inventory');
  const bytes=all.subarray(offset,offset+size);assert.equal(digest(bytes),sha);
  seen.add(key.toLowerCase());offset+=size;
  return {key,bytes};
 });
 assert.equal(offset,all.length,'Native package inventory did not consume complete blob');
 assert.equal(rows.filter(row=>row.key===id).length,1,'Expected exact single DKTS bundle');
 return {index,bin,rows};
}
function checked(root,dist){
 const shadow=JSON.parse(fs.readFileSync(path.join(root,'DKTS_TAURI_SHADOW.json'),'utf8'));
 assert.equal(shadow.identity,'studio.dk.test.tauripreview');assert.equal(shadow.plugin,id);
 const bytes=fs.readFileSync(path.join(root,canonicalFile));
 const pkg=verifySdk(root,bytes,shadow.pluginVersion);
 for(const [name,text] of Object.entries(pkg.files)){
  const asset=path.join(root,'src/plugins/dkts-4200a',name);
  const file=fs.readFileSync(asset);
  assert.ok(file.equals(Buffer.from(text)), 'Bundled source differs from publisher: '+name);
 }
 return {bytes,version:shadow.pluginVersion,...inventory(dist)};
}
function replaceCanonical(root,dist){
 const {bytes,version,index,bin,rows}=checked(root,dist);
 const row=rows.find(x=>x.key===id),prior=moduleFor(root).readPluginPackageBytes(row.bytes);
 assert.equal(prior.manifest.id,id);assert.equal(prior.manifest.version,version);
 row.bytes=bytes;
 // All other plugin byte slices stay byte-for-byte unchanged.
 fs.writeFileSync(bin,Buffer.concat(rows.map(x=>x.bytes)));
 fs.writeFileSync(index,rows.map(x=>[x.key,x.bytes.length,digest(x.bytes)].join('\t')).join('\n')+'\n');
 checkCanonical(root,dist);
}
function checkCanonical(root,dist){
 const {bytes,rows}=checked(root,dist);
 assert.ok(rows.find(x=>x.key===id).bytes.equals(bytes),'Native DKTS embedded archive differs from canonical publisher');
}
module.exports={stageCanonical,replaceCanonical,checkCanonical,verifySdk};
