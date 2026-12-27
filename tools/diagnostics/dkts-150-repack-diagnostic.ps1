# Exact hosted signed DKTS fixed two native members, real owner smoke and final outer packages.
# Outer signer is the existing separate trusted publisher. No credentials here.
$ErrorActionPreference='Stop'
$PSNativeCommandUseErrorActionPreference=$true
if($env:GITHUB_ACTIONS -ne 'true' -or $env:RUNNER_ENVIRONMENT -cne 'github-hosted' -or !$env:RUNNER_TEMP -or $env:GITHUB_REPOSITORY -cne 'davidkane0526/DK-Test-Studio' -or $env:GITHUB_REF -cne 'refs/heads/audit/dkts-150-uia-hit'){throw 'Disposable hosted DKTS diagnostic branch required; never a release.'}
foreach($name in @('WINDOWS_SIGNING_PFX','WINDOWS_SIGNING_PASSWORD','CSC_LINK','CSC_KEY_PASSWORD','WIN_CSC_LINK','WIN_CSC_KEY_PASSWORD','CSC_KEY_LINK')){if([Environment]::GetEnvironmentVariable($name)){throw 'Signing credentials must not reach repack.'}}
$workspace=$PWD.Path
$stage=Join-Path $workspace 'dist/dkts-framework-staging'
$productPin=Get-Content -Raw (Join-Path $workspace 'tools/dkds-pin.json')|ConvertFrom-Json
if($productPin.repository -cne 'davidkane0526/DK-Data-Studio' -or $productPin.branch -cne 'main' -or $productPin.commit -cnotmatch '^[a-f0-9]{40}$' -or $productPin.sourceTreeSha256 -cnotmatch '^[a-f0-9]{64}$'){throw 'Exact recorded Core pin required.'}
$metadata=Get-Content -Raw (Join-Path $stage 'DKTS_FRAMEWORK_STAGING.json')|ConvertFrom-Json
if($metadata.appId -cne 'studio.dk.test' -or $metadata.pairedNativeProductFamily -cne 'dkts' -or $metadata.smbPickerNativeProductFamily -cne 'dkts' -or -not $metadata.upstream.verified -or $metadata.upstream.commit -cne $productPin.commit -or $metadata.upstream.sourceTreeSha256 -cne $productPin.sourceTreeSha256 -or $metadata.dktsVersion -cne $env:DKTS_APP_VERSION -or $metadata.buildId -cne ('a'+$env:DKTS_BUILD_NUMBER)){throw 'Exact DKTS staged identity required.'}
$input=Join-Path $workspace 'dist/paired-release-input'
$archive=Join-Path $input 'paired-app-stage.zip'
$report=Join-Path $input 'report.json'
$incoming=Join-Path $workspace 'dist/paired-native-signed/dkds-paired-project-host.exe'
$smbIncoming=Join-Path $workspace 'dist/paired-native-signed/dkds-smb-picker-host.exe'
if(@(Get-ChildItem -LiteralPath (Split-Path $incoming) -Force).Count -ne 2){throw 'Expected only the two fixed signed native helpers.'}
foreach($item in @(@{path=$archive;value=$env:EXPECTED_APP_ARCHIVE_SHA256},@{path=$report;value=$env:EXPECTED_REPORT_SHA256},@{path=$incoming;value=$env:EXPECTED_SIGNED_SHA256},@{path=$smbIncoming;value=$env:EXPECTED_SMB_PICKER_SIGNED_SHA256})){
 if(!(Test-Path -LiteralPath $item.path -PathType Leaf) -or ((Get-Item -LiteralPath $item.path).Attributes -band [IO.FileAttributes]::ReparsePoint) -or $item.value -cnotmatch '^[a-f0-9]{64}$' -or (Get-FileHash -LiteralPath $item.path -Algorithm SHA256).Hash.ToLowerInvariant() -cne $item.value){throw 'Exact inter-job artifact mismatch.'}
}
Push-Location $stage
try{
 if((Test-Path -LiteralPath 'dist/win-unpacked') -or (Test-Path -LiteralPath 'dist/paired-helper-seal.json') -or (Test-Path -LiteralPath 'dist/smb-picker-seal.json') -or (Test-Path -LiteralPath 'dist/smb-picker-stage.json') -or (Test-Path -LiteralPath 'build-info.json')){throw 'Fresh staged repack required.'}
 $seven='C:\Program Files\7-Zip\7z.exe'
 & $seven x -y -bso0 -bsp0 '-odist' $archive
 $seal=Get-Content -Raw 'dist/paired-helper-seal.json'|ConvertFrom-Json
 $original='dist/paired-helper-build-info.json'
 if($seal.schema -ne 2 -or $seal.productFamily -cne 'dkts' -or $seal.appId -cne 'studio.dk.test' -or $seal.parentSha256 -cne $env:EXPECTED_PARENT_SHA256 -or $seal.asarSha256 -cne $env:EXPECTED_ASAR_SHA256 -or $seal.productVersion -cne $env:DKTS_APP_VERSION -or (Get-FileHash -LiteralPath $original -Algorithm SHA256).Hash.ToLowerInvariant() -cne $env:EXPECTED_METADATA_SHA256){throw 'Exact signed DKTS sealed package metadata mismatch.'}
 $smbSealPath='dist/smb-picker-seal.json'
 if($env:EXPECTED_SMB_SEAL_SHA256 -cnotmatch '^[a-f0-9]{64}$' -or (Get-FileHash -LiteralPath $smbSealPath -Algorithm SHA256).Hash.ToLowerInvariant() -cne $env:EXPECTED_SMB_SEAL_SHA256){throw 'Exact independent SMB picker seal artifact mismatch.'}
 $smbSeal=Get-Content -Raw $smbSealPath|ConvertFrom-Json
 if($smbSeal.schema -ne 1 -or $smbSeal.role -cne 'smb-picker-host-v1' -or $smbSeal.productFamily -cne 'dkts' -or $smbSeal.appId -cne 'studio.dk.test' -or $smbSeal.productVersion -cne $env:DKTS_APP_VERSION -or $smbSeal.parentExe -cne 'DK Test Studio.exe' -or $smbSeal.parentSha256 -cne $seal.parentSha256 -or $smbSeal.asarSha256 -cne $seal.asarSha256 -or $smbSeal.helperRelative -cne 'resources/dkds-native/dkds-smb-picker-host.exe' -or $smbSeal.signerThumbprint -cne $seal.signerThumbprint){throw 'Exact independent DKTS SMB picker seal mismatch.'}
 Copy-Item -LiteralPath $original -Destination 'build-info.json'
 New-Item -ItemType Directory -Path 'dist/paired-helper-build' |Out-Null
 Copy-Item -LiteralPath $incoming -Destination 'dist/paired-helper-build/dkds-paired-project-host.exe'
 node tools/windows/prepare-paired-helper-package.js stage
 New-Item -ItemType Directory -Path 'dist/smb-picker-build' |Out-Null
 Copy-Item -LiteralPath $smbIncoming -Destination 'dist/smb-picker-build/dkds-smb-picker-host.exe'
 node tools/windows/prepare-smb-picker-package.js stage
 node tools/windows/prepare-paired-helper-package.js repack
 node tools/windows/prepare-smb-picker-package.js verify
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
  node -e "const fs=require('node:fs'),p=require('./tools/windows/prepare-paired-helper-package'),record=JSON.parse(fs.readFileSync('dist/paired-helper-stage.json'));p.verifyStage(process.env.DKDS_FINAL_PAIRED_PAYLOAD,record);p.verifyEmbeddedSeal(process.env.DKDS_FINAL_PAIRED_PAYLOAD,record);"
  node -e "const fs=require('node:fs'),p=require('./tools/windows/prepare-smb-picker-package'),r=JSON.parse(fs.readFileSync('dist/smb-picker-stage.json')),s=JSON.parse(fs.readFileSync('dist/paired-helper-seal.json')),first=JSON.parse(fs.readFileSync('dist/paired-helper-stage.json'));p.verifySignedStage(process.env.DKDS_FINAL_PAIRED_PAYLOAD,r,s,first).catch(error=>{console.error(error.message);process.exitCode=1;});"
  Write-Host ('PASS exact signed branded paired host and independent SMB picker payload '+$entry.kind)
 }
 $runtime=Join-Path $PWD 'dist/win-unpacked/DK Test Studio.exe'
 $ps=Join-Path $env:SystemRoot 'System32/WindowsPowerShell/v1.0/powershell.exe'
 & $ps -NoProfile -NonInteractive -File (Join-Path $workspace "tools/diagnostics/dkts-150-owner-hit.ps1") -ExecutablePath $runtime
 & $ps -NoProfile -NonInteractive -File tools/windows/test-smb-picker-owner.ps1 -ExecutablePath $runtime
 if($LASTEXITCODE -ne 0){throw 'Actual signed branded SMB owner proof failed.'}
}finally{Pop-Location}
