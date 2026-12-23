'use strict';
// Reuse the already exercised hosted proof protocol, never mutate a released
// product or the existing online update proof files. Generated scripts are
// private to the disposable checkout and use their own local- prefix.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
function one(s,a,b){assert.equal(s.split(a).length,2,'Local proof seam changed: '+a.slice(0,120));return s.replace(a,()=>b);}
function derive(read){
 const out={};
 let adapt=read('adapt-native-witness.cjs');
 adapt=one(adapt,'return s.replace(a,b);','return s.replace(a,()=>b);');
 adapt=one(adapt,'enum Control { Manage, Manager, Update, Top }','enum Control { Manage, Manager, Update, Local, Top }');
 adapt=one(adapt,'            Self::Top => "#dktsHostedTopProof",','            Self::Top => "#dktsHostedTopProof",\n            Self::Local => "#pluginManagerInstallBtn",');
 adapt=one(adapt,'matches!(control,Control::Update),matches!(control,Control::Update))','matches!(control,Control::Update),matches!(control,Control::Update|Control::Local))');
 // Only a specific owned, visible native file chooser, with a single bounded
 // known synthetic filename, is operated by the hosted test.
 adapt=one(adapt,"'VerifyDebugListener','AssertNoShare')][string]$Action","'VerifyDebugListener','AssertNoShare','PickLocalZip','AssertNoop')][string]$Action");
 const localAction=String.raw`
if($Action -in @('PickLocalZip','AssertNoop')){
  $phase='start'
  try{
  Write-Output 'DKTS_LOCAL_PICKER_EVENT=start'
  $phase='dialog'
  $title=if($Action -eq 'PickLocalZip'){'安装本地 DKDS 插件 ZIP'}else{'无需安装官方 DKTS 插件'}
  $deadline=[DateTime]::UtcNow.AddSeconds(15)
  do{
    $dialogs=@([FollowerNativeInput]::Roots([uint32]$OwnerPid,$title,$root))
    if($dialogs.Count -gt 1){throw 'Multiple owned local picker dialogs.'}
    if($dialogs.Count -eq 1){break}
    Start-Sleep -Milliseconds 80
  }while([DateTime]::UtcNow -lt $deadline)
  if($dialogs.Count -ne 1){throw 'Expected exact owned local picker or no-op dialog.'}
  $dialog=$dialogs[0]
  Write-Output 'DKTS_LOCAL_PICKER_EVENT=owned-dialog'
  $phase='uia-root'
  $ae=[Windows.Automation.AutomationElement]::FromHandle($dialog)
  if($ae.Current.ProcessId -ne $OwnerPid){throw 'Owned picker identity changed.'}
  if($Action -eq 'AssertNoop'){
    $phase='noop-message'
    $labels=@($ae.FindAll([Windows.Automation.TreeScope]::Descendants,[Windows.Automation.Condition]::TrueCondition))
    if($labels.Count -gt 128 -or -not ($labels | Where-Object {$_.Current.Name -like '*v0.8.259*无需重复安装*'})){throw 'Expected explicit bundled-version no-op result.'}
    Write-Output 'DKTS_LOCAL_PICKER_EVENT=verified-noop'
    exit 0
  }
  $phase='fixture-path'
  $fixture=[IO.Path]::GetFullPath($Profile)
  $p=[IO.Path]::GetFileName($fixture);$directory=[IO.Path]::GetDirectoryName($fixture)
  if($p -cnotin @('DKTS-4200A-native-v0.8.260.dkplugin','DKTS-4200A-native-v0.8.259.dkplugin','tampered.dkplugin') -or
    [IO.Path]::GetDirectoryName($directory) -ine [IO.Path]::GetFullPath($env:RUNNER_TEMP) -or
    [IO.Path]::GetFileName($directory) -cnotmatch '^dkts-official-proof-[a-f0-9]{32}$' -or
    !(Test-Path -LiteralPath $fixture -PathType Leaf)){throw 'Invalid fixed disposable ZIP path.'}
  $phase='filename-edit'
  $query=[Windows.Automation.PropertyCondition]::new([Windows.Automation.AutomationElement]::ControlTypeProperty,[Windows.Automation.ControlType]::Edit)
  $nodes=@($ae.FindAll([Windows.Automation.TreeScope]::Descendants,$query))
  if($nodes.Count -gt 160){throw 'Unexpected native edit count.'}
  # Reuse the proven common-item-dialog shape: a nested Edit may have ID
  # 1001 and the visible File name label belongs to its ComboBox ID 1148.
  $label=@('File name:','File name','文件名:','文件名：','文件名')
  $edit=@($nodes | Where-Object {
    if($_.Current.ProcessId -ne $OwnerPid -or !$_.Current.IsEnabled -or $_.Current.IsOffscreen -or
       $_.Current.AutomationId -cnotin @('1001','1148')) {return $false}
    if($_.Current.Name -cin $label){return $true}
    $parent=[Windows.Automation.TreeWalker]::ControlViewWalker.GetParent($_)
    return $null -ne $parent -and $parent.Current.ProcessId -eq $OwnerPid -and
       $parent.Current.AutomationId -ceq '1148' -and
       $parent.Current.ControlType -eq [Windows.Automation.ControlType]::ComboBox -and $parent.Current.Name -cin $label
  })
  if($edit.Count -ne 1){throw 'Expected unique native file name edit.'}
  Write-Output 'DKTS_LOCAL_PICKER_EVENT=filename-edit'
  $phase='filename-value'
  $pattern=$null
  if(-not $edit[0].TryGetCurrentPattern([Windows.Automation.ValuePattern]::Pattern,[ref]$pattern) -or $pattern.Current.IsReadOnly){throw 'File selector is not writable.'}
  $recheck=@([FollowerNativeInput]::Roots([uint32]$OwnerPid,$title,$root))
  if($recheck.Count -ne 1 -or $recheck[0] -ne $dialog){throw 'Owned chooser changed before selecting ZIP.'}
  $pattern.SetValue($fixture)
  if($pattern.Current.Value -cne $fixture){throw 'File selector did not retain exact ZIP path.'}
  Write-Output 'DKTS_LOCAL_PICKER_EVENT=filename-value'
  $phase='open-button'
  $query=[Windows.Automation.PropertyCondition]::new([Windows.Automation.AutomationElement]::ControlTypeProperty,[Windows.Automation.ControlType]::Button)
  $nodes=@($ae.FindAll([Windows.Automation.TreeScope]::Descendants,$query))
  if($nodes.Count -gt 160){throw 'Unexpected native button count.'}
  $open=@($nodes | Where-Object {$_.Current.ProcessId -eq $OwnerPid -and $_.Current.IsEnabled -and -not $_.Current.IsOffscreen -and
      $_.Current.AutomationId -ceq '1' -and
      ([string]$_.Current.Name).Replace('&','') -cin @('Open','打开','打开(O)','Open(O)')})
  if($open.Count -ne 1){throw 'Expected unique native Open button.'}
  Write-Output 'DKTS_LOCAL_PICKER_EVENT=open-button'
  $phase='open-invoke'
  $invoke=$null
  if(!$open[0].TryGetCurrentPattern([Windows.Automation.InvokePattern]::Pattern,[ref]$invoke)){throw 'Native Open action unavailable.'}
  $recheck=@([FollowerNativeInput]::Roots([uint32]$OwnerPid,$title,$root))
  if($recheck.Count -ne 1 -or $recheck[0] -ne $dialog){throw 'Owned chooser changed before Open.'}
  $invoke.Invoke()
  Write-Output 'DKTS_LOCAL_PICKER_EVENT=open-invoke'
  exit 0
  }catch{
    Write-Output ('DKTS_LOCAL_PICKER_FAILURE='+$phase)
    exit 1
  }
}
`;
 adapt=one(adapt," s=one(s,'$deadline=[DateTime]::UtcNow.AddSeconds(10)',"," s=one(s,'$root=$roots[0]','$root=$roots[0]'+ "+JSON.stringify(localAction)+");\n s=one(s,'$deadline=[DateTime]::UtcNow.AddSeconds(10)',");
 out['local-adapt-native-witness.cjs']=adapt;

 let signer=read('stage-tauri-official-dkts-proof.cjs');
 signer=one(signer,'stale:"0.8.260"','same:"0.8.259"');
 // Local selection must not fetch the archive at all. If the product tries to
 // download a replacement instead of verifying the selected bytes, fail.
 signer=one(signer,'const includes=[descriptor,descriptor+\'.sig\',archive]','const includes=[descriptor,descriptor+\'.sig\']');
 const old=signer.slice(signer.indexOf(" if(mode==='tamper'){"),signer.indexOf(' const includes='));
 assert.ok(old.includes("tampered.dkplugin")&&old.length<800);
 signer=one(signer,old,` if(mode==='tamper'){
   const bytes=fs.readFileSync(archive);
   const sdk=require(path.join(fs.realpathSync(process.env.DKDS_PROOF_CORE_SOURCE),'desktop','plugin-package-reader.js'));
   const pkg=sdk.readPinnedPluginPackage(bytes,{bytes:record.bytes,sha256:record.sha256,id:record.id,version:record.version,apiVersion:record.apiVersion,packageFormat:2});
   const forged=sdk.writePluginPackage({...pkg,files:{...pkg.files,[pkg.manifest.entry]:pkg.files[pkg.manifest.entry]+'\\n/* disposable local digest mismatch */\\n'}});
   if(createHash('sha256').update(forged).digest('hex')===record.sha256)throw Error('Fixture digest unexpectedly matches');
   served=path.join(target,'tampered.dkplugin');fs.writeFileSync(served,forged,{flag:'wx'});
 }
`);
 out['local-stage-tauri-official-dkts-proof.cjs']=signer;

 let stage=read('stage-owned-update-host.cjs');
 stage=one(stage,"require('./adapt-native-witness.cjs')","require('./local-adapt-native-witness.cjs')");
 const traceStart=stage.indexOf(" updater=one(updater,'compatible_top("),traceEnd=stage.indexOf(' updater=nativeStartupTrace(updater);');
 assert.ok(traceStart>=0&&traceEnd>traceStart);
 stage=stage.slice(0,traceStart)+` updater=one(updater,'let zip=verify_zip(&row,&bytes).map_err(|error|if local {',
   'let zip=verify_zip(&row,&bytes).inspect_err(|_|crate::startup_trace::mark("fixture-official-dkts-archive-rejected")).map_err(|error|if local {');
 updater=one(updater,'if let Some(notice)=notice {','if let Some(notice)=notice {crate::startup_trace::mark("fixture-local-official-noop");');
 updater=one(updater,'return Ok(json!({"cancelled":true}));','crate::startup_trace::mark("fixture-official-dkts-cancelled"); return Ok(json!({"cancelled":true}));');
 updater=one(updater,'install(&base,&key,&floor,&row,record,||native_document(&host,&window,generation))',
   'install(&base,&key,&floor,&row,record,||native_document(&host,&window,generation)).inspect(|_|crate::startup_trace::mark("fixture-official-dkts-persisted"))');
`+stage.slice(traceEnd);
 const topStart=stage.indexOf(' const appRuntime=replaceFactory('),topEnd=stage.indexOf(" write('src-tauri/src/official_dkts_hosted_witness.rs'",topStart);
 assert.ok(topStart>=0&&topEnd>topStart);
 stage=stage.slice(0,topStart)+" const appRuntime=read(runtime);\n"+stage.slice(topEnd);
 stage=one(stage,' fs.writeFileSync(activities,witnessedTop);fs.writeFileSync(runtime,offlineRuntime);',' fs.writeFileSync(runtime,offlineRuntime);');
 stage=one(stage,' fs.writeFileSync(owner,source);fs.writeFileSync(official,updater);',String.raw` fs.writeFileSync(owner,source);fs.writeFileSync(official,updater);
 const picker='src-tauri/src/plugin_stage_ipc.rs';
 let pickerSource=read(picker),a=pickerSource.indexOf('pub async fn plugin_zip_install('),b=pickerSource.indexOf('pub(crate) async fn install_reviewed',a);
 if(a<0||b<=a)throw Error('Native local picker trace seam changed');
 let pickerBody=pickerSource.slice(a,b);
 pickerBody=one(pickerBody,'    local_main(&window)?;\n    if !cfg!(windows)', '    local_main(&window)?;\n    crate::startup_trace::mark("fixture-local-picker-enter");\n    if !cfg!(windows)');
 pickerBody=one(pickerBody,'    let Some(pick)=pick else { return Ok(None); };','    let Some(pick)=pick else { return Ok(None); };\n    crate::startup_trace::mark("fixture-local-picker-selected");');
 pickerBody=one(pickerBody,'        plugin_stage::PreparedInstall::OfficialDkts(bytes)=>','        plugin_stage::PreparedInstall::OfficialDkts(bytes)=>{crate::startup_trace::mark("fixture-local-picker-official");');
 pickerBody=one(pickerBody,'crate::official_dkts_plugin::install_local(app,window,owner_generation,bytes).await,','crate::official_dkts_plugin::install_local(app,window,owner_generation,bytes).await},');
 fs.writeFileSync(picker,pickerSource.slice(0,a)+pickerBody+pickerSource.slice(b));`);

 out['local-stage-owned-update-host.cjs']=stage;

 let seal=read('seal-hosted-build.cjs');
 seal=one(seal,"['valid','tamper','stale'].includes(mode)","['valid','tamper','same'].includes(mode)");
 seal=one(seal," ['update','stage','src-tauri/src/official_dkts_plugin.rs'],"," ['update','stage','src-tauri/src/official_dkts_plugin.rs'],\n ['stagePolicy','stage','src-tauri/src/plugin_stage.rs'],\n ['stagePicker','stage','src-tauri/src/plugin_stage_ipc.rs'],\n ['signedIndex','root','latest-recovery.json'],\n ['signedIndexSig','root','latest-recovery.json.sig'],");
 seal=one(seal," return {mode,entries:Object.fromEntries(known.map"," const selected=mode==='same'?'DKTS-4200A-native-v0.8.259.dkplugin':mode==='tamper'?'tampered.dkplugin':'DKTS-4200A-native-v0.8.260.dkplugin';\n return {mode,entries:Object.fromEntries([...known,['localArchive','root',selected]].map");
 out['local-seal-hosted-build.cjs']=seal;
 let runner=read('prove-owned-update-host.cjs');
 runner=one(runner,"require('./seal-hosted-build.cjs')","require('./local-seal-hosted-build.cjs')");
 runner=one(runner,"!['valid','tamper','stale'].includes(process.argv[4])","!['valid','tamper','same'].includes(process.argv[4])");
 runner=one(runner,'function native(host,script,action,rect){','function native(host,script,action,rect,file){');
 runner=one(runner," const p=spawnSync('pwsh',args,"," if(file)args.push('-Profile',file);\n const p=spawnSync('pwsh',args,");
 runner=one(runner," if(p.status!==0)throw Error('Owned native input '+action+' failed');",String.raw` if(action==='PickLocalZip'||action==='AssertNoop'){
  const allowed=/^DKTS_LOCAL_PICKER_(?:EVENT=(?:start|owned-dialog|filename-edit|filename-value|open-button|open-invoke|verified-noop)|FAILURE=(?:start|dialog|uia-root|noop-message|fixture-path|filename-edit|filename-value|open-button|open-invoke))$/;
  for(const line of String(p.stdout||'').split(/\r?\n/))if(allowed.test(line))console.log(line);
 }
 if(p.status!==0)throw Error('Owned native input '+action+' failed');`);

 runner=one(runner,"['update','top'].includes(control)","['update','top','local'].includes(control)");
 runner=one(runner,` async function approval(action){
  await click('update');
  native(host,script,action);
 }`,` const chosen=path.join(root,process.argv[4]==='tamper'?'tampered.dkplugin':process.argv[4]==='same'?'DKTS-4200A-native-v0.8.259.dkplugin':'DKTS-4200A-native-v0.8.260.dkplugin');
 async function localPick(){
  const count=mark=>marker().split(mark).length-1;
  const beforeEntry=count('fixture-local-picker-enter'),beforeSelected=count('fixture-local-picker-selected'),beforeOfficial=count('fixture-local-picker-official');
  await click('local');
  await wait(()=>count('fixture-local-picker-enter')>beforeEntry,'Native command receipt after trusted local ZIP control',7000);
  native(host,script,'PickLocalZip',null,chosen);
  await wait(()=>count('fixture-local-picker-selected')>beforeSelected&&count('fixture-local-picker-official')>beforeOfficial,'Native selected ZIP routed to official verifier',7000);
 }
 async function approval(action){await localPick();native(host,script,action);}`);
 const first=runner.indexOf("  if(process.argv[4]==='stale'){"),last=runner.indexOf("  if(process.argv[4]==='tamper'){",first);
 assert.ok(first>=0&&last>first);
 runner=runner.slice(0,first)+`  if(process.argv[4]==='same'){
   await localPick();
   await wait(()=>marker().includes('fixture-local-official-noop'),'Exact signed bundled-version no-op');
   native(host,script,'AssertNoop');
   assert.ok(!fs.existsSync(record),'Bundled-version no-op wrote selection');
   console.log('PASS actual native local chooser: exact signed bundled version reports no-op, no persistence');
   return;
  }
`+runner.slice(last);
 runner=one(runner,"  if(process.argv[4]==='tamper'){\n   await click('update');","  if(process.argv[4]==='tamper'){\n   await localPick();");
 runner=one(runner,"console.error(JSON.stringify({proofStage:phase,exitCode:host?.exitCode??null,", "console.error(JSON.stringify({proofStage:phase,localEntry:t.includes('fixture-local-picker-enter'),localSelected:t.includes('fixture-local-picker-selected'),localOfficial:t.includes('fixture-local-picker-official'),exitCode:host?.exitCode??null,");

 const topA=runner.indexOf("  phase='top';"),topB=runner.indexOf(" }catch(e)",topA);
 assert.ok(topA>=0&&topB>topA);
 runner=runner.slice(0,topA)+"  console.log('PASS actual native local ZIP chooser, Cancel, Approve, persistence without live replacement, restart .260, real Core settlement');\n"+runner.slice(topB);
 out['local-prove-owned-update-host.cjs']=runner;
 return out;
}
if(require.main===module){
 if(process.platform!=='win32'||process.env.GITHUB_ACTIONS!=='true'||process.env.RUNNER_ENVIRONMENT!=='github-hosted'||process.argv.length!==2)throw Error('Hosted Windows only');
 for(const [name,body] of Object.entries(derive(file=>fs.readFileSync(path.join(__dirname,file),'utf8').replaceAll('\r\n','\n'))))
  fs.writeFileSync(path.join(__dirname,name),body,{flag:'wx'});
}
module.exports={derive};
