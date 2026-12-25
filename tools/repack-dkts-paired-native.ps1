# Exact hosted signed DKTS inner helper staging, real owner smoke and final outer packages.
# Outer signer is the existing separate trusted publisher. No credentials here.
$ErrorActionPreference='Stop'
$PSNativeCommandUseErrorActionPreference=$true
if($env:GITHUB_ACTIONS -ne 'true' -or !$env:RUNNER_TEMP -or $env:GITHUB_REF -cne 'refs/heads/main'){throw 'Trusted hosted DKTS main repack required.'}
foreach($name in @('WINDOWS_SIGNING_PFX','WINDOWS_SIGNING_PASSWORD','CSC_LINK','CSC_KEY_PASSWORD','WIN_CSC_LINK','WIN_CSC_KEY_PASSWORD','CSC_KEY_LINK')){if([Environment]::GetEnvironmentVariable($name)){throw 'Signing credentials must not reach repack.'}}
$workspace=$PWD.Path
$stage=Join-Path $workspace 'dist/dkts-framework-staging'
$productPin=Get-Content -Raw (Join-Path $workspace 'tools/dkds-pin.json')|ConvertFrom-Json
if($productPin.repository -cne 'davidkane0526/DK-Data-Studio' -or $productPin.branch -cne 'main' -or $productPin.commit -cnotmatch '^[a-f0-9]{40}$' -or $productPin.sourceTreeSha256 -cnotmatch '^[a-f0-9]{64}$'){throw 'Exact recorded Core pin required.'}
$metadata=Get-Content -Raw (Join-Path $stage 'DKTS_FRAMEWORK_STAGING.json')|ConvertFrom-Json
if($metadata.appId -cne 'studio.dk.test' -or $metadata.pairedNativeProductFamily -cne 'dkts' -or -not $metadata.upstream.verified -or $metadata.upstream.commit -cne $productPin.commit -or $metadata.upstream.sourceTreeSha256 -cne $productPin.sourceTreeSha256 -or $metadata.dktsVersion -cne $env:DKTS_APP_VERSION -or $metadata.buildId -cne ('a'+$env:DKTS_BUILD_NUMBER)){throw 'Exact DKTS staged identity required.'}
$input=Join-Path $workspace 'dist/paired-release-input'
$archive=Join-Path $input 'paired-app-stage.zip'
$report=Join-Path $input 'report.json'
$incoming=Join-Path $workspace 'dist/paired-native-signed/dkds-paired-project-host.exe'
foreach($item in @(@{path=$archive;value=$env:EXPECTED_APP_ARCHIVE_SHA256},@{path=$report;value=$env:EXPECTED_REPORT_SHA256},@{path=$incoming;value=$env:EXPECTED_SIGNED_SHA256})){
 if($item.value -cnotmatch '^[a-f0-9]{64}$' -or (Get-FileHash -LiteralPath $item.path -Algorithm SHA256).Hash.ToLowerInvariant() -cne $item.value){throw 'Exact inter-job artifact mismatch.'}
}
Push-Location $stage
try{
 if((Test-Path -LiteralPath 'dist/win-unpacked') -or (Test-Path -LiteralPath 'dist/paired-helper-seal.json') -or (Test-Path -LiteralPath 'build-info.json')){throw 'Fresh staged repack required.'}
 $seven='C:\Program Files\7-Zip\7z.exe'
 & $seven x -y -bso0 -bsp0 '-odist' $archive
 $seal=Get-Content -Raw 'dist/paired-helper-seal.json'|ConvertFrom-Json
 $original='dist/paired-helper-build-info.json'
 if($seal.schema -ne 2 -or $seal.productFamily -cne 'dkts' -or $seal.appId -cne 'studio.dk.test' -or $seal.parentSha256 -cne $env:EXPECTED_PARENT_SHA256 -or $seal.asarSha256 -cne $env:EXPECTED_ASAR_SHA256 -or $seal.productVersion -cne $env:DKTS_APP_VERSION -or (Get-FileHash -LiteralPath $original -Algorithm SHA256).Hash.ToLowerInvariant() -cne $env:EXPECTED_METADATA_SHA256){throw 'Exact signed DKTS sealed package metadata mismatch.'}
 Copy-Item -LiteralPath $original -Destination 'build-info.json'
 New-Item -ItemType Directory -Path 'dist/paired-helper-build' |Out-Null
 Copy-Item -LiteralPath $incoming -Destination 'dist/paired-helper-build/dkds-paired-project-host.exe'
 node tools/windows/prepare-paired-helper-package.js stage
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
  node -e "const fs=require('node:fs'),p=require('./tools/windows/prepare-paired-helper-package'),record=JSON.parse(fs.readFileSync('dist/paired-helper-stage.json'));p.verifyStage(process.env.DKDS_FINAL_PAIRED_PAYLOAD,record);p.verifyEmbeddedSeal(process.env.DKDS_FINAL_PAIRED_PAYLOAD,record);"
  Write-Host ('PASS exact signed branded native payload '+$entry.kind)
 }
 $runtime=Join-Path $PWD 'dist/win-unpacked/DK Test Studio.exe'
 $ps=Join-Path $env:SystemRoot 'System32/WindowsPowerShell/v1.0/powershell.exe'
 & $ps -NoProfile -NonInteractive -File tools/windows/test-paired-native-owner.ps1 -ExecutablePath $runtime
}finally{Pop-Location}
