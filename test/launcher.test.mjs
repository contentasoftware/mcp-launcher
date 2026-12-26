import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { stubPs1 } from '../scripts/launchers.mjs';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const require = createRequire(import.meta.url);
const pkgDir = path.join(root, 'packages', 'contenta-photo-converter-mcp');
const L = require(path.join(pkgDir, 'index.js'));

const winEnv = (extra = {}) => ({ LOCALAPPDATA: 'C:\\Users\\u\\AppData\\Local', PATH: '', ProgramFiles: 'C:\\Program Files', ...extra });

test('finds the per-user install first', () => {
  const want = 'C:\\Users\\u\\AppData\\Local\\Programs\\ContentaConverter\\contenta.exe';
  assert.equal(L.findCli(winEnv(), 'win32', (p) => p === want), want);
});

test('falls back to PATH, then Program Files', () => {
  const onPath = 'D:\\tools\\contenta.exe';
  assert.equal(L.findCli(winEnv({ PATH: 'C:\\x;"D:\\tools"' }), 'win32', (p) => p === onPath), onPath);
  const allUsers = 'C:\\Program Files\\ContentaConverter\\contenta.exe';
  assert.equal(L.findCli(winEnv(), 'win32', (p) => p === allUsers), allUsers);
});

test('override env wins; nothing found = null; non-Windows looks only at the override', () => {
  assert.equal(L.findCli(winEnv({ CONTENTASOFT_CC_EXE: 'E:\\c.exe' }), 'win32', (p) => p === 'E:\\c.exe'), 'E:\\c.exe');
  assert.equal(L.findCli(winEnv(), 'win32', () => false), null);
  assert.deepEqual(L.candidatePaths({ LOCALAPPDATA: 'x', PATH: 'y' }, 'darwin'), []);
});

// Model a missing app even on machines where Converter is installed.
const call = (obj, platform = 'win32') =>
  JSON.parse(L.handleLine(JSON.stringify(obj), platform, L.newSession(platform, null, () => [])));

test('stub: initialize negotiates and says the app is missing', () => {
  const r = call({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2024-11-05' } });
  assert.equal(r.result.protocolVersion, '2024-11-05');
  assert.equal(r.result.serverInfo.name, 'contenta-photo-converter'); // the stub answers with apps.json serverName; the installed app itself still says contenta-converter until the next CC release
  assert.match(r.result.instructions, /not installed/);
  assert.equal(call({ jsonrpc: '2.0', id: 2, method: 'initialize', params: { protocolVersion: '2099-01-01' } }).result.protocolVersion, '2025-11-25');
});

test('stub: lists only get_started, read-only', () => {
  const tools = call({ jsonrpc: '2.0', id: 1, method: 'tools/list' }).result.tools;
  assert.equal(tools.length, 1);
  assert.equal(tools[0].name, 'get_started');
  assert.equal(tools[0].annotations.readOnlyHint, true);
  assert.match(tools[0].description, /free trial, no end date/);
});

test('stub: get_started gives the attributed download link and the steps', () => {
  const text = call({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'get_started', arguments: {} } }).result.content[0].text;
  assert.match(text, /https:\/\/www\.contenta-converter\.com\/download\.php\?utm_source=mcp&utm_medium=agent&utm_campaign=launcher/);
  assert.match(text, /no administrator rights/);
  assert.match(text, /convert_image/);
});

function assertRegistration(text) {
  // The tool list already names register_license. Check the instructions themselves.
  assert.match(text, /call register_license with the purchase email and key in this chat/);
  assert.match(text, /Register page/);
  assert.match(text, /contenta register <email> <key>/);
  assert.doesNotMatch(text, /does not need to go through this chat/);
}

test('PowerShell stub gives the same licence registration options', () => {
  const { apps, version } = require('../apps.json');
  const script = stubPs1(apps.find((app) => app.key === 'cc'), version);
  assertRegistration(script);
  const licence = L.getStartedText('win32').split('\n').at(-1);
  assert.ok(script.includes(licence), 'Keep Node and PowerShell registration wording identical');
});

test('stub: get_started names the install pitfalls and how to enter a licence key', () => {
  const text = call({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'get_started', arguments: {} } }).result.content[0].text;
  assert.match(text, /offline installer/);
  assert.match(text, /SmartScreen/);
  assertRegistration(text);
});

