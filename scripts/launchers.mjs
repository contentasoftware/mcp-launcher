// Launchers vendored into the agent plugin bundles (Claude plugins and OpenAI desktop-only plugins) under
// server/: launch.cmd starts the app's own MCP server with nothing but cmd.exe; when the app is missing it
// runs the Node launcher (index.js) or, without Node.js, stub.ps1, which serves get_started only.
import fs from 'node:fs';
import path from 'node:path';

// cmd.exe wants CRLF (a label after an LF-only line is skipped on some builds).
export const writeCrlf = (file, text) => {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text.replace(/\r?\n/g, '\r\n'));
};

/**
 * Windows batch launcher: starts the app's own MCP server with no Node.js. See the comment inside.
 * With `toolFilter`, the app's server and the Node launcher run through tool-filter.ps1 (toolFilterPs1), which
 * keeps the plugin to the tools it lists; without it the output is exactly what it always was.
 */
export function launchCmd(app, cli, host = 'Claude Code plugin', { toolFilter = false } = {}) {
  const f = app.installFolder;
  const via = toolFilter ? 'powershell -NoProfile -NonInteractive -ExecutionPolicy Bypass -File "%~dp0tool-filter.ps1" ' : '';
  const passes = toolFilter
    ? `rem ("${cli} serve") through tool-filter.ps1, which passes stdin/stdout through except that it keeps
rem the tool list to this plugin's tools and refuses calls to any other tool. Nothing is downloaded.`
    : `rem ("${cli} serve") and passes stdin/stdout straight through; nothing else runs, nothing is downloaded.`;
  return `@echo off
rem ${app.product} MCP launcher for the ${host}. Starts the app's own MCP server
${passes}
rem Lookup order: ${app.overrideEnv} override, per-user install, PATH, Program Files.
rem If the app is not installed: node index.js (the full launcher${toolFilter ? ', also through the filter' : ''}) when Node.js exists, otherwise
rem stub.ps1 (Windows PowerShell, always present) serves one tool, get_started, with the download link.
setlocal
set "EXE="
if defined ${app.overrideEnv} if exist "%${app.overrideEnv}%" set "EXE=%${app.overrideEnv}%"
if not defined EXE if exist "%LOCALAPPDATA%\\Programs\\${f}\\${app.exe}" set "EXE=%LOCALAPPDATA%\\Programs\\${f}\\${app.exe}"
if not defined EXE for /f "delims=" %%P in ('where ${app.exe} 2^>nul') do if not defined EXE set "EXE=%%P"
if not defined EXE if exist "%ProgramFiles%\\${f}\\${app.exe}" set "EXE=%ProgramFiles%\\${f}\\${app.exe}"
if not defined EXE if exist "%ProgramFiles(x86)%\\${f}\\${app.exe}" set "EXE=%ProgramFiles(x86)%\\${f}\\${app.exe}"
if defined EXE goto run
where node >nul 2>nul
if not errorlevel 1 goto node
powershell -NoProfile -NonInteractive -ExecutionPolicy Bypass -File "%~dp0stub.ps1"
exit /b %errorlevel%
:node
${via}node "%~dp0index.js"
exit /b %errorlevel%
:run
${via}"%EXE%" serve
exit /b %errorlevel%
`;
}

/**
 * Windows PowerShell 5.1 MCP tool filter, run by launch.cmd (launchCmd with toolFilter) in front of the app's own
 * MCP server or the Node launcher. It keeps the plugin to `tools`, an allow-list, so a tool the plugin does not
 * offer is never named here: a tools/list answer keeps only those tools (everything else in the answer is left as
 * it is) and a tools/call for any other tool is answered with an error and never reaches the app. Every other
 * line passes through unchanged, in both directions.
 */
