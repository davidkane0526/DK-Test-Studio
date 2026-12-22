# Local KULT compile only. No deployment, DLL load, UTM execution, or data access.
param([string]$KultRoot='C:\S4200')
$ErrorActionPreference='Stop'
$KultRoot=(Resolve-Path -LiteralPath $KultRoot).Path
$vendor=Join-Path $KultRoot 'kiuser\usrlib'
$kult=Join-Path $KultRoot 'sys\bin\Kult.exe'
if(-not (Test-Path -LiteralPath $kult -PathType Leaf) -or -not (Test-Path -LiteralPath $vendor -PathType Container)){
    throw 'Installed KULT environment not found.'
}
$name='DKTSCoRunCompile'
if(Test-Path -LiteralPath (Join-Path $vendor $name)){throw 'Compile-only name already exists in the installed library root.'}
$work=Join-Path ([IO.Path]::GetTempPath()) ('DKTS_CORUN_KULT_'+[Guid]::NewGuid().ToString('N'))
$user=Join-Path $work 'kiuser'
$usr=Join-Path $user 'usrlib'
New-Item -ItemType Directory -Path $usr | Out-Null
# Copy static support files locally; never copy/manipulate installed library DLLs or project data.
Get-ChildItem -LiteralPath $vendor -File | Where-Object {
    $_.Extension -in '.h','.cmake' -or $_.Name -in 'CMakeLists.txt','BuildUserlibWithCmake.bat','usrlib.bat','RsvdWordList'
} | ForEach-Object { Copy-Item -LiteralPath $_.FullName -Destination $usr }
$names=@('KIROOT','KIHOME','KIBIN','KIUSER','KI_KULT_PATH','KILIB','KIDAT','PATH')
$saved=@{}
foreach($key in $names){$saved[$key]=[Environment]::GetEnvironmentVariable($key,'Process')}
try {
    $env:KIROOT=$KultRoot
    $env:KIHOME=Join-Path $KultRoot 'sys'
    $env:KIBIN=Join-Path $env:KIHOME 'bin'
    $env:KILIB=Join-Path $env:KIHOME 'lib'
    $env:KIDAT=Join-Path $env:KIHOME 'dat'
    $env:KIUSER=$user
    $env:KI_KULT_PATH=$usr
    $paths=@($env:KIBIN,(Join-Path $env:KIHOME 'openint\dll'),'C:\Program Files (x86)\MinGW\bin','C:\Program Files\CMake\bin')+
      @($saved['PATH'] -split ';' | Where-Object {$_ -and -not (Test-Path -LiteralPath (Join-Path $_ 'sh.exe'))})
    $env:PATH=($paths | Where-Object {Test-Path -LiteralPath $_ -PathType Container} | Select-Object -Unique)-join ';'
    function Invoke-KultBuild([string]$op,[int]$timeoutMs){
        $out=Join-Path $work "$op.stdout.txt"
        $err=Join-Path $work "$op.stderr.txt"
        $proc=Start-Process -FilePath $kult -ArgumentList @($op,"-l$name") -WorkingDirectory $work -WindowStyle Hidden -PassThru -RedirectStandardOutput $out -RedirectStandardError $err
        if(-not $proc.WaitForExit($timeoutMs)){
            Stop-Process -Id $proc.Id -ErrorAction SilentlyContinue
            throw "Isolated KULT $op timed out. See $work"
        }
        Get-Content -LiteralPath $out,$err -ErrorAction SilentlyContinue
        if($proc.ExitCode -ne 0){throw "KULT $op failed: exit $($proc.ExitCode). See $work"}
        if(Test-Path -LiteralPath (Join-Path $vendor $name)){throw 'KULT appeared to ignore the isolated path: stop. No installed files will be overwritten.'}
    }
    Invoke-KultBuild 'new_lib' 45000
    $src=Join-Path $usr "$name\src"
    if(-not (Test-Path -LiteralPath $src -PathType Container)){throw 'No isolated src directory.'}
    foreach($file in @('PmusmuCorun.c','corun_plan.h')){
        $target=Join-Path $src $file
        if(Test-Path -LiteralPath $target){throw "Unexpected existing isolated source $file"}
        Copy-Item -LiteralPath (Join-Path $PSScriptRoot $file) -Destination $target
    }
    # Generated KULT wrapper/compiler also searches the isolated library root.
    $rootHeader=Join-Path $usr 'corun_plan.h'
    if(Test-Path -LiteralPath $rootHeader){throw 'Unexpected existing isolated root header'}
    Copy-Item -LiteralPath (Join-Path $PSScriptRoot 'corun_plan.h') -Destination $rootHeader
    Invoke-KultBuild 'bld_lib' 180000
    $dll=Join-Path $usr "$name.dll"
    if(-not (Test-Path -LiteralPath $dll -PathType Leaf)){throw "KULT did not produce a new DLL. See $work"}
    $info=Get-Item -LiteralPath $dll
    if($info.Length -le 0){throw 'Empty DLL'}
    "ISOLATED_UTM_BUILD_OK: $dll ($($info.Length) bytes)"
    "Compile-only output. Do not load or deploy the DLL until the native and EX ABI checks are satisfied."
} finally {
    foreach($key in $names){[Environment]::SetEnvironmentVariable($key,$saved[$key],'Process')}
}
