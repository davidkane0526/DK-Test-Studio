# Fixed hosted Windows unsigned DKTS branded paired host and independent SMB picker build. No credentials.
$ErrorActionPreference='Stop'
$PSNativeCommandUseErrorActionPreference=$true
$proofRef=$env:GITHUB_REF -ceq 'refs/heads/feat/dkts-145-smb-picker-unsigned-proof' -and $env:GITHUB_REPOSITORY -ceq 'davidkane0526/DK-Test-Studio' -and $env:GITHUB_EVENT_NAME -ceq 'push' -and $env:RUNNER_ENVIRONMENT -ceq 'github-hosted'
if($env:GITHUB_ACTIONS -ne 'true' -or !$env:RUNNER_TEMP -or ($env:GITHUB_REF -cne 'refs/heads/main' -and -not $proofRef)){throw 'Trusted hosted DKTS main build or exact isolated unsigned proof required.'}
foreach($name in @('WINDOWS_SIGNING_PFX','WINDOWS_SIGNING_PASSWORD','CSC_LINK','CSC_KEY_PASSWORD','WIN_CSC_LINK','WIN_CSC_KEY_PASSWORD','CSC_KEY_LINK')){if([Environment]::GetEnvironmentVariable($name)){throw 'Signing credentials must not reach unsigned build.'}}
$workspace=$PWD.Path
$stage=Join-Path $workspace 'dist/dkts-framework-staging'
$upstream=Join-Path $workspace 'upstream/dkds'
$root=Join-Path $env:RUNNER_TEMP ('dkts-paired-native-'+[Guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $root | Out-Null
$productPin=Get-Content -Raw (Join-Path $workspace 'tools/dkds-pin.json')|ConvertFrom-Json
if($productPin.repository -cne 'davidkane0526/DK-Data-Studio' -or $productPin.branch -cne 'main' -or $productPin.commit -cnotmatch '^[a-f0-9]{40}$' -or $productPin.sourceTreeSha256 -cnotmatch '^[a-f0-9]{64}$'){throw 'Exact recorded Core pin required.'}
$metadata=Get-Content -Raw (Join-Path $stage 'DKTS_FRAMEWORK_STAGING.json')|ConvertFrom-Json
if($metadata.appId -cne 'studio.dk.test' -or $metadata.pairedNativeProductFamily -cne 'dkts' -or $metadata.smbPickerNativeProductFamily -cne 'dkts' -or -not $metadata.upstream.verified -or $metadata.upstream.sourceTreeSha256 -cne $productPin.sourceTreeSha256 -or $metadata.upstream.commit -cne $productPin.commit -or (git -C $upstream rev-parse HEAD).Trim() -cne $productPin.commit){throw 'Exact verified DKTS branded stage required.'}
if($metadata.dktsVersion -cne $env:DKTS_APP_VERSION -or $metadata.buildId -cne ('a'+$env:DKTS_BUILD_NUMBER)){throw 'DKTS build identity mismatch.'}
Push-Location $stage
try{
  # Preserve the actual generated build-info from preceding DKTS runtime/brand step.
  if(!(Test-Path -LiteralPath 'build-info.json' -PathType Leaf) -or (Test-Path -LiteralPath 'dist/win-unpacked')){throw 'Fresh exact package stage required.'}
  npx.cmd --yes --package=electron-builder@26.15.7 electron-builder --win --dir --x64 --publish never
  node tools/windows/prepare-paired-helper-package.js seal
  $seal=Get-Content -Raw 'dist/paired-helper-seal.json'|ConvertFrom-Json
  if($seal.schema -ne 2 -or $seal.productFamily -cne 'dkts' -or $seal.appId -cne 'studio.dk.test' -or $seal.parentExe -cne 'DK Test Studio.exe' -or $seal.productVersion -cne $env:DKTS_APP_VERSION){throw 'Exact DKTS family seal missing.'}
  node tools/windows/prepare-smb-picker-package.js seal
  $smbSeal=Get-Content -Raw 'dist/smb-picker-seal.json'|ConvertFrom-Json
  if($smbSeal.schema -ne 1 -or $smbSeal.role -cne 'smb-picker-host-v1' -or $smbSeal.productFamily -cne 'dkts' -or $smbSeal.appId -cne 'studio.dk.test' -or $smbSeal.parentExe -cne 'DK Test Studio.exe' -or $smbSeal.productVersion -cne $env:DKTS_APP_VERSION -or $smbSeal.parentSha256 -cne $seal.parentSha256 -or $smbSeal.asarSha256 -cne $seal.asarSha256 -or $smbSeal.helperRelative -cne 'resources/dkds-native/dkds-smb-picker-host.exe' -or $smbSeal.signerThumbprint -cne $seal.signerThumbprint){throw 'Exact independent DKTS SMB picker seal missing.'}
  $asarTool=Join-Path $root 'asar'
  npm.cmd install --prefix $asarTool --no-save --no-audit --no-fund @electron/asar@3.4.1
  $env:DKDS_PROOF_ASAR_MODULE=Join-Path $asarTool 'node_modules/@electron/asar'
  node -e "const fs=require('node:fs'),path=require('node:path'),a=require(process.env.DKDS_PROOF_ASAR_MODULE),archive='dist/win-unpacked/resources/app.asar';const names=new Set(a.listPackage(archive).map(n=>String(n).split(path.sep).join('/').replace(/^[/]+/,'')));for(const p of ['desktop/main-modules/paired-native-signature.ps1','desktop/main-modules/paired-native-signature.js','desktop/main-modules/windows-publisher-pin.js','desktop/main-modules/paired-native-launcher.js','desktop/main-modules/paired-native-product.js','desktop/main-modules/smb-picker-owner-wire.js','desktop/main-modules/smb-picker-owner-client.js','desktop/main-modules/smb-picker-native-launcher.js','desktop/main-modules/smb-picker-native-bindings.js','desktop/main-modules/native-helper-update-drain.js','desktop/main-modules/shutdown-runtime.js','desktop/preload-modules/smb-picker-intent.js','desktop/preload.js','desktop/main.js','src/core/services/connectivity-runtime.js','src/plugins/connectivity-center/smb-panel.js','src/core/host/product-profile.js','build-info.json']){if(!names.has(p)||!Buffer.from(a.extractFile(archive,path.join(...p.split('/')))).equals(fs.readFileSync(p)))throw Error('Exact staged DKTS ASAR entry missing or changed: '+p);}console.log('PASS exact branded native owner and build identity in immutable ASAR');"
  $pin=Get-Content -Raw 'tools/windows/paired-native-source-pin.json'|ConvertFrom-Json
  if($pin.schema -ne 1 -or $pin.repository -cne 'davidkane0526/DK-Data-Studio' -or $pin.commit -cnotmatch '^[a-f0-9]{40}$' -or $pin.tree -cnotmatch '^[a-f0-9]{40}$' -or $pin.coreCargoLockBlob -cnotmatch '^[a-f0-9]{40}$' -or $pin.standaloneCargoLockBlob -cnotmatch '^[a-f0-9]{40}$' -or $pin.features -cne 'electron-native-host' -or $pin.binary -cne 'dkds-paired-project-host'){throw 'Exact signed candidate native source pin required.'}
  $env:DKDS_ELECTRON_PRODUCT_FAMILY='dkts'
  $env:DKDS_ELECTRON_PACKAGE_VERSION=$seal.productVersion
  $env:DKDS_ELECTRON_PARENT_SHA256=$seal.parentSha256
  $env:DKDS_ELECTRON_ASAR_SHA256=$seal.asarSha256
  $env:CARGO_TARGET_DIR=Join-Path $root 'target'
  $native=Join-Path $root 'native'
  git -C $upstream fetch --no-tags origin $pin.commit
  git -C $upstream worktree add --detach $native $pin.commit
  Push-Location $native
  try{
    if((git rev-parse HEAD).Trim() -cne $pin.commit -or (git rev-parse 'HEAD^{tree}').Trim() -cne $pin.tree -or (git rev-parse HEAD:paired-project-core/Cargo.lock).Trim() -cne $pin.standaloneCargoLockBlob -or (git rev-parse HEAD:src-tauri/Cargo.lock).Trim() -cne $pin.coreCargoLockBlob){throw 'Exact native source or lock drift.'}
    rustup toolchain install stable --profile minimal
    $graph=Join-Path $root 'metadata.json'
    cargo +stable metadata --locked --manifest-path paired-project-core/Cargo.toml --features electron-native-host --format-version 1 --filter-platform x86_64-pc-windows-msvc|Set-Content -Encoding utf8 $graph
    python paired-project-core/verify-core-lock.py src-tauri/Cargo.lock paired-project-core/Cargo.lock $graph
    cargo +stable build --locked --release --manifest-path paired-project-core/Cargo.toml --features electron-native-host --bin dkds-paired-project-host
    git diff --exit-code -- paired-project-core/Cargo.lock src-tauri/Cargo.lock
  }finally{Pop-Location}
  $helperDir=Join-Path $workspace 'dist/paired-native-unsigned'
  New-Item -ItemType Directory -Path $helperDir | Out-Null
  $helper=Join-Path $helperDir 'dkds-paired-project-host.exe'
  Copy-Item -LiteralPath (Join-Path $root 'target/release/dkds-paired-project-host.exe') -Destination $helper
  if((Get-AuthenticodeSignature -LiteralPath $helper).Status -ne 'NotSigned'){throw 'Expected exact unsigned native binary.'}
  # Independently pinned native picker: no fixture features, no change to the paired lock or target.
  $smbPinFile=Join-Path $PWD 'tools/windows/smb-picker-native-source-pin.json'
  node -e "const p=require(process.argv[1]);const pin=JSON.parse(require('node:fs').readFileSync(process.argv[2],'utf8'));if(!p.validSmbPickerNativePin(pin))throw Error('Exact independent SMB picker source pin required');" (Join-Path $workspace 'tools/dkts-paired-native.cjs') $smbPinFile
  $smbPin=Get-Content -Raw $smbPinFile|ConvertFrom-Json
  $env:CARGO_TARGET_DIR=Join-Path $root 'smb-target'
  $smbNative=Join-Path $root 'smb-native'
  git -C $upstream fetch --no-tags origin $smbPin.commit
  git -C $upstream worktree add --detach $smbNative $smbPin.commit
  Push-Location $smbNative
  try{
    if((git rev-parse HEAD).Trim() -cne $smbPin.commit -or (git rev-parse 'HEAD^{tree}').Trim() -cne $smbPin.tree -or (git rev-parse HEAD:smb-picker-core/Cargo.lock).Trim() -cne $smbPin.standaloneCargoLockBlob -or (git rev-parse HEAD:src-tauri/Cargo.lock).Trim() -cne $smbPin.coreCargoLockBlob){throw 'Exact independent SMB picker source or lock drift.'}
    $smbGraph=Join-Path $root 'smb-metadata.json'
    cargo +stable metadata --locked --manifest-path smb-picker-core/Cargo.toml --no-default-features --format-version 1 --filter-platform x86_64-pc-windows-msvc|Set-Content -Encoding utf8 $smbGraph
    python smb-picker-core/verify-core-lock.py src-tauri/Cargo.lock smb-picker-core/Cargo.lock $smbGraph
    cargo +stable build --locked --release --manifest-path smb-picker-core/Cargo.toml --no-default-features --bin dkds-smb-picker-host
    git diff --exit-code -- smb-picker-core/Cargo.lock src-tauri/Cargo.lock
  }finally{Pop-Location}
  $smbHelper=Join-Path $helperDir 'dkds-smb-picker-host.exe'
  Copy-Item -LiteralPath (Join-Path $root 'smb-target/release/dkds-smb-picker-host.exe') -Destination $smbHelper
  if((Get-AuthenticodeSignature -LiteralPath $smbHelper).Status -ne 'NotSigned'){throw 'Expected exact independent unsigned SMB picker binary.'}
  if(@(Get-ChildItem -LiteralPath $helperDir -Force).Count -ne 2){throw 'Expected only the two fixed unsigned native helpers.'}
  $release=Join-Path $workspace 'dist/paired-release-input'
  New-Item -ItemType Directory -Path $release | Out-Null
  Copy-Item -LiteralPath 'build-info.json' -Destination 'dist/paired-helper-build-info.json'
  $seven='C:\Program Files\7-Zip\7z.exe'
  if(!(Test-Path -LiteralPath $seven -PathType Leaf)){throw 'Exact archive tool unavailable.'}
  $archive=Join-Path $release 'paired-app-stage.zip'
  Push-Location dist
  try{& $seven a -tzip -mx=0 -bso0 -bsp0 $archive win-unpacked paired-helper-seal.json paired-helper-build-info.json smb-picker-seal.json}finally{Pop-Location}
  Copy-Item -LiteralPath (Join-Path $workspace 'dist/core-smoke-evidence/report.json') -Destination (Join-Path $release 'report.json')
  foreach($entry in @{helper_sha=(Get-FileHash -LiteralPath $helper -Algorithm SHA256).Hash.ToLowerInvariant();smb_picker_sha=(Get-FileHash -LiteralPath $smbHelper -Algorithm SHA256).Hash.ToLowerInvariant();smb_seal_sha=(Get-FileHash -LiteralPath 'dist/smb-picker-seal.json' -Algorithm SHA256).Hash.ToLowerInvariant();parent_sha=$seal.parentSha256;asar_sha=$seal.asarSha256;app_archive_sha=(Get-FileHash -LiteralPath $archive -Algorithm SHA256).Hash.ToLowerInvariant();metadata_sha=(Get-FileHash -LiteralPath 'dist/paired-helper-build-info.json' -Algorithm SHA256).Hash.ToLowerInvariant();report_sha=(Get-FileHash -LiteralPath (Join-Path $release 'report.json') -Algorithm SHA256).Hash.ToLowerInvariant()}.GetEnumerator()){Add-Content -LiteralPath $env:GITHUB_OUTPUT -Value ($entry.Key+'='+$entry.Value)}
  if(git -C $upstream status --porcelain){throw 'Read-only upstream source was changed.'}
}finally{Pop-Location}
