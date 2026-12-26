param([Parameter(Mandatory)][string]$Installer,[Parameter(Mandatory)][string]$CoreRoot,[Parameter(Mandatory)][string]$Evidence)
$ErrorActionPreference='Stop'
$PSNativeCommandUseErrorActionPreference=$true
if(!$IsWindows -or $env:GITHUB_ACTIONS -cne 'true' -or $env:RUNNER_ENVIRONMENT -cne 'github-hosted' -or $env:GITHUB_REPOSITORY -cne 'davidkane0526/DK-Test-Studio' -or !$env:RUNNER_TEMP){throw 'Disposable hosted Windows only.'}
$prefix=[IO.Path]::GetFullPath($env:RUNNER_TEMP)+[IO.Path]::DirectorySeparatorChar
$installerPath=(Resolve-Path -LiteralPath $Installer).Path
if(!$installerPath.StartsWith($prefix,[StringComparison]::OrdinalIgnoreCase) -or !([IO.Path]::GetFullPath($Evidence)).StartsWith($prefix,[StringComparison]::OrdinalIgnoreCase)){throw 'Exact proof-only candidate and evidence must be disposable'}
$root=Join-Path $env:RUNNER_TEMP ('dkts-python-candidate-ui-'+[Guid]::NewGuid().ToString('N'));$install=Join-Path $root 'installed'
$roaming=Join-Path $root 'roaming';$local=Join-Path $root 'local';$profile=Join-Path $root 'profile';$out=Join-Path $Evidence 'native-verified-python'
New-Item -ItemType Directory -Path @($root,$roaming,$local,$profile,$out)|Out-Null
$saved=@{};foreach($key in @('APPDATA','LOCALAPPDATA','WEBVIEW2_USER_DATA_FOLDER','WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS')){$saved[$key]=[Environment]::GetEnvironmentVariable($key,'Process')}
$env:APPDATA=$roaming;$env:LOCALAPPDATA=$local;$env:WEBVIEW2_USER_DATA_FOLDER=$profile
Remove-Item Env:WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS -ErrorAction SilentlyContinue
$exe=Join-Path $install 'dkds-tauri-desktop.exe';$process=$null
try{
 $p=Start-Process -FilePath $installerPath -ArgumentList @('/S',"/D=$install") -PassThru -Wait
 if($p.ExitCode -ne 0 -or !(Test-Path -LiteralPath $exe -PathType Leaf)){throw 'Unsigned exact product candidate installation failed'}
 Get-Process|Where-Object{try{$_.Path -ieq $exe}catch{$false}}|ForEach-Object{$_.Kill();$_.WaitForExit()}
 $verify=(Resolve-Path -LiteralPath (Join-Path $CoreRoot 'scripts/tauri-preview-python-resource.cjs')).Path
 node $verify verify $install
 if($LASTEXITCODE -ne 0){throw 'Actual installed candidate exact compiler inventory failed'}
 $process=Start-Process -FilePath $exe -WorkingDirectory $install -PassThru
 pwsh -NoLogo -NoProfile -File (Join-Path $PSScriptRoot 'ProbeVerifiedPythonCta.ps1') -OwnerPid $process.Id -Out $out
 if($LASTEXITCODE -ne 0){throw 'Actual installed native verified Python availability proof failed'}
}finally{
 if($process -and !$process.HasExited -and $process.Path -ieq $exe){$process.Kill();$process.WaitForExit()}
 foreach($key in $saved.Keys){[Environment]::SetEnvironmentVariable($key,$saved[$key],'Process')}
}
