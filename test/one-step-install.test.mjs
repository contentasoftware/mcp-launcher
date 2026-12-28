// One approved line from "app missing" to server hand-over (BLD-MCP-GET-STARTED-ONE-LINE-INSTALL-1226).
// Claude's plugin directory checks hold or refuse a plugin whose MCP server script fetches or installs code
// (https://claude.com/docs/plugins/pre-submission-checklist.md: "ask people ... to install it"), so neither the
// Node launcher (src/launcher.js) nor the PowerShell stub (stub.ps1, served when Node.js is missing) installs
// anything. What these tests pin:
//   1. get_started, with the app missing, gives the one winget line for the app's Microsoft Store listing, the
//      approved sentence about what it does, the trial terms and the download page as the other way;
//   2. no code path in launcher.js or stub.ps1 starts anything but "<exe> serve" (the stub: through tool-filter.ps1
//      when the plugin has one), and winget appears in them only as text;
//   3. an id with any character other than letters, digits and dots gives no line;
//   4. stub.ps1 gives the Node launcher's text, byte for byte, and looks for the app again on every get_started;
//   5. once the app is there, both hand the connection over to "<exe> serve" without a restart.
// No winget, installer or uninstall is ever run: the tests read the command's text only. The stand-in "app" is
// node.exe under the app's file name, running a fake MCP server from a file called "serve".
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { EventEmitter } from 'node:events';
import { PassThrough } from 'node:stream';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launcherTrialText } from '../scripts/texts.mjs';
import { stubPs1, toolFilterPs1 } from '../scripts/launchers.mjs';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const { version, apps } = JSON.parse(fs.readFileSync(path.join(root, 'apps.json'), 'utf8'));
const source = fs.readFileSync(path.join(root, 'src', 'launcher.js'), 'utf8');
const require = createRequire(import.meta.url);
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'one-step-install-'));
// A stub killed after a failed assertion can leave its app running for a moment; never fail a run over the cleanup.
after(() => { try { fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 }); } catch { /* left in %TEMP% */ } });
const onWindows = process.platform === 'win32';

const storeIds = { cc: 'XP9LW30VP3QWJN', vr: 'XPFD8TK4Q1S8KL', aive: 'XP9K52T0JDGBMG', cad: 'XPFFX7DPP437CL' };
const approvedLine = (id) => `winget install --id ${id} --exact --source msstore --accept-package-agreements --accept-source-agreements`;
const approvedSentence = (name) => `This is one command for you to approve: winget asks the Microsoft Store to install ${name}. The command includes options to accept the Store and app terms. Nothing is installed until you run it.`;
const coworkSentence = 'In Cowork, paste the line into the Run box (Windows key + R) yourself: commands I run there do not reach your PC.';

/** The launcher as build.mjs packages it for one app (index.js beside app.json and package.json); `edit` changes app.json. */
let loads = 0;
// The shipped apps carry no install entry while the clean PC check is pending; the feature is tested with one put in.
const withEntry = (a) => ({ ...a, install: { winget: { id: storeIds[a.key], source: 'msstore' } } });
function load(key, edit = withEntry) {
  const app = edit(structuredClone(apps.find((a) => a.key === key)));
  const dir = path.join(tmp, `node-${key}-${loads++}`);
  fs.mkdirSync(dir);
  const { keywords, pluginRepo, ...rest } = app;
  fs.writeFileSync(path.join(dir, 'index.js'), source);
  fs.writeFileSync(path.join(dir, 'app.json'), JSON.stringify({ ...rest, trial: launcherTrialText(key) }));
  fs.writeFileSync(path.join(dir, 'package.json'), JSON.stringify({ name: app.package, version }));
  return { app, L: require(path.join(dir, 'index.js')) };
}

const keys = apps.map((a) => a.key);
const missing = (L) => L.getStartedText('win32', null);
const lineCount = (text) => text.split('\n').filter((l) => /\bwinget\b/.test(l) && /--id/.test(l)).length;

// ── 1. apps.json and the line ───────────────────────────────────────────────────

test('apps.json: no app ships the Store install line before its clean PC check has passed', () => {
  assert.deepEqual(keys.sort(), Object.keys(storeIds).sort());
  for (const app of apps) {
    assert.equal(app.install, undefined, `${app.key}: see docs/install-line-clean-pc.md before adding it back`);
    const { L } = load(app.key, (a) => a);
    assert.equal(L.installCommand(), null);
    assert.doesNotMatch(missing(L), /winget|msstore|Cowork, paste/);
    assert.ok(missing(L).includes(L.withAttribution(app.downloadUrl)), `${app.key}: the download page stays`);
    assert.doesNotMatch(fs.readFileSync(path.join(root, 'packages', app.package.split('/').pop(), 'app.json'), 'utf8'), /msstore/);
  }
});

