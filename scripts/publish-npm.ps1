# Publishes the six launcher packages that carry the version in apps.json. Asks for the npm one-time code and hands it
# to npm through the environment, never on a command line. Safe to run again: packages already online are skipped.
$ErrorActionPreference = 'Stop'
$root = Split-Path $PSScriptRoot
$version = (Get-Content (Join-Path $root 'apps.json') -Raw | ConvertFrom-Json).version
$names = 'contenta-photo-converter-mcp', 'videorecompress-mcp', 'ai-video-enhancer-mcp', 'cad-converter-mcp', 'qrp-to-pdf', 'step-to-web-glb'
function Get-Waiting {
    $names | Where-Object {
        $code = (Invoke-WebRequest "https://registry.npmjs.org/@contentasoft%2f$_" -SkipHttpErrorCheck).Content | ConvertFrom-Json -AsHashtable
        -not ($code.versions -and $code.versions.ContainsKey($version))
    }
}
$waiting = @(Get-Waiting)
if (-not $waiting) { Write-Host "All six packages are already online at $version."; return }
Write-Host "To publish at ${version}: $($waiting -join ', ')"
if ($args -contains '-Check') { return }
if ($args -contains '-Browser') {
    # No code typed here: npm itself asks, in the browser when the account allows it, one package after the other.
    foreach ($name in $waiting) {
        Write-Host "`n--- $name"
        npm publish (Join-Path $root "packages/$name") --access public
        if ($LASTEXITCODE -ne 0) { Write-Host "Stopped at $name. Nothing after it was published."; return }
    }
    Write-Host "Done: all packages are published at $version."
    return
}
try {
    foreach ($try in 1..3) {
        $env:npm_config_otp = (Read-Host 'npm one-time code from your authenticator').Trim()
        $waiting = @($waiting | ForEach-Object -Parallel {
            $out = npm publish (Join-Path $using:root "packages/$_") --access public 2>&1 | Out-String
            if ($LASTEXITCODE -eq 0) { Write-Host "published $_" }
            else { Write-Host "not published $_ : $(($out -split "`n" | Where-Object { $_ -match 'npm error' } | Select-Object -First 2) -join ' ')"; $_ }
        } -ThrottleLimit 6)
        if (-not $waiting) { Write-Host "Done: all packages are published at $version."; return }
        Write-Host "Still waiting: $($waiting -join ', '). Use the next code."
    }
    Write-Host 'Stopped after three codes. Run the script again to continue.'
} finally { Remove-Item Env:npm_config_otp -ErrorAction SilentlyContinue }
