$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.IO.Compression.FileSystem
$root = Split-Path -Parent $PSScriptRoot
$release = Join-Path $root 'release'
$exe = Join-Path $release 'MAYA-Setup-8.7.1-Beta-x64.exe'
$guide = Join-Path $root 'docs\START-HERE.txt'
$hash = (Get-FileHash -LiteralPath $exe -Algorithm SHA256).Hash
$sum = Join-Path $release 'SHA256.txt'
Set-Content -LiteralPath $sum -Value "$hash  $(Split-Path -Leaf $exe)" -Encoding ASCII
$zip = Join-Path $release 'MAYA-8.7.1-Beta-x64.zip'
$pending = Join-Path $release ([guid]::NewGuid().ToString()+'.zip')
$files = @($exe,$guide,$sum)
$archive = [IO.Compression.ZipFile]::Open($pending,'Create')
try {
 foreach ($file in $files) {
  [void][IO.Compression.ZipFileExtensions]::CreateEntryFromFile($archive,$file,(Split-Path -Leaf $file),'NoCompression')
 }
} finally { $archive.Dispose() }
$archive = [IO.Compression.ZipFile]::OpenRead($pending)
try {
 if ($archive.Entries.Count -ne 3) { throw 'Unexpected entry count' }
 foreach ($file in $files) {
  $entry = $archive.GetEntry((Split-Path -Leaf $file))
  $stream = $entry.Open()
  try {
   if ((Get-FileHash -InputStream $stream -Algorithm SHA256).Hash -ne (Get-FileHash -LiteralPath $file).Hash) { throw 'Content mismatch' }
  } finally { $stream.Dispose() }
 }
} finally { $archive.Dispose() }
Move-Item -LiteralPath $pending -Destination $zip -Force
Write-Output "Verified three files in $zip"