test('installCommand: the approved line for each app', () => {
  for (const key of keys) {
    const { L } = load(key);
    assert.equal(typeof L.installCommand, 'function', 'launcher exports installCommand');
    assert.equal(L.installCommand(), approvedLine(storeIds[key]));
  }
});

test('installCommand: no line without an entry, or for an id with any character but letters, digits and dots', () => {
  const edits = [
    (a) => { delete a.install; return a; },
    (a) => ({ ...a, install: {} }),
    (a) => ({ ...a, install: { winget: { source: 'msstore' } } }),
    (a) => ({ ...a, install: { winget: { id: 42, source: 'msstore' } } }),
    ...['', 'XPFFX7DPP437CL;calc', 'XPFFX7DPP437CL & calc', 'XPFFX7DPP437CL --force', 'XPFF-X7DP', 'XPFF_X7DP', 'XPFF"X7', "XPFF'X7",
      'XPFF$X7', 'XPFF`X7', 'XPFF|X7', 'XPFF\nX7', 'XPFFX7DPP437CL\n', 'ÄPFFX7DPP437CL', 'XPFF/X7', 'XPFF\\X7', 'XPFF%X7%']
      .map((id) => (a) => ({ ...a, install: { winget: { id, source: 'msstore' } } })),
    (a) => ({ ...a, install: { winget: { id: 'XPFFX7DPP437CL', source: 'winget' } } }), // the approved line is msstore's
  ];
  for (const edit of edits) {
    const { app, L } = load('cad', edit);
    assert.equal(L.installCommand(), null, JSON.stringify(app.install));
    const text = missing(L);
    assert.doesNotMatch(text, /winget|msstore|Cowork/, JSON.stringify(app.install));
    assert.ok(text.includes(L.withAttribution(app.downloadUrl)), 'the download page stays');
    assert.ok(text.includes(launcherTrialText('cad')), 'the trial terms stay');
  }
  // Letters, digits and dots are fine (a winget community id has dots).
  assert.equal(load('cad', (a) => ({ ...a, install: { winget: { id: 'ContentaSoft.CadConverter', source: 'msstore' } } })).L.installCommand(),
    approvedLine('ContentaSoft.CadConverter'));
});

// ── get_started with the app missing ────────────────────────────────────────────

test('get_started (app missing, all 4 apps): one line with the Store id, the approved texts, trial terms and download page', () => {
  for (const key of keys) {
    const { app, L } = load(key);
    const text = missing(L);
    const line = approvedLine(storeIds[key]);
    assert.equal(lineCount(text), 1, `${key}: exactly one install line`);
    assert.equal(text.split(line).length - 1, 1, `${key}: the line appears once, unchanged`);
    assert.ok(text.split('\n').some((l) => l.trim() === line), `${key}: the line stands on a line of its own`);
    const name = app.appName || app.product;
    const sentence = approvedSentence(name);
    assert.ok(text.includes(sentence), `${key}: the approved sentence`);
    assert.ok(text.includes(coworkSentence), `${key}: the Cowork sentence`);
    assert.ok(text.includes(launcherTrialText(key)), `${key}: the trial terms`);
    const link = L.withAttribution(app.downloadUrl);
    assert.ok(text.includes(link), `${key}: the download page`);
    assert.match(text, /call get_started again when it is installed/);
    // Order: what it does, trial terms, the line, what the line does, the download page, then call again.
    const at = (s) => text.indexOf(s);
    assert.ok(at(app.summary) < at(launcherTrialText(key)));
    assert.ok(at(launcherTrialText(key)) < at(line));
    assert.ok(at(line) < at(sentence) && at(sentence) < at(coworkSentence));
    assert.ok(at(coworkSentence) < at(link));
    assert.ok(at(link) < at('call get_started again when it is installed'));
    assert.doesNotMatch(text, /30[- ]day/i);
    assert.doesNotMatch(text, /\b(macOS|Mac|Linux)\b/);
  }
});