function getStarted(session) {
  const request = { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'get_started' } };
  const response = JSON.parse(L.handleLine(JSON.stringify(request), session.platform, session));
  assert.equal(response.error, undefined);
  return response.result.content[0].text;
}

test('stub: get_started sees an install made after start', () => {
  const exe = 'C:\\Users\\u\\AppData\\Local\\Programs\\ContentaConverter\\contenta.exe';
  const session = L.newSession('win32', null, () => [exe]);
  const text = getStarted(session);
  assert.ok(text.includes('(' + exe + ')'), text);
  assert.match(text, /The app is installed\. If its tools do not appear, start a new session/);
  assert.match(text, /convert_image/);
  assertRegistration(text);
  assert.doesNotMatch(text, /is not installed|download\.php/);
});

test('stub: get_started checks the per-user path again on the same connection', () => {
  const exe = 'C:\\Users\\u\\AppData\\Local\\Programs\\ContentaConverter\\contenta.exe';
  let installed = false;
  const session = L.newSession('win32', null, () => L.findAll(winEnv(), 'win32', (p) => installed && p === exe));
  assert.equal(getStarted(session), L.getStartedText('win32', null));
  installed = true;
  assert.ok(getStarted(session).includes(exe));
});

test('stub: get_started keeps the download text for empty or failed probes', () => {
  const expected = L.getStartedText('win32', null);
  assert.equal(getStarted(L.newSession('win32', null, () => [])), expected);
  assert.equal(getStarted(L.newSession('win32', null, () => { throw new Error('unreadable'); })), expected);
});

test('stub: on macOS/Linux get_started says Windows only', () => {
  const text = call({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'get_started' } }, 'darwin').result.content[0].text;
  assert.match(text, /Windows 10 and 11 only/);
});

test('stub: a real tool name is refused with a pointer to get_started', () => {
  const r = call({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'convert_image' } });
  assert.equal(r.error.code, -32602);
  assert.match(r.error.message, /get_started/);
});

test('stub: notifications get nothing, ping gets {}, batches get arrays, garbage gets -32700', () => {
  assert.equal(L.handleLine('{"jsonrpc":"2.0","method":"notifications/initialized"}'), null);
  assert.deepEqual(call({ jsonrpc: '2.0', id: 9, method: 'ping' }).result, {});
  const batch = JSON.parse(L.handleLine('[{"jsonrpc":"2.0","id":1,"method":"ping"},{"jsonrpc":"2.0","method":"notifications/x"}]'));
  assert.equal(batch.length, 1);
  assert.equal(JSON.parse(L.handleLine('{nope')).error.code, -32700);
});

test('end to end: with no app installed the process serves the stub over stdio', async () => {
  const empty = fs.mkdtempSync(path.join(os.tmpdir(), 'mcpl-'));
  const child = spawn(process.execPath, [path.join(pkgDir, 'index.js')], {
    env: { SystemRoot: process.env.SystemRoot, CONTENTA_INTERNAL: '1', LOCALAPPDATA: empty, PATH: empty, ProgramFiles: empty },
  });
  let out = '';
  child.stdout.on('data', (d) => { out += d; });
  child.stdin.end([
    '{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-06-18","clientInfo":{"name":"t","version":"1"}}}',
    '{"jsonrpc":"2.0","method":"notifications/initialized"}',
    '{"jsonrpc":"2.0","id":2,"method":"tools/call","params":{"name":"get_started"}}',
  ].join('\n') + '\n');
  const code = await new Promise((r) => child.on('exit', r));
  assert.equal(code, 0);
  const lines = out.trim().split('\n').map((l) => JSON.parse(l));
  assert.deepEqual(lines.map((l) => l.id), [1, 2]);
  assert.match(lines[1].result.content[0].text, /download\.php/);
});

// ── hand-over to an app installed during the session ────────────────────────────

