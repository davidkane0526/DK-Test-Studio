# Actual DKTS native signed update acceptance, hosted isolation

Non-distributable staged source only. Use an independent hosted Windows x64 job with contents:read, no release environment, no GitHub write/token forwarding, no signing credentials and no artifact upload other than fixed case booleans. No hardware or user machine. Run each case on a fresh hosted VM or fresh pristine checkout. Keep all test binary/profile contents beneath RUNNER_TEMP; never publish these binaries. Require absent C:\S4200. In addition to our actual native application-data and WebView2 profile checks, require no pre-existing app profile in Windows known LocalAppData/AppData. For failed run cleanup, stop only the process tree this job started; discard the disposable VM.

Baseline: exact DKTS main bac68790422f3d1da62d75d83bd8e7a04ccdfb28 (.259 and actual Native update client). No .258 UI shims. Derive official branded shadow with the startup-fixed Core 3.72.87 exact checkout (c570 product plus reviewed one-line recovery). Use existing DKTS shadow tool and verify SDK identities. Build an exact baseline .259 archive from that pinned DKTS source with the repository's existing Format 2 packager, passing the independently verified archive SHA below. Do not use the ZIP from older local synthetic tests as the actual bundled main.

Apply these commands from the baseline branded shadow root after existing dependency install + renderer staging, with the separately copied fixed test script directory in $proofTools; $exactCore refers to the same immutable approved checkout used for shadow generation, and $baseline is the verified original .259 archive. Run independently for mode valid, tamper, stale (fixed enum).

    $root = Join-Path $env:RUNNER_TEMP ('dkts-official-proof-'+[Guid]::NewGuid().ToString('N'))
    New-Item -ItemType Directory -Path $root | Out-Null
    $src = Join-Path $exactCore 'src-tauri/src/official_dkts_plugin.rs'
    $sha = (Get-FileHash -LiteralPath $src -Algorithm SHA256).Hash.ToLowerInvariant()
    $baselineSha = (Get-FileHash -LiteralPath $baseline -Algorithm SHA256).Hash.ToLowerInvariant()
    $candidate = Join-Path $root 'DKTS-4200A-native-v0.8.260.dkplugin'
    node (Join-Path $proofTools 'derive-signed-test-zip.cjs') $exactCore . $baseline $candidate
    node (Join-Path $proofTools 'stage-tauri-official-dkts-proof.cjs') $root $mode $sha
    node (Join-Path $proofTools 'stage-owned-update-host.cjs') $root
    $env:TAURI_CONFIG = Get-Content -LiteralPath (Join-Path $root 'owned-overlay.json') -Raw
    cargo +stable build --locked --release --manifest-path src-tauri/Cargo.toml --features custom-protocol,experimental-top,preview-updater --target-dir (Join-Path $root 'target')
    node (Join-Path $proofTools 'seal-hosted-build.cjs') $root $mode
    node (Join-Path $proofTools 'prove-owned-update-host.cjs') $root (Join-Path $root 'target/release/dkds-tauri-desktop.exe') $mode

Mandatory guard: use $ErrorActionPreference='Stop' and $PSNativeCommandUseErrorActionPreference=$true in the hosted PowerShell job; do not proceed past any failed process. Do not export release keys or network routes. Staged JS suppresses generic program/CSS auto polling only in this disposable proof; the actual .259 client check uses the fixed native fixture byte source and actual index verifier.

Actual assertions:
- valid: trusted Plugin Manager check button, actual owned native Cancel and no persistent selection; second explicit check and actual OK; durable trial but running main stays .259; restart main .260 with native state trial settled; trusted test-only opener calls real TOP opener and waits for actual native Ready with exact verified .260 override and signed worker source markers. This establishes loaded scope and bytes, not worker algorithm execution.
- tamper: mutate a byte of served .260 ZIP only; exact deterministic digest rejection, no owned modal and no durable selection.
- stale: fixed archive response hold, exact native one-use reload on own attested COM document, wait for observed native generation change before release, then production recheck rejects the old request before modal/write.
- Open gaps: .261 signed activation failure back to exact prior .260 in the actual WebView is not implemented in this test. Native Windows build, UI labels/action and local replay all still require CI execution; portable Rust domain already tests prior package selection with fixture records. Production default public HTTPS/feed and signed channel publication are not exercised by embedded byte source.
