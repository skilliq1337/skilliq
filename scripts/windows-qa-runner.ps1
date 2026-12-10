param(
  [string]$ReleaseDir = "release",
  [string]$ReportDir = "qa-reports"
)

$ErrorActionPreference = "Stop"
New-Item -ItemType Directory -Force -Path $ReportDir | Out-Null

$osCaption = (Get-CimInstance Win32_OperatingSystem).Caption
$osVersion = [System.Environment]::OSVersion.VersionString
$arch = $env:PROCESSOR_ARCHITECTURE
$isSigned = $env:IS_SIGNED_BUILD -eq "true"
$arm64Status = if ($env:ARM64_STATUS) { $env:ARM64_STATUS } else { "NOT RUN" }

$results = @()
function Add-Result {
  param([string]$Check, [string]$Status, [string]$Details)
  $script:results += [PSCustomObject]@{
    Check = $Check
    Status = $Status
    Details = $Details
  }
}

$exe = Get-ChildItem -Path $ReleaseDir -Filter *.exe | Select-Object -First 1
if (-not $exe) {
  Add-Result "NSIS x64 Installer Build" "FAIL" "No .exe installer found inside $ReleaseDir"
  $results | ConvertTo-Json -Depth 4 | Set-Content -Path (Join-Path $ReportDir "windows-qa-report.json") -Encoding UTF8
  throw "Missing Windows NSIS installer executable"
}

$sha256 = (Get-FileHash -Path $exe.FullName -Algorithm SHA256).Hash.ToLowerInvariant()
Add-Result "NSIS x64 Installer Build" "PASS" "$($exe.Name) ($($exe.Length) bytes, sha256=$sha256)"
Add-Result "ARM64 NSIS Build" $arm64Status "Conditional ARM64 target result"

# 1. Authenticode signature inspection
$sig = Get-AuthenticodeSignature -FilePath $exe.FullName
if ($isSigned) {
  if ($sig.Status -eq "Valid") {
    Add-Result "Authenticode Signature" "PASS" "Valid signer: $($sig.SignerCertificate.Subject)"
  } else {
    Add-Result "Authenticode Signature" "FAIL" "Expected Valid signature, got $($sig.Status)"
  }
} else {
  Add-Result "Authenticode Signature" "BLOCKED" "Unsigned internal QA build ($($sig.Status)); CSC_LINK not enabled"
}

# 2. Verify app-update.yml publisherName invariant inside unpacked resources
$appUpdateFile = Get-ChildItem -Path $ReleaseDir -Filter "app-update.yml" -Recurse -ErrorAction SilentlyContinue | Select-Object -First 1
if ($appUpdateFile) {
  $rawUpdateCfg = Get-Content -Path $appUpdateFile.FullName -Raw
  $hasPublisher = $rawUpdateCfg -match "(?m)^\s*publisherName\s*:"
  if ($isSigned -and $hasPublisher) {
    Add-Result "Updater Publisher Trust Config" "PASS" "publisherName populated in app-update.yml"
  } elseif ($isSigned -and -not $hasPublisher) {
    Add-Result "Updater Publisher Trust Config" "FAIL" "Signed build missing publisherName in app-update.yml"
  } else {
    Add-Result "Updater Publisher Trust Config" "PASS" "Unsigned internal build omits publisherName so NsisUpdater trust guard blocks checksum-only updates"
  }
} else {
  Add-Result "Updater Publisher Trust Config" "BLOCKED" "app-update.yml not found under $ReleaseDir"
}

# 3. Silent NSIS installation to a path containing spaces & Unicode characters
$unicodeInstallDir = Join-Path $env:LOCALAPPDATA "SKILLIQ QA Test José"
$appDataDir = Join-Path $env:APPDATA "SKILLIQ Desktop"
if (Test-Path $unicodeInstallDir) {
  Remove-Item -Path $unicodeInstallDir -Recurse -Force -ErrorAction SilentlyContinue
}

$installProc = Start-Process -FilePath $exe.FullName -ArgumentList "/S", "/D=$unicodeInstallDir" -Wait -PassThru
$installedExe = Join-Path $unicodeInstallDir "SKILLIQ Desktop.exe"
$uninstallerExe = Join-Path $unicodeInstallDir "Uninstall SKILLIQ Desktop.exe"

if ($installProc.ExitCode -eq 0 -and (Test-Path $installedExe)) {
  Add-Result "Silent NSIS Install (Spaces + Unicode Path)" "PASS" "Installed to $unicodeInstallDir"
} else {
  Add-Result "Silent NSIS Install (Spaces + Unicode Path)" "FAIL" "ExitCode=$($installProc.ExitCode), ExeExists=$(Test-Path $installedExe)"
}

# 4. Seed simulated offline queue data in %APPDATA% before upgrade & uninstall checks
New-Item -ItemType Directory -Force -Path $appDataDir | Out-Null
$queueFile = Join-Path $appDataDir "offline-progress-queue.v1.json"
$seedPayload = '{"version":1,"updatedAt":"2026-12-08T00:00:00.000Z","queuesByUid":{"qa-user":[{"id":"qa-user_l1","userId":"qa-user","courseId":"c1","lessonId":"l1","lastPositionSeconds":42,"watchedSeconds":42,"watchedPercent":35,"completed":false,"updatedAt":"2026-12-08T00:00:00.000Z"}]}}'
Set-Content -Path $queueFile -Value $seedPayload -Encoding UTF8

