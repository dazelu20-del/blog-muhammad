# Deploy script for Windows (run after `npx wrangler login`)
$ErrorActionPreference = "Stop"
$env:PATH = "$PSScriptRoot\.tools\node;" + $env:PATH
Set-Location $PSScriptRoot

Write-Host "Checking Cloudflare auth..."
npx wrangler whoami

Write-Host "Creating D1 database (skip if already created)..."
$dbOutput = npx wrangler d1 create blog-db 2>&1
Write-Host $dbOutput
if ($dbOutput -match 'database_id = "([^"]+)"') {
    $dbId = $Matches[1]
    Write-Host "Update wrangler.jsonc database_id to: $dbId"
}

Write-Host "Applying schema..."
npx wrangler d1 execute blog-db --remote --file=schema.sql -y

Write-Host "Deploying worker..."
npx wrangler deploy

Write-Host "Upload SECRET_KEY (paste random hex when prompted, or pipe one in)..."
$secret = -join ((1..32) | ForEach-Object { "{0:x2}" -f (Get-Random -Maximum 256) })
$secret | npx wrangler secret put SECRET_KEY

Write-Host "Done! Visit the URL printed above."
