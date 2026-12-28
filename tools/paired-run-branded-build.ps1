param([Parameter(Mandatory=$true)][string]$Core,[Parameter(Mandatory=$true)][string]$Stage,[Parameter(Mandatory=$true)][string]$SignedFixtureRoot,[Parameter(Mandatory=$true)][string]$SharedTargetDir,[Parameter(Mandatory=$true)][string]$ProviderExe)
$ErrorActionPreference = 'Stop'
$PSNativeCommandUseErrorActionPreference = $true
if ($env:GITHUB_ACTIONS -cne 'true' -or $env:GITHUB_REPOSITORY -cne 'davidkane0526/DK-Test-Studio' -or $env:GITHUB_REF -cne 'refs/heads/proof/dkts-paired-measurement-native-289' -or $env:RUNNER_ENVIRONMENT -cne 'github-hosted') { throw 'Dedicated hosted branded proof only.' }
foreach($name in @('TAURI_SIGNING_PRIVATE_KEY','TAURI_SIGNING_PRIVATE_KEY_PATH','TAURI_SIGNING_PRIVATE_KEY_PASSWORD','GH_TOKEN','GITHUB_TOKEN','DKTS_FINAL_BUILD')){ if ([Environment]::GetEnvironmentVariable($name)) { throw 'Production signer/token forbidden in branded proof' } }
$repo = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$runner=(Resolve-Path -LiteralPath $env:RUNNER_TEMP).Path.TrimEnd('\')
$SharedTargetDir=[IO.Path]::GetFullPath($SharedTargetDir)
$ProviderExe=[IO.Path]::GetFullPath($ProviderExe)
if([IO.Path]::GetDirectoryName($SharedTargetDir) -cne $runner -or [IO.Path]::GetDirectoryName([IO.Path]::GetDirectoryName($ProviderExe)) -cne $runner -or (Test-Path -LiteralPath $SharedTargetDir) -or (Test-Path -LiteralPath ([IO.Path]::GetDirectoryName($ProviderExe)))){throw 'Expected new dedicated hosted proof build and immutable provider paths'}
$env:DKTS_TAURI_SHADOW='1'
$env:DKDS_TAURI_OFFICIAL_HOT_MAIN='1'
if (Test-Path -LiteralPath $Stage) { throw 'Dedicated empty brand stage required' }
if (Test-Path -LiteralPath $SignedFixtureRoot) { throw 'Dedicated empty synthetic signed fixture root required' }
node (Join-Path $repo 'tools/dkts-tauri-shadow.cjs') $Core $Stage
$record=Get-Content (Join-Path $Stage 'DKTS_TAURI_SHADOW.json') -Raw | ConvertFrom-Json
if($record.identity -cne 'studio.dk.test.tauripreview' -or $record.pluginVersion -cne '0.8.289' -or $record.coreVersion -cne '3.72.126' -or $record.protectExistingData -ne $true){throw 'Incorrect branded canonical or SDK identity'}
Push-Location $Stage
try {
  npm install --ignore-scripts --no-package-lock --no-audit --no-fund
  node scripts/prepare-tauri-desktop.cjs
  node (Join-Path $repo 'tools/check-dkts-tauri-plugin-export.cjs') .
  $sdkZip=[IO.Compression.ZipFile]::OpenRead((Resolve-Path 'src/generated/dkds-sdk-export.zip'))
  try {
    $reader=[IO.StreamReader]::new($sdkZip.GetEntry('SDK_MANIFEST.json').Open())
    try {$sdk=$reader.ReadToEnd() | ConvertFrom-Json} finally {$reader.Dispose()}
    if($sdk.appName -cne 'DK Test Studio' -or $sdk.appVersion -cne $record.appVersion -or $sdk.coreVersion -cne '3.72.126' -or $sdk.pluginApiVersion -cne '1.19.0' -or $sdk.minimumAppVersionAppliesTo -cne 'coreVersion'){throw 'Exact branded SDK not preserved'}
  }finally{$sdkZip.Dispose()}
}finally{Pop-Location}
rustup toolchain install stable --profile minimal
npx --yes --package @tauri-apps/cli@2.12.1 tauri --version
node (Join-Path $repo 'tools/paired-run-branded-fixture.cjs') $Stage $Core $SignedFixtureRoot
cargo +stable build --locked --release --target-dir $SharedTargetDir --manifest-path (Join-Path $Stage 'src-tauri/Cargo.toml') --features custom-protocol,paired-run-product-branded-proof
$compiled=(Join-Path $SharedTargetDir 'release/dkds-tauri-desktop.exe')
if(!(Test-Path -LiteralPath $compiled -PathType Leaf)){throw 'Branded native exe absent'}
New-Item -ItemType Directory -Path ([IO.Path]::GetDirectoryName($ProviderExe)) | Out-Null
Copy-Item -LiteralPath $compiled -Destination $ProviderExe
if((Get-FileHash $compiled -Algorithm SHA256).Hash -cne (Get-FileHash $ProviderExe -Algorithm SHA256).Hash){throw 'Provider isolated copy mismatch'}
$exe=$ProviderExe
Set-Content -NoNewline -LiteralPath (Join-Path ([IO.Path]::GetDirectoryName($ProviderExe)) 'sha256.txt') -Encoding ascii -Value (Get-FileHash $exe -Algorithm SHA256).Hash.ToLowerInvariant()
$config=Get-Content (Join-Path $Stage 'src-tauri/tauri.conf.json') -Raw | ConvertFrom-Json
if($config.bundle.active -ne $false -or $config.plugins.updater){throw 'Unpublished bundled proof must have no updater'}
Write-Host ('BRANDED_PAIRED_PROOF '+ (@{product=$record.identity;core=$record.dkdsCandidate;canonical=$record.pluginVersion;fixture='0.8.9000';sha=(Get-FileHash $exe -Algorithm SHA256).Hash.ToLowerInvariant();bytes=(Get-Item $exe).Length;exe=$exe;fixtureRoot=$SignedFixtureRoot;published=$false;hardware=$false}|ConvertTo-Json -Compress))
