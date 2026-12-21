'use strict';

// The downstream profile must seal the lab plugin, not just the upstream DKDS catalog.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),{createHash}=require('node:crypto');
function check(root){
  const read=file=>fs.readFileSync(path.join(root,file));
  const proof=JSON.parse(read('DKTS_TAURI_SHADOW.json'));
  const {readPluginPackageBytes,writePluginPackage}=require(path.join(root,'desktop/plugin-package-reader'));
  const {createPluginPackageRuntime}=require(path.join(root,'desktop/main-modules/plugin-package-runtime'));
  assert.equal(proof.identity,'studio.dk.test.tauripreview');
  assert.equal(proof.plugin,'com.dkts.keithley-4200');
  const archive=read('dist/tauri-builtin-plugin-export.bin');
  let offset=0,match=null;
  for(const row of read('dist/tauri-builtin-plugin-export.tsv').toString('utf8').trimEnd().split(/\r?\n/)){
    const [id,count,seal]=row.split('\t'),end=offset+Number(count);
    assert(Number.isSafeInteger(end)&&end>offset&&end<=archive.length,'Invalid native ZIP index range');
    if(id===proof.plugin){
      assert.equal(match,null,'Duplicate lab plugin in native export index');
      match=archive.subarray(offset,end);
      assert.equal(createHash('sha256').update(match).digest('hex'),seal);
    }
    offset=end;
  }
  assert.equal(offset,archive.length);
  assert(match,'Missing lab plugin from native export index');
  const {manifest}=readPluginPackageBytes(match);
  assert.deepEqual([manifest.id,manifest.version,manifest.apiVersion],[proof.plugin,proof.pluginVersion,proof.pluginApiVersion]);
  const source=createPluginPackageRuntime({app:{getAppPath:()=>root}});
  assert(match.equals(writePluginPackage(source.readBuiltinPluginPackage(proof.plugin))),
    'Native DKTS lab plugin ZIP differs from the original desktop publisher');
}
module.exports={check};
if(require.main===module){
  check(path.resolve(process.argv[2]||'.'));
  console.log('PASS DKTS bundled lab plugin export ZIP matches the original desktop package bytes.');
}
