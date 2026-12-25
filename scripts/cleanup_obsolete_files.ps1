<#
.SYNOPSIS
  Zentrio — Safe, Reference-Verified Obsolete & Duplicate File Cleanup Script.
.DESCRIPTION
  Defaults to DRY-RUN mode. Pass -Execute to perform actual deletions.
  Validates repository root (.git, package.json name, vercel.json), enforces
  protected-path rules and an explicit allowlist, rejects wildcards/traversal
  and symbolic links/reparse points, and removes empty parent directories only
  when genuinely empty.
#>
[CmdletBinding()]
param(
  [switch]$Execute
)

$ErrorActionPreference = 'Stop'

# 1. Repository root validation
$repoRoot = (Get-Location).Path
$gitDir = Join-Path $repoRoot '.git'
$pkgPath = Join-Path $repoRoot 'package.json'
$vercelPath = Join-Path $repoRoot 'vercel.json'

if (-not (Test-Path -LiteralPath $gitDir -PathType Container)) {
  throw "Repository validation failed: '.git' directory not found in '$repoRoot'. Run from the Zentrio repository root."
}
if (-not (Test-Path -LiteralPath $pkgPath -PathType Leaf)) {
  throw "Repository validation failed: 'package.json' not found in '$repoRoot'."
}
if (-not (Test-Path -LiteralPath $vercelPath -PathType Leaf)) {
  throw "Repository validation failed: 'vercel.json' not found in '$repoRoot'."
}

$pkgJson = Get-Content -LiteralPath $pkgPath -Raw | ConvertFrom-Json
if ($pkgJson.name -ne 'zentrio-ai-startup') {
  throw "Repository validation failed: package.json name is '$($pkgJson.name)', expected 'zentrio-ai-startup'."
}