test('no line off Windows, when the app is installed but broken, or once it is installed', () => {
  const { L } = load('cad');
  for (const text of [
    L.getStartedText('linux', null),
    L.getStartedText('win32', { exe: 'C:\\x\\cadconvert.exe', error: 'EACCES' }),
    L.getStartedText('win32', null, 'C:\\x\\cadconvert.exe'),
    L.getStartedText('win32', null, 'C:\\x\\cadconvert.exe', true),
  ]) assert.doesNotMatch(text, /winget/);
});

test('the launcher still offers one read-only tool, get_started', () => {
  const { L } = load('cad');
  const reply = JSON.parse(L.handleLine(JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }), 'win32', L.newSession('win32', null, () => [])));
  assert.deepEqual(reply.result.tools.map((t) => t.name), ['get_started'], 'no install tool');
  assert.equal(reply.result.tools[0].annotations.readOnlyHint, true);
});

// ── 2. Nothing runs winget or an installer ──────────────────────────────────────

test('launcher.js: every process it starts is "<exe> serve"; winget is only text', () => {
  const spawns = source.match(/\bspawn\w*\([^)]*\)/g) || [];
  assert.equal(spawns.length, 2);
  for (const s of spawns) assert.match(s, /^spawn\(exe, \['serve'\]/, s);
  assert.equal((source.match(/require\('child_process'\)/g) || []).length, 1);
  assert.match(source, /const \{ spawn \} = require\('child_process'\);/, 'only spawn is taken from child_process');
  assert.doesNotMatch(source, /\b(exec|execFile|execSync|execFileSync|spawnSync|fork)\b|https?\.(get|request)|\bfetch\(|\bnet\.|\beval\(|new Function/);
  // Outside string and template literals there is no winget at all (app.json's field install.winget is data).
  const code = source.replace(/\binstall\.winget\b/g, 'install.entry').replace(/`(?:\\[\s\S]|\$\{[^}]*\}|[^`\\])*`|'(?:\\.|[^'\\\n])*'|"(?:\\.|[^"\\\n])*"/g, '""').replace(/\/\/.*$|\/\*[\s\S]*?\*\//gm, '');
  assert.doesNotMatch(code, /winget|msstore/i);
});

test('stub.ps1: one process start, of "<exe> serve" (through tool-filter.ps1 when present); winget is only text', () => {
  for (const app of apps.map(withEntry)) {
    const script = stubPs1(app, version);
    assert.equal((script.match(/Process\]::Start\(/g) || []).length, 1, `${app.key}: one process start`);
    assert.deepEqual(script.match(/\$psi\.FileName = .*/g), ['$psi.FileName = (Join-Path $PSHOME \'powershell.exe\')', '$psi.FileName = $exe']);
    assert.deepEqual(script.match(/\$psi\.Arguments = .*/g), [
      '$psi.Arguments = \'-NoProfile -NonInteractive -ExecutionPolicy Bypass -File "\' + $filter + \'" "\' + $exe + \'" serve\'',
      '$psi.Arguments = \'serve\'',
    ]);
    assert.doesNotMatch(script, /Start-Process|Invoke-Expression|\biex\b|Invoke-WebRequest|Invoke-RestMethod|\biwr\b|\birm\b|WebClient|DownloadFile|DownloadString|Net\.Http|BitsTransfer|msiexec|Start-Job|cmd(\.exe)? \/c|AddScript\(\$text|ScriptBlock\]::Create/i);
    assert.doesNotMatch(script, /(^|[\s;({=])&\s*[$'"(]/m, 'no call operator');
    // The texts are double-quoted strings with every $ and backtick escaped, so nothing in them is expanded or run.
    for (const [, body] of script.matchAll(/^\$\w+Text = "((?:`[\s\S]|[^"`])*)"$/gm)) assert.doesNotMatch(body, /(^|[^`])\$/);
    assert.equal(script.match(/^\$\w+Text = "/gm).length, 3);
    // Without comments and strings, nothing names winget.
    const code = script.replace(/^\s*#.*$/gm, '').replace(/'(?:[^']|'')*'|"(?:`[\s\S]|""|[^"`])*"/g, "''");
    assert.doesNotMatch(code, /winget|msstore/i, `${app.key}: winget only inside text`);
    assert.match(script, /winget install --id/, `${app.key}: the line is in the text`);
  }
});

// ── 4/5. The PowerShell stub, run for real (Windows PowerShell 5.1) ─────────────

const powershell = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');

const fakeApp = (tools) => `
let init = null;
let initialized = false;
const send = (o) => process.stdout.write(JSON.stringify(o) + '\\n');
require('readline').createInterface({ input: process.stdin }).on('line', (l) => {
  const m = JSON.parse(l);
  if (m.method === 'initialize') {
    init = m.params;
    return send({ jsonrpc: '2.0', id: m.id, result: { protocolVersion: m.params.protocolVersion, capabilities: { tools: { listChanged: false } }, serverInfo: { name: 'fake-app', version: '1' } } });
  }
  if (m.method === 'notifications/initialized') { initialized = true; return; }
  if (m.id === undefined) return;
  if (!init) return send({ jsonrpc: '2.0', id: m.id, error: { code: -32002, message: 'Server not initialized' } });
  if (m.method === 'tools/list') return send({ jsonrpc: '2.0', id: m.id, result: { tools: ${JSON.stringify(tools)}.map((name) => ({ name, inputSchema: { type: 'object' } })) } });
  if (m.method === 'tools/call') return send({ jsonrpc: '2.0', id: m.id, result: { content: [{ type: 'text', text: JSON.stringify({ tool: m.params.name, init, initialized }) }] } });
  send({ jsonrpc: '2.0', id: m.id, error: { code: -32601, message: 'no' } });
});
`;

let stubs = 0;
/**
 * Runs stub.ps1 for `app` the way launch.cmd does, with no app anywhere it looks except the override path
 * (dir/app/<exe>), which `install()` fills. `filterTools` puts a tool-filter.ps1 for those tools beside it.
 */
function startStub(app, { filterTools = null, serve = fakeApp(app.tools.slice(0, 1)) } = {}) {
  const dir = path.join(tmp, `stub-${app.key}-${stubs++}`);
  const empty = path.join(dir, 'empty');
  fs.mkdirSync(empty, { recursive: true });
  fs.writeFileSync(path.join(dir, 'stub.ps1'), stubPs1(app, version));
  if (filterTools) fs.writeFileSync(path.join(dir, 'tool-filter.ps1'), toolFilterPs1(app, filterTools));
  fs.writeFileSync(path.join(dir, 'serve'), serve);
  const exe = path.join(dir, 'app', app.exe);
  const child = spawn(powershell, ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', path.join(dir, 'stub.ps1')], {
    cwd: dir,
    windowsHide: true,
    env: {
      SystemRoot: process.env.SystemRoot, CONTENTA_INTERNAL: '1', LOCALAPPDATA: empty, PATH: empty,
      ProgramFiles: empty, ProgramW6432: empty, 'ProgramFiles(x86)': empty, [app.overrideEnv]: exe,
    },
  });
  const lines = [];
  let buf = '';
  let err = '';
  let wake = () => {};
  child.stdout.setEncoding('utf8').on('data', (d) => {
    buf += d;
    const parts = buf.split('\n');
    buf = parts.pop();
    for (const p of parts) if (p.trim()) lines.push(JSON.parse(p));
    wake();
  });
  child.stderr.setEncoding('utf8').on('data', (d) => { err += d; });
  const exited = new Promise((r) => child.on('exit', r));
  return {
    exe, lines, exited, stderr: () => err,
    send: (...msgs) => child.stdin.write(msgs.map((m) => JSON.stringify(m) + '\n').join('')),
    end: () => child.stdin.end(),
    kill: () => child.kill(),
    install(bogus) {
      fs.mkdirSync(path.dirname(exe), { recursive: true });
      if (bogus) return fs.writeFileSync(exe, 'this is not a program');
      try { fs.linkSync(process.execPath, exe); } catch { fs.copyFileSync(process.execPath, exe); }
    },
    /** Resolves once `count` lines have arrived; fails after 30 s. */
    async until(count) {
      const deadline = Date.now() + 30000;
      while (lines.length < count) {
        if (Date.now() > deadline) assert.fail(`expected ${count} lines, got ${lines.length}: ${JSON.stringify(lines)}\n${err}`);
        await new Promise((r) => { wake = r; setTimeout(r, 200); });
      }
    },
  };
}

const initRequest = { jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'stub-client', version: '4.2' } } };
const initialized = { jsonrpc: '2.0', method: 'notifications/initialized' };
const getStartedCall = (id) => ({ jsonrpc: '2.0', id, method: 'tools/call', params: { name: 'get_started', arguments: {} } });
const listChanged = { jsonrpc: '2.0', method: 'notifications/tools/list_changed' };

