# One-time, new-library-only KULT deployment on the actual 4200A.
# This script compiles source and never runs a UTM or changes project data.
param([string]$KultRoot='C:\S4200')
$ErrorActionPreference='Stop'
$root=(Resolve-Path -LiteralPath $KultRoot).Path
$vendor=Join-Path $root 'kiuser\usrlib'
$kult=Join-Path $root 'sys\bin\Kult.exe'
$name='DKTSCoRunCompile'
$target=Join-Path $vendor $name
$dll=Join-Path $vendor "$name.dll"
$header=Join-Path $vendor 'corun_plan.h'
if(-not (Test-Path -LiteralPath $kult -PathType Leaf) -or -not (Test-Path -LiteralPath $vendor -PathType Container)){throw 'Run on the actual 4200A KULT system.'}
# Never replace a prior library or a shared header. Leave any failed install for
# inspection rather than deleting or silently overwriting it on another run.
foreach($path in @($target,$dll,$header)){if(Test-Path -LiteralPath $path){throw "Existing target $path; no file overwritten."}}
$busy=Get-Process -ErrorAction SilentlyContinue | Where-Object {$_.ProcessName -match '^(Clarius|KXCI|UTMServer)'}
if($busy){throw 'Close Clarius/KXCI once for library registration, then restart them after install.'}
foreach($f in @('PmusmuCorun.c','corun_plan.h')){if(-not(Test-Path -LiteralPath (Join-Path $PSScriptRoot $f) -PathType Leaf)){throw "Missing source $f"}}
$old=@{};foreach($key in @('KIROOT','KIHOME','KIBIN','KILIB','KIDAT','KIUSER','KI_KULT_PATH','PATH')){$old[$key]=[Environment]::GetEnvironmentVariable($key,'Process')}
$logs=Join-Path ([IO.Path]::GetTempPath()) ('DKTS_CORUN_INSTALL_'+[Guid]::NewGuid().ToString('N'))
$null=New-Item -ItemType Directory -Path $logs
try{
 $env:KIROOT=$root;$env:KIHOME=Join-Path $root 'sys';$env:KIBIN=Join-Path $env:KIHOME 'bin';$env:KILIB=Join-Path $env:KIHOME 'lib';$env:KIDAT=Join-Path $env:KIHOME 'dat';$env:KIUSER=Join-Path $root 'kiuser';$env:KI_KULT_PATH=$vendor
 $paths=@($env:KIBIN,(Join-Path $env:KIHOME 'openint\dll'),'C:\Program Files (x86)\MinGW\bin','C:\Program Files\CMake\bin')+@($old['PATH'] -split ';'|Where-Object {$_ -and -not(Test-Path -LiteralPath (Join-Path $_ 'sh.exe'))})
 $env:PATH=($paths|Where-Object {Test-Path -LiteralPath $_ -PathType Container}|Select-Object -Unique)-join ';'
 function Invoke-Kult([string]$op,[int]$ms){
  $out=Join-Path $logs "$op.stdout.txt";$err=Join-Path $logs "$op.stderr.txt"
  $proc=Start-Process -FilePath $kult -ArgumentList @($op,"-l$name") -WorkingDirectory $logs -WindowStyle Hidden -PassThru -RedirectStandardOutput $out -RedirectStandardError $err
  if(-not $proc.WaitForExit($ms)){Stop-Process -Id $proc.Id -ErrorAction SilentlyContinue;throw "KULT $op timed out. Inspect $logs"}
  if($proc.ExitCode -ne 0){throw "KULT $op failed. Inspect $logs"}
 }
 Invoke-Kult 'new_lib' 45000
 $src=Join-Path $target 'src';if(-not(Test-Path -LiteralPath $src -PathType Container)){throw "KULT did not create $src"}
 foreach($f in @('PmusmuCorun.c','corun_plan.h')){$dst=Join-Path $src $f;if(Test-Path -LiteralPath $dst){throw "Unexpected existing source $dst"};Copy-Item -LiteralPath (Join-Path $PSScriptRoot $f) -Destination $dst}
 if(Test-Path -LiteralPath $header){throw 'Shared header appeared; refusing overwrite.'};Copy-Item -LiteralPath (Join-Path $PSScriptRoot 'corun_plan.h') -Destination $header
 Invoke-Kult 'bld_lib' 180000
 if(-not(Test-Path -LiteralPath $dll -PathType Leaf) -or (Get-Item -LiteralPath $dll).Length -le 0){throw "No DLL produced; inspect $logs"}
 Write-Output ('DKTS_CORUN_INSTALLED '+$dll)
 Write-Output ('SHA256 '+(Get-FileHash -Algorithm SHA256 -LiteralPath $dll).Hash)
 Write-Output "Restart KXCI; DKTS must verify GD $name PmusmuCorun before executing. No instrument output was produced."
}finally{foreach($key in $old.Keys){[Environment]::SetEnvironmentVariable($key,$old[$key],'Process')}}