$normalizedRoot = [System.IO.Path]::GetFullPath($repoRoot).TrimEnd('\', '/') + [System.IO.Path]::DirectorySeparatorChar

function Assert-NoReparsePoint {
  param(
    [Parameter(Mandatory = $true)][string]$RelativePath,
    [Parameter(Mandatory = $true)][string]$RootPath
  )
  $segments = $RelativePath -split '[\\/]' | Where-Object { $_ -ne '' }
  $cursor = $RootPath.TrimEnd('\', '/')
  foreach ($seg in $segments) {
    $cursor = Join-Path $cursor $seg
    if (Test-Path -LiteralPath $cursor) {
      $item = Get-Item -LiteralPath $cursor -Force
      if (($item.Attributes -band [System.IO.FileAttributes]::ReparsePoint) -ne 0) {
        throw "Security validation failed: '$cursor' is a symbolic link or reparse point."
      }
    }
  }
}

# 2. Explicit Category A file targets (23 audit entries -> 24 files because 'assets/' contains 2 files)
$fileTargets = @(
  # Unreferenced legacy root scripts & files inside legacy directories
  'clean-pages-theme.js',
  'fix-app.js',
  'remove-theme.js',
  'js/app.js',
  'portal-login/public/videos/background-video.mp4',
  'assets/background-video.mp4',
  'assets/videos/background-video.mp4',

  # Redundant / space-named media duplicates
  'apps/portal/public/REMOVE_THE_LOGIN_PORTAL_FROM_T.mp4',
  'apps/portal/public/Pushparaj photo.png',
  'apps/portal/public/background video.mp4',
  'apps/admin/public/background video.mp4',
  'apps/website/assets/background video.mp4',

  # Redundant .env.example.txt duplicates & leftover editor/OS files
  'apps/portal/.env.example.txt',
  'apps/admin/.env.example.txt',
  'apps/website/css/new_video_asset.txt',
  'apps/website/css/new_video_block.txt',
  'apps/website/css/old_video_asset.txt',
  'apps/website/css/old_video_block.txt',
  'apps/website/assets/Thumbs.db',
  'apps/website/assets/images/Thumbs.db',

  # Dead/unrouted pages in portal
  'apps/portal/src/pages/AdminDashboard.tsx',
  'apps/portal/src/pages/ClientDashboard.tsx',
  'apps/portal/src/pages/WorkerDashboard.tsx',
  'apps/portal/src/pages/LandingPage.tsx'
)

# Parent directories to remove ONLY when genuinely empty (deepest first)
$emptyDirCandidates = @(
  'js',
  'portal-login/public/videos',
  'portal-login/public',
  'portal-login',
  'assets/videos',
  'assets'
)

# Protected path patterns (enforced against every target and directory)
$protectedPatterns = @(
  '(^|[\\/])\.env$',
  '(^|[\\/])\.env\.example$',
  '(^|[\\/])database([\\/]|$)',
  '(^|[\\/])server[\\/]uploads([\\/]|$)',
  '(^|[\\/])vercel\.json$',
  '(^|[\\/])netlify\.toml$',
  'firebase',
  '^background-video\.mp4$',
  '^REMOVE_THE_LOGIN_PORTAL_FROM_T\.mp4$',
  '^background-video wm\.mp4$',
  '^apps[\\/]admin[\\/]src[\\/]pages[\\/]LandingPage\.tsx$',
  '^apps[\\/]website[\\/]assets[\\/](LOGOO\.png|syed\.jpg|rishi\.png|rishigesh\.jpeg|pushparaj\.png|mobile_app\.jpg|hero-animation\.webm)$'
)

$explicitAllowed = [System.Collections.Generic.HashSet[string]]::new([System.StringComparer]::OrdinalIgnoreCase)
foreach ($f in $fileTargets) { [void]$explicitAllowed.Add($f) }

# 3. Pre-flight validation of all targets & directories before any deletion
$plannedFullPaths = [System.Collections.Generic.HashSet[string]]::new([System.StringComparer]::OrdinalIgnoreCase)

foreach ($relPath in $fileTargets) {
  if ($relPath -match '\*' -or $relPath -match '\?' -or $relPath -match '\.\.') {
    throw "Validation failed: Target '$relPath' contains disallowed wildcard or parent traversal."
  }
  foreach ($pattern in $protectedPatterns) {
    if ($relPath -match $pattern) {
      throw "Protection failed: Target '$relPath' matched protected pattern '$pattern'."
    }
  }
  if (-not $explicitAllowed.Contains($relPath)) {
    throw "Validation failed: Target '$relPath' is not in explicit allowlist."
  }
  $combined = [System.IO.Path]::GetFullPath((Join-Path $repoRoot $relPath))
  if (-not $combined.StartsWith($normalizedRoot, [System.StringComparison]::OrdinalIgnoreCase)) {
    throw "Validation failed: Target '$relPath' resolves outside repository root ('$combined')."
  }
  Assert-NoReparsePoint -RelativePath $relPath -RootPath $repoRoot
  [void]$plannedFullPaths.Add($combined)
}

foreach ($relDir in $emptyDirCandidates) {
  if ($relDir -match '\*' -or $relDir -match '\?' -or $relDir -match '\.\.') {
    throw "Validation failed: Directory '$relDir' contains disallowed wildcard or parent traversal."
  }
  $combinedDir = [System.IO.Path]::GetFullPath((Join-Path $repoRoot $relDir))
  if (-not $combinedDir.StartsWith($normalizedRoot, [System.StringComparison]::OrdinalIgnoreCase)) {
    throw "Validation failed: Directory '$relDir' resolves outside repository root ('$combinedDir')."
  }
  Assert-NoReparsePoint -RelativePath $relDir -RootPath $repoRoot
}

$modeLabel = if ($Execute) { 'EXECUTE (ACTUAL DELETION)' } else { 'DRY-RUN (NO FILES WILL BE DELETED)' }
Write-Host "============================================================" -ForegroundColor Cyan
Write-Host "Zentrio Cleanup Script | Mode: $modeLabel" -ForegroundColor Cyan
Write-Host "Repository Root: $repoRoot" -ForegroundColor Cyan
Write-Host "============================================================`n" -ForegroundColor Cyan

# 4. Process file targets
foreach ($relPath in $fileTargets) {
  $fullPath = [System.IO.Path]::GetFullPath((Join-Path $repoRoot $relPath))
  if (-not (Test-Path -LiteralPath $fullPath -PathType Leaf)) {
    Write-Host "[MISSING]      $relPath" -ForegroundColor DarkGray
    continue
  }

  Write-Host "[EXISTS]       $relPath" -ForegroundColor Gray
  if ($Execute) {
    Remove-Item -LiteralPath $fullPath -Force
    Write-Host "[DELETED]      $relPath" -ForegroundColor Green
  } else {
    Write-Host "[WOULD DELETE] $relPath" -ForegroundColor Yellow
  }
}

# 5. Empty parent directory cleanup (deepest first, never -Recurse)
Write-Host "`n--- Empty Parent Directory Cleanup ---" -ForegroundColor Cyan
$plannedDirs = [System.Collections.Generic.HashSet[string]]::new([System.StringComparer]::OrdinalIgnoreCase)

foreach ($relDir in $emptyDirCandidates) {
  $fullDir = [System.IO.Path]::GetFullPath((Join-Path $repoRoot $relDir))
  if (-not (Test-Path -LiteralPath $fullDir -PathType Container)) {
    Write-Host "[MISSING]      $relDir/" -ForegroundColor DarkGray
    continue
  }

  $children = @(Get-ChildItem -LiteralPath $fullDir -Force)
  if ($Execute) {
    if ($children.Count -eq 0) {
      Remove-Item -LiteralPath $fullDir -Force
      Write-Host "[DELETED]      $relDir/ (empty)" -ForegroundColor Green
    } else {
      Write-Host "[SKIPPED]      $relDir/ (not empty: $($children.Count) item(s))" -ForegroundColor DarkYellow
    }
  } else {
    $unaccounted = @($children | Where-Object {
      -not $plannedFullPaths.Contains($_.FullName) -and -not $plannedDirs.Contains($_.FullName)
    })
    if ($unaccounted.Count -eq 0) {
      [void]$plannedDirs.Add($fullDir)
      Write-Host "[WOULD DELETE] $relDir/ (genuinely empty after file deletions)" -ForegroundColor Yellow
    } else {
      Write-Host "[SKIPPED]      $relDir/ (contains $($unaccounted.Count) non-target item(s))" -ForegroundColor DarkYellow
    }
  }
}

Write-Host "`nSummary: $($fileTargets.Count) file targets checked. Mode was $modeLabel." -ForegroundColor Cyan
