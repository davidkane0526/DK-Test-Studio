# Installs the DKTSsmu KULT user library (Smupulse, Smupulselist, Smutimed) on a Keithley 4200A.
# Run on the 4200A itself via install-DKTSsmu.cmd. Writes only <usrlib>\DKTSsmu and a backup
# folder next to usrlib; never drives any instrument output.
# -Lib/-Modules install another library the same way (e.g. the DKTSdiag timing module).
param([string]$Lib = 'DKTSsmu', [string[]]$Modules = @('Smupulse', 'Smupulselist', 'Smutimed'))
$ErrorActionPreference = 'Stop'
$here = Split-Path -Parent $MyInvocation.MyCommand.Path
$lib = $Lib
$modules = $Modules
$stamp = Get-Date -Format 'yyyyMMdd-HHmmss'
$log = Join-Path $here "install-$lib-$stamp.log"

function Say($text) { Write-Host $text; Add-Content -Path $log -Value $text }
function Fail($text) { Say ''; Say "FAILED: $text"; Say "Log: $log"; exit 1 }

Say "$lib installer  $(Get-Date -Format s)"

# 1. Locate KULT and the active user-library directory.
$kult = @('C:\s4200\sys\bin\kult.exe', 'C:\S4200\sys\bin\Kult.exe') | Where-Object { Test-Path $_ } | Select-Object -First 1
if (-not $kult) { Fail 'kult.exe not found in C:\s4200\sys\bin. Run this on the 4200A itself.' }
$usrlib = if ($env:KI_KULT_PATH -and (Test-Path $env:KI_KULT_PATH)) { $env:KI_KULT_PATH } else { 'C:\s4200\kiuser\usrlib' }
if (-not (Test-Path $usrlib)) { Fail "User library directory not found: $usrlib" }
Say "KULT:   $kult"
Say "usrlib: $usrlib"

foreach ($m in $modules) {
  if (-not (Test-Path (Join-Path $here "$m.c"))) { Fail "$m.c must be in the same folder as this script." }
}

# 2. Clarius / KXCI hold the library DLLs; they must be closed while building.
$busy = Get-Process -ErrorAction SilentlyContinue | Where-Object { $_.ProcessName -match '^(Clarius|KXCI|UTMServer)' }
if ($busy) {
  Fail ("Close these programs first, then run again: " + (($busy | Select-Object -ExpandProperty ProcessName -Unique) -join ', '))
}

# 3. Back up an existing library outside usrlib (a copy inside usrlib would show up as a library).
$target = Join-Path $usrlib $lib
if (Test-Path $target) {
  $backup = Join-Path (Split-Path -Parent $usrlib) "$lib-backup-$stamp"
  Copy-Item -Recurse -Path $target -Destination $backup
  Say "Existing $lib backed up to $backup"
}

# KULT builds with CMake + MinGW make, which refuses to run when an sh.exe (Git, MSYS) is on PATH.
$env:PATH = (($env:PATH -split ';') | Where-Object { $_ -and -not (Test-Path (Join-Path $_ 'sh.exe')) }) -join ';'

# kult.exe exits 0 even when a build fails; success is judged by the DLL it produces.
function Run-Kult([string[]]$kultArgs) {
  $out = Join-Path $env:TEMP "kult-out-$stamp.txt"
  $err = Join-Path $env:TEMP "kult-err-$stamp.txt"
  Say ''
  Say ("> kult " + ($kultArgs -join ' '))
  $p = Start-Process -FilePath $kult -ArgumentList $kultArgs -Wait -PassThru -NoNewWindow `
    -RedirectStandardOutput $out -RedirectStandardError $err
  foreach ($f in $out, $err) {
    if (Test-Path $f) { $t = Get-Content -Raw $f; if ($t) { Say $t.TrimEnd() }; Remove-Item $f }
  }
  Say "exit code $($p.ExitCode)"
  return $p.ExitCode
}

# 4. Create the library if needed, then drop in the two module sources (CRLF, as KULT writes them).
if (-not (Test-Path (Join-Path $target 'src'))) {
  [void](Run-Kult @('new_lib', "-l$lib"))
  if (-not (Test-Path (Join-Path $target 'src'))) { Fail "kult new_lib did not create $target\src" }
}
foreach ($m in $modules) {
  $text = (Get-Content -Raw (Join-Path $here "$m.c")) -replace "`r?`n", "`r`n"
  [System.IO.File]::WriteAllText((Join-Path $target "src\$m.c"), $text, (New-Object System.Text.ASCIIEncoding))
  Say "Wrote $target\src\$m.c"
}

# 5. Build.
$started = Get-Date
$code = Run-Kult @('bld_lib', "-l$lib")
$dll = Get-ChildItem -Path $target -Recurse -Filter '*.dll' -ErrorAction SilentlyContinue |
  Where-Object { $_.LastWriteTime -ge $started.AddSeconds(-5) }
if ($code -ne 0 -or -not $dll) {
  Fail 'Build did not produce a new DLL. Send the log above (or this log file) to Claude.'
}
Say ''
Say ("Built: " + (($dll | ForEach-Object { $_.FullName }) -join ', '))
Say ''
Say "OK. $lib ($($modules -join ', ')) is installed."
Say 'Next: start KXCI again (or restart the 4200A), then tell Claude to verify with GD.'
Say "Log: $log"
