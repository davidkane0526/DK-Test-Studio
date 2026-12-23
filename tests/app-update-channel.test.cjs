'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),crypto=require('node:crypto');
const {selectRelease,publish,BASE}=require('../tools/publish-app-channel.cjs');
const bytes=Buffer.from('package');
const digest='sha256:'+crypto.createHash('sha256').update(bytes).digest('hex');
function release(version,n,extra={}){
 const asset=name=>({name,size:bytes.length,digest});
 return {tag_name:`dkts-v${version}-a${n}`,draft:false,body:`Build identity: a${n}\nAndroid versionCode: ${100000+n}`,
  assets:[asset(`DKTS-Windows-V${version}-a${n}.exe`),asset(`DKTS-Android-V${version}-a${n}.apk`),asset('source.zip')],...extra};
}

test('app channel picks the newest complete release only',()=>{
 const rows=[release('0.3.9',300),release('0.3.10',20),release('0.3.10',100),
  release('0.4.0',101,{draft:true}),release('0.4.0',102,{body:''}),release('0.4.0',103,{assets:[]})];
 assert.equal(selectRelease(rows).release.tag_name,'dkts-v0.3.10-a100');
 assert.equal(selectRelease([]),null);
});

test('app channel publishes installers without source and rejects changed files',t=>{
 const out=fs.mkdtempSync(path.join(os.tmpdir(),'dkts-app-'));
 t.after(()=>fs.rmSync(out,{recursive:true,force:true}));
 const selected=selectRelease([release('0.3.64',290)]);
 const row=publish(selected,(tag,name,folder)=>fs.writeFileSync(path.join(folder,name),bytes),out);
 assert.deepEqual(JSON.parse(fs.readFileSync(path.join(out,'releases.json'),'utf8')),[row]);
 assert.equal(row.assets.length,2);
 assert.equal(row.assets[0].browser_download_url,BASE+'dkts-v0.3.64-a290/DKTS-Windows-V0.3.64-a290.exe');
 assert.throws(()=>publish(selected,(tag,name,folder)=>fs.writeFileSync(path.join(folder,name),'changed'),out),/check failed/);
});

test('app channel lists the Setup package when the release has one (R-20261207-007)',t=>{
 const out=fs.mkdtempSync(path.join(os.tmpdir(),'dkts-app-'));
 t.after(()=>fs.rmSync(out,{recursive:true,force:true}));
 const plain=release('0.3.79',350);
 const withSetup={...plain,assets:[...plain.assets,{name:'DKTS-Windows-Setup-V0.3.79-a350.exe',size:bytes.length,digest}]};
 const row=publish(selectRelease([withSetup]),(tag,name,folder)=>fs.writeFileSync(path.join(folder,name),bytes),out);
 assert.deepEqual(row.assets.map(a=>a.name),['DKTS-Windows-V0.3.79-a350.exe','DKTS-Android-V0.3.79-a350.apk','DKTS-Windows-Setup-V0.3.79-a350.exe']);
 // Older releases without Setup stay publishable.
 assert.equal(selectRelease([plain]).assets.length,2);
});

test('Pages keeps installers on every deploy and redeploys after a final build',()=>{
 const read=name=>fs.readFileSync(path.join(__dirname,'../.github/workflows',name),'utf8');
 assert.match(read('core-pages.yml'),/publish-app-channel\.cjs dist\/web-ui-demo\/app/);
 assert.match(read('core-pages.yml'),/workflow_run:\s+workflows: \['DKTS Unified Core Release \(read-only DKDS upstream\)'\]/);
 assert.match(read('dkts-framework-contract.yml'),/^name: DKTS Unified Core Release \(read-only DKDS upstream\)/);
 // R-20261211-009: a dispatched (follow-dkds) build gets no workflow_run event, so it refreshes the channel itself.
 assert.match(read('dkts-framework-contract.yml'),/Refresh the update channel after a dispatched release[\s\S]*?gh workflow run core-pages\.yml/);
});

test('README and BUILD-INFO name the current DKTS version, so follow-dkds can raise it',()=>{
 const text=file=>fs.readFileSync(path.join(__dirname,'..',file),'utf8'),{version}=JSON.parse(text('package.json'));
 for(const file of ['README.md','BUILD-INFO.md'])assert.ok(text(file).includes('V'+version),file+' must mention V'+version);
});