for (const key of keys) {
  test(`stub.ps1 (${key}): get_started gives the Node launcher's text and line, byte for byte`, { skip: !onWindows }, async () => {
    const { app, L } = load(key);
    const c = startStub(app);
    try {
      c.send(initRequest, initialized, { jsonrpc: '2.0', id: 2, method: 'tools/list' }, getStartedCall(3));
      c.end();
      assert.equal(await c.exited, 0, c.stderr());
      assert.deepEqual(c.lines.map((l) => l.id), [1, 2, 3]);
      assert.equal(c.lines[0].result.capabilities.tools.listChanged, true, 'the stub can hand over, so the list can change');
      assert.deepEqual(c.lines[1].result.tools.map((t) => t.name), ['get_started']);
      const text = c.lines[2].result.content[0].text;
      assert.equal(text, missing(L));
      assert.equal(lineCount(text), 1);
      assert.ok(text.includes(approvedLine(storeIds[key])));
    } finally { c.kill(); }
  });
}

test('stub.ps1: with no install entry, the Node launcher\'s text: download page, no line', { skip: !onWindows }, async () => {
  const noEntry = (a) => { delete a.install; return a; };
  const { app, L } = load('vr', noEntry);
  const c = startStub(app);
  try {
    c.send(initRequest, getStartedCall(2));
    c.end();
    assert.equal(await c.exited, 0, c.stderr());
    const text = c.lines[1].result.content[0].text;
    assert.equal(text, missing(L));
    assert.doesNotMatch(text, /winget/);
    assert.ok(text.includes(L.withAttribution(app.downloadUrl)));
  } finally { c.kill(); }
});

