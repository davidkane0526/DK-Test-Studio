param([Parameter(Mandatory)][string]$ExecutablePath)
$ErrorActionPreference='Stop'
if ([Environment]::OSVersion.Platform -ne [PlatformID]::Win32NT -or $env:RUNNER_ENVIRONMENT -cne 'github-hosted' -or $env:GITHUB_ACTIONS -cne 'true') { throw 'Hosted Windows only.' }
if (Test-Path -LiteralPath 'C:\S4200') { throw 'No instrument environment in this proof.' }
$exe=[IO.Path]::GetFullPath($ExecutablePath)
$family=(& node -e "const p=require('./desktop/main-modules/paired-native-product').forPackage(require('./package.json'),require('./src/core/host/product-profile'));if(!p)process.exit(1);console.log(JSON.stringify(p));"|Out-String)|ConvertFrom-Json
if($LASTEXITCODE -ne 0){throw 'Exact packaged test product required.'}
$knownDkds=$family.family -ceq 'dkds' -and $family.appId -ceq 'com.dk.datastudio' -and $family.parentExe -ceq 'DK Data Studio.exe' -and $family.profileName -ceq 'dkds-v1'
$knownDkts=$family.family -ceq 'dkts' -and $family.appId -ceq 'studio.dk.test' -and $family.parentExe -ceq 'DK Test Studio.exe' -and $family.profileName -ceq 'dkts-v1'
if(!$knownDkds -and !$knownDkts){throw 'Unknown native test product.'}
$expected=[IO.Path]::GetFullPath((Join-Path $PWD ('dist\win-unpacked\'+$family.parentExe)))
if ($exe -ine $expected -or !(Test-Path -LiteralPath $exe -PathType Leaf)) { throw 'Exact normal packaged runtime required.' }
$helper=Join-Path ([IO.Path]::GetDirectoryName($exe)) 'resources\dkds-native\dkds-paired-project-host.exe'
if (!(Test-Path -LiteralPath $helper -PathType Leaf)) { throw 'Exact staged helper missing.' }
$accountRoot=Join-Path ([Environment]::GetFolderPath([Environment+SpecialFolder]::LocalApplicationData)) ('DKDS-Paired-Project\'+$family.profileName)
if (Test-Path -LiteralPath $accountRoot) { throw 'Proof requires unused disposable account; never use existing trust.' }
Add-Type -AssemblyName UIAutomationClient
Add-Type -AssemblyName UIAutomationTypes
Add-Type -AssemblyName WindowsBase
# DKDS_SHARED_PAIRED_UI_PROOF_V2: exact physical hit and disclosure postconditions.
Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
using System.Threading;
public static class PairedProofMouse {
 [StructLayout(LayoutKind.Sequential)] public struct RECT { public int L,T,R,B; }
 [DllImport("user32.dll")] static extern bool SetProcessDPIAware();
 [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h,out uint pid);
 [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr h,out RECT r);
 [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h);
 [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
 [DllImport("user32.dll")] static extern bool SetForegroundWindow(IntPtr h);
 [DllImport("user32.dll")] static extern bool SetCursorPos(int x,int y);
 [DllImport("user32.dll")] static extern void mouse_event(uint flags,uint x,uint y,uint data,UIntPtr extra);
 public static void Prepare(){SetProcessDPIAware();}
 public static void FocusTarget(IntPtr hwnd,uint owner) {
  SetProcessDPIAware();uint pid;
  if(hwnd==IntPtr.Zero||GetWindowThreadProcessId(hwnd,out pid)==0||pid!=owner||!IsWindowVisible(hwnd))throw new InvalidOperationException("Exact owned visible target required.");
  for(int i=0;i<20&&GetForegroundWindow()!=hwnd;i++){SetForegroundWindow(hwnd);Thread.Sleep(100);}
  if(GetForegroundWindow()!=hwnd)throw new InvalidOperationException("Exact owned foreground failed.");
 }
 public static void Click(IntPtr hwnd,uint owner,int x,int y) {
  FocusTarget(hwnd,owner);RECT r;
  if(!GetWindowRect(hwnd,out r)||x<=r.L||x>=r.R||y<=r.T||y>=r.B||!SetCursorPos(x,y))throw new InvalidOperationException("Exact owned visible point required.");
  mouse_event(2,0,0,0,UIntPtr.Zero);mouse_event(4,0,0,0,UIntPtr.Zero);
 }
}
'@
[PairedProofMouse]::Prepare()
function OwnedHelper([int]$OwnerPid){
  $all=@(Get-CimInstance Win32_Process -Filter ("ParentProcessId="+$OwnerPid) | Where-Object { $_.Name -ceq 'dkds-paired-project-host.exe' })
  if (@($all|Where-Object { !$_.ExecutablePath -or [IO.Path]::GetFullPath($_.ExecutablePath) -ine $helper }).Count) { throw 'Unexpected helper process path.' }
  return @($all)
}
function Wait-Condition([scriptblock]$Predicate,[int]$Seconds,[string]$Phase){
  $end=[DateTime]::UtcNow.AddSeconds($Seconds)
  do { $result=& $Predicate; if($result){return $result}; Start-Sleep -Milliseconds 250 } while([DateTime]::UtcNow -lt $end)
  throw "Timed out waiting for $Phase."
}
function Test-ManageLanLeaf($Element){
  $own=$Element.Current
  # Statusbar owner is never a menu, even if its title matches the menu label.
  if((($own.ClassName -split '\s+') -ccontains 'plugin-status-item')){return $false}
  if($own.AutomationId -ceq 'lanWebBtn'){return $true}
  $node=[System.Windows.Automation.TreeWalker]::RawViewWalker.GetParent($Element)
  for($i=0;$node -and $i -lt 16;$i++){
    $c=$node.Current
    if($c.AutomationId -ceq 'manageMenu' -or (($c.ClassName -split '\s+') -ccontains 'command-menu')){return $true}
    $node=[System.Windows.Automation.TreeWalker]::RawViewWalker.GetParent($node)
  }
  return $false
}
function Write-MenuCandidate($Element,[string]$Phase){
  $chain=@();$n=$Element
  for($i=0;$n -and $i -lt 16;$i++){
    $c=$n.Current;$r=$c.BoundingRectangle;$chain+=,[ordered]@{name=$c.Name;id=$c.AutomationId;class=$c.ClassName;type=$c.ControlType.ProgrammaticName;rect=@($r.X,$r.Y,$r.Width,$r.Height);pid=$c.ProcessId}
    $n=[System.Windows.Automation.TreeWalker]::RawViewWalker.GetParent($n)
  }
  Write-Host ('DKTS_UIA_MENU_CANDIDATE '+([ordered]@{phase=$Phase;scoped=(Test-ManageLanLeaf $Element);chain=$chain}|ConvertTo-Json -Compress -Depth 7))
}
function Find-ExactButton([System.Diagnostics.Process]$Process,[string[]]$Labels,[bool]$MenuLeaf=$false){
  $Process.Refresh()
  if ($Process.HasExited -or [IO.Path]::GetFullPath($Process.Path) -ine $exe) { throw 'Exact main process ended.' }
  $hwnd=$Process.MainWindowHandle
  if ($hwnd -eq [IntPtr]::Zero) {return $null}
  $root=[System.Windows.Automation.AutomationElement]::FromHandle($hwnd)
  if (!$root -or $root.Current.ProcessId -ne $Process.Id){return $null}
  $names=[System.Windows.Automation.Condition[]]@($Labels | ForEach-Object { [System.Windows.Automation.PropertyCondition]::new([System.Windows.Automation.AutomationElement]::NameProperty,$_) })
  $named=if($names.Count -eq 1){$names[0]}else{[System.Windows.Automation.OrCondition]::new($names)}
  $button=[System.Windows.Automation.PropertyCondition]::new([System.Windows.Automation.AutomationElement]::ControlTypeProperty,[System.Windows.Automation.ControlType]::Button)
  $condition=[System.Windows.Automation.AndCondition]::new($named,$button)
  $items=$root.FindAll([System.Windows.Automation.TreeScope]::Descendants,$condition)
  $visible=@($items | Where-Object { !$_.Current.IsOffscreen -and $_.Current.IsEnabled -and $_.Current.Name -cin $Labels -and !$_.Current.BoundingRectangle.IsEmpty })
  if(($Labels -contains '局域网网页版') -and !$script:DiagFirstLANSighting -and $visible.Count){
    $script:DiagFirstLANSighting=$true
    foreach($candidate in $visible){ $c=$candidate.Current;Write-Host ('DKTS_UIA_FIRST_CANDIDATE '+([ordered]@{name=$c.Name;automationId=$c.AutomationId;class=$c.ClassName;pid=$c.ProcessId;rect=@($c.BoundingRectangle.X,$c.BoundingRectangle.Y,$c.BoundingRectangle.Width,$c.BoundingRectangle.Height);runtime=($candidate.GetRuntimeId() -join ',')}|ConvertTo-Json -Compress)) }
  }
  if($MenuLeaf){
    if(!$script:MenuCandidateLogged -and $visible.Count){foreach($candidate in $visible){Write-MenuCandidate $candidate 'before-or-during-disclosure'}}
    $all=$visible;$visible=@($visible|Where-Object{Test-ManageLanLeaf $_})
    if(!$script:MenuCandidateLogged -and $visible.Count){foreach($candidate in $all){Write-MenuCandidate $candidate 'scoped-after-disclosure'};$script:MenuCandidateLogged=$true}
  }
  if ($visible.Count -gt 1){throw 'Ambiguous exact Unit button.'}
  if ($visible.Count -eq 1){return @{Hwnd=$hwnd;Rect=$visible[0].Current.BoundingRectangle;Element=$visible[0]}}
  return $null
}
# Isolated hosted-runner evidence only. No alternative click path.
Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing
Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
public static class PairedHitDiagnostic {
 [StructLayout(LayoutKind.Sequential)] public struct POINT { public int X,Y; public POINT(int x,int y){X=x;Y=y;} }
 [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
 [DllImport("user32.dll")] public static extern IntPtr WindowFromPoint(POINT p);
 [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h,out uint pid);
 public static string Foreground(){return Describe(GetForegroundWindow());}
 public static string HitWindow(int x,int y){return Describe(WindowFromPoint(new POINT(x,y)));}
 static string Describe(IntPtr h){uint pid=0;GetWindowThreadProcessId(h,out pid);return h.ToInt64()+":"+pid;}
}
'@
$script:DiagDir=Join-Path $env:RUNNER_TEMP 'dkts-150-uia-hit-evidence'
[IO.Directory]::CreateDirectory($script:DiagDir)|Out-Null
$script:DiagSeen=@{}
$script:DiagCounter=0
$script:DiagFirstLANSighting=$false
$script:MenuCandidateLogged=$false
function Get-RectArray($Rect){return @($Rect.X,$Rect.Y,$Rect.Width,$Rect.Height)}
function Record-HitDiagnostic([System.Diagnostics.Process]$Process,[string[]]$Labels,[string]$Phase,$Match=$null,[bool]$Force=$false){
 if($Labels -notcontains '局域网网页版'){return}
 $key=($Labels -join '/')+':'+$Phase
 if(!$Force -and $script:DiagSeen.ContainsKey($key)){return}
 $script:DiagSeen[$key]=$true;$script:DiagCounter++
 try {
  $Process.Refresh();$hwnd=$Process.MainWindowHandle
  $owner=[System.Windows.Automation.AutomationElement]::FromHandle($hwnd)
  $outer=$owner.Current.BoundingRectangle
  $data=[ordered]@{seq=$script:DiagCounter;phase=$Phase;labels=$Labels;pid=$Process.Id;hwnd=$hwnd.ToInt64();foreground=[PairedHitDiagnostic]::Foreground();ownerRect=(Get-RectArray $outer);virtualScreen=(Get-RectArray ([System.Windows.Forms.SystemInformation]::VirtualScreen));match=$null;hitChain=@()}
  if($Match){
   $r=$Match.Rect;$x=[Math]::Round($r.X+$r.Width/2);$y=[Math]::Round($r.Y+$r.Height/2)
   $data.match=[ordered]@{name=$Match.Element.Current.Name;automationId=$Match.Element.Current.AutomationId;runtime=($Match.Element.GetRuntimeId() -join ",");cls=$Match.Element.Current.ClassName;controlType=$Match.Element.Current.ControlType.ProgrammaticName;process=$Match.Element.Current.ProcessId;rect=(Get-RectArray $r);enabled=$Match.Element.Current.IsEnabled;offscreen=$Match.Element.Current.IsOffscreen;center=@($x,$y);osHit=[PairedHitDiagnostic]::HitWindow([int]$x,[int]$y)}
   $chain=@()
   try{
   $hit=[System.Windows.Automation.AutomationElement]::FromPoint([System.Windows.Point]::new($x,$y))
   for($i=0;$hit -and $i -lt 16;$i++){
    $c=$hit.Current;$chain+=,[ordered]@{name=([string]$c.Name).Substring(0,[Math]::Min(100,([string]$c.Name).Length));automationId=$c.AutomationId;class=$c.ClassName;type=$c.ControlType.ProgrammaticName;pid=$c.ProcessId;rect=(Get-RectArray $c.BoundingRectangle);runtime=($hit.GetRuntimeId() -join ',');same=[System.Windows.Automation.Automation]::Compare($Match.Element,$hit)}
    $hit=[System.Windows.Automation.TreeWalker]::RawViewWalker.GetParent($hit)
   }
   }catch{Write-Host ('DKTS_UIA_HIT_LOOKUP_ERROR '+$_.Exception.Message)}
   $data.hitChain=$chain
  }
  Write-Host ('DKTS_UIA_HIT '+($data|ConvertTo-Json -Compress -Depth 8))
  $s=[System.Windows.Forms.SystemInformation]::VirtualScreen
  $left=[int][Math]::Max($s.Left,[Math]::Floor($outer.Left));$top=[int][Math]::Max($s.Top,[Math]::Floor($outer.Top));$right=[int][Math]::Min($s.Right,[Math]::Ceiling($outer.Right));$bottom=[int][Math]::Min($s.Bottom,[Math]::Ceiling($outer.Bottom))
  if($right -gt $left -and $bottom -gt $top -and $right-$left -le 4096 -and $bottom-$top -le 4096){
   $bitmap=[System.Drawing.Bitmap]::new(($right-$left),($bottom-$top));$graphics=[System.Drawing.Graphics]::FromImage($bitmap)
   try{$graphics.CopyFromScreen($left,$top,0,0,$bitmap.Size);$bitmap.Save((Join-Path $script:DiagDir ('owner-'+$script:DiagCounter+'.png')),[System.Drawing.Imaging.ImageFormat]::Png)}finally{$graphics.Dispose();$bitmap.Dispose()}
  }
 } catch { Write-Host ('DKTS_UIA_DIAGNOSTIC_ERROR '+$Phase+': '+$_.Exception.Message) }
}
function Test-ExactCenterHit($Match){
  $r=$Match.Rect
  $p=[System.Windows.Point]::new([Math]::Round($r.X+$r.Width/2),[Math]::Round($r.Y+$r.Height/2))
  try {
    $hit=[System.Windows.Automation.AutomationElement]::FromPoint($p)
    for($i=0;$hit -and $i -lt 24;$i++){
      if([System.Windows.Automation.Automation]::Compare($Match.Element,$hit)){return $true}
      $hit=[System.Windows.Automation.TreeWalker]::RawViewWalker.GetParent($hit)
    }
  } catch [System.Windows.Automation.ElementNotAvailableException] { return $false }
  return $false
}
function Click-Exact([System.Diagnostics.Process]$Process,[string[]]$Labels,[bool]$MenuLeaf=$false){
  $match=Wait-Condition {
    $a=Find-ExactButton $Process $Labels $MenuLeaf
    if(!$a){Record-HitDiagnostic $Process $Labels "not-visible";return $null}
    [PairedProofMouse]::FocusTarget($a.Hwnd,[uint32]$Process.Id)
    Start-Sleep -Milliseconds 180
    $b=Find-ExactButton $Process $Labels $MenuLeaf
    if(!$b -or $a.Hwnd -ne $b.Hwnd){Record-HitDiagnostic $Process $Labels "lost-after-focus" $b;return $null}
    if([Math]::Abs($a.Rect.X-$b.Rect.X) -gt 1 -or [Math]::Abs($a.Rect.Y-$b.Rect.Y) -gt 1 -or [Math]::Abs($a.Rect.Width-$b.Rect.Width) -gt 1 -or [Math]::Abs($a.Rect.Height-$b.Rect.Height) -gt 1){Record-HitDiagnostic $Process $Labels "moving-rect" $b;return $null}
    if(!(Test-ExactCenterHit $b)){Record-HitDiagnostic $Process $Labels "hit-mismatch" $b;return $null}
    return $b
  } 25 ('owned, hit-tested Unit '+($Labels -join '/'))
  $r=$match.Rect
  [PairedProofMouse]::Click($match.Hwnd,[uint32]$Process.Id,[int]($r.X+$r.Width/2),[int]($r.Y+$r.Height/2))
}
function Open-ExactLanPanel([System.Diagnostics.Process]$Process){
  $manage=@('软件管理 ▾','软件管理','Software ▾','Manage ▾','Manage')
  $lan=@('局域网网页版','LAN web version','LAN Web','LAN web')
  # Repeat the pure menu disclosure only if the requested item never appeared.
  # Never replay the LAN action, helper startup, card generation, or copy.
  # Fresh profile: the known same-name statusbar may be visible; it must never qualify.
  if(Find-ExactButton $Process $lan $true){throw 'Unexpected already-open exact Manage menu in fresh profile.'}
  Write-Host 'PASS same-name statusbar excluded before physical Manage disclosure.'
  $menuShown=$false
  for($attempt=1;$attempt -le 3 -and !$menuShown;$attempt++){
    Click-Exact $Process $manage
    $deadline=[DateTime]::UtcNow.AddSeconds(4)
    do{
      if(Find-ExactButton $Process $lan $true){$menuShown=$true;break}
      Start-Sleep -Milliseconds 175
    }while([DateTime]::UtcNow -lt $deadline)
  }
  if(!$menuShown){Record-HitDiagnostic $Process $lan 'missing-scoped-menu-leaf' $null $true;throw 'Actual Manage disclosure did not reveal a structurally scoped LAN item.'}
  $leaf=Find-ExactButton $Process $lan $true
  Record-HitDiagnostic $Process $lan 'scoped-menu-disclosed' $leaf
  try{Click-Exact $Process $lan $true}catch{Record-HitDiagnostic $Process $lan 'scoped-terminal-hit-timeout' (Find-ExactButton $Process $lan $true) $true;throw}
  $witness=@('隐藏面板，网页版服务继续运行','Hide the panel; the web service keeps running','应用设置','应用并启动','应用并刷新','Apply settings','Apply and start','Apply and refresh')
  $null=Wait-Condition {
    foreach($label in $witness){if(Find-ExactButton $Process @($label)){return $true}}
    return $false
  } 12 'normal LAN settings panel after the single physical LAN action'
  Write-Host 'PASS exact physical Manage menu and LAN panel postconditions.'
}
$profile=Join-Path $env:RUNNER_TEMP ('dkds-paired-production-profile-'+[Guid]::NewGuid().ToString('N'))
$process=$null
try {
  # Standard Electron accessibility startup only; no product debug endpoint,
  # no synthetic renderer events, no fixture/native authority flags.
  $process=Start-Process -FilePath $exe -ArgumentList @('--force-renderer-accessibility',('"--user-data-dir='+$profile+'"')) -WorkingDirectory ([IO.Path]::GetDirectoryName($exe)) -PassThru
  $null=Wait-Condition {$process.Refresh();if($process.HasExited){throw 'Main exited before window.'};return ($process.MainWindowHandle -ne [IntPtr]::Zero)} 30 'normal application window'
  if (@(OwnedHelper $process.Id).Count -ne 0 -or (Test-Path -LiteralPath $accountRoot)) { throw 'Helper/account started before explicit UI.' }
  Open-ExactLanPanel $process
  if (@(OwnedHelper $process.Id).Count -ne 0 -or (Test-Path -LiteralPath $accountRoot)) { throw 'Availability query started helper/account.' }
  Click-Exact $process @('跨电脑工程','Cross-computer project')
  $owned=Wait-Condition { $rows=@(OwnedHelper $process.Id); if($rows.Count -gt 1){throw 'Multiple helper children.'};if($rows.Count -eq 1){return $rows[0]};return $null } 10 'exact native helper child'
  if (Test-Path -LiteralPath $accountRoot) { throw 'Read-only Status created account.' }
  Write-Host 'PASS actual physical cross-PC panel starts one exact helper, no account yet.'
  Click-Exact $process @('生成配对卡','Generate pairing card')
  $null=Wait-Condition { Test-Path -LiteralPath (Join-Path $accountRoot 'mcp-device-key.dpapi') -PathType Leaf } 18 'explicit account initialization'
  try {
    $null=Wait-Condition { $null -ne (Find-ExactButton $process @('复制本机配对卡','Copy local pairing card')) } 12 'actual confirmed pairing card response'
  } catch {
    $observed=@(OwnedHelper $process.Id);$still=!!(Get-Process -Id $owned.ProcessId -ErrorAction SilentlyContinue)
    throw ('Account file created but actual pairing response not reflected; exact helper count='+$observed.Count+'; initial PID alive='+$still)
  }
  $after=@(OwnedHelper $process.Id)
  $still=!!(Get-Process -Id $owned.ProcessId -ErrorAction SilentlyContinue)
  if ($after.Count -ne 1 -or !$still -or $after[0].ProcessId -ne $owned.ProcessId -or $after[0].CreationDate -ne $owned.CreationDate) { throw ('Exact helper identity after confirmed response differs; count='+$after.Count+'; initial PID alive='+$still) }
  Write-Host 'PASS actual explicit Initialize response enables local pairing card; same exact helper PID/creation alive.'
  # No share/receive requested, no remotely exposed listener.
  $listeners=@(Get-NetTCPConnection -State Listen -ErrorAction Stop | Where-Object { $_.OwningProcess -eq $owned.ProcessId })
  if ($listeners.Count) { throw 'Unexpected listener after local account initialization.' }
  $process.Refresh()
  if (!$process.CloseMainWindow()) { throw 'Native main close request failed.' }
  if (!$process.WaitForExit(18000)) { throw 'Production application did not exit.' }
  $null=Wait-Condition { !(Get-Process -Id $owned.ProcessId -ErrorAction SilentlyContinue) } 8 'owned native helper exit'
  Write-Host 'PASS actual production Electron Unit: no startup helper/account, explicit panel Status owner handshake, explicit account init, no listener, exact helper exit.'
} finally {
  if ($process -and !$process.HasExited) { $process.CloseMainWindow()|Out-Null; if(!$process.WaitForExit(6000)){ Stop-Process -Id $process.Id -ErrorAction SilentlyContinue } }
}
