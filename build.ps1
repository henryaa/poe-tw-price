param([string]$Package,[switch]$Preview,[switch]$GearPreview)
if($GearPreview){$Preview=$true}
$ErrorActionPreference = 'Stop'
$version = '1.0.4402.50'
$sha = 'CE932A5FC2E49A050839434EEC3D31F8FF0B7CB8E2FFCC79CB541B256F4B1F2B'
$dir = Join-Path $PSScriptRoot 'build'
if ($Preview) {
    if (!$Package) { $Package = Join-Path $dir 'sdk.zip' }
    $dir = Join-Path $dir $(if($GearPreview){'gear-preview'}else{'forge-preview'})
}
$out = Join-Path $dir 'XingHeng'
$sdk = Join-Path $dir "webview-$version"
New-Item -ItemType Directory -Force -Path $out | Out-Null
if (!$Package) {
    $Package = Join-Path $dir 'sdk.zip'
    if (!(Test-Path -LiteralPath $Package)) {
        Invoke-WebRequest -UseBasicParsing -Uri "https://api.nuget.org/v3-flatcontainer/microsoft.web.webview2/$version/microsoft.web.webview2.$version.nupkg" -OutFile $Package
    }
}
if ((Get-FileHash -Algorithm SHA256 -LiteralPath $Package).Hash -ne $sha) { throw 'WebView2 package checksum mismatch' }
Expand-Archive -LiteralPath $Package -DestinationPath $sdk -Force
foreach ($dll in 'Microsoft.Web.WebView2.Core.dll','Microsoft.Web.WebView2.WinForms.dll') {
    Copy-Item -LiteralPath (Join-Path $sdk "lib/net462/$dll") -Destination $out -Force
}
Copy-Item -LiteralPath (Join-Path $sdk 'build/native/x64/WebView2Loader.dll') -Destination $out -Force
$compiler = Join-Path $env:WINDIR 'Microsoft.NET/Framework64/v4.0.30319/csc.exe'
$remover = Join-Path $dir 'XingHeng-Remove.exe'
& $compiler /nologo /target:winexe /platform:x64 /optimize+ /codepage:65001 /r:Microsoft.CSharp.dll /r:System.Windows.Forms.dll "/out:$remover" "$PSScriptRoot\desktop\Maintenance.cs" "$PSScriptRoot\desktop\RemoveVersion.cs"
if ($LASTEXITCODE -ne 0) { throw 'Uninstaller compilation failed' }
$winmd = Join-Path $env:WINDIR 'System32/WinMetadata'
$flags = @('/nologo','/target:winexe','/platform:x64','/optimize+','/codepage:65001',
    "/win32manifest:$PSScriptRoot\desktop\app.manifest","/out:$out\XingHeng.exe",
    "/win32icon:$PSScriptRoot\desktop\mark.ico",
    '/r:System.Runtime.dll','/r:System.Runtime.InteropServices.WindowsRuntime.dll','/r:System.Runtime.WindowsRuntime.dll',
    '/r:System.IO.Compression.dll','/r:System.Net.Http.dll','/r:System.Web.Extensions.dll','/r:System.Windows.Forms.dll','/r:System.Drawing.dll',
    "/r:$out\Microsoft.Web.WebView2.Core.dll","/r:$out\Microsoft.Web.WebView2.WinForms.dll")