test('stub: initialize says the tool list can change', () => {
  const r = call({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18' } });
  assert.equal(r.result.capabilities.tools.listChanged, true);
});

// The fake app: node.exe stands in for the installed exe (the launcher runs `<exe> serve`, and node runs the
// file called "serve" in the cwd). Like the real app it refuses everything before initialize.
const fakeAppScript = `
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
  if (m.method === 'tools/list') return send({ jsonrpc: '2.0', id: m.id, result: { tools: [{ name: 'convert_cad', inputSchema: { type: 'object' } }] } });
  if (m.method === 'tools/call') return send({ jsonrpc: '2.0', id: m.id, result: { content: [{ type: 'text', text: JSON.stringify({ tool: m.params.name, init, initialized }) }] } });
  send({ jsonrpc: '2.0', id: m.id, error: { code: -32601, message: 'no' } });
});
`;

/** Starts the launcher with no app; `install()` makes the app appear where the launcher looks for it. */
function startWithoutApp(serveScript) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mcpl-'));
  const empty = fs.mkdtempSync(path.join(os.tmpdir(), 'mcpl-'));
  fs.writeFileSync(path.join(dir, 'serve'), serveScript);
  const exe = path.join(dir, 'app', 'contenta.exe');
  const child = spawn(process.execPath, [path.join(pkgDir, 'index.js')], {
    cwd: dir,
    env: { SystemRoot: process.env.SystemRoot, CONTENTA_INTERNAL: '1', LOCALAPPDATA: empty, PATH: empty, ProgramFiles: empty, CONTENTASOFT_CC_EXE: exe },
  });
  const lines = [];
  let buf = '';
  let wake = () => {};
  child.stdout.setEncoding('utf8').on('data', (d) => {
    buf += d;
    const parts = buf.split('\n');
    buf = parts.pop();
    for (const p of parts) if (p.trim()) lines.push(JSON.parse(p));
    wake();
  });
  child.stderr.resume();
  const exited = new Promise((r) => child.on('exit', r));
  return {
    exe,
    lines,
    exited,
    send: (...msgs) => child.stdin.write(msgs.map((m) => JSON.stringify(m) + '\n').join('')),
    end: () => child.stdin.end(),
    kill: () => child.kill(),
    install(bogus) {
      fs.mkdirSync(path.dirname(exe), { recursive: true });
      if (bogus) return fs.writeFileSync(exe, 'this is not a program');
      try { fs.linkSync(process.execPath, exe); } catch { fs.copyFileSync(process.execPath, exe); }
    },
    /** Resolves once `count` lines have arrived; fails after 20 s. */
    async until(count) {
      const deadline = Date.now() + 20000;
      while (lines.length < count) {
        if (Date.now() > deadline) assert.fail(`expected ${count} lines, got ${lines.length}: ${JSON.stringify(lines)}`);
        await new Promise((r) => { wake = r; setTimeout(r, 200); });
      }
    },
  };
}

const initRequest = { jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'handover-client', version: '4.2' } } };
const initialized = { jsonrpc: '2.0', method: 'notifications/initialized' };
const getStartedCall = (id) => ({ jsonrpc: '2.0', id, method: 'tools/call', params: { name: 'get_started' } });
const listChanged = { jsonrpc: '2.0', method: 'notifications/tools/list_changed' };

