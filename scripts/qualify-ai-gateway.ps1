# Qualification of the DSIG AI Gateway in the REC environment, with synthetic documents only.
# Windows PowerShell 5.1, no administrator right, no module. ASCII only. Same request, same outcomes
# and same report as scripts/qualify-ai-gateway.sh; see docs/45-CONNECTEUR-IA-DSIG.md.
#
#   $env:AI_GATEWAY_ENV = 'REC'; $env:AI_GATEWAY_URL = 'https://...'; $env:AI_GATEWAY_KEY = '...'
#   powershell -NoProfile -ExecutionPolicy Bypass -File scripts\qualify-ai-gateway.ps1 [-Out folder]
#
# Optional: AI_GATEWAY_CONFIG (label in the report), AI_GATEWAY_TIMEOUT_MS (60000).
# Exit code: 0 every case exact, 1 at least one failure or wrong value, 2 refused to start.
param([string]$Out = 'tmp/ai-gateway-qualification')
$ErrorActionPreference = 'Stop'
$maxBytes = 262144
$utf8 = New-Object System.Text.UTF8Encoding($false)

function Deny([string]$reason) { [Console]::Error.WriteLine("REFUS : $reason"); exit 2 }

if ($env:AI_GATEWAY_ENV -cne 'REC') { Deny 'AI_GATEWAY_ENV doit valoir REC' }
$url = "$env:AI_GATEWAY_URL"
$key = "$env:AI_GATEWAY_KEY"
if (-not $url -or -not $key) { Deny 'AI_GATEWAY_URL et AI_GATEWAY_KEY sont obligatoires' }
if ($key.Length -lt 32) { Deny 'AI_GATEWAY_KEY doit contenir au moins 32 caracteres' }
if ($key -cnotmatch '\A[\]\[A-Za-z0-9._~+/=:@!#$%*,;{}()|-]+\z') { Deny 'AI_GATEWAY_KEY contient un caractere inattendu' }
$private = '(localhost|\[::1\]|(127|10)(\.[0-9]{1,3}){3}|192\.168(\.[0-9]{1,3}){2}|172\.(1[6-9]|2[0-9]|3[01])(\.[0-9]{1,3}){2})'
if ($url -cnotmatch '\Ahttps://[^/?#@\s]+(/[^?#@\s]*)?\z' -and $url -cnotmatch "\Ahttp://$private(:[0-9]+)?(/[^?#@\s]*)?\z") {
  Deny 'AI_GATEWAY_URL : HTTPS, ou HTTP vers une adresse privee, sans identifiant ni parametre'
}
$url = $url.TrimEnd('/')
$timeoutMs = 60000
if ($env:AI_GATEWAY_TIMEOUT_MS) {
  if ($env:AI_GATEWAY_TIMEOUT_MS -cnotmatch '\A[1-9][0-9]{0,5}\z') { Deny 'AI_GATEWAY_TIMEOUT_MS doit etre un entier positif' }
  $timeoutMs = [int]$env:AI_GATEWAY_TIMEOUT_MS
}
$label = 'defaut'
if ($env:AI_GATEWAY_CONFIG) { $label = $env:AI_GATEWAY_CONFIG -creplace '[^A-Za-z0-9._:/-]', '' }
if ($label.Length -gt 60) { $label = $label.Substring(0, 60) }

[Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12
[Net.ServicePointManager]::Expect100Continue = $false
$spec = [IO.File]::ReadAllText((Join-Path $PSScriptRoot 'qualify-ai-gateway.json'), $utf8) | ConvertFrom-Json

function Get-Sha256([string]$text) {
  $sha = [Security.Cryptography.SHA256]::Create()
  try { return ([BitConverter]::ToString($sha.ComputeHash($utf8.GetBytes($text))) -replace '-', '').ToLowerInvariant() } finally { $sha.Dispose() }
}

function Get-Rank($values, [double]$part) {
  $sorted = @($values | Sort-Object)
  return $sorted[[int][Math]::Ceiling($sorted.Count * $part) - 1]
}

function Test-Object($value) { return ($value -is [Management.Automation.PSCustomObject]) }

# Returns Status, Text and Failure. Failure is set when there is no complete answer to read.
function Send-Request([string]$json, [string]$id) {
  $watch = [Diagnostics.Stopwatch]::StartNew()
  $response = $null
  $status = 0
  try {
    $request = [Net.WebRequest]::Create("$url/v1/structured")
    $request.Method = 'POST'
    $request.ContentType = 'application/json'
    $request.AllowAutoRedirect = $false
    $request.Proxy = $null
    $request.Timeout = $timeoutMs
    $request.ReadWriteTimeout = $timeoutMs
    $request.Headers.Add('Authorization', "Bearer $key")
    $request.Headers.Add('X-Request-ID', $id)
    $bytes = $utf8.GetBytes($json)
    $request.ContentLength = $bytes.Length
    $stream = $request.GetRequestStream()
    $stream.Write($bytes, 0, $bytes.Length)
    $stream.Dispose()
    try { $response = $request.GetResponse() } catch {
      $inner = $_.Exception
      while ($inner -and -not ($inner -is [Net.WebException])) { $inner = $inner.InnerException }
      # 4xx and 5xx arrive as an exception that carries the answer.
      if (-not $inner -or -not $inner.Response) { throw }
      $response = $inner.Response
    }
    $status = [int]$response.StatusCode
    $body = $response.GetResponseStream()
    $memory = New-Object IO.MemoryStream
    $buffer = New-Object byte[] 16384
    while (($read = $body.Read($buffer, 0, $buffer.Length)) -gt 0) {
      if ($watch.ElapsedMilliseconds -gt $timeoutMs) { $request.Abort(); return @{ Status = $status; Text = ''; Failure = 'TIMEOUT' } }
      $memory.Write($buffer, 0, $read)
      if ($memory.Length -gt $maxBytes) { $request.Abort(); return @{ Status = $status; Text = ''; Failure = 'INVALID_OUTPUT' } }
    }
    return @{ Status = $status; Text = $utf8.GetString($memory.ToArray()); Failure = $null }
  } catch {
    $failure = 'NETWORK'
    if ($watch.ElapsedMilliseconds -ge $timeoutMs) { $failure = 'TIMEOUT' }
    return @{ Status = $status; Text = ''; Failure = $failure }
  } finally {
    if ($response) { $response.Close() }
  }
}

$results = @()
foreach ($case in $spec.cases) {
  $json = [ordered]@{
    schema_id = $spec.schema_id; schema_version = $spec.schema_version; json_schema = $spec.json_schema; instructions = $spec.instructions
    messages = @(@{ role = 'user'; content = $case.content }); max_tokens = $spec.max_tokens
  } | ConvertTo-Json -Depth 20 -Compress
  $id = [Guid]::NewGuid().ToString()
  $clock = [Diagnostics.Stopwatch]::StartNew()
  $answer = Send-Request $json $id
  $ms = [int]$clock.ElapsedMilliseconds

  $body = $null
  try { $body = ConvertFrom-Json $answer.Text } catch { $body = $null }
  if (-not (Test-Object $body)) { $body = New-Object PSObject }
  $errorCode = ''
  if (Test-Object $body.error) { $errorCode = "$($body.error.code)" }
  $sameVersion = ($body.schema_version -is [int] -or $body.schema_version -is [long]) -and $body.schema_version -eq $spec.schema_version
  if ($answer.Failure) { $issue = $answer.Failure }
  elseif ($answer.Status -ge 300 -and $answer.Status -lt 400) { $issue = 'NETWORK' }
  elseif ($answer.Status -eq 429) { if ($errorCode -ceq 'quota_exceeded') { $issue = 'QUOTA_EXCEEDED' } else { $issue = 'RATE_LIMITED' } }
  elseif ($answer.Status -ge 500) { $issue = 'UNAVAILABLE' }
  elseif ($answer.Status -ge 400) { if (@('output_invalid', 'output_truncated') -ccontains $errorCode) { $issue = 'INVALID_OUTPUT' } else { $issue = 'REFUSED' } }
  elseif (-not (Test-Object $body.data) -or -not ($body.model -is [string]) -or $body.schema_id -cne $spec.schema_id -or -not $sameVersion) { $issue = 'INVALID_OUTPUT' }
  else { $issue = 'OK' }

  # Neither the answer nor the error message of the gateway is copied: only the outcome and the comparison.
  $right = 0; $wrong = 0; $silent = 0; $model = $null
  if ($issue -ceq 'OK') {
    $model = $body.model -creplace '[^A-Za-z0-9._:/-]', ''
    if ($model.Length -gt 80) { $model = $model.Substring(0, 80) }
    foreach ($field in $case.expected.PSObject.Properties) {
      $actual = $body.data.($field.Name)
      if ($null -eq $actual -and $null -eq $field.Value) { $right++ }
      elseif ($null -eq $actual) { $silent++ }
      elseif ($actual -is [string] -and $actual -ceq $field.Value) { $right++ }
      else { $wrong++ }
    }
  }
  $results += [pscustomobject][ordered]@{ cas = $case.id; issue = $issue; http = $answer.Status; ms = $ms; correlation = $id; modele = $model; justes = $right; faux = $wrong; abstentions = $silent }
  Write-Output "$($case.id) : $issue ($ms ms)"
}

$models = @($results | Group-Object -Property { "$($_.modele)" } | ForEach-Object {
  $rows = @($_.Group)
  $name = $_.Name
  if (-not $name) { $name = 'aucune reponse exploitable' }
  $failures = @($rows | Where-Object { $_.issue -cne 'OK' } | Group-Object -Property issue | ForEach-Object { "$($_.Name) x$($_.Count)" }) -join ', '
  [pscustomobject][ordered]@{
    modele = $name; appels = $rows.Count; reponses = @($rows | Where-Object { $_.issue -ceq 'OK' }).Count
    justes = [int]($rows | Measure-Object -Property justes -Sum).Sum; faux = [int]($rows | Measure-Object -Property faux -Sum).Sum
    abstentions = [int]($rows | Measure-Object -Property abstentions -Sum).Sum
    p50Ms = (Get-Rank @($rows | ForEach-Object { $_.ms }) 0.5); p95Ms = (Get-Rank @($rows | ForEach-Object { $_.ms }) 0.95); echecs = $failures
  }
})
$conform = @($results | Where-Object { $_.issue -cne 'OK' -or $_.faux -gt 0 -or $_.abstentions -gt 0 }).Count -eq 0
$report = [ordered]@{
  date = [DateTime]::UtcNow.ToString("yyyy-MM-dd'T'HH:mm:ss'Z'"); environnement = 'REC'; configuration = $label
  schema_id = $spec.schema_id; schema_version = $spec.schema_version
  schemaSha256 = (Get-Sha256 ($spec.json_schema | ConvertTo-Json -Depth 20 -Compress)); consignesSha256 = (Get-Sha256 $spec.instructions)
  conforme = $conform; modeles = $models; cas = $results
}

$verdict = 'FAIL'
if ($conform) { $verdict = 'PASS' }
$lines = @("# Qualification de la passerelle IA (REC) - $($report.date)", '',
  "Configuration ``$label``, schema ``$($spec.schema_id)`` version $($spec.schema_version). Donnees synthetiques.", '',
  "- SHA-256 du schema (JSON compact) : ``$($report.schemaSha256)``", "- SHA-256 des consignes (UTF-8) : ``$($report.consignesSha256)``", "- Resultat : $verdict", '',
  '| Modele | Appels | Reponses | Champs justes | Champs faux | Abstentions a tort | p50 | p95 | Echecs |', '|---|---:|---:|---:|---:|---:|---:|---:|---|')
foreach ($item in $models) {
  $shown = $item.echecs
  if (-not $shown) { $shown = '-' }
  $lines += "| $($item.modele) | $($item.appels) | $($item.reponses) | $($item.justes) | $($item.faux) | $($item.abstentions) | $($item.p50Ms) ms | $($item.p95Ms) ms | $shown |"
}
$lines += @('', '| Cas | Issue | HTTP | Duree | Justes | Faux | Abstentions a tort | Correlation |', '|---|---|---:|---:|---:|---:|---:|---|')
foreach ($item in $results) { $lines += "| $($item.cas) | $($item.issue) | $($item.http) | $($item.ms) ms | $($item.justes) | $($item.faux) | $($item.abstentions) | $($item.correlation) |" }

$folder = $ExecutionContext.SessionState.Path.GetUnresolvedProviderPathFromPSPath($Out)
[void][IO.Directory]::CreateDirectory($folder)
[IO.File]::WriteAllText((Join-Path $folder 'rapport.json'), (($report | ConvertTo-Json -Depth 10) + "`n"), $utf8)
[IO.File]::WriteAllText((Join-Path $folder 'rapport.md'), (($lines -join "`n") + "`n"), $utf8)
Write-Output "Rapport : $(Join-Path $folder 'rapport.md') et rapport.json"
if (-not $conform) { exit 1 }
