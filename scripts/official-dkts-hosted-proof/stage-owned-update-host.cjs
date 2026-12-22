'use strict';
const fs=require('node:fs'),path=require('node:path');
const {witness,input,one}=require('./adapt-native-witness.cjs');
const app='studio.dk.test.tauripreview';
function write(f,contents){fs.writeFileSync(f,contents,{flag:'wx'});}
function replaceFactory(runtime,id,start,replace){
 const lines=runtime.split('\n'),head='    '+JSON.stringify(id)+':function(module,exports,require){';
 const matches=lines.flatMap((line,i)=>line===head?[i]:[]);
 if(matches.length!==1)throw Error('Generated owner factory changed');
 const first=matches[0]+1,end=lines.findIndex((line,i)=>i>=first&&/^    \},?$/.test(line));
 if(end<first||lines.slice(first,end).some(line=>!line.startsWith('      ')))throw Error('Untrusted generated factory framing');
 const src=lines.slice(first,end).map(line=>line.slice(6));
 const index=src.flatMap((line,i)=>line===start?[i]:[]);
 if(index.length!==1)throw Error('Dedicated opener seam changed');
 src.splice(index[0],1,...replace.split('\n'));
 lines.splice(first,end-first,...src.map(line=>'      '+line));
 return lines.join('\n');
}
function nativeStartupTrace(source){
 const within=(start,end,steps)=>{
  const a=source.indexOf(start),b=source.indexOf(end,a+start.length);
  if(a<0||b<a||source.indexOf(start,a+1)!==-1)throw Error('Native startup trace seam changed');
  let body=source.slice(a,b);
  for(const [before,after] of steps)body=one(body,before,after);
  source=source.slice(0,a)+body+source.slice(b);
 };
 const mark=id=>'crate::startup_trace::mark("fixture-official-'+id+'");';
 within('    fn verified_session(','    fn route<',[
  ['        let mut s=state.session.lock()', '        '+mark('list-enter')+'\n        let mut s=state.session.lock()'],
  ['let record=read(base)?;', 'let record=read(base).inspect_err(|_|{'+mark('list-read-failed')+'})?;'+mark('list-read-ok')],
  ['if let Some(current)=record.selected {','if let Some(current)=record.selected { '+mark('list-selected')],
  ['current.verify(key,floor).and_then(|(row,zip)|{check_top(&zip)?;Ok((row,zip))})','current.verify(key,floor).inspect(|_|{'+mark('list-verify-ok')+'}).inspect_err(|_|{'+mark('list-verify-failed')+'}).and_then(|(row,zip)|{check_top(&zip).inspect_err(|_|{'+mark('list-top-failed')+'})?;'+mark('list-top-ok')+'Ok((row,zip))})'],
  ['Ok((row,zip))=>s.loaded=Some(build_loaded(row,zip,record.trial)?),','Ok((row,zip))=>{s.loaded=Some(build_loaded(row,zip,record.trial).inspect_err(|_|{'+mark('list-build-failed')+'})?);crate::startup_trace::mark(if record.trial{"fixture-official-list-loaded-trial"}else{"fixture-official-list-loaded-kept"});},'],
  ['s.loaded=Some(build_loaded(row,zip,false)?);','s.loaded=Some(build_loaded(row,zip,false).inspect_err(|_|{'+mark('list-build-failed')+'})?);'+mark('list-fallback-loaded')],
  ['                }\n                Ok(())','                }else{'+mark('list-none')+'}\n                Ok(())'],
  ['            s.checked=true;','            if s.fallback.is_some(){'+mark('list-fallback')+'}\n            s.checked=true;']
 ]);
 within('    fn settle(','    #[cfg(test)]\n    mod tests',[
  ['        let folder=initialise_dir(base)?;','        crate::startup_trace::mark(if keep{"fixture-official-settle-keep-enter"}else{"fixture-official-settle-restore-enter"});\n        let folder=initialise_dir(base)?;'],
  ['else{return Ok(json!({"ok":false}));};','else{'+mark('settle-refused')+'return Ok(json!({"ok":false}));};'],
  ['if !matches||!selected.trial{return Ok(json!({"ok":false}));}','if !matches||!selected.trial{'+mark('settle-refused')+'return Ok(json!({"ok":false}));}'],
  ['            selected.trial=false;save_locked(&folder,&selected)?;','            selected.trial=false;save_locked(&folder,&selected)?;'+mark('settle-keep-saved')],
  ['        live.loaded=loaded;live.checked=true;','        '+mark('settle-restore-saved')+'\n        live.loaded=loaded;live.checked=true;']
 ]);
 return source;
}
function rendererStartupTrace(runtime){
 const id='kernel/override-startup';
 const add=(before,after)=>{runtime=replaceFactory(runtime,id,before,after);};
 add('function create({loadOverridePackage,loadBundledRow}) {',`function create({loadOverridePackage,loadBundledRow}) {
  // Disposable fixture only. Keep one bounded ordered set of constant labels.
  function trace(mark){
    if(window!==window.top||location.href!=='http://tauri.localhost/src/index.html?dkdsNativeOwner=1')return;
    const d=document.documentElement.dataset,old=(d.dktsHostedStartupTrace||'').split(',').filter(Boolean);
    if(old.length<24&&!old.includes(mark))d.dktsHostedStartupTrace=old.concat(mark).join(',');
  }
  const target=id=>id==='com.dkts.keithley-4200';`);
 add('  async function scan(){','  async function scan(){\n    trace("scan-enter");');
 add('    if(!native&&(!host?.pluginOverrideList||host.isWebClient))return;','    if(!native)trace("scan-native-missing");else trace("scan-native-enter");\n    if(!native&&(!host?.pluginOverrideList||host.isWebClient))return;');
 add('      if(result?.fallback)overrideLoadErrors.push({file:\'<official DKTS update>\',error:result.fallback});','      if(native){trace((result?.packages||[]).some(pkg=>target(pkg?.manifest?.id))?"scan-native-selected":"scan-native-empty");if(result?.fallback)trace("scan-native-fallback");}\n      if(result?.fallback)overrideLoadErrors.push({file:\'<official DKTS update>\',error:result.fallback});');
 add('    }catch(err){overrideLoadErrors.push({file:\'<override directory>\',error:err.message});}','    }catch(err){if(native)trace("scan-native-error");overrideLoadErrors.push({file:\'<override directory>\',error:err.message});}');
 add('  async function restore(id,error){','  async function restore(id,error){\n    if(target(id))trace("restore-enter");');
 add('      return {definition,version,error};','      if(target(id))trace("restore-ok");\n      return {definition,version,error};');
 add('      const message=`更新 v${version} 启动失败：${error}；自动恢复未完成：${err.message}`;','      if(target(id))trace("restore-failed");\n      const message=`更新 v${version} 启动失败：${error}；自动恢复未完成：${err.message}`;');
 add('    try{await loadOverridePackage(pkg);}','    if(target(id))trace("load-enter");\n    try{await loadOverridePackage(pkg);if(target(id))trace("load-ok");}');
 add('      if(!trials.has(id)){','      if(target(id))trace("load-failed");\n      if(!trials.has(id)){');
 add('    try{result=await activateDefinition(definition,options);}','    if(target(id))trace("activate-enter");\n    try{result=await activateDefinition(definition,options);}');
 add('    if(active.has(id)){','    if(active.has(id)){\n      if(target(id))trace("activate-active");');
 add("        if(!((await settleTrial(id,'keep',definition.manifest.version))?.ok))throw Error('安装记录已改变。');","        if(target(id))trace('keep-enter');\n        if(!((await settleTrial(id,'keep',definition.manifest.version))?.ok))throw Error('安装记录已改变。');\n        if(target(id))trace('keep-ok');");
 add(`      }catch(err){overrideLoadErrors.push({file:id,error:\`无法确认新的本地更新记录：\${err.message}\`});}`,`      }catch(err){if(target(id))trace("keep-failed");overrideLoadErrors.push({file:id,error:\`无法确认新的本地更新记录：\${err.message}\`});}`);
 add("      recoveries.set(id,await restore(id,error||disabled.get(id)||'插件未能启用。'));","      if(target(id))trace('activate-failed');\n      recoveries.set(id,await restore(id,error||disabled.get(id)||'插件未能启用。'));");
 return runtime;
}

