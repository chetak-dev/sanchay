# Dumps a preview of every worksheet in an .xlsx so the layout can be inspected
# before any import mapping is decided. Uses Excel COM so dates and formats
# come out as Excel renders them, not as serial numbers.
param(
    [Parameter(Mandatory = $true)][string[]] $Path,
    [int] $Rows = 12,
    [int] $Cols = 12
)

$excel = New-Object -ComObject Excel.Application
$excel.Visible = $false
$excel.DisplayAlerts = $false

try {
    foreach ($file in $Path) {
        $full = (Resolve-Path $file).Path
        Write-Host "`n=============================================================="
        Write-Host "FILE: $full"
        Write-Host "=============================================================="
        $wb = $excel.Workbooks.Open($full, 0, $true)
        try {
            foreach ($ws in $wb.Worksheets) {
                $used = $ws.UsedRange
                $rowCount = $used.Rows.Count
                $colCount = $used.Columns.Count
                Write-Host "`n--- SHEET: '$($ws.Name)'  rows=$rowCount cols=$colCount ---"

                $maxR = [Math]::Min($Rows, $rowCount)
                $maxC = [Math]::Min($Cols, $colCount)
                for ($r = 1; $r -le $maxR; $r++) {
                    $cells = @()
                    for ($c = 1; $c -le $maxC; $c++) {
                        $v = $used.Cells.Item($r, $c).Text
                        if ($null -eq $v) { $v = '' }
                        $cells += $v
                    }
                    Write-Host ("[{0,3}] {1}" -f $r, ($cells -join ' | '))
                }
                if ($rowCount -gt $maxR) { Write-Host "  ... $($rowCount - $maxR) more rows" }
            }
        } finally {
            $wb.Close($false)
        }
    }
} finally {
    $excel.Quit()
    [void][System.Runtime.InteropServices.Marshal]::ReleaseComObject($excel)
    [GC]::Collect()
}
