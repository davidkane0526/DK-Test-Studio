# Hosted unsigned diagnostic only. No signed helper, no instrument, no debug endpoint.
$ErrorActionPreference='Stop'
if([Environment]::OSVersion.Platform -ne [PlatformID]::Win32NT -or $env:RUNNER_ENVIRONMENT -cne 'github-hosted' -or $env:GITHUB_ACTIONS -cne 'true' -or $env:GITHUB_REF -cne 'refs/heads/feat/dkts-139-cold-lan-event-diagnostic'){throw 'Hosted diagnostic only.'}
if(Test-Path -LiteralPath 'C:\S4200'){throw 'No instrument environment.'}
$exe=[IO.Path]::GetFullPath((Join-Path $PWD 'dist/dkts-framework-staging/dist/win-unpacked/DK Test Studio.exe'))
if(!(Test-Path -LiteralPath $exe -PathType Leaf) -or (Test-Path -LiteralPath (Join-Path ([IO.Path]::GetDirectoryName($exe)) 'resources/dkds-native'))){throw 'Exact unsigned diagnostic app without helper required.'}
$eventFile=Join-Path $env:RUNNER_TEMP 'dkts-lan-cold-event-diagnostic.jsonl'
if(Test-Path -LiteralPath $eventFile){throw 'Fresh fixed event witness required.'}
New-Item -ItemType File -Path $eventFile|Out-Null
Add-Type -AssemblyName UIAutomationClient
Add-Type -AssemblyName UIAutomationTypes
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
 public static void Click(IntPtr hwnd,uint owner,int x,int y) {
  SetProcessDPIAware();uint pid;RECT r;
  if(hwnd==IntPtr.Zero||GetWindowThreadProcessId(hwnd,out pid)==0||pid!=owner||!IsWindowVisible(hwnd)||!GetWindowRect(hwnd,out r)||x<=r.L||x>=r.R||y<=r.T||y>=r.B)throw new InvalidOperationException("Exact owned visible target required.");
  for(int i=0;i<20&&GetForegroundWindow()!=hwnd;i++){SetForegroundWindow(hwnd);Thread.Sleep(100);}
  if(GetForegroundWindow()!=hwnd||!SetCursorPos(x,y))throw new InvalidOperationException("Exact owned foreground failed.");
  mouse_event(2,0,0,0,UIntPtr.Zero);mouse_event(4,0,0,0,UIntPtr.Zero);
 }
}
'@
[PairedProofMouse]::Prepare()
function Wait-Condition([scriptblock]$Predicate,[int]$Seconds,[string]$Phase){
  $end=[DateTime]::UtcNow.AddSeconds($Seconds)
  do { $result=& $Predicate; if($result){return $result}; Start-Sleep -Milliseconds 250 } while([DateTime]::UtcNow -lt $end)
  throw "Timed out waiting for $Phase."
}
function Find-ExactButton([System.Diagnostics.Process]$Process,[string[]]$Labels){
  $Process.Refresh()
  if ($Process.HasExited -or [IO.Path]::GetFullPath($Process.Path) -ine $exe) { throw 'Exact main process ended.' }
  $hwnd=$Process.MainWindowHandle
  if ($hwnd -eq [IntPtr]::Zero) {return $null}
  $root=[System.Windows.Automation.AutomationElement]::FromHandle($hwnd)
  if (!$root -or $root.Current.ProcessId -ne $Process.Id){return $null}
  $names=[System.Windows.Automation.Condition[]]@($Labels | ForEach-Object { [System.Windows.Automation.PropertyCondition]::new([System.Windows.Automation.AutomationElement]::NameProperty,$_) })
  $named=[System.Windows.Automation.OrCondition]::new($names)
  $button=[System.Windows.Automation.PropertyCondition]::new([System.Windows.Automation.AutomationElement]::ControlTypeProperty,[System.Windows.Automation.ControlType]::Button)
  $condition=[System.Windows.Automation.AndCondition]::new($named,$button)
  $items=$root.FindAll([System.Windows.Automation.TreeScope]::Descendants,$condition)
  $visible=@($items | Where-Object { !$_.Current.IsOffscreen -and $_.Current.IsEnabled -and $_.Current.Name -cin $Labels -and !$_.Current.BoundingRectangle.IsEmpty })
  if ($visible.Count -gt 1){throw 'Ambiguous exact Unit button.'}
  if ($visible.Count -eq 1){return @{Hwnd=$hwnd;Rect=$visible[0].Current.BoundingRectangle}}
  return $null
}
function Click-Exact([System.Diagnostics.Process]$Process,[string[]]$Labels){
  $match=Wait-Condition { Find-ExactButton $Process $Labels } 25 ('fixed Unit '+($Labels -join '/'))
  $r=$match.Rect
  Write-Host ('Fixed physical click '+($Labels -join '/')+' rect='+$r.X+','+$r.Y+','+$r.Width+','+$r.Height)
  [PairedProofMouse]::Click($match.Hwnd,[uint32]$Process.Id,[int]($r.X+$r.Width/2),[int]($r.Y+$r.Height/2))
}

$profile=Join-Path $env:RUNNER_TEMP ('dkts-cold-lan-event-profile-'+[Guid]::NewGuid().ToString('N'))
$process=$null
try{
 $process=Start-Process -FilePath $exe -ArgumentList @('--force-renderer-accessibility',('"--user-data-dir='+$profile+'"')) -WorkingDirectory ([IO.Path]::GetDirectoryName($exe)) -PassThru
 $null=Wait-Condition {$process.Refresh();if($process.HasExited){throw 'Actual diagnostic main exited.'};return ($process.MainWindowHandle -ne [IntPtr]::Zero)} 30 'normal application window'
 Click-Exact $process @('软件管理 ▾','软件管理','Manage ▾','Manage')
 Click-Exact $process @('局域网网页版','LAN Web','LAN web')
 Start-Sleep -Milliseconds 4000
 $basic=@('应用设置','应用并启动','应用并刷新','Apply settings','Apply and start','Apply and refresh','隐藏到状态栏','隐藏面板，网页版服务继续运行')
 $ownerRoot=[System.Windows.Automation.AutomationElement]::FromHandle($process.MainWindowHandle)
 foreach($label in $basic){
   $query=[System.Windows.Automation.PropertyCondition]::new([System.Windows.Automation.AutomationElement]::NameProperty,$label)
   $items=$ownerRoot.FindAll([System.Windows.Automation.TreeScope]::Descendants,$query)
   $visible=@($items|Where-Object{!$_.Current.IsOffscreen}).Count
   Write-Host ('Fixed actual basic LAN witness '+$label+' count='+$items.Count+' visible='+$visible)
 }
}finally{
 if($process -and !$process.HasExited){$process.CloseMainWindow()|Out-Null;if(!$process.WaitForExit(6000)){Stop-Process -Id $process.Id -ErrorAction SilentlyContinue}}
 $lines=@(Get-Content -LiteralPath $eventFile|Where-Object{$_ -match '^DKTS_LAN_DIAG \{' }|Select-Object -First 32)
 foreach($line in $lines){Write-Host $line}
 if(!$lines.Count){throw 'No fixed renderer event witness emitted.'}
}