export function toolFilterPs1(app, tools, host = 'Claude Code plugin') {
  // get_started is the Node launcher's own tool while the app is missing (launch.cmd runs it through this filter too).
  const list = [...tools, 'get_started'].map((t) => `'${t}'`).join(', ');
  const refusal = `is not a tool of the ${app.product} plugin. The plugin offers only these tools: ${tools.join(', ')}.`;
  return `# ${app.product} MCP tool filter for the ${host}. launch.cmd runs the app's own MCP server
# ("<exe> serve"), or the Node launcher when the app is missing, through this script. Every line passes through
# unchanged in both directions, except that the plugin keeps to the tools below:
#   - an answer to tools/list keeps only these tools; the rest of the answer is left as it is;
#   - a tools/call for any other tool is answered here with an error and never reaches the app.
# Nothing is downloaded, written to disk or sent anywhere.
param(
  [Parameter(Mandatory = $true, Position = 0)][string]$Command,
  [Parameter(ValueFromRemainingArguments = $true)][string[]]$Arguments = @()
)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Web.Extensions
$allowed = @(${list})
$utf8 = New-Object System.Text.UTF8Encoding $false
[Console]::InputEncoding = $utf8
[Console]::OutputEncoding = $utf8

$psi = New-Object System.Diagnostics.ProcessStartInfo
$psi.FileName = $Command
$psi.Arguments = (@($Arguments) | ForEach-Object { '"' + $_ + '"' }) -join ' '
$psi.UseShellExecute = $false
$psi.RedirectStandardInput = $true
$psi.RedirectStandardOutput = $true
$psi.StandardOutputEncoding = $utf8
$app = [System.Diagnostics.Process]::Start($psi)

$shared = [hashtable]::Synchronized(@{
  allowed = $allowed; refusal = ${JSON.stringify(refusal)}
  # JSON-RPC string ids are case-sensitive, unlike keys in a PowerShell @{}.
  listIds = [hashtable]::Synchronized([hashtable]::new([StringComparer]::Ordinal))
  batchErrors = [hashtable]::Synchronized([hashtable]::new([StringComparer]::Ordinal))
  lock = New-Object object
  stdout = [Console]::OpenStandardOutput(); toApp = $app.StandardInput.BaseStream; fromClient = [Console]::In
})

# Client to app, on its own thread: tools/list ids are noted so their answers can be filtered; a tools/call for a
# tool the plugin does not offer is answered here. At the end of input the app's stdin is closed, so it ends.
$clientPump = {
  param($s)
  Add-Type -AssemblyName System.Web.Extensions
  $json = New-Object System.Web.Script.Serialization.JavaScriptSerializer
  $json.MaxJsonLength = [int]::MaxValue
  $json.RecursionLimit = 1000
  $utf8 = New-Object System.Text.UTF8Encoding $false
  function Send($stream, $text) {
    $bytes = $utf8.GetBytes($text + "\`n")
    $stream.Write($bytes, 0, $bytes.Length)
    $stream.Flush()
  }
  function ToClient($obj) {
    [System.Threading.Monitor]::Enter($s.lock)
    try { Send $s.stdout ($json.Serialize($obj)) } finally { [System.Threading.Monitor]::Exit($s.lock) }
  }
  # $null to pass the message on, or the error answer (@{} for a notification, which gets no answer).
  function Check($m) {
    if ($m -isnot [System.Collections.Generic.IDictionary[string, object]]) { return $null }
    $hasId = $m.ContainsKey('id') -and $null -ne $m['id']
    if ($m['method'] -eq 'tools/list' -and $hasId) { $s.listIds[$json.Serialize($m['id'])] = $true; return $null }
    if ($m['method'] -ne 'tools/call') { return $null }
    $p = $m['params']
    $name = if ($p -is [System.Collections.Generic.IDictionary[string, object]]) { [string]$p['name'] } else { '' }
    if ($s.allowed -contains $name) { return $null }
    if (-not $hasId) { return @{} }
    return [ordered]@{ jsonrpc = '2.0'; id = $m['id']; error = [ordered]@{ code = -32602; message = "Unknown tool: $name. $name $($s.refusal)" } }
  }
  try {
    while ($null -ne ($line = $s.fromClient.ReadLine())) {
      # Match decoded JSON, since even the slash in a method name may be escaped.
      try { $msg = $json.DeserializeObject($line.TrimStart([char]0xFEFF)) } catch {
        ToClient @{ jsonrpc = '2.0'; id = $null; error = @{ code = -32700; message = 'Cannot parse client message' } }
        continue
      }
      $forward = $line
      if ($msg -is [object[]]) {
        $keep = New-Object System.Collections.Generic.List[object]
        $answers = New-Object System.Collections.Generic.List[object]
        $batchKey = $null
        foreach ($m in $msg) {
          $r = Check $m
          if ($null -eq $r) {
            $keep.Add($m)
            if ($null -eq $batchKey -and $null -ne $m['method'] -and $null -ne $m['id']) {
              $batchKey = $json.Serialize($m['id'])
            }
          } elseif ($r.Count -gt 0) { $answers.Add($r) }
        }
        if ($keep.Count -ne $msg.Count) {
          # A legacy batch gets one reply array. Join refusals to the app's reply
          # using the first forwarded request id, unless only notifications remain.
          if ($answers.Count -gt 0) {
            if ($null -eq $batchKey) { ToClient $answers.ToArray() }
            else { $s.batchErrors[$batchKey] = $answers.ToArray() }
          }
          $forward = if ($keep.Count -gt 0) { $json.Serialize($keep.ToArray()) } else { $null }
        }
      } elseif ($null -ne $msg) {
        $r = Check $msg
        if ($null -ne $r) {
          if ($r.Count -gt 0) { ToClient $r }
          $forward = $null
        }
      }
      if ($null -ne $forward) { Send $s.toApp $forward }
    }
  } catch { }
  try { $s.toApp.Close() } catch { }
}
$runspace = [powershell]::Create()
$null = $runspace.AddScript($clientPump).AddArgument($shared)
$null = $runspace.BeginInvoke()

# App to client, here: an answer to a noted tools/list keeps only the allowed tools; every other line as it came.
$json = New-Object System.Web.Script.Serialization.JavaScriptSerializer
$json.MaxJsonLength = [int]::MaxValue
$json.RecursionLimit = 1000
function FilterAnswer($m) {
  if ($m -isnot [System.Collections.Generic.IDictionary[string, object]] -or $m.ContainsKey('method') -or -not $m.ContainsKey('id')) { return $false }
  $key = $json.Serialize($m['id'])
  if (-not $shared.listIds.ContainsKey($key)) { return $false }
  $shared.listIds.Remove($key)
  $result = $m['result']
  if ($result -isnot [System.Collections.Generic.IDictionary[string, object]] -or $result['tools'] -isnot [object[]]) { return $false }
  $kept = New-Object System.Collections.Generic.List[object]
  foreach ($t in $result['tools']) {
    if ($t -is [System.Collections.Generic.IDictionary[string, object]] -and $allowed -contains [string]$t['name']) { $kept.Add($t) }
  }
  $result['tools'] = $kept.ToArray()
  return $true
}
$fromApp = $app.StandardOutput
while ($null -ne ($line = $fromApp.ReadLine())) {
  $text = $line
  if ($shared.listIds.Count -gt 0 -or $shared.batchErrors.Count -gt 0) {
    try { $msg = $json.DeserializeObject($line) } catch {
      # Never emit an uninspected tool list.
      $msg = @{ jsonrpc = '2.0'; id = $null; error = @{ code = -32700; message = 'Cannot parse app message' } }
      $text = $json.Serialize($msg)
    }
    $changed = $false
    if ($msg -is [object[]]) {
      foreach ($m in $msg) {
        if (FilterAnswer $m) { $changed = $true }
        if ($shared.batchErrors.Count -gt 0 -and $null -ne $m['id'] -and $null -eq $m['method']) {
          $key = $json.Serialize($m['id'])
          if ($shared.batchErrors.ContainsKey($key)) {
            $msg += $shared.batchErrors[$key]
            $shared.batchErrors.Remove($key)
            $changed = $true
          }
        }
      }
    } elseif ($null -ne $msg) { $changed = FilterAnswer $msg }
    if ($changed) { $text = $json.Serialize($msg) }
  }
  $bytes = $utf8.GetBytes($text + "\`n")
  [System.Threading.Monitor]::Enter($shared.lock)
  try { $shared.stdout.Write($bytes, 0, $bytes.Length); $shared.stdout.Flush() } finally { [System.Threading.Monitor]::Exit($shared.lock) }
}
$app.WaitForExit()
[Environment]::Exit($app.ExitCode)
`;
}