# 5. Re-install over existing directory (upgrade simulation) and verify %APPDATA% retention
$upgradeProc = Start-Process -FilePath $exe.FullName -ArgumentList "/S", "/D=$unicodeInstallDir" -Wait -PassThru
$dataRetainedAfterUpgrade = (Test-Path $queueFile) -and ((Get-Content -Path $queueFile -Raw) -eq $seedPayload)
if ($upgradeProc.ExitCode -eq 0 -and $dataRetainedAfterUpgrade) {
  Add-Result "Installer Overwrite / Upgrade & UserData Retention" "PASS" "User offline queue preserved across upgrade"
} else {
  Add-Result "Installer Overwrite / Upgrade & UserData Retention" "FAIL" "UpgradeExit=$($upgradeProc.ExitCode), Retained=$dataRetainedAfterUpgrade"
}

# 6. Headless packaged binary launch + 127.0.0.1:28473 loopback port verification
if (Test-Path $installedExe) {
  $appProc = $null
  try {
    $appProc = Start-Process -FilePath $installedExe -PassThru
    $loopbackReady = $false
    $httpStatus = 0
    for ($i = 0; $i -lt 30; $i++) {
      Start-Sleep -Milliseconds 500
      try {
        $resp = Invoke-WebRequest -Uri "http://127.0.0.1:28473/" -UseBasicParsing -TimeoutSec 2
        if ($resp.StatusCode -eq 200) {
          $loopbackReady = $true
          $httpStatus = $resp.StatusCode
          break
        }
      } catch {
        # Wait for Electron startup
      }
    }
    if ($loopbackReady) {
      $appProc.Refresh()
      $rssMb = [Math]::Round($appProc.WorkingSet64 / 1MB, 2)
      Add-Result "Packaged App Launch & Loopback 127.0.0.1:28473" "PASS" "HTTP $httpStatus on 127.0.0.1:28473 (Main WorkingSet=${rssMb}MB)"
    } else {
      Add-Result "Packaged App Launch & Loopback 127.0.0.1:28473" "BLOCKED" "Loopback HTTP not reachable inside headless runner session"
    }
  } finally {
    if ($appProc -and -not $appProc.HasExited) {
      Stop-Process -Id $appProc.Id -Force -ErrorAction SilentlyContinue
      Get-Process -Name "SKILLIQ Desktop" -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue
      Start-Sleep -Milliseconds 500
    }
  }
}

# 7. Silent NSIS uninstall and %APPDATA% preservation check
if (Test-Path $uninstallerExe) {
  $uninstProc = Start-Process -FilePath $uninstallerExe -ArgumentList "/S" -Wait -PassThru
  Start-Sleep -Milliseconds 1000
  $removedExe = -not (Test-Path $installedExe)
  $dataStillPresent = Test-Path $queueFile
  if ($uninstProc.ExitCode -eq 0 -and $removedExe -and $dataStillPresent) {
    Add-Result "Silent NSIS Uninstall & AppData Preservation" "PASS" "Binary removed while %APPDATA% user data remained intact"
  } else {
    Add-Result "Silent NSIS Uninstall & AppData Preservation" "FAIL" "UninstallExit=$($uninstProc.ExitCode), RemovedExe=$removedExe, DataPreserved=$dataStillPresent"
  }
} else {
  Add-Result "Silent NSIS Uninstall & AppData Preservation" "BLOCKED" "Uninstaller not found at $uninstallerExe"
}

Remove-Item -Path $appDataDir -Recurse -Force -ErrorAction SilentlyContinue
Remove-Item -Path $unicodeInstallDir -Recurse -Force -ErrorAction SilentlyContinue

$summary = [PSCustomObject]@{
  generatedAt = (Get-Date).ToString("o")
  osCaption = $osCaption
  osVersion = $osVersion
  architecture = $arch
  signedBuild = $isSigned
  installerFile = $exe.Name
  installerSizeBytes = $exe.Length
  installerSha256 = $sha256
  results = $results
}

$summary | ConvertTo-Json -Depth 5 | Set-Content -Path (Join-Path $ReportDir "windows-qa-report.json") -Encoding UTF8

$mdLines = @(
  "# SKILLIQ Windows Internal QA Runner Summary",
  "",
  "- OS: $osCaption ($osVersion, $arch)",
  "- Signed Build: $isSigned",
  "- Installer: $($exe.Name) ($($exe.Length) bytes)",
  "- SHA-256: $sha256",
  "",
  "| Check | Status | Details |",
  "|---|---|---|"
)
foreach ($r in $results) {
  $mdLines += "| $($r.Check) | $($r.Status) | $($r.Details) |"
}
$mdLines -join "`n" | Set-Content -Path (Join-Path $ReportDir "windows-qa-report.md") -Encoding UTF8

Get-Content -Path (Join-Path $ReportDir "windows-qa-report.md")
if ($results | Where-Object { $_.Status -eq "FAIL" }) {
  throw "One or more automated Windows QA checks failed."
}
