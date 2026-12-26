param([Parameter(Mandatory)][string]$CoreRoot,[Parameter(Mandatory)][string]$Evidence)
$ErrorActionPreference='Stop'
$PSNativeCommandUseErrorActionPreference=$true
if(!$IsWindows -or $env:GITHUB_ACTIONS -cne 'true' -or $env:RUNNER_ENVIRONMENT -cne 'github-hosted' -or $env:GITHUB_REPOSITORY -cne 'davidkane0526/DK-Test-Studio' -or !$env:RUNNER_TEMP){throw 'Disposable hosted Windows only.'}
$prefix=[IO.Path]::GetFullPath($env:RUNNER_TEMP)+[IO.Path]::DirectorySeparatorChar
if(!([IO.Path]::GetFullPath($Evidence)).StartsWith($prefix,[StringComparison]::OrdinalIgnoreCase)){throw 'Disposable evidence path required'}
$verify=(Resolve-Path (Join-Path $CoreRoot 'scripts/tauri-preview-python-resource.cjs')).Path
$root=Join-Path $env:RUNNER_TEMP ('old-signed-python-resource-audit-'+[Guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $root|Out-Null
$rows=@(
 @{id='core-0.1.52';url='https://github.com/davidkane0526/DK-Data-Studio/releases/download/dkds-tauri-preview-v0.1.52/DK-Data-Studio-Tauri-Preview-Setup-0.1.52-x64.exe';hash='ac5b9f6856ef615c3d1896be2223105d020ed086cb370e8f4b99f268274ccf8c';size=21365971;exe='dkds-tauri-desktop.exe';expected=$true},
 @{id='dkts-tauri-0.3.174';url='https://github.com/davidkane0526/DK-Test-Studio/releases/download/dkts-tauri-preview-v0.3.174/DK-Test-Studio-Tauri-Preview-Setup-0.3.174-x64.exe';hash='cd0b2765c28ad97daaea6fa65c6075c3dfdc61f4901cdce8100e2ca3fd476d9c';size=13155112;exe='dkds-tauri-desktop.exe';expected=$false},
 @{id='dkts-electron-0.3.142';url='https://github.com/davidkane0526/DK-Test-Studio/releases/download/dkts-v0.3.142-a604/DKTS-Windows-Setup-V0.3.142-a604.exe';hash='7a4882e5cc0588fdf5d87fabae6b5a9639c593be710957353a41fc1b891b51e5';size=112166344;exe='DK Test Studio.exe';expected=$false}
)
$results=@()
foreach($row in $rows){
 $slot=Join-Path $root $row.id;$install=Join-Path $slot 'installed';$setup=Join-Path $slot 'Setup.exe'
 $roaming=Join-Path $slot 'roaming';$local=Join-Path $slot 'local';$profile=Join-Path $slot 'profile'
 New-Item -ItemType Directory -Path @($slot,$roaming,$local,$profile)|Out-Null
 Invoke-WebRequest -Uri $row.url -OutFile $setup -UseBasicParsing
 if((Get-Item -LiteralPath $setup).Length -ne $row.size -or (Get-FileHash -LiteralPath $setup -Algorithm SHA256).Hash.ToLowerInvariant() -cne $row.hash){throw 'Exact immutable installed-resource comparison pin mismatch'}
 $saved=@{};foreach($key in @('APPDATA','LOCALAPPDATA','WEBVIEW2_USER_DATA_FOLDER','WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS')){$saved[$key]=[Environment]::GetEnvironmentVariable($key,'Process')}
 $env:APPDATA=$roaming;$env:LOCALAPPDATA=$local;$env:WEBVIEW2_USER_DATA_FOLDER=$profile
 Remove-Item Env:WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS -ErrorAction SilentlyContinue
 $ownerExe=Join-Path $install $row.exe
 try{
  $p=Start-Process -FilePath $setup -ArgumentList @('/S',"/D=$install") -PassThru -Wait
  if($p.ExitCode -ne 0 -or !(Test-Path -LiteralPath $ownerExe -PathType Leaf)){throw 'Installed public product did not materialize at exact disposable path'}
  # The installer may launch its own executable. We never launch a compiler or
  # query PATH. Retire only any exact instance belonging to the new install.
  Get-Process|Where-Object{try{$_.Path -ieq $ownerExe}catch{$false}}|ForEach-Object{$_.Kill();$_.WaitForExit()}
  $folder=Join-Path $install 'dkds-python-embed'
  $exists=Test-Path -LiteralPath $folder -PathType Container
  $exactFiles=@(Get-ChildItem -LiteralPath $install -File -Recurse|Where-Object {$_.Name -in @('python.exe','python3.dll','python314.dll','python314.zip','python314._pth')}|ForEach-Object {[IO.Path]::GetRelativePath($install,$_.FullName)})
  if($row.expected){
   if(!$exists){throw 'Exact public Core package lost sealed Python resource folder'}
   node $verify verify $install
   if($LASTEXITCODE -ne 0){throw 'Exact installed Core resource inventory verification failed'}
  }elseif($row.id -eq 'dkts-tauri-0.3.174'){
   if($exists -or $exactFiles.Count -ne 0){throw 'Old branded Tauri package unexpectedly contains the exact embedded compiler resource or files; reassess root cause'}
  }
  # Electron intentionally uses a host interpreter in its current source.
  # Report any bundled interpreter files observed without probing PATH.
  $result=[ordered]@{id=$row.id;setupBytes=$row.size;setupSHA256=$row.hash;sealedFolder=$exists;exactInterpreterFiles=$exactFiles;inventoryVerified=[bool]$row.expected;hostPythonProbed=$false}
  $results+=$result
  Write-Host ("PASS actual installed read-only resource audit " + ($result|ConvertTo-Json -Depth 5 -Compress))
 }finally{
  Get-Process|Where-Object{try{$_.Path -ieq $ownerExe}catch{$false}}|ForEach-Object{$_.Kill();$_.WaitForExit()}
  foreach($key in $saved.Keys){[Environment]::SetEnvironmentVariable($key,$saved[$key],'Process')}
 }
}
$results|ConvertTo-Json -Depth 6|Set-Content -LiteralPath (Join-Path $Evidence 'old-signed-resource-audit.json') -Encoding utf8
Write-Host 'PASS official .52 installed exact sealed compiler; .174 lacks sealed files, Electron bundle separately inventoried. No user Python or external host PATH probed.'
