$ErrorActionPreference = "Stop"

$csc = "C:\Windows\Microsoft.NET\Framework64\v4.0.30319\csc.exe"
$wpfDir = "C:\Windows\Microsoft.NET\Framework64\v4.0.30319\WPF"
$outExe = Join-Path $PSScriptRoot "InfinityLayersWidget.exe"

$sources = @(
    "Models.cs",
    "ThemePalette.cs",
    "SettingsStore.cs",
    "TelemetryServer.cs",
    "CrealityBridgeManager.cs",
    "IconFactory.cs",
    "RingControl.cs",
    "DetailPopupWindow.cs",
    "SetupWindow.cs",
    "MainWindow.cs",
    "Program.cs"
) | ForEach-Object { Join-Path $PSScriptRoot $_ }

$refs = @(
    "/r:$wpfDir\PresentationFramework.dll",
    "/r:$wpfDir\PresentationCore.dll",
    "/r:$wpfDir\WindowsBase.dll",
    "/r:System.Xaml.dll",
    "/r:System.Drawing.dll",
    "/r:System.Windows.Forms.dll",
    "/r:System.Web.Extensions.dll"
)

& $csc /nologo /target:winexe /optimize+ /platform:x64 /out:$outExe $refs $sources

if ($LASTEXITCODE -ne 0) {
    throw "Compilation failed with exit code $LASTEXITCODE"
}

Write-Host "Built successfully: $outExe" -ForegroundColor Green
Get-Item $outExe | Select-Object Name, Length, LastWriteTime
