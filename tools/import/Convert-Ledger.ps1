# Converts ledger worksheets (Date | Exp Name | Debit | Credit) into the
# Date,Type,Category,Amount,Note CSV the importer expects.
#
# Dates are read from the cell's underlying value rather than its displayed
# text, so DD/MM vs MM/DD can never be guessed wrong.
param(
    [Parameter(Mandatory = $true)][string] $Path,
    [string] $OutDir = "$PSScriptRoot\csv",
    [switch] $AnalyzeOnly
)

function Escape-Csv([string] $v) {
    if ($null -eq $v) { return '' }
    if ($v -match '[",\r\n]') { return '"' + ($v -replace '"', '""') + '"' }
    return $v
}

$excel = New-Object -ComObject Excel.Application
$excel.Visible = $false
$excel.DisplayAlerts = $false

try {
    $full = (Resolve-Path $Path).Path
    $wb = $excel.Workbooks.Open($full, 0, $true)
    try {
        foreach ($ws in $wb.Worksheets) {
            $used = $ws.UsedRange
            $rowCount = $used.Rows.Count

            $lines = New-Object System.Collections.Generic.List[string]
            $lines.Add('Date,Type,Category,Amount,Note')

            $stats = [ordered]@{
                debit = 0; credit = 0
                skippedBlank = 0; skippedNoAmount = 0
                textDates = 0; bothColumns = 0; badDate = 0
            }
            $problems = New-Object System.Collections.Generic.List[string]

            for ($r = 2; $r -le $rowCount; $r++) {
                $dateCell = $used.Cells.Item($r, 1)
                $rawDate  = $dateCell.Value2
                $name     = [string]$used.Cells.Item($r, 2).Text
                $debitRaw = $used.Cells.Item($r, 3).Value2
                $creditRaw= $used.Cells.Item($r, 4).Value2

                $debit  = 0.0; $credit = 0.0
                if ($debitRaw  -is [double]) { $debit  = [double]$debitRaw }
                elseif ($debitRaw)  { [double]::TryParse(($debitRaw -replace '[^\d.\-]',''), [ref]$debit)  | Out-Null }
                if ($creditRaw -is [double]) { $credit = [double]$creditRaw }
                elseif ($creditRaw) { [double]::TryParse(($creditRaw -replace '[^\d.\-]',''), [ref]$credit) | Out-Null }

                $hasAmount = ($debit -gt 0) -or ($credit -gt 0)
                $hasAny = $rawDate -or $name.Trim() -or $hasAmount
                if (-not $hasAny) { $stats.skippedBlank++; continue }

                if (-not $hasAmount) {
                    $stats.skippedNoAmount++
                    $problems.Add("row $r`: no Debit or Credit amount -> '$name'")
                    continue
                }
                if (($debit -gt 0) -and ($credit -gt 0)) {
                    $stats.bothColumns++
                    $problems.Add("row $r`: BOTH Debit ($debit) and Credit ($credit) -> '$name'")
                    continue
                }

                # Date: numeric cells are true Excel dates; strings are ambiguous text.
                $iso = $null
                if ($rawDate -is [double]) {
                    $iso = [DateTime]::FromOADate([double]$rawDate).ToString('yyyy-MM-dd')
                } elseif ($rawDate) {
                    $stats.textDates++
                    $parsed = [DateTime]::MinValue
                    $formats = @('dd/MM/yyyy','d/M/yyyy','d MMM yyyy','dd MMM yyyy','yyyy-MM-dd','d-M-yyyy')
                    if ([DateTime]::TryParseExact(
                            [string]$rawDate, $formats,
                            [Globalization.CultureInfo]::InvariantCulture,
                            [Globalization.DateTimeStyles]::None, [ref]$parsed)) {
                        $iso = $parsed.ToString('yyyy-MM-dd')
                    }
                }
                if (-not $iso) {
                    $stats.badDate++
                    $problems.Add("row $r`: unreadable date '$rawDate' -> '$name'")
                    continue
                }

                if ($debit -gt 0) { $type = 'Debit'; $amount = $debit; $stats.debit++ }
                else              { $type = 'Credit'; $amount = $credit; $stats.credit++ }

                $lines.Add(('{0},{1},,{2},{3}' -f $iso, $type, $amount, (Escape-Csv $name.Trim())))
            }

            $safe = ($ws.Name -replace '[^A-Za-z0-9]+', '-').Trim('-')
            Write-Host "`n--- SHEET '$($ws.Name)' -> $safe.csv ---"
            Write-Host ("  usable rows : {0}  (debit {1}, credit {2})" -f ($lines.Count - 1), $stats.debit, $stats.credit)
            Write-Host ("  blank rows skipped : {0}" -f $stats.skippedBlank)
            if ($stats.textDates)      { Write-Host ("  dates stored as TEXT : {0}" -f $stats.textDates) -ForegroundColor Yellow }
            if ($stats.skippedNoAmount){ Write-Host ("  SKIPPED, no amount   : {0}" -f $stats.skippedNoAmount) -ForegroundColor Red }
            if ($stats.bothColumns)    { Write-Host ("  SKIPPED, both cols   : {0}" -f $stats.bothColumns) -ForegroundColor Red }
            if ($stats.badDate)        { Write-Host ("  SKIPPED, bad date    : {0}" -f $stats.badDate) -ForegroundColor Red }

            if ($problems.Count) {
                Write-Host "  first problems:" -ForegroundColor Yellow
                $problems | Select-Object -First 10 | ForEach-Object { Write-Host "    $_" }
                if ($problems.Count -gt 10) { Write-Host "    ...and $($problems.Count - 10) more" }
            }

            if (-not $AnalyzeOnly) {
                if (-not (Test-Path $OutDir)) { New-Item -ItemType Directory -Path $OutDir | Out-Null }
                $out = Join-Path $OutDir "$safe.csv"
                [IO.File]::WriteAllLines($out, $lines, (New-Object Text.UTF8Encoding $false))
                Write-Host "  written: $out"
            }
        }
    } finally {
        $wb.Close($false)
    }
} finally {
    $excel.Quit()
    [void][System.Runtime.InteropServices.Marshal]::ReleaseComObject($excel)
    [GC]::Collect()
}
