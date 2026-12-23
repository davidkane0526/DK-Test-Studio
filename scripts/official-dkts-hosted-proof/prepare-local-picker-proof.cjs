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
 // Some common item dialogs put a real Win32 editable control in the
 // ComboBox ID 1148 rather than exposing its full label through UIA.
 const nativeNameEdit=String.raw`  public static IntPtr OwnedFileNameEdit(IntPtr root,IntPtr dialog,uint pid){
    if(!Owned(root,pid)||!Owned(dialog,pid)||!IsWindowVisible(dialog)||
       GetWindow(dialog,4)!=root||Caption(dialog,true)!="#32770")return IntPtr.Zero;
    var answers=new List<IntPtr>();int total=0;bool limited=false;
    EnumChildWindows(dialog,(h,_)=>{
      if(++total>512){limited=true;return false;}
      if(!IsLive(h,pid)||Caption(h,true)!="Edit")return true;
      var id=GetDlgCtrlID(h);bool matched=id==1148;var ancestor=GetAncestor(h,1);
      for(int i=0;i<6&&!matched&&ancestor!=IntPtr.Zero&&ancestor!=dialog&&Owned(ancestor,pid);i++){
        var cls=Caption(ancestor,true);
        if(GetDlgCtrlID(ancestor)==1148&&(cls=="ComboBox"||cls=="ComboBoxEx32"))matched=true;
        ancestor=GetAncestor(ancestor,1);
      }
      if(matched)answers.Add(h);
      return true;
    },IntPtr.Zero);
    return !limited&&answers.Count==1?answers[0]:IntPtr.Zero;
  }
  [StructLayout(LayoutKind.Sequential)] private struct LOCAL_GUI_THREAD {
    public uint Size,Flags;public IntPtr Active,Focus,Capture,MenuOwner,MoveSize,Caret;public RECT CaretRect;
  }
  [StructLayout(LayoutKind.Sequential)] private struct LOCAL_KEY_DATA {
    public ushort Virtual,Scan;public uint Flags,Time;public UIntPtr Extra;
  }
  // Only x64 hosted Windows runs this witness; native INPUT union size is 40.
  [StructLayout(LayoutKind.Explicit,Size=40)] private struct LOCAL_KEY_INPUT {
    [FieldOffset(0)] public uint Type;
    [FieldOffset(8)] public LOCAL_KEY_DATA Key;
  }
  [DllImport("user32.dll")] private static extern bool GetGUIThreadInfo(uint thread,ref LOCAL_GUI_THREAD info);
  [DllImport("user32.dll",EntryPoint="SendInput",SetLastError=true)] private static extern uint SendLocalKeys(uint n,LOCAL_KEY_INPUT[] input,int size);
  [DllImport("user32.dll",CharSet=CharSet.Unicode,SetLastError=true)] private static extern IntPtr SendMessageTimeout(IntPtr handle,uint message,UIntPtr wParam,StringBuilder buffer,uint flags,uint timeout,out UIntPtr result);
  private static LOCAL_KEY_INPUT LocalKey(ushort v,ushort scan,uint flags){
    return new LOCAL_KEY_INPUT{Type=1,Key=new LOCAL_KEY_DATA{Virtual=v,Scan=scan,Flags=flags}};
  }
  private static bool LocalFocus(IntPtr root,IntPtr dialog,IntPtr edit,uint pid){
    uint actual;var thread=GetWindowThreadProcessId(edit,out actual);
    var info=new LOCAL_GUI_THREAD{Size=(uint)Marshal.SizeOf<LOCAL_GUI_THREAD>()};
    return actual==pid&&thread!=0&&GetForegroundWindow()==dialog&&OwnedFileNameEdit(root,dialog,pid)==edit&&
      GetGUIThreadInfo(thread,ref info)&&info.Focus==edit;
  }
  private static void LocalKeys(IntPtr root,IntPtr dialog,IntPtr edit,uint pid,LOCAL_KEY_INPUT[] keys){
    Require(LocalFocus(root,dialog,edit,pid),"Native filename focus changed.");
    Require(SendLocalKeys((uint)keys.Length,keys,Marshal.SizeOf<LOCAL_KEY_INPUT>())==(uint)keys.Length,"Native key input incomplete.");
  }
  public static void TypeOwnedFileAndOpen(IntPtr root,IntPtr dialog,IntPtr edit,uint pid,string fixture){
    Require(IntPtr.Size==8&&fixture.Length>=1&&fixture.Length<=1024&&fixture.EndsWith(".dkplugin",StringComparison.OrdinalIgnoreCase)&&
      !fixture.Contains("\r")&&!fixture.Contains("\n")&&OwnedFileNameEdit(root,dialog,pid)==edit,
      "Unexpected native local filename scope.");
    var old=SetThreadDpiAwarenessContext(new IntPtr(-4));
    Require(old!=IntPtr.Zero,"Native filename DPI unavailable.");
    try{
      FocusOwned(dialog,pid);
      RECT area;Require(GetWindowRect(edit,out area)&&area.R-area.L>=4&&area.B-area.T>=4,"Native filename edit unavailable.");
      var point=new POINT{X=area.L+(area.R-area.L)/2,Y=area.T+(area.B-area.T)/2};
      Require(WindowFromPoint(point)==edit&&OwnedFileNameEdit(root,dialog,pid)==edit,"Native filename edit not at input point.");
      ClickPoint(dialog,pid,point,stillMapped:()=>WindowFromPoint(point)==edit&&OwnedFileNameEdit(root,dialog,pid)==edit);
      for(int i=0;i<8&&!LocalFocus(root,dialog,edit,pid);i++)Thread.Sleep(35);
      LocalKeys(root,dialog,edit,pid,new[]{LocalKey(0x11,0,0),LocalKey(0x41,0,0),LocalKey(0x41,0,2),LocalKey(0x11,0,2)});
      var keys=new List<LOCAL_KEY_INPUT>();
      foreach(char c in fixture){keys.Add(LocalKey(0,c,4));keys.Add(LocalKey(0,c,6));}
      LocalKeys(root,dialog,edit,pid,keys.ToArray());
      bool exact=false;
      for(int attempt=0;attempt<20;attempt++){
        Require(LocalFocus(root,dialog,edit,pid),"Native filename focus changed during text verification.");
        var observed=new StringBuilder(1025);UIntPtr result;
        if(SendMessageTimeout(edit,0x000D,(UIntPtr)1025,observed,2,250,out result)!=IntPtr.Zero&&observed.ToString()==fixture){exact=true;break;}
        Thread.Sleep(50);
      }
      Require(exact,"Native filename does not match selected fixture.");
      // Standard common-dialog Enter submits exactly the confirmed filename.
      LocalKeys(root,dialog,edit,pid,new[]{LocalKey(0x0D,0,0),LocalKey(0x0D,0,2)});
    }finally{SetThreadDpiAwarenessContext(old);}
  }
`;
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
  # IFileOpenDialog can appear before accessibility controls initialize.
  # Poll bounded live snapshots; only the File name control in the exact
  # owned dialog is eligible. A native HWND identity is a second narrow
  # verifier when UIA reports an unlabelled nested edit.
  $label=@('File name:','File name','文件名:','文件名：','文件名')
  $until=[DateTime]::UtcNow.AddSeconds(8)
  $edit=@()
  $total=0;$visible=0;$knownId=0;$labelled=0;$combo=0;$nativeFound=0;$snapError=0
  do {
    try {
      $verifyRoot=@([FollowerNativeInput]::Roots([uint32]$OwnerPid,$title,$root))
      if($verifyRoot.Count -ne 1 -or $verifyRoot[0] -ne $dialog){throw 'Owned file chooser changed.'}
      $hwnd=[FollowerNativeInput]::OwnedFileNameEdit($root,$dialog,[uint32]$OwnerPid)
      if($hwnd -ne [IntPtr]::Zero){
        $phase='native-keyboard'
        Write-Output 'DKTS_LOCAL_PICKER_EVENT=native-filename'
        [FollowerNativeInput]::TypeOwnedFileAndOpen($root,$dialog,$hwnd,[uint32]$OwnerPid,$fixture)
        Write-Output 'DKTS_LOCAL_PICKER_EVENT=native-keyboard'
        exit 0
      }
      $nodes=@($ae.FindAll([Windows.Automation.TreeScope]::Descendants,$query))
      if($nodes.Count -gt 160){throw 'Unexpected native edit count.'}
      $total=$nodes.Count;$visible=0;$knownId=0;$labelled=0;$combo=0;$nativeFound=0
      $candidates=@()
      foreach($el in $nodes){
        if($el.Current.ProcessId -ne $OwnerPid -or !$el.Current.IsEnabled -or $el.Current.IsOffscreen){continue}
        $visible++
        $id=[string]$el.Current.AutomationId
        $isKnown=$id -cin @('1001','1148','1000')
        if($isKnown){$knownId++}
        $hasLabel=$el.Current.Name -cin $label
        if($hasLabel){$labelled++}
        $nested=$false
        $parent=[Windows.Automation.TreeWalker]::ControlViewWalker.GetParent($el)
        for($i=0;$null -ne $parent -and $i -lt 5;$i++){
          if($parent.Current.ProcessId -ne $OwnerPid -or $parent.Current.NativeWindowHandle -eq $dialog.ToInt64()){break}
          if($parent.Current.AutomationId -ceq '1148' -and
             $parent.Current.ControlType -eq [Windows.Automation.ControlType]::ComboBox){$nested=$true;break}
          $parent=[Windows.Automation.TreeWalker]::ControlViewWalker.GetParent($parent)
        }
        if($nested){$combo++}
        if($hasLabel -or ($isKnown -and ($nested -or $id -ceq '1148'))){$candidates+=,$el}
      }
      $hwnd=[FollowerNativeInput]::OwnedFileNameEdit($root,$dialog,[uint32]$OwnerPid)
      if($hwnd -ne [IntPtr]::Zero){
        $nativeFound=1
        $nativeEdit=[Windows.Automation.AutomationElement]::FromHandle($hwnd)
        if($nativeEdit.Current.ProcessId -eq $OwnerPid -and $nativeEdit.Current.IsEnabled -and
           !$nativeEdit.Current.IsOffscreen -and $nativeEdit.Current.ControlType -eq [Windows.Automation.ControlType]::Edit){
          if($candidates.Count -eq 0){$candidates=@($nativeEdit)}
          elseif($candidates.Count -eq 1 -and $candidates[0].Current.NativeWindowHandle -ne 0 -and
            $candidates[0].Current.NativeWindowHandle -ne $hwnd.ToInt64()){throw 'Native and accessibility filename identities differ.'}
        }
      }
      if($candidates.Count -eq 1){$edit=$candidates;break}
    }catch{if($phase -eq 'native-keyboard'){throw};$snapError=1}
    Start-Sleep -Milliseconds 180
  } while([DateTime]::UtcNow -lt $until)
  Write-Output ('DKTS_LOCAL_EDIT_SHAPE='+$total+','+$visible+','+$knownId+','+$labelled+','+$combo+','+$nativeFound+','+$snapError)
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
 adapt=one(adapt," s=one(s,'$deadline=[DateTime]::UtcNow.AddSeconds(10)',"," s=one(s,'  public static void ClickShareButton(', "+JSON.stringify(nativeNameEdit)+"+'  public static void ClickShareButton(');\n s=one(s,'$root=$roots[0]','$root=$roots[0]'+ "+JSON.stringify(localAction)+");\n s=one(s,'$deadline=[DateTime]::UtcNow.AddSeconds(10)',");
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
  const allowed=/^DKTS_LOCAL_PICKER_(?:EVENT=(?:start|owned-dialog|filename-edit|filename-value|open-button|open-invoke|verified-noop|native-filename|native-keyboard)|FAILURE=(?:start|dialog|uia-root|noop-message|fixture-path|filename-edit|filename-value|open-button|open-invoke|native-keyboard))$/;
  for(const line of String(p.stdout||'').split(/\r?\n/))if(allowed.test(line)||/^DKTS_LOCAL_EDIT_SHAPE=(?:[0-9]{1,3},){5}[01],[01]$/.test(line))console.log(line);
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
