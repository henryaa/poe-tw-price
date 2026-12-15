$ErrorActionPreference = "Stop"
$base = Split-Path -Parent $PSScriptRoot
$build = Join-Path $base "build"
$compiler = Join-Path $env:WINDIR 'Microsoft.NET/Framework64/v4.0.30319/csc.exe'
$test = Join-Path $build 'WindowsChecks.exe'
& $compiler /nologo /target:exe /platform:x64 /codepage:65001 "/out:$test" /r:System.Web.Extensions.dll /r:System.Windows.Forms.dll /r:System.Drawing.dll "$PSScriptRoot\WindowsChecks.cs"
if($LASTEXITCODE -ne 0){throw "Test compilation failed"}
& $test $build
if($LASTEXITCODE -ne 0){throw "Windows tests failed"}