test("stub: after an install the app's tools answer on the same connection", { skip: process.platform !== 'win32' }, async () => {
  const c = startWithoutApp(fakeAppScript);
  try {
    c.send(initRequest, initialized, getStartedCall(2));
    await c.until(2);
    assert.equal(c.lines[0].result.capabilities.tools.listChanged, true);
    assert.match(c.lines[1].result.content[0].text, /is not installed/);
    assert.match(c.lines[1].result.content[0].text, /download\.php/);

    c.install();
    c.send(getStartedCall(3));
    await c.until(4);
    assert.equal(c.lines[2].id, 3);
    const text = c.lines[2].result.content[0].text;
    assert.ok(text.includes('(' + c.exe + ')'), text);
    assert.match(text, /The app is installed\. If its tools do not appear, start a new session/);
    assert.doesNotMatch(text, /has not connected/);
    assert.doesNotMatch(text, /is not installed|download\.php/);
    assertRegistration(text);
    assert.deepEqual(c.lines[3], listChanged);

    c.send({ jsonrpc: '2.0', id: 4, method: 'tools/list' });
    await c.until(5);
    assert.equal(c.lines[4].id, 4);
    assert.deepEqual(c.lines[4].result.tools.map((t) => t.name), ['convert_cad']);

    c.send({ jsonrpc: '2.0', id: 'call-5', method: 'tools/call', params: { name: 'convert_cad', arguments: {} } });
    await c.until(6);
    assert.equal(c.lines[5].id, 'call-5');
    const seen = JSON.parse(c.lines[5].result.content[0].text);
    assert.equal(seen.tool, 'convert_cad');
    // The app got the client's own initialize, and the notification that follows it.
    assert.deepEqual(seen.init, initRequest.params);
    assert.equal(seen.initialized, true);

    c.end();
    assert.equal(await c.exited, 0);
    // Nothing else reached the client: one list_changed, no reply to the replayed initialize, no duplicate.
    assert.equal(c.lines.length, 6);
    assert.equal(c.lines.filter((l) => l.method === 'notifications/tools/list_changed').length, 1);
    assert.deepEqual(c.lines.filter((l) => l.id !== undefined).map((l) => l.id), [1, 2, 3, 4, 'call-5']);
    assert.ok(!c.lines.some((l) => l.result && l.result.serverInfo && l.result.serverInfo.name === 'fake-app'));
  } finally { c.kill(); }
});

test('stub: requests sent right behind get_started are answered once, in order, by the app', { skip: process.platform !== 'win32' }, async () => {
  const c = startWithoutApp(fakeAppScript);
  try {
    c.send(initRequest, initialized);
    await c.until(1); // the launcher has started as the stub; the app appears only now
    c.install();
    // One write: the client does not wait for the get_started reply.
    c.send(getStartedCall(2), { jsonrpc: '2.0', id: 3, method: 'tools/list' },
      { jsonrpc: '2.0', id: 4, method: 'tools/call', params: { name: 'convert_cad' } });
    c.end();
    assert.equal(await c.exited, 0);
    assert.deepEqual(c.lines.map((l) => l.id ?? l.method), [1, 2, 'notifications/tools/list_changed', 3, 4]);
    assert.match(c.lines[1].result.content[0].text, /The app is installed/);
    assert.deepEqual(c.lines[3].result.tools.map((t) => t.name), ['convert_cad']);
    assert.equal(JSON.parse(c.lines[4].result.content[0].text).tool, 'convert_cad');
  } finally { c.kill(); }
});

for (const [name, bogus, script] of [
  ['cannot be started', true, ''],
  ['exits before answering initialize', false, 'process.exit(2);'],
]) {
  test(`stub: an installed app that ${name} leaves get_started with the connection warning`, { skip: process.platform !== 'win32' }, async () => {
    const c = startWithoutApp(script);
    try {
      c.send(initRequest, initialized);
      await c.until(1); // the launcher has started as the stub; the app appears only now
      c.install(bogus);
      c.send(getStartedCall(2), { jsonrpc: '2.0', id: 3, method: 'tools/list' });
      await c.until(3);
      assert.deepEqual(c.lines.map((l) => l.id), [1, 2, 3]);
      const text = c.lines[1].result.content[0].text;
      assert.equal(text, L.getStartedText('win32', null, c.exe));
      assert.match(text, /has not connected/);
      assert.doesNotMatch(text, /available in this chat/);
      assert.deepEqual(c.lines[2].result.tools.map((t) => t.name), ['get_started']);
      c.end();
      assert.equal(await c.exited, 0);
      assert.equal(c.lines.length, 3);
    } finally { c.kill(); }
  });
}

