# Hosted-only read-only diagnostics of exact retained signed DKTS .139 package.
$ErrorActionPreference='Stop'
$PSNativeCommandUseErrorActionPreference=$true
if(!$IsWindows -or $env:RUNNER_ENVIRONMENT -cne 'github-hosted' -or $env:GITHUB_ACTIONS -cne 'true' -or $env:GITHUB_REF -cne 'refs/heads/feat/dkts-139-native-owner-stable-diagnostic'){throw 'Exact hosted diagnostic only.'}
foreach($name in @('WINDOWS_SIGNING_PFX','WINDOWS_SIGNING_PASSWORD','CSC_LINK','CSC_KEY_PASSWORD','WIN_CSC_LINK','WIN_CSC_KEY_PASSWORD','CSC_KEY_LINK')){if([Environment]::GetEnvironmentVariable($name)){throw 'No signing credentials.'}}
$workspace=$PWD.Path
$stage=Join-Path $workspace 'dist/dkts-framework-staging'
$archive=Join-Path $workspace 'dist/paired-release-input/paired-app-stage.zip'
$signed=Join-Path $workspace 'dist/paired-native-signed/dkds-paired-project-host.exe'
if((Get-FileHash -LiteralPath $archive -Algorithm SHA256).Hash.ToLowerInvariant() -cne '766a7e0b721100aae8687c0593385ea519dc943cc0aa70335a55c02e80845f95' -or (Get-FileHash -LiteralPath $signed -Algorithm SHA256).Hash.ToLowerInvariant() -cne '7c2869161b3118f3dabec313d61fe394e25e662bbae25d9e80229c80e1eaaf9a'){throw 'Exact retained immutable app/helper artifact required.'}
$root=Join-Path $env:RUNNER_TEMP ('dkts-139-stable-retained-owner-'+[Guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $root|Out-Null
# Native UIA constructor preflight in the same PowerShell 5.1 host, before
# any costly package repack. No packaged process or user profile opened.
$preflight=Join-Path $root 'uia-condition-preflight.ps1'
@'
$ErrorActionPreference='Stop'
Add-Type -AssemblyName UIAutomationClient
Add-Type -AssemblyName UIAutomationTypes
$names=[System.Windows.Automation.Condition[]]@([System.Windows.Automation.PropertyCondition]::new([System.Windows.Automation.AutomationElement]::NameProperty,'one'))
$named=if($names.Count -eq 1){$names[0]}else{[System.Windows.Automation.OrCondition]::new($names)}
if($named -isnot [System.Windows.Automation.PropertyCondition]){throw 'Exact one-name condition refused.'}
$names=[System.Windows.Automation.Condition[]]@([System.Windows.Automation.PropertyCondition]::new([System.Windows.Automation.AutomationElement]::NameProperty,'one'),[System.Windows.Automation.PropertyCondition]::new([System.Windows.Automation.AutomationElement]::NameProperty,'two'))
$named=if($names.Count -eq 1){$names[0]}else{[System.Windows.Automation.OrCondition]::new($names)}
if($named -isnot [System.Windows.Automation.OrCondition]){throw 'Exact multiple-name condition refused.'}
Write-Host 'PASS actual UIAutomation single and multiple name condition constructors.'
'@|Set-Content -LiteralPath $preflight -Encoding utf8
$preflightHost=Join-Path $env:SystemRoot 'System32/WindowsPowerShell/v1.0/powershell.exe'
& $preflightHost -NoProfile -NonInteractive -File $preflight
Push-Location $stage
try {
 $seven='C:\Program Files\7-Zip\7z.exe'
 & $seven x -y -bso0 -bsp0 '-odist' $archive
 $seal=Get-Content -Raw 'dist/paired-helper-seal.json'|ConvertFrom-Json
 if($seal.schema -ne 2 -or $seal.productFamily -cne 'dkts' -or $seal.appId -cne 'studio.dk.test' -or $seal.parentSha256 -cne '668cb98dbab5d6c54839ff048a193e215701c78f6efef3db486d11a31d247f8d' -or $seal.asarSha256 -cne '099b7fdd6ca70e8ad0379ff36e170a716ce6f216d4eba9ecdac16ead8a446857' -or (Get-FileHash -LiteralPath 'dist/paired-helper-build-info.json' -Algorithm SHA256).Hash.ToLowerInvariant() -cne '8ec3b836aace54d0ade0b9d4e1360ca1b9af5d1ba0f89f4b7040d78bab589cb5'){throw 'Exact retained DKTS seal mismatch.'}
 Copy-Item -LiteralPath 'dist/paired-helper-build-info.json' -Destination 'build-info.json'
 New-Item -ItemType Directory -Path 'dist/paired-helper-build'|Out-Null
 Copy-Item -LiteralPath $signed -Destination 'dist/paired-helper-build/dkds-paired-project-host.exe'
 node tools/windows/prepare-paired-helper-package.js stage
 $exe=(Get-Item -LiteralPath 'dist/win-unpacked/DK Test Studio.exe').FullName
 $asar=(Get-Item -LiteralPath 'dist/win-unpacked/resources/app.asar').FullName
 # Reproduce the exact original packaging and both extraction workloads
 # before the first physical launch. No Electron/RunAsNode prewarm.
 node tools/windows/prepare-paired-helper-package.js repack
 # DKTS has a single V/a product naming contract (portable does not include
 # "Portable" in its name). Verify both extracted exact x64 payloads.
 $payloadRoot=Join-Path $env:RUNNER_TEMP ('dkts-final-paired-payloads-'+[Guid]::NewGuid().ToString('N'))
 New-Item -ItemType Directory -Path $payloadRoot |Out-Null
 $names=@(@{kind='portable';name=('DKTS-Windows-V'+$env:DKTS_APP_VERSION+'-a'+$env:DKTS_BUILD_NUMBER+'.exe')},@{kind='setup';name=('DKTS-Windows-Setup-V'+$env:DKTS_APP_VERSION+'-a'+$env:DKTS_BUILD_NUMBER+'.exe')})
 $assets=@(Get-ChildItem -LiteralPath dist -File -Filter '*.exe')
 if($assets.Count -ne 2){throw 'Expected exact two repacked DKTS Windows EXEs.'}
 foreach($entry in $names){
  $asset=Join-Path $PWD ('dist/'+$entry.name)
  if(!(Test-Path -LiteralPath $asset -PathType Leaf)){throw 'Expected DKTS version/build artifact missing.'}
  $outer=Join-Path $payloadRoot ('outer-'+$entry.kind);$inner=Join-Path $payloadRoot ('inner-'+$entry.kind)
  New-Item -ItemType Directory -Path $outer,$inner|Out-Null
  & $seven x -y -bso0 -bsp0 ("-o"+$outer) $asset
  $package=@(Get-ChildItem -LiteralPath $outer -Recurse -File|Where-Object{$_.Name -ceq 'app-64.7z'})
  if($package.Count -ne 1){throw 'Expected exact x64 embedded archive.'}
  & $seven x -y -bso0 -bsp0 ("-o"+$inner) $package[0].FullName
  $env:DKDS_FINAL_PAIRED_PAYLOAD=$inner
  node -e "const fs=require('node:fs'),p=require('./tools/windows/prepare-paired-helper-package'),record=JSON.parse(fs.readFileSync('dist/paired-helper-stage.json'));const helper=p.verifyStage(process.env.DKDS_FINAL_PAIRED_PAYLOAD,record);p.verifyEmbeddedSeal(helper,record.seal);"
  Write-Host ('PASS exact signed branded native payload '+$entry.kind)
 }
 # Keep actual physical smoke unchanged except diagnostic-only bounded
 # logging on the precise missing-button catch; no renderer injection.
 $source=(Get-Content -Raw -LiteralPath 'tools/windows/test-paired-native-owner.ps1').Replace("`r`n","`n").Replace("`r","`n")
 $conditionAnchor='  $named=[System.Windows.Automation.OrCondition]::new($names)'
 $conditionExact='  $named=if($names.Count -eq 1){$names[0]}else{[System.Windows.Automation.OrCondition]::new($names)}'
 if([regex]::Matches($source,[regex]::Escape($conditionAnchor)).Count -ne 1){throw 'Exact UIA name condition seam changed.'}
 $source=$source.Replace($conditionAnchor,$conditionExact)
 $clickAnchor=@'
function Click-Exact([System.Diagnostics.Process]$Process,[string[]]$Labels){
  $match=Wait-Condition { Find-ExactButton $Process $Labels } 25 ('fixed Unit '+($Labels -join '/'))
  $r=$match.Rect
  [PairedProofMouse]::Click($match.Hwnd,[uint32]$Process.Id,[int]($r.X+$r.Width/2),[int]($r.Y+$r.Height/2))
}
'@
 $clickStable=@'
function Click-Exact([System.Diagnostics.Process]$Process,[string[]]$Labels){
  $match=Wait-Condition {
    $first=Find-ExactButton $Process $Labels
    if(!$first){return $null}
    Start-Sleep -Milliseconds 200
    $second=Find-ExactButton $Process $Labels
    if(!$second -or $first.Hwnd -ne $second.Hwnd){return $null}
    $a=$first.Rect;$b=$second.Rect
    if([Math]::Abs($a.X-$b.X) -gt 1 -or [Math]::Abs($a.Y-$b.Y) -gt 1 -or [Math]::Abs($a.Width-$b.Width) -gt 1 -or [Math]::Abs($a.Height-$b.Height) -gt 1){return $null}
    return $second
  } 25 ('stable fixed Unit '+($Labels -join '/'))
  $r=$match.Rect
  [PairedProofMouse]::Click($match.Hwnd,[uint32]$Process.Id,[int]($r.X+$r.Width/2),[int]($r.Y+$r.Height/2))
}
'@
 $clickAnchor=$clickAnchor.Replace("`r`n","`n").Replace("`r","`n");$clickStable=$clickStable.Replace("`r`n","`n").Replace("`r","`n")
 if([regex]::Matches($source,[regex]::Escape($clickAnchor)).Count -ne 1){throw 'Exact physical click seam changed.'}
 $source=$source.Replace($clickAnchor,$clickStable)
 $lanAnchor=@'
  Click-Exact $process @('软件管理 ▾','软件管理','Manage ▾','Manage')
  Click-Exact $process @('局域网网页版','LAN Web','LAN web')
'@
 $lanStable=@'
  $lanSettings=@('应用设置','应用并启动','应用并刷新','Apply settings','Apply Settings','Apply and start','Apply and refresh','隐藏面板，网页版服务继续运行','Hide panel, keep web service running')
  function Find-LanPanelWitness([System.Diagnostics.Process]$Process,[string[]]$Labels){
    foreach($label in $Labels){if(Find-ExactButton $Process @($label)){return $true}}
    return $false
  }
  $lanMenu=@('局域网网页版','LAN Web','LAN web')
  $manage=@('软件管理 ▾','软件管理','Manage ▾','Manage')
  $opened=$false
  for($attempt=1;$attempt -le 3;$attempt++){
    if(Find-LanPanelWitness $process $lanSettings){$opened=$true;break}
    if(!(Find-ExactButton $process $lanMenu)){Click-Exact $process $manage}
    Click-Exact $process $lanMenu
    $deadline=[DateTime]::UtcNow.AddSeconds(5)
    do{
      if(Find-LanPanelWitness $process $lanSettings){$opened=$true;break}
      Start-Sleep -Milliseconds 250
    }while([DateTime]::UtcNow -lt $deadline)
    if($opened){Write-Host ('PASS actual basic LAN settings panel visible after stable physical attempt '+$attempt);break}
    Write-Host ('Basic LAN settings panel absent after physical attempt '+$attempt)
  }
  if(!$opened){throw 'Physical LAN panel did not open after bounded stable clicks.'}
'@
 $lanAnchor=$lanAnchor.Replace("`r`n","`n").Replace("`r","`n");$lanStable=$lanStable.Replace("`r`n","`n").Replace("`r","`n")
 if([regex]::Matches($source,[regex]::Escape($lanAnchor)).Count -ne 1){throw 'Exact LAN navigation seam changed.'}
 $source=$source.Replace($lanAnchor,$lanStable)
 $anchor='Click-Exact $process @(''跨电脑工程'',''Cross-computer project'')'
 if([regex]::Matches($source,[regex]::Escape($anchor)).Count -ne 1){throw 'Exact physical diagnostic seam changed.'}
 $probe=@'
try { Click-Exact $process @('跨电脑工程','Cross-computer project') }
catch {
  $process.Refresh()
  if(!$process.HasExited -and $process.MainWindowHandle -ne [IntPtr]::Zero){
    $rootElement=[System.Windows.Automation.AutomationElement]::FromHandle($process.MainWindowHandle)
    $rect=$rootElement.Current.BoundingRectangle
    Write-Host ('Fixed actual window rectangle: '+[string]$rect.X+','+[string]$rect.Y+','+[string]$rect.Width+','+[string]$rect.Height+'; title brand='+[string]($process.MainWindowTitle.Contains('DK Test Studio')))
    foreach($label in @('跨电脑工程','Cross-computer project','局域网网页版','LAN Web','LAN web','应用设置','应用并启动','应用并刷新','Apply settings','Apply and start','Apply and refresh','隐藏面板，网页版服务继续运行','停止服务','Stop service','换一个 Key','网页版模式','Web mode','复制地址','隐藏到状态栏','服务设置')){
      $query=[System.Windows.Automation.PropertyCondition]::new([System.Windows.Automation.AutomationElement]::NameProperty,$label)
      $items=$rootElement.FindAll([System.Windows.Automation.TreeScope]::Descendants,$query)
      $geometry=@($items|Select-Object -First 8|ForEach-Object{$r=$_.Current.BoundingRectangle;@{offscreen=$_.Current.IsOffscreen;enabled=$_.Current.IsEnabled;x=[int]$r.X;y=[int]$r.Y;width=[int]$r.Width;height=[int]$r.Height;type=$_.Current.ControlType.ProgrammaticName}})
      Write-Host ('Fixed UIA '+$label+' count='+$items.Count+' geometry='+($geometry|ConvertTo-Json -Compress))
    }
  }
  throw
}
'@
 $source=$source.Replace($anchor,$probe)
 $launchAnchor='-WorkingDirectory ([IO.Path]::GetDirectoryName($exe)) -PassThru'
 if([regex]::Matches($source,[regex]::Escape($launchAnchor)).Count -ne 1){throw 'Exact physical launch seam changed.'}
 $source=$source.Replace($launchAnchor,'-WorkingDirectory ([IO.Path]::GetDirectoryName($exe)) -RedirectStandardOutput $env:DKTS_DIAG_STDOUT -RedirectStandardError $env:DKTS_DIAG_STDERR -PassThru')
 $diagnostic=Join-Path $root 'physical-owner-diagnostic.ps1'
 [IO.File]::WriteAllText($diagnostic,$source,[Text.UTF8Encoding]::new($true))
 $env:DKTS_DIAG_STDOUT=Join-Path $root 'app-stdout.txt'
 $env:DKTS_DIAG_STDERR=Join-Path $root 'app-stderr.txt'
 $env:ELECTRON_ENABLE_LOGGING='1'
 $ps=Join-Path $env:SystemRoot 'System32/WindowsPowerShell/v1.0/powershell.exe'
 try{& $ps -NoProfile -NonInteractive -File $diagnostic -ExecutablePath $exe}
 finally{
  foreach($log in @($env:DKTS_DIAG_STDOUT,$env:DKTS_DIAG_STDERR)){
   if(Test-Path -LiteralPath $log){$text=Get-Content -Raw -LiteralPath $log;Write-Host ('Fixed native diagnostic classes: paired IPC='+([regex]::Matches($text,'pairedNative:project').Count)+'; primary-owner='+([regex]::Matches($text,'主窗口').Count)+'; native-helper='+([regex]::Matches($text,'本机配对助手').Count))}
  }
 }
}finally{Pop-Location}
