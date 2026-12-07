$ErrorActionPreference = 'Stop'
$app = Join-Path $PWD 'release/win-unpacked/FGO Bond.exe'
if (!(Test-Path $app)) { throw "No-update unpacked application is missing: $app" }
$process = Start-Process -FilePath $app -ArgumentList '--no-update-smoke' -PassThru -Wait
if ($process.ExitCode -ne 0) { throw "No-update build still exposes the software update module: $($process.ExitCode)" }
Write-Output 'No-update desktop build verified: software update module is absent.'