function main(){
 if(process.platform!=='win32'||process.env.GITHUB_ACTIONS!=='true'||process.env.RUNNER_ENVIRONMENT!=='github-hosted'||process.argv.length!==3)
  throw Error('Only disposable Windows host may stage this proof');
 const dir=fs.realpathSync(process.argv[2]),temp=fs.realpathSync(process.env.RUNNER_TEMP);
 if(path.dirname(dir).toLowerCase()!==temp.toLowerCase()||!/^dkts-official-proof-[a-f0-9]{32}$/i.test(path.basename(dir)))throw Error('Invalid hosted fixture');
 const read=f=>fs.readFileSync(f,'utf8').replaceAll('\r\n','\n');
 const cfg=JSON.parse(read('src-tauri/tauri.conf.json'));
 const root=cfg.app.windows.find(row=>row.label==='main');
 if(!root||root.url!=='src/index.html')throw Error('Main window configuration changed');
 write(path.join(dir,'owned-overlay.json'),JSON.stringify({identifier:app,app:{appDirectoriesOverride:path.join(dir,'local',app),windows:cfg.app.windows.map(w=>w!==root?w:{...root,title:'DKTS Disposable Signed Plugin Witness'})}}));
 const owner='src-tauri/src/main.rs', official='src-tauri/src/official_dkts_plugin.rs';
 let mod=witness(read('scripts/tauri-project-follower-native-witness.rs'));
 const start='    let root = fs::canonicalize(get("RUNNER_TEMP")?)?;';
 mod=one(mod,start,start+`
    let expected_local = within(&get("LOCALAPPDATA")?, &root, "local")?;
    let application_root = app.path().app_local_data_dir()?;
    if application_root.file_name().and_then(|name| name.to_str()) != Some(FIXTURE) || fs::canonicalize(application_root.parent().ok_or("missing profile")?)? != expected_local {
        return Err("actual native application storage outside fixture profile".into());
    }`);
 mod=one(mod,'    let mut pinned_document = None;','    crate::startup_trace::mark("fixture-official-mailbox-ready");\n    let mut pinned_document = None;');
 const source=one(one(read(owner),'mod preview_update;','mod preview_update;\n#[cfg(all(windows, feature = "preview-updater"))]\nmod official_dkts_hosted_witness;'),'let builder = builder.setup(|app| {',
  'let builder = builder.setup(|app| {\n        #[cfg(all(windows, feature = "preview-updater"))]\n        official_dkts_hosted_witness::start(app.handle()).inspect_err(|_|crate::startup_trace::mark("fixture-official-witness-start-failed"))?;');
 let updater=read(official);
 if(!updater.includes('HOSTED FIXTURE KEY; NEVER DISTRIBUTE'))throw Error('Refusals must only apply to fixture source');
 updater=one(updater,'compatible_top(&host,&verify_zip(&row,&bytes)?)?;',
  'compatible_top(&host,&verify_zip(&row,&bytes).inspect_err(|_|crate::startup_trace::mark("fixture-official-dkts-archive-rejected"))?)?;');
 updater=one(updater,'let bytes=fetch(&http,&row.url,row.bytes).await?;\n                native_document(&app,&window,generation)?;',
  'let bytes=fetch(&http,&row.url,row.bytes).await?;\n                native_document(&app,&window,generation).inspect_err(|_|crate::startup_trace::mark("fixture-official-dkts-stale-rejected"))?;');
 updater=one(updater,'return Ok(json!({"cancelled":true}));','crate::startup_trace::mark("fixture-official-dkts-cancelled");\n                    return Ok(json!({"cancelled":true}));');
 updater=one(updater,'install(&base,&key,&floor,&row,record,||native_document(&host,&window,generation))',
  'install(&base,&key,&floor,&row,record,||native_document(&host,&window,generation)).inspect(|_|crate::startup_trace::mark("fixture-official-dkts-persisted"))');
 // A disposable fixture observes only fixed stage labels. The signed input,
 // network validator, generation checks and user consent are unmodified.
 const phase=(needle,marker)=>{updater=one(updater,needle,'crate::startup_trace::mark('+JSON.stringify(marker)+');\n'+needle);};
 phase('let generation=crate::preview_update::host_document_generation(&app).ok_or("没有可用的 DKTS 主窗口。")?;','fixture-official-dispatch');
 updater=one(updater,'let generation=crate::preview_update::host_document_generation(&app).ok_or("没有可用的 DKTS 主窗口。")?;',
  'let generation=crate::preview_update::host_document_generation(&app).ok_or_else(||{crate::startup_trace::mark("fixture-official-generation-not-ready");"没有可用的 DKTS 主窗口。"})?;');
 updater=one(updater,'native_document(&app,&window,generation)?;\n        let setup=app.clone();',
  'native_document(&app,&window,generation).inspect_err(|_|crate::startup_trace::mark("fixture-official-document-rejected"))?;\n        let setup=app.clone();');
 phase('let setup=app.clone();','fixture-official-document-ok');
 updater=one(updater,'native_document(&app,&window,generation)?;\n        match request {',
  'native_document(&app,&window,generation)?;\n        crate::startup_trace::mark("fixture-official-configured");\n        match request {');
 updater=one(updater,'configured(&setup)','configured(&setup).inspect_err(|_|crate::startup_trace::mark("fixture-official-configured-failed"))');
 phase('let (_,_,row)=latest(&client()?,&key).await?;','fixture-official-check-enter');
 updater=one(updater,'let (_,_,row)=latest(&client()?,&key).await?;',
  'let (_,_,row)=latest(&client()?,&key).await.inspect_err(|_|crate::startup_trace::mark("fixture-official-check-catalog-failed"))?;crate::startup_trace::mark("fixture-official-check-catalog-ok");');
 phase('let pending=tauri::async_runtime::spawn_blocking(move || {','fixture-official-check-core-ok');
 phase('if version(&expected_version).is_none()||!hex(&sha256,64){','fixture-official-install-enter');
 updater=one(updater,'let (index,signature,row)=latest(&http,&key).await?;',
  'let (index,signature,row)=latest(&http,&key).await.inspect_err(|_|crate::startup_trace::mark("fixture-official-install-catalog-failed"))?;crate::startup_trace::mark("fixture-official-install-catalog-ok");');
 phase('let bytes=fetch(&http,&row.url,row.bytes).await?;','fixture-official-archive-enter');
 phase('let review=format!("已验证 DKTS 官方发布的插件 v{}。重启后生效，当前测量和工程不会改变。",row.version);','fixture-official-consent-enter');
 updater=nativeStartupTrace(updater);
 const kernel='dist/tauri-web/src/generated/runtime/plugin-kernel.js';
 const tracedKernel=rendererStartupTrace(read(kernel));
 const runtime='dist/tauri-web/src/generated/runtime/app.js';
 const appRuntime=replaceFactory(read(runtime),'app/dedicated-plugin-windows','function configure(next){deps=next;return module.exports;}',
 `function configure(next){deps=next;
  if(window===window.top&&location.href==='http://tauri.localhost/src/index.html?dkdsNativeOwner=1'&&!document.getElementById('dktsHostedTopProof')){
   const button=document.createElement('button');button.id='dktsHostedTopProof';button.textContent='Hosted TOP proof';
   Object.assign(button.style,{position:'fixed',top:'72px',right:'42px',zIndex:'999999'});
   button.addEventListener('click',event=>{if(!event.isTrusted)return;const trace=mark=>{const d=document.documentElement.dataset,old=(d.dktsHostedStartupTrace||'').split(',').filter(Boolean);if(old.length<24&&!old.includes(mark))d.dktsHostedStartupTrace=old.concat(mark).join(',');};trace('top-click');trace(window.DKDSTauriActivityHost?.experimentalEnabled?'top-route-native':'top-route-embedded');void openPluginActivityWindow('dkts-keithley-4200').then(result=>trace(typeof result?.label==='string'?'top-resolved-native':'top-resolved-other'),()=>trace('top-rejected'));});
   document.body.appendChild(button);
   document.addEventListener('click',event=>{
    if(event.isTrusted&&event.target?.closest?.(".plugin-manager-card[data-plugin-id='com.dkts.keithley-4200'] button[data-plugin-action$='check-update']"))
     document.documentElement.dataset.dktsHostedUpdateClick='yes';
   },true);
  }
  return module.exports;}`);
 const activities='src-tauri/src/activity_windows.rs';
 const top=one(read(activities),'    if !session.start_result(true) {',
 `    let fixture_top = session.bootstrap().ok().is_some_and(|data|{
        let spec=&data["pluginWindow"];
        let manifest=&spec["packageManifest"];
        spec["pluginId"]=="com.dkts.keithley-4200" && spec["source"]=="override"
          && spec["revision"]=="0.8.260" && manifest["version"]=="0.8.260"
          && manifest["tasks"].as_array().is_some_and(|rows| !rows.is_empty() && rows.iter().all(|task|{
              task["entry"].as_str().and_then(|entry|spec["packageFiles"][entry].as_str())
                 .is_some_and(|src|src.contains("DKTS_HOSTED_SIGNED_WORKER_0260"))
          }))
    });
    if !session.start_result(true) {`);
 let witnessedTop=one(top,'    Ok(session.observation_identity().is_some())',
 '    if fixture_top { crate::startup_trace::mark("fixture-official-dkts-top-verified"); }\n    Ok(session.observation_identity().is_some())');
 witnessedTop=one(witnessedTop,"    local_main(&window)?;\n    if !cfg!(feature = \"experimental-top\") {","    crate::startup_trace::mark(\"fixture-top-enter\");\n    local_main(&window)?;\n    if !cfg!(feature = \"experimental-top\") {");
 witnessedTop=one(witnessedTop,"let official=if builtin[\"pluginId\"]==\"com.dkts.keithley-4200\"{","let official=if builtin[\"pluginId\"]==\"com.dkts.keithley-4200\"{crate::startup_trace::mark(\"fixture-top-catalog-builtin\");");
 witnessedTop=one(witnessedTop,"crate::official_dkts_plugin::activity(&app,builtin,grant)?","crate::official_dkts_plugin::activity(&app,builtin,grant).inspect_err(|_|crate::startup_trace::mark(\"fixture-top-signed-refused\"))?");
 witnessedTop=one(witnessedTop,"if let Some(official)=official{(official.spec.clone(),Some(official))}","if let Some(official)=official{crate::startup_trace::mark(\"fixture-top-signed-grant\");(official.spec.clone(),Some(official))}");
 witnessedTop=one(witnessedTop,"let mut session=Session::new(label.clone(),request,spec.clone())?;","crate::startup_trace::mark(\"fixture-top-spec-ok\");let mut session=Session::new(label.clone(),request,spec.clone()).inspect_err(|_|crate::startup_trace::mark(\"fixture-top-session-refused\"))?;");
 witnessedTop=one(witnessedTop,"Ok(child) => crate::appearance_ipc::reconcile_child(&child,theme_revision),","Ok(child) => {crate::startup_trace::mark(\"fixture-top-child-built\");crate::appearance_ipc::reconcile_child(&child,theme_revision)},");
 witnessedTop=one(witnessedTop,"windows.forget(&label);\n            return Err(error.to_string());","crate::startup_trace::mark(\"fixture-top-child-build-failed\");windows.forget(&label);\n            return Err(error.to_string());");
 witnessedTop=one(witnessedTop,"child_session(window.label(), &mut slot)?.bootstrap().map(Value::clone)","child_session(window.label(), &mut slot)?.bootstrap().map(Value::clone).inspect(|_|crate::startup_trace::mark(\"fixture-top-bootstrap\"))");
 witnessedTop=one(witnessedTop,"if fixture_top { crate::startup_trace::mark(\"fixture-official-dkts-top-verified\"); }","if fixture_top { crate::startup_trace::mark(\"fixture-official-dkts-top-verified\"); } else { crate::startup_trace::mark(\"fixture-top-ready-mismatch\"); }");
 witnessedTop=one(witnessedTop,"child_session(window.label(), &mut slot)?.start_result(false);","child_session(window.label(), &mut slot)?.start_result(false);crate::startup_trace::mark(\"fixture-top-failed\");");
 write('src-tauri/src/official_dkts_hosted_witness.rs',mod);
 write(path.join(dir,'official-dkts-proof-native-input.ps1'),input(read('scripts/tauri-project-follower-native-input.ps1')));
 fs.writeFileSync(owner,source);fs.writeFileSync(official,updater);
 const offlineRuntime=replaceFactory(appRuntime,'app/floating-docks',
  'setTimeout(()=>{void checkUpdatesOnStartup();},2000);',
  'setTimeout(()=>{void enableTauriUpdateChannel();},2000); // Hosted proof: disable independent program and CSS feed checks');
 fs.writeFileSync(activities,witnessedTop);fs.writeFileSync(runtime,offlineRuntime);fs.writeFileSync(kernel,tracedKernel);
}
if(require.main===module)main();

module.exports={replaceFactory,nativeStartupTrace,rendererStartupTrace};