test('stub.ps1: looks for the app on every get_started and, once it is there, hands over without a restart', { skip: !onWindows }, async () => {
  const { app, L } = load('cad');
  const c = startStub(app);
  try {
    c.send(initRequest, initialized, getStartedCall(2));
    await c.until(2);
    assert.equal(c.lines[1].result.content[0].text, missing(L), 'first call: not installed');

    c.install(); // the user ran the line
    c.send(getStartedCall(3));
    await c.until(4);
    assert.equal(c.lines[2].id, 3);
    assert.equal(c.lines[2].result.content[0].text, L.getStartedText('win32', null, c.exe, true), 'the Node launcher\'s hand-over text');
    assert.match(c.lines[2].result.content[0].text, /in Cowork always start a new session/);
    assert.deepEqual(c.lines[3], listChanged);

    c.send({ jsonrpc: '2.0', id: 4, method: 'tools/list' });
    await c.until(5);
    assert.deepEqual(c.lines[4].result.tools.map((t) => t.name), ['convert_cad']);

    c.send({ jsonrpc: '2.0', id: 'call-5', method: 'tools/call', params: { name: 'convert_cad', arguments: {} } });
    await c.until(6);
    const seen = JSON.parse(c.lines[5].result.content[0].text);
    assert.equal(seen.tool, 'convert_cad');
    assert.deepEqual(seen.init, initRequest.params, 'the app got the client\'s own initialize');
    assert.equal(seen.initialized, true);

    c.end();
    assert.equal(await c.exited, 0, c.stderr());
    assert.equal(c.lines.length, 6, 'no reply to the replayed initialize, nothing twice');
    assert.deepEqual(c.lines.filter((l) => l.id !== undefined).map((l) => l.id), [1, 2, 3, 4, 'call-5']);
  } finally { c.kill(); }
});

test('stub.ps1: requests sent right behind get_started are answered once, in order, by the app', { skip: !onWindows }, async () => {
  const { app } = load('cad');
  const c = startStub(app);
  try {
    c.send(initRequest, initialized);
    await c.until(1);
    c.install();
    c.send(getStartedCall(2), { jsonrpc: '2.0', id: 3, method: 'tools/list' },
      { jsonrpc: '2.0', id: 4, method: 'tools/call', params: { name: 'convert_cad' } });
    c.end();
    assert.equal(await c.exited, 0, c.stderr());
    assert.deepEqual(c.lines.map((l) => l.id ?? l.method), [1, 2, 'notifications/tools/list_changed', 3, 4]);
    assert.match(c.lines[1].result.content[0].text, /The app is installed/);
    assert.deepEqual(c.lines[3].result.tools.map((t) => t.name), ['convert_cad']);
    assert.equal(JSON.parse(c.lines[4].result.content[0].text).tool, 'convert_cad');
  } finally { c.kill(); }
});

