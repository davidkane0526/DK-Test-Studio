'use strict';
// Never distribute this build. Run in a disposable checkout on a hosted Windows worker.
const fs=require('node:fs'),path=require('node:path'),{createHash}=require('node:crypto'),{spawnSync}=require('node:child_process');
const [relativeInput,mode,expectedRustDigest]=process.argv.slice(2);
const variants=Object.freeze({valid:"0.8.260",tamper:"0.8.260",stale:"0.8.260"});
if(process.platform!=='win32'||process.env.GITHUB_ACTIONS!=='true'||process.env.RUNNER_ENVIRONMENT!=='github-hosted'||process.argv.length!==5||!Object.hasOwn(variants,mode)||!(/^[a-f0-9]{64}$/).test(expectedRustDigest))
 throw Error('Dedicated hosted Windows proof only');
const root=fs.realpathSync(process.env.RUNNER_TEMP);
const target=fs.realpathSync(relativeInput);
if(path.dirname(target).toLowerCase()!==root.toLowerCase()||!/^dkts-official-proof-[a-f0-9]{32}$/i.test(path.basename(target)))
 throw Error('Unexpected isolated fixture location');
const official='src-tauri/src/official_dkts_plugin.rs';
if(createHash('sha256').update(fs.readFileSync(official)).digest('hex')!==expectedRustDigest)throw Error('Expected exact pinned signed updater source');
const url='https://davidkane0526.github.io/DK-Test-Studio/plugin-2/';
const clean=Object.fromEntries(Object.entries(process.env).filter(([k])=>!/^(GITHUB_TOKEN|GH_TOKEN|TAURI_SIGNING_)/i.test(k)));
const key=path.join(target,'disposable.key');
for(const file of [key,key+'.pub',path.join(target,'latest-recovery.json'),path.join(target,'latest-recovery.json.sig')])
 if(fs.existsSync(file))throw Error('Fixture is not fresh');
function cli(args,env={}){
 const argv=['--yes','--package','@tauri-apps/cli@2.12.1','tauri',...args].map(a=>/\s/.test(a)?'"'+a+'"':a);
 const r=spawnSync('npx.cmd',argv,{shell:true,cwd:target,env:{...clean,...env},encoding:'utf8',timeout:120000,windowsHide:true});
 if(r.status!==0||r.error)throw Error('Disposable signing failed');
}
const version=variants[mode];
const file='DKTS-4200A-native-v'+version+'.dkplugin',archive=path.join(target,file);
const archiveStat=fs.lstatSync(archive);
if(!archiveStat.isFile()||archiveStat.size<1||archiveStat.size>12*1024*1024)throw Error('Fixture archive is not an ordinary bounded file');
const descriptor=path.join(target,'latest-recovery.json');
const record={
 schema:'dkts-plugin-channel-v1',id:'com.dkts.keithley-4200',version,apiVersion:'1.19.0',packageFormat:2,
 bytes:archiveStat.size,sha256:createHash('sha256').update(fs.readFileSync(archive)).digest('hex'),file,url:url+file,
 commit:'0000000000000000000000000000000000000000',publishedAt:'2026-12-22T00:00:00Z',minimumCoreVersion:'3.72.87'
};
fs.writeFileSync(descriptor,JSON.stringify(record),{flag:'wx'});
try{
 cli(['signer','generate','--ci','-p','local-disposable-key','-w','disposable.key']);
 cli(['signer','sign','--app-version',version,'latest-recovery.json'],{TAURI_SIGNING_PRIVATE_KEY_PATH:key,TAURI_SIGNING_PRIVATE_KEY_PASSWORD:'local-disposable-key'});
 const source=fs.readFileSync(official,'utf8');
 const replaceOnce=(s,before,after)=>{
   if(s.split(before).length!==2)throw Error('Production fixture seam changed');
   return s.replace(before,after);
 };
 const pub=fs.readFileSync(key+'.pub','utf8').trim();
 if(!/^[A-Za-z0-9+/=]{30,2048}$/.test(pub))throw Error('Unexpected disposable public key');
 let patched=replaceOnce(source,'let key=crate::preview_update::ui_hot_key(app).ok_or("没有配置 DKTS 专用发布公钥。")?;',
   'let key='+JSON.stringify(pub)+'.to_owned(); // HOSTED FIXTURE KEY; NEVER DISTRIBUTE');
 const slot='    async fn fetch(client:&reqwest::Client,url:&str,max:usize)->Result<Vec<u8>,String>{';
 patched=replaceOnce(patched,slot,'    async fn production_fetch(client:&reqwest::Client,url:&str,max:usize)->Result<Vec<u8>,String>{');
 // Fixed inlined bytes; no server, adjustable URL, or auth changes in this build.
 let served=archive;
 if(mode==='tamper'){
   const bytes=fs.readFileSync(archive);bytes[bytes.length-1]^=1;
   served=path.join(target,'tampered.dkplugin');fs.writeFileSync(served,bytes,{flag:'wx'});
 }
 const includes=[descriptor,descriptor+'.sig',archive]
   .map(f=>'            '+JSON.stringify(url+path.basename(f))+' => include_bytes!('+JSON.stringify(f===archive?served:f)+'),').join('\n');
 const hold=mode==='stale'?`
        if url==${JSON.stringify(url+file)} {
            super::HOSTED_FIXTURE_RELOAD.store(true,std::sync::atomic::Ordering::Release);
            crate::startup_trace::mark("fixture-official-dkts-hold");
            let deadline=tokio::time::Instant::now()+Duration::from_secs(15);
            loop {
                if std::path::Path::new(${JSON.stringify(path.join(target,'release-stale'))}).is_file(){break;}
                if tokio::time::Instant::now()>=deadline {return Err("Fixture archive barrier timed out".into());}
                tokio::time::sleep(Duration::from_millis(20)).await;
            }
        }`:'';
 const fixture=slot+hold+'\n        let _ = client;\n        let bytes: &[u8] = match url {\n'+includes+
   '\n            _ => return Err("unexpected hosted fixture channel path".into()),\n        };\n        if bytes.len()>max { return Err("fixture response exceeds bound".into()); }\n        Ok(bytes.to_vec())\n    }\n';
 patched=replaceOnce(patched,'    async fn production_fetch',fixture+'    #[allow(dead_code)]\n    async fn production_fetch');
 patched+='\n#[cfg(all(windows,target_arch="x86_64",feature="preview-updater"))]\n'+
  'static HOSTED_FIXTURE_RELOAD:std::sync::atomic::AtomicBool=std::sync::atomic::AtomicBool::new(false);\n'+
  '#[cfg(all(windows,target_arch="x86_64",feature="preview-updater"))]\n'+
  'pub(crate) fn hosted_reload_is_expected()->bool{HOSTED_FIXTURE_RELOAD.swap(false,std::sync::atomic::Ordering::AcqRel)}\n';
 fs.writeFileSync(official,patched);
 console.log('Disposed official-source fixture staged; signed verification and native authorization unchanged. DO NOT DISTRIBUTE.');
} finally {
 if(fs.existsSync(key))fs.unlinkSync(key);
}