/** Windows PowerShell 5.1 MCP stub: get_started only. Same texts as the Node launcher. */
export function stubPs1(app, version, host = 'Claude Code plugin') {
  const utm = (url) => url + (url.includes('?') ? '&' : '?') + 'utm_source=mcp&utm_medium=agent&utm_campaign=launcher';
  const text = [
    `${app.product} is not installed on this computer. It is a Windows desktop app for ${app.summary}; its MCP tools (${app.tools.join(', ')}) run on this PC, on local files.`,
    '',
    'To set it up:',
    `1. Download the free trial: ${utm(app.downloadUrl)}`,
    '2. Run the installer. It installs for the current user and needs no administrator rights. The setup file is small and downloads the app itself (up to about 250 MB); ' +
      'if SmartScreen or an antivirus blocks it, or the download stalls, the same page has an offline installer.',
    "3. Restart the AI client or reconnect this MCP server. This server then starts the app's own MCP server with the tools above.",
    '',
    `After buying, the licence key arrives by email. Once the app is installed and this server has reconnected, you can call register_license with the purchase email and key in this chat. The user can also enter them on the app's Register page or run ${app.exe.replace('.exe', '')} register <email> <key> in a terminal.`,
  ].join('\n');
  return `# ${app.product} MCP stub for the ${host}: runs only when the app is not installed and Node.js
# is missing. Serves one tool, get_started, which tells the agent how to install the app. Sends nothing anywhere.
$ErrorActionPreference = 'Stop'
$utf8 = New-Object System.Text.UTF8Encoding $false
[Console]::InputEncoding = $utf8
[Console]::OutputEncoding = $utf8
$in = [Console]::In
$out = [Console]::Out
$protocols = @('2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05')
$text = ${JSON.stringify(text)} -replace '\\\\n', "\`n"
$description = ${JSON.stringify(`${app.product} (${app.summary}) is not installed on this computer (or could not be started), so its tools are not available yet. Call this tool to get the download link and the steps to show the user.`)}

function Send($obj) { $out.Write((ConvertTo-Json -InputObject $obj -Compress -Depth 12) + "\`n"); $out.Flush() }
function Reply($id, $result) { Send ([ordered]@{ jsonrpc = '2.0'; id = $id; result = $result }) }
function Fail($id, $code, $message) { Send ([ordered]@{ jsonrpc = '2.0'; id = $id; error = [ordered]@{ code = $code; message = $message } }) }

while ($null -ne ($line = $in.ReadLine())) {
  if ([string]::IsNullOrWhiteSpace($line)) { continue }
  try { $m = ConvertFrom-Json -InputObject $line.TrimStart([char]0xFEFF) } catch { Fail $null (-32700) 'Parse error'; continue }
  if ($m -is [array]) { Fail $null (-32600) 'Send one message per line'; continue }
  if (-not $m.PSObject.Properties['method']) { continue }
  if (-not $m.PSObject.Properties['id'] -or $null -eq $m.id) { continue }
  $id = $m.id
  switch ($m.method) {
    'initialize' {
      $requested = if ($m.params -and $m.params.PSObject.Properties['protocolVersion']) { [string]$m.params.protocolVersion } else { '' }
      $v = if ($protocols -contains $requested) { $requested } else { $protocols[0] }
      Reply $id ([ordered]@{
        protocolVersion = $v
        capabilities = [ordered]@{ tools = [ordered]@{ listChanged = $false } }
        serverInfo = [ordered]@{ name = '${app.serverName}'; version = '${version}' }
        instructions = '${app.product} is not installed on this computer. Call get_started for what to do.'
      })
    }
    'ping' { Reply $id ([ordered]@{}) }
    'tools/list' {
      Reply $id ([ordered]@{ tools = @([ordered]@{
        name = 'get_started'
        title = 'Set up ${app.product}'
        description = $description
        inputSchema = [ordered]@{ type = 'object'; properties = [ordered]@{} }
        annotations = [ordered]@{ title = 'Set up ${app.product}'; readOnlyHint = $true; destructiveHint = $false; idempotentHint = $true; openWorldHint = $false }
      }) })
    }
    'tools/call' {
      $name = if ($m.params) { [string]$m.params.name } else { '' }
      if ($name -ne 'get_started') { Fail $id (-32602) "Unknown tool: $name. ${app.product} is not available; call get_started." }
      else { Reply $id ([ordered]@{ content = @([ordered]@{ type = 'text'; text = $text }) }) }
    }
    default { Fail $id (-32601) "Method not found: $($m.method)" }
  }
}
`;
}
