param([int]$Puerto = 8080, [switch]$NoAbrir)

$raiz = Split-Path -Parent $MyInvocation.MyCommand.Path
$tipos = @{
  '.html' = 'text/html; charset=utf-8'; '.css' = 'text/css; charset=utf-8'; '.js' = 'text/javascript; charset=utf-8'
  '.json' = 'application/json; charset=utf-8'; '.png' = 'image/png'; '.jpg' = 'image/jpeg'; '.jpeg' = 'image/jpeg'
  '.gif' = 'image/gif'; '.webp' = 'image/webp'; '.svg' = 'image/svg+xml'; '.pdf' = 'application/pdf'
  '.ico' = 'image/x-icon'; '.md' = 'text/plain; charset=utf-8'; '.woff2' = 'font/woff2'
}

$l = $null
for ($p = $Puerto; $p -lt $Puerto + 20; $p++) {
  $intento = New-Object System.Net.HttpListener
  $intento.Prefixes.Add("http://localhost:$p/")
  try { $intento.Start(); $l = $intento; $Puerto = $p; break }
  catch { $intento.Close() }
}
if (-not $l) { Write-Host "No hay ningún puerto libre entre $Puerto y $($Puerto + 19). Cierra otros servidores y vuelve a probar." -ForegroundColor Red; exit 1 }

Write-Host ""
Write-Host "  Web de Congedul:  http://localhost:$Puerto" -ForegroundColor Green
Write-Host "  Panel:            http://localhost:$Puerto/admin/" -ForegroundColor Green
Write-Host ""
Write-Host "  Pulsa Ctrl+C para pararlo."
if (-not $NoAbrir) { Start-Process "http://localhost:$Puerto" }

try {
  while ($l.IsListening) {
    $ctx = $l.GetContext()
    $res = $ctx.Response
    try {
      $ruta = [Uri]::UnescapeDataString($ctx.Request.Url.AbsolutePath.TrimStart('/'))
      if ($ruta -eq '' -or $ruta.EndsWith('/')) { $ruta += 'index.html' }
      $completa = [IO.Path]::GetFullPath((Join-Path $raiz $ruta))
      $bytes = $null

      $fuera = -not $completa.StartsWith($raiz, [StringComparison]::OrdinalIgnoreCase)
      $privado = ($ruta -match '(^|/)(data|api)/') -and ($ruta -notmatch '\.php$')
      if ($fuera -or $privado) {
        $res.StatusCode = 403; $bytes = [Text.Encoding]::UTF8.GetBytes('Prohibido')
      } elseif ($ruta -match '\.php$') {
        $res.StatusCode = 501; $res.ContentType = 'application/json; charset=utf-8'
        $bytes = [Text.Encoding]::UTF8.GetBytes('{"ok":false,"error":"Este servidor de prueba no ejecuta PHP"}')
      } elseif (Test-Path $completa -PathType Leaf) {
        $ext = [IO.Path]::GetExtension($completa).ToLower()
        $res.ContentType = if ($tipos.ContainsKey($ext)) { $tipos[$ext] } else { 'application/octet-stream' }
        $res.AddHeader('Cache-Control', 'no-cache')
        $bytes = [IO.File]::ReadAllBytes($completa)
      } else {
        $res.StatusCode = 404; $bytes = [Text.Encoding]::UTF8.GetBytes('No encontrado')
      }
      $res.ContentLength64 = $bytes.Length
      $res.OutputStream.Write($bytes, 0, $bytes.Length)
    } catch { $res.StatusCode = 500 } finally { $res.OutputStream.Close() }
  }
} finally { if ($l.IsListening) { $l.Stop() }; $l.Close() }