foreach ($meta in 'Foundation','Media','Globalization','Graphics','Storage') {
    $flags += "/r:$winmd\Windows.$meta.winmd"
}
foreach ($asset in 'index.html','realm.mjs','cross-price.mjs','locale.mjs','en.mjs','engine/poe1-en.mjs','engine/poe2-en.mjs','engine/poe1-en.pack','engine/poe2-en.pack','data/poe1-en.json','data/poe2-en.json','starpath.html','starpath.css','starpath.mjs','starpath-data.mjs','style.css','theme.css','travel.css','layout.css','overlay-drag.mjs','exchange.mjs','market-tools.mjs','market-ui.mjs','forge-ui.mjs','forge-methods.mjs','forge-odds.mjs','forge-finder.mjs','forge-odds-ui.mjs','forge-scout.mjs','forge-scout-ui.mjs','forge-fit.mjs','forge-shortlist.mjs','forge-compare-ui.mjs','forge-controls.mjs','forge-listing.mjs','forge-compare.mjs','forge-rescue.mjs','forge-bench.mjs','forge-guide.mjs','forge-season.mjs','forge-season-data.mjs','forge-crafts.mjs','forge-plan.mjs','forge-engine.mjs','forge-worker.mjs','forge-forecast.mjs','forge-chain.mjs','forge-repeat.mjs','forge-recovery.mjs','forge-forecast-ui.mjs','forge-sale.mjs','forge-exit.mjs','forge-exit-ui.mjs','forge-balance.mjs','forge-balance-ui.mjs','forge-treasure.mjs','forge-journal.mjs','forge-item.mjs','forge-origin.mjs','forge-pool.mjs','forge-prices.mjs','forge-special.mjs','forge.css','data/forge.json','data/forge-special.json','market.css','board.css','board.mjs','board-ui.mjs','board-vision.mjs','connection.mjs','codex-ui.mjs','codex-valuables.mjs','codex-prices-ui.mjs','data/codex-tw-prices.json','data/codex-unique.json','codex.mjs','codex.css','precision.mjs','precision-ui.mjs','precision.css','value-ui.mjs','value-scale.mjs','utility-presets.css','data/codex.json','data/board.json','finder.css','finder.mjs','finder-ui.mjs','data/finder.json','prefs-base.mjs','trail.mjs','journey.mjs','library.mjs','data/trail.json','data/lexicon.json','app.mjs','sellers.mjs','core.mjs','analysis.mjs','season.mjs','tablets.mjs','assist.mjs','atlas.mjs','atlas-ui.mjs','reference.mjs','profiles.mjs','pob.mjs','watch.mjs','watch-ui.mjs','locator.mjs','tiers.mjs','equipment.mjs','role-ui.mjs','gear-ui.mjs','gear.css','ui.mjs','utilities.mjs','affixes.mjs','affix-ui.mjs','price-numbers.mjs','appraisal.mjs','appraisal-ui.mjs','filters.mjs','results.mjs','settings.mjs','mark.svg','compass.svg','data/poe1.json','data/poe2.json','data/affix-tw.json','data/equipment.json','engine/poe1.mjs','engine/poe2.mjs','engine/poe1.pack','engine/poe2.pack') {
    $flags += "/resource:$PSScriptRoot\docs\$($asset.Replace('/','\')),app.$($asset.Replace('/','.'))"
}
foreach ($asset in 'equipment-query.mjs','equipment-target.mjs','equipment-ui.mjs','atelier.css','forge-workspace.mjs','unique-ui.mjs','unique-vision.mjs','workspace.mjs','workspace.css','emblems.mjs') {
    $flags += "/resource:$PSScriptRoot\docs\$asset,app.$asset"
}
$flags += "/resource:$PSScriptRoot\docs\data\unique-icons.json,app.data.unique-icons.json"
$flags += "/resource:$PSScriptRoot\docs\codex-drops.mjs,app.codex-drops.mjs"
foreach ($name in 'trade-pace','drop-queue','watch-locks','watch-lock-ui','watch-listing','codex-origins','codex-special') {
    $flags += "/resource:$PSScriptRoot\docs\$name.mjs,app.$name.mjs"
}
foreach ($name in 'codex-gems','codex-extra-prices','drop-icons') {
    $flags += "/resource:$PSScriptRoot\docs\data\$name.json,app.data.$name.json"
}
foreach ($file in 'page.html','page.css','page.mjs') {
    $flags += "/resource:$PSScriptRoot\desktop\bridge\$file,bridge.$file"
}
foreach ($script in 'HeadlessWrapper.lua','_SimpleGraphic.def.lua','Compute.lua') {
    $flags += "/resource:$PSScriptRoot\desktop\pob\$script,pob.$script"
}
# 舊版升級後補登錄時，只認隨本次建置發行的原件。
$inventory = Join-Path $dir 'package-hashes.txt'
$items = @('LICENSE','NOTICE.md','README.md') + @(Get-ChildItem -LiteralPath "$PSScriptRoot\licenses" -File | ForEach-Object { 'licenses\'+$_.Name })
$hashes = @($items | ForEach-Object { $_+'|'+(Get-FileHash -LiteralPath (Join-Path $PSScriptRoot $_)).Hash })
$hashes += @('Microsoft.Web.WebView2.Core.dll','Microsoft.Web.WebView2.WinForms.dll','WebView2Loader.dll') | ForEach-Object { $_+'|'+(Get-FileHash -LiteralPath (Join-Path $out $_)).Hash }
$hashes | Set-Content -LiteralPath $inventory -Encoding ascii
if ($Preview) { $flags += "/define:TIANGONG_PREVIEW" }
if ($GearPreview) { $flags += "/define:GEAR_PREVIEW" }
& $compiler @flags "/resource:$inventory,XingHeng.Inventory" /r:Microsoft.CSharp.dll "/resource:$remover,XingHeng.Remove" "$PSScriptRoot\desktop\Maintenance.cs" "$PSScriptRoot\desktop\PackageFiles.cs" "$PSScriptRoot\desktop\Updater.cs" "$PSScriptRoot\desktop\Release.cs" "$PSScriptRoot\desktop\PoB.cs" "$PSScriptRoot\desktop\LiveMarket.cs" "$PSScriptRoot\desktop\Program.cs" "$PSScriptRoot\desktop\CloseBehavior.cs" "$PSScriptRoot\desktop\Adventure.cs" "$PSScriptRoot\desktop\PreferenceBridge.cs" "$PSScriptRoot\desktop\Trail.cs" "$PSScriptRoot\desktop\TrailCard.cs" "$PSScriptRoot\desktop\Markers.cs" "$PSScriptRoot\desktop\Trade.cs" "$PSScriptRoot\desktop\CrossPrice.cs" "$PSScriptRoot\desktop\Location.cs" "$PSScriptRoot\desktop\Profiles.cs" "$PSScriptRoot\desktop\Game.cs" "$PSScriptRoot\desktop\Overlay.cs" "$PSScriptRoot\desktop\OverlayMirror.cs" "$PSScriptRoot\desktop\Recognition.cs" "$PSScriptRoot\desktop\BoardCapture.cs" "$PSScriptRoot\desktop\BoardRates.cs" "$PSScriptRoot\desktop\Connection.cs"
if ($LASTEXITCODE -ne 0) { throw 'Compilation failed' }
Copy-Item -LiteralPath (Join-Path $PSScriptRoot 'licenses') -Destination $out -Recurse -Force
foreach ($file in 'README.md','NOTICE.md','LICENSE') {
    Copy-Item -LiteralPath (Join-Path $PSScriptRoot $file) -Destination $out -Force
}
$include = @('XingHeng.exe','Microsoft.Web.WebView2.Core.dll','Microsoft.Web.WebView2.WinForms.dll','WebView2Loader.dll','README.md','NOTICE.md','LICENSE','licenses') | ForEach-Object { Join-Path $out $_ }
$zip = Join-Path $dir 'XingHeng-win-x64.zip'
Compress-Archive -LiteralPath $include -DestinationPath $zip -Force
if ($Preview) { Get-FileHash -LiteralPath $zip -Algorithm SHA256; return }
$setup = Join-Path $dir 'XingHeng-Setup-x64.exe'
$installer = @('/nologo','/target:winexe','/platform:x64','/optimize+','/codepage:65001',
    "/win32manifest:$PSScriptRoot\desktop\app.manifest","/out:$setup","/win32icon:$PSScriptRoot\desktop\mark.ico",
    '/r:System.IO.Compression.dll','/r:System.Drawing.dll','/r:System.Windows.Forms.dll','/r:Microsoft.CSharp.dll',
    "/resource:$zip,XingHeng.package")
& $compiler @installer "$PSScriptRoot\desktop\Maintenance.cs" "$PSScriptRoot\desktop\PackageFiles.cs" "$PSScriptRoot\desktop\Setup.cs"
if ($LASTEXITCODE -ne 0) { throw 'Installer compilation failed' }
Get-FileHash -LiteralPath @($zip,$setup) -Algorithm SHA256
