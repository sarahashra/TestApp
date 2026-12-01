param([Parameter(Mandatory)][string]$Workbook)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.IO.Compression.FileSystem
$archive = [IO.Compression.ZipFile]::OpenRead((Resolve-Path -LiteralPath $Workbook).Path)
try {
    $entry = $archive.GetEntry('xl/worksheets/sheet1.xml')
    $reader = [IO.StreamReader]::new($entry.Open())
    try { [xml]$sheet = $reader.ReadToEnd() } finally { $reader.Dispose() }
    $names = @{}
    $rows = $sheet.worksheet.sheetData.row
    foreach ($cell in $rows[0].c) { $names[$cell.r -replace '\d+$', ''] = $cell.v }
    $orders = foreach ($row in ($rows | Select-Object -Skip 1)) {
        $record = @{}
        foreach ($cell in $row.c) { $record[$names[$cell.r -replace '\d+$', '']] = [string]$cell.v }
        $record
    }
    $orders | ConvertTo-Json -AsArray -Depth 4 -Compress | node scripts/import-reference-orders.mjs
    if ($LASTEXITCODE -ne 0) { throw 'Order import failed.' }
} finally { $archive.Dispose() }