test('stub.ps1: an app that cannot be started gives the Node launcher\'s connection warning', { skip: !onWindows }, async () => {
  const { app, L } = load('cad');
  const c = startStub(app);
  try {
    c.send(initRequest, initialized);
    await c.until(1);
    c.install(true);
    c.send(getStartedCall(2), { jsonrpc: '2.0', id: 3, method: 'tools/list' });
    await c.until(3);
    const text = c.lines[1].result.content[0].text;
    assert.equal(text, L.getStartedText('win32', null, c.exe));
    assert.match(text, /has not connected/);
    assert.deepEqual(c.lines[2].result.tools.map((t) => t.name), ['get_started'], 'the stub is still serving');
    c.end();
    assert.equal(await c.exited, 0, c.stderr());
  } finally { c.kill(); }
});

test('stub.ps1: the photo plugin\'s hand-over goes through its tool-filter.ps1, so a hidden tool stays hidden', { skip: !onWindows }, async () => {
  const cc = apps.find((a) => a.key === 'cc');
  const shown = cc.tools.filter((t) => t !== 'ai_transform');
  const { L } = load('cc', (a) => ({ ...a, tools: shown }));
  const c = startStub({ ...cc, tools: shown }, { filterTools: shown, serve: fakeApp(['convert_image', 'ai_transform']) });
  try {
    c.send(initRequest, initialized);
    await c.until(1);
    c.install();
    c.send(getStartedCall(2));
    await c.until(3);
    assert.equal(c.lines[1].result.content[0].text, L.getStartedText('win32', null, c.exe, true));
    assert.deepEqual(c.lines[2], listChanged);
    c.send({ jsonrpc: '2.0', id: 3, method: 'tools/list' }, { jsonrpc: '2.0', id: 4, method: 'tools/call', params: { name: 'ai_transform', arguments: {} } });
    await c.until(5);
    // The filter answers the refusal itself, so it may arrive before the app's tool list.
    const byId = (id) => c.lines.find((l) => l.id === id);
    assert.deepEqual(byId(3).result.tools.map((t) => t.name), ['convert_image']);
    assert.equal(byId(4).error.code, -32602, 'the filter refuses the hidden tool');
    c.end();
    assert.equal(await c.exited, 0, c.stderr());
  } finally { c.kill(); }
});

// ── 5. The Node launcher's hand-over, with the line in its first answer ────────

test('Node launcher, whole flow: the line first, then the next get_started starts the app on this connection', async () => {
  const { app, L } = load('cad');
  const exe = `C:\\Users\\u\\AppData\\Local\\Programs\\${app.installFolder}\\${app.exe}`;
  let installed = false;
  const started = [];
  const child = Object.assign(new EventEmitter(), { stdin: new PassThrough(), stdout: new PassThrough(), kill() {} });
  const session = L.newSession('win32', null, () => (installed ? [exe] : []), (e) => { started.push(e); return child; });
  const out = [];
  session.write = (line) => out.push(JSON.parse(line.toString()));
  session.exit = () => {};
  session.startTimeoutMs = 2000;

  L.receiveLine(JSON.stringify(initRequest), session);
  L.receiveLine(JSON.stringify(getStartedCall(2)), session);
  assert.ok(out[1].result.content[0].text.includes(approvedLine(storeIds.cad)), 'first answer carries the line');
  assert.deepEqual(started, [], 'nothing is started while the app is missing');

  installed = true;
  child.stdin.on('data', (chunk) => {
    for (const line of chunk.toString().split('\n').filter(Boolean)) {
      const m = JSON.parse(line);
      if (m.method === 'initialize') child.stdout.write(JSON.stringify({ jsonrpc: '2.0', id: m.id, result: { protocolVersion: '2025-06-18', capabilities: { tools: {} }, serverInfo: { name: 'app', version: '1' } } }) + '\n');
    }
  });
  const handedOver = new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error('no hand-over')), 3000);
    session.onHandOver = () => { clearTimeout(t); resolve(); };
  });
  L.receiveLine(JSON.stringify(getStartedCall(3)), session);
  await handedOver;
  assert.deepEqual(started, [exe], 'the only start is the app, for "serve"');
  const answer = out.find((m) => m.id === 3).result.content[0].text;
  assert.match(answer, /in Cowork always start a new session/);
  assert.doesNotMatch(answer, /winget/);
  assert.ok(out.some((m) => m.method === 'notifications/tools/list_changed'));
});