// JSON-RPC batches are legal before MCP 2025-06-18; a get_started inside one hands over as well.
const oldInitRequest = { jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-03-26', capabilities: {}, clientInfo: { name: 'batch-client', version: '1.0' } } };

test('stub: a batched get_started after an install hands over and answers the batch as one array', { skip: process.platform !== 'win32' }, async () => {
  const c = startWithoutApp(fakeAppScript);
  try {
    c.send(oldInitRequest, initialized);
    await c.until(1); // the launcher has started as the stub; the app appears only now
    assert.equal(c.lines[0].result.protocolVersion, '2025-03-26');
    c.install();
    c.send([{ jsonrpc: '2.0', id: 10, method: 'ping' }, getStartedCall(11), { jsonrpc: '2.0', method: 'notifications/x' },
      { jsonrpc: '2.0', id: 12, method: 'tools/call', params: { name: 'get_started' } }]);
    await c.until(3);
    // One array for the batch, each request answered once, then exactly one list_changed.
    assert.ok(Array.isArray(c.lines[1]), JSON.stringify(c.lines[1]));
    assert.deepEqual(c.lines[1].map((r) => r.id), [10, 11, 12]);
    assert.deepEqual(c.lines[1][0].result, {});
    for (const r of c.lines[1].slice(1)) {
      const text = r.result.content[0].text;
      assert.ok(text.includes('(' + c.exe + ')'), text);
      assert.match(text, /The app is installed\. If its tools do not appear, start a new session/);
      assert.doesNotMatch(text, /is not installed|download\.php/);
    }
    assert.deepEqual(c.lines[2], listChanged);

    // After the switch a batch goes to the app like any other line.
    c.send({ jsonrpc: '2.0', id: 13, method: 'tools/list' },
      { jsonrpc: '2.0', id: 'call-14', method: 'tools/call', params: { name: 'convert_cad', arguments: {} } });
    await c.until(5);
    assert.equal(c.lines[3].id, 13);
    assert.deepEqual(c.lines[3].result.tools.map((t) => t.name), ['convert_cad']);
    assert.equal(c.lines[4].id, 'call-14');
    const seen = JSON.parse(c.lines[4].result.content[0].text);
    assert.equal(seen.tool, 'convert_cad');
    assert.deepEqual(seen.init, oldInitRequest.params);
    assert.equal(seen.initialized, true);

    c.end();
    assert.equal(await c.exited, 0);
    assert.equal(c.lines.length, 5);
    assert.equal(c.lines.filter((l) => l.method === 'notifications/tools/list_changed').length, 1);
    assert.ok(!c.lines.flat().some((l) => l.result && l.result.serverInfo && l.result.serverInfo.name === 'fake-app'));
  } finally { c.kill(); }
});

test('stub: a batched get_started for an app that cannot be started keeps the stub and the connection warning', { skip: process.platform !== 'win32' }, async () => {
  const c = startWithoutApp('');
  try {
    c.send(oldInitRequest, initialized);
    await c.until(1);
    c.install(true);
    c.send([{ jsonrpc: '2.0', id: 10, method: 'ping' }, getStartedCall(11)]);
    c.send({ jsonrpc: '2.0', id: 12, method: 'tools/list' });
    await c.until(3);
    assert.ok(Array.isArray(c.lines[1]), JSON.stringify(c.lines[1]));
    assert.deepEqual(c.lines[1].map((r) => r.id), [10, 11]);
    assert.equal(c.lines[1][1].result.content[0].text, L.getStartedText('win32', null, c.exe));
    assert.equal(c.lines[2].id, 12);
    assert.deepEqual(c.lines[2].result.tools.map((t) => t.name), ['get_started']);
    c.end();
    assert.equal(await c.exited, 0);
    assert.equal(c.lines.length, 3);
  } finally { c.kill(); }
});

test('the hand-over wording keeps the licence paragraph of the download text', () => {
  const licence = L.getStartedText('win32').split('\n').at(-1);
  assert.equal(L.getStartedText('win32', null, 'C:\\x\\contenta.exe', true).split('\n').at(-1), licence);
  assert.equal(L.getStartedText('win32', null, 'C:\\x\\contenta.exe').split('\n').at(-1), licence);
});
