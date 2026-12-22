'use strict';
// Derive only a synthetic hosted test package. Never publish this ZIP.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),{createHash}=require('node:crypto');
const ID='com.dkts.keithley-4200',API='1.19.0',BASE='0.8.259',TARGET='0.8.260';
const digest=bytes=>createHash('sha256').update(bytes).digest('hex');
function build(core,stage,src,dst){
 assert.equal(path.basename(dst),'DKTS-4200A-native-v0.8.260.dkplugin');
 const stat=fs.lstatSync(src);
 assert.ok(stat.isFile()&&stat.size===1945114,'Expected bounded official baseline archive');
 const bytes=fs.readFileSync(src);
 const {readPinnedPluginPackage,writePluginPackage}=require(path.join(fs.realpathSync(core),'desktop','plugin-package-reader.js'));
 const dist=path.join(fs.realpathSync(stage),'dist');
 const catalog=fs.readFileSync(path.join(dist,'tauri-builtin-plugin-export.tsv'),'utf8').trimEnd().split(/\r?\n/);
 const bundled=fs.readFileSync(path.join(dist,'tauri-builtin-plugin-export.bin'));
 let offset=0,found=0;
 for(const line of catalog){
  const [id,n,hash,...tail]=line.split('\t'),size=Number(n);
  assert.ok(tail.length===0&&/^[0-9]+$/.test(n)&&size>0&&size<=10485760&&offset+size<=bundled.length);
  if(id===ID){assert.equal(hash,digest(bytes));assert.equal(bundled.subarray(offset,offset+size).compare(bytes),0,'Staged DKTS bundle is not the exact published .259');found++;}
  offset+=size;
 }
 assert.ok(offset===bundled.length&&found===1,'Staged official DKTS bundle inventory mismatch');
 function read(data,version,sha256){
  return readPinnedPluginPackage(data,{bytes:data.length,sha256,id:ID,version,apiVersion:API,packageFormat:2});
 }
 const pkg=read(bytes,BASE,'46f2cd90db930a256ad081e0df5fa6080040864cff3841592eb49f572e2c64b5');
 assert.equal(writePluginPackage(pkg).compare(bytes),0,'Official baseline did not canonically round-trip');
 const files={...pkg.files}, before=pkg.manifest;
 assert.equal(before.entry,'plugin.js');
 const needle=/^ const manifest=(\{[^\r\n]+\});$/gm;
 const rows=[...files[before.entry].matchAll(needle)];
 assert.equal(rows.length,1,'DKTS entry must declare exactly one inline manifest');
 const inline=JSON.parse(rows[0][1]);assert.deepEqual(inline,before,'Baseline inline and ZIP manifests differ');
 const manifest={...before,version:TARGET};
 files[before.entry]=files[before.entry].replace(needle,' const manifest='+JSON.stringify(manifest)+';');
 const entries=new Set(before.tasks.map(row=>row.entry));
 assert.ok(entries.size>=1&&entries.size<=8);
 for(const name of entries){
  assert.ok(Object.hasOwn(files,name)&&typeof files[name]==='string'&&name.endsWith('.js'));
  files[name]+='\n/* DKTS_HOSTED_SIGNED_WORKER_0260 */\n';
 }
 const updated={...pkg,manifest,files}, out=writePluginPackage(updated), sha=digest(out);
 assert.deepEqual(read(out,TARGET,sha),updated,'Candidate failed canonical pinned round trip');
 fs.writeFileSync(dst,out,{flag:'wx'});
 console.log('Prepared synthetic canonical SDK STORE package .260 SHA256 '+sha);
}
if(require.main===module){
 if(process.argv.length!==6)throw Error('Expected verified Core path, verified stage path, official baseline path and isolated fixture output');
 build(...process.argv.slice(2));
}
