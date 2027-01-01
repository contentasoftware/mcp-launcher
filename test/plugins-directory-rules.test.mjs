// Claude directory rules for the four generated plugins (BLD-MCP-PLUGINS-DIRECTORY-RULES-1226, refusals read on
// claude.ai/directory/manage on 2026-12-26):
//   1. "Your own promotion in results, not stated": every README says, under Price and trial, that the plugin's
//      commands, its skill and the app's tools can add a line about the price or the licence, and when. The test
//      checks that statement against the generated command and skill texts.
//   2. "One tool returns an AI-generated media file": the photo plugin offers no ai_transform. Nothing in it names
//      the tool, and its launcher leaves the tool out of tools/list and refuses tools/call for it, also when the
//      installed app offers it. Every other tool passes through unchanged. The npm package keeps the tool.
// The plugins are generated into a temporary folder: D:\Contenta\Tools\mcp-plugins holds the plugin repositories.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import * as texts from '../scripts/texts.mjs';
import { launchCmd } from '../scripts/launchers.mjs';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const { apps } = JSON.parse(fs.readFileSync(path.join(root, 'apps.json'), 'utf8'));
const appOf = (key) => apps.find((a) => a.key === key);
const pluginName = { cc: 'contenta-photo-converter', vr: 'videorecompress-studio', aive: 'contentasoft-ai-video-enhancer', cad: 'contentasoft-cad-converter' };
const skillName = { cc: 'contenta-image-processing', vr: 'contenta-video', aive: 'contenta-video-enhancer', cad: 'contenta-cad' };
const hidden = 'ai_transform';
const ccShownTools = appOf('cc').tools.filter((t) => t !== hidden);
const count = (text, needle) => text.split(needle).length - 1;
const body = (md) => md.replace(/^---\n[\s\S]*?\n---\n/, '');

const buildScript = path.join(root, 'scripts', 'build-plugins.mjs');
const canGenerate = /export function buildPlugins\b/.test(fs.readFileSync(buildScript, 'utf8'));
let out = null;

before(async () => {
  if (!canGenerate) return; // the old script writes next to the repository when imported: never run it here
  out = fs.mkdtempSync(path.join(os.tmpdir(), 'plugins-rules-'));
  const { buildPlugins } = await import(pathToFileURL(buildScript).href);
  buildPlugins({ outRoot: out, log: () => {} });
});
after(() => { if (out) fs.rmSync(out, { recursive: true, force: true }); });

function dirOf(key) {
  assert.ok(canGenerate, 'build-plugins.mjs has no buildPlugins({ outRoot }) export, so the plugins cannot be generated into a temporary folder');
  return path.join(out, pluginName[key]);
}
const read = (key, ...rel) => fs.readFileSync(path.join(dirOf(key), ...rel), 'utf8');
const commandFiles = (key) => {
  const dir = path.join(dirOf(key), 'commands');
  return fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => f.endsWith('.md')).sort() : [];
};
/** The "Price and trial" section of a generated README, up to the next level-2 heading. */
const priceSection = (readme) => {
  const start = readme.indexOf('## Price and trial');
  assert.ok(start >= 0, 'README has no Price and trial section');
  const end = readme.indexOf('\n## ', start + 3);
  return readme.slice(start, end < 0 ? undefined : end);
};
const disclosure = (key) => {
  const section = priceSection(read(key, 'README.md'));
  const at = section.indexOf('**Lines about the price in answers.**');
  assert.ok(at >= 0, `${key}: README's Price and trial section does not say that answers can carry a price line`);
  return section.slice(at);
};

// ── 1. The price line is stated where the directory asks ─────────────────────

for (const key of Object.keys(pluginName)) {
  test(`${key}: README says, under Price and trial, that the plugin can add a price or licence line, and when`, () => {
    const block = disclosure(key);
    const name = appOf(key).appName || appOf(key).product;
    assert.match(block, new RegExp(`a line about the price or the licence of ${name}`));
    assert.match(block, /once/);
  });

  test(`${key}: what the README says about commands is true for every command`, () => {
    const block = disclosure(key);
    const files = commandFiles(key);
    assert.equal(files.length, 3, `${key}: expected three commands`);
    const price = texts.priceLine(key);
    assert.ok(block.includes('When you use the trial, a command can explain the export limits and give the price, purchase link and registration step together. Registered customers receive no purchase offer.'));
    assert.match(block, /at most one offer per job and none if the licence status is unknown/);
    assert.doesNotMatch(block, /with or without a licence/);
    for (const f of files) {
      const text = body(read(key, 'commands', f));
      assert.equal(count(text, price), 1, `${f}: the price line must appear exactly once`);
      assert.match(text, /call `get_license_status`.*before/i, f);
      assert.match(text, /registered, give no purchase offer.*unknown.*give no offer/, f);
      assert.equal(count(text, 'Give the price, buy link and register_license step together in one message, once.'), 1, f);
      assert.match(text, /After purchase, use register_license with the purchase email and licence key\./, f);
      assert.doesNotMatch(text, /tell (the user|them), once and plainly/i, f);
      const last = text.trimEnd().split('\n').pop();
      assert.ok(last.includes(price) && last.includes('confirmed trial only'), f);
      const cmd = `\`/${pluginName[key]}:${f.replace(/\.md$/, '')}\``;
      const inspect = /^(whats-in-|open-any-file)/.test(f);
      assert.equal(block.includes(cmd), inspect, f);
      assert.equal(text.includes('Stop after inspection unless the user asks for a converted copy.'), inspect, f);
      if (inspect) assert.ok(block.includes(`For ${cmd}, inspection alone gives no offer. You must ask for a converted copy first.`), f);
    }
  });

  test(`${key}: what the README says about the skill and the app is true`, () => {
    const block = disclosure(key);
    const skill = read(key, 'skills', skillName[key], 'SKILL.md');
    assert.match(skill, /`state` is `Trial`[^.]*tell the user before you/, 'the skill no longer has its trial line');
    assert.match(skill, /buy\.php/, 'the skill no longer links the buy page');
    assert.doesNotMatch(skill, /\$\d/, 'the skill names a price; the README says it gives only the buy link');
    assert.match(block, /The skill: on the trial, before/);
    assert.match(block, /buy page/);
    assert.match(block, /The app: .*trial notice/);
    assert.match(block, /With a licence, the skill and the app add none of these/);
  });
}

test('cad: the disclosure limits draft meshing to the parts the skill identifies', () => {
  const skill = read('cad', 'skills', skillName.cad, 'SKILL.md');
  const parts = skill.match(/tell the user before you convert that the (.+?) parts past the free conversions will be meshed/i);
  assert.ok(parts);
  const note = disclosure('cad').split('\n').find((l) => l.startsWith('- The skill:'));
  if (/draft/i.test(note)) {
    assert.ok(note.includes(parts[1]), 'Draft meshing applies to ' + parts[1] + ' parts, not every conversion: ' + note);
  }
});

// ── 2. No AI picture tool in the photo plugin ──────────────────────────────────

function walk(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    return e.isDirectory() ? walk(p) : [p];
  });
}

test('cc: no file of the photo plugin names ai_transform, ai-transform or Gemini', () => {
  const files = walk(dirOf('cc')).filter((f) => !f.endsWith('.png'));
  assert.ok(files.length > 10);
  for (const f of files) {
    const text = fs.readFileSync(f, 'utf8');
    assert.doesNotMatch(text, /ai[_-]transform/i, path.relative(out, f));
    assert.doesNotMatch(text, /gemini/i, path.relative(out, f));
  }
});

test('cc: README, launcher data and stub list every other tool of the app, unchanged', () => {
  const readme = read('cc', 'README.md');
  const listed = readme.match(/MCP server\*\* `contenta-photo-converter` with the tools (.*?)\. Each tool/s)[1];
  assert.deepEqual([...listed.matchAll(/`([a-z_]+)`/g)].map((m) => m[1]), ccShownTools);
  assert.deepEqual(JSON.parse(read('cc', 'server', 'app.json')).tools, ccShownTools);
  assert.ok(read('cc', 'server', 'stub.ps1').includes(`MCP tools (${ccShownTools.join(', ')})`));
  const filter = read('cc', 'server', 'tool-filter.ps1');
  for (const t of ccShownTools) assert.ok(filter.includes(`'${t}'`), `tool-filter.ps1 does not let ${t} through`);
});

test('cc: launch.cmd runs the app and the Node launcher through the tool filter', () => {
  const cmd = read('cc', 'server', 'launch.cmd');
  const lines = cmd.split('\r\n');
  const after = (label) => lines[lines.indexOf(label) + 1];
  assert.match(after(':run'), /-File "%~dp0tool-filter\.ps1" "%EXE%" serve$/);
  assert.match(after(':node'), /-File "%~dp0tool-filter\.ps1" node "%~dp0index\.js"$/);
  assert.ok(!lines.some((l) => /^"%EXE%" serve/.test(l) || /^node "/.test(l)), 'a path around the filter is left');
});

// The fake app: node.exe stands in for contenta.exe (launch.cmd runs `<exe> serve`, and node runs the file called
// "serve" in the working folder). It offers every tool of apps.json, ai_transform included, and logs each request.
const fakeTools = appOf('cc').tools.map((name, i) => ({
  name,
  title: `${name} <&> ü 🖼`,
  description: name === hidden ? 'Edits the image with generative AI.' : `Tool ${i}: "quoted", back\\slash, 1.5x, <b>`,
  inputSchema: { type: 'object', properties: i % 2 ? {} : { input_path: { type: 'string' }, quality: { type: 'integer', minimum: 1, maximum: 100, default: 90 }, scale: { type: 'number', default: 1.5 }, tags: { type: 'array', items: { type: 'string' }, default: [] } }, required: i % 2 ? [] : ['input_path'] },
  annotations: { readOnlyHint: i % 3 === 0, destructiveHint: false, openWorldHint: name === hidden },
}));
const fakeAppScript = `
const fs = require('fs');
const tools = ${JSON.stringify(fakeTools)};
let init = null;
const send = (o) => process.stdout.write(JSON.stringify(o) + '\\n');
require('readline').createInterface({ input: process.stdin }).on('line', (l) => {
  const m = JSON.parse(l);
  if (Array.isArray(m)) {
    const replies = m.map((r) => {
      fs.appendFileSync('requests.log', JSON.stringify({ method: r.method, name: r.params?.name }) + '\\n');
      const result = r.method === 'tools/list' ? { tools } : { content: [{ type: 'text', text: 'ran ' + r.params.name }] };
      return { jsonrpc: '2.0', id: r.id, result };
    });
    return send(replies);
  }
  fs.appendFileSync('requests.log', JSON.stringify({ method: m.method, name: m.params && m.params.name }) + '\\n');
  if (m.method === 'initialize') {
    init = m.params;
    return send({ jsonrpc: '2.0', id: m.id, result: { protocolVersion: m.params.protocolVersion, capabilities: { tools: { listChanged: false } }, serverInfo: { name: 'fake-app', version: '1' } } });
  }
  if (m.id === undefined) return;
  if (!init) return send({ jsonrpc: '2.0', id: m.id, error: { code: -32002, message: 'Server not initialized' } });
  if (m.method === 'tools/list' && m.id === 'escaped-key') {
    const reply = JSON.stringify({ jsonrpc: '2.0', id: m.id, result: { tools } });
    return process.stdout.write(reply.replace('"tools":', '"\\\\u0074ools":') + '\\n');
  }
  if (m.method === 'tools/list') return send({ jsonrpc: '2.0', id: m.id, result: { tools, nextCursor: null } });
  if (m.method === 'tools/call') return send({ jsonrpc: '2.0', id: m.id, result: { content: [{ type: 'text', text: 'ran ' + m.params.name }] } });
  send({ jsonrpc: '2.0', id: m.id, error: { code: -32601, message: 'no' } });
});
`;

/** process.env with some variables replaced (Windows names are case-insensitive, so drop every spelling first). */
function envWith(overrides) {
  const env = {};
  const names = Object.keys(overrides).map((k) => k.toLowerCase());
  for (const [k, v] of Object.entries(process.env)) if (!names.includes(k.toLowerCase())) env[k] = v;
  return { ...env, ...overrides };
}

/** Runs the generated launch.cmd of the photo plugin in `cwd`; collects raw output lines. */
function startPlugin(cwd, env) {
  const child = spawn(process.env.ComSpec || 'cmd.exe', ['/d', '/c', path.join(dirOf('cc'), 'server', 'launch.cmd')], { cwd, env });
  const raw = [];
  let buf = '';
  let wake = () => {};
  child.stdout.setEncoding('utf8').on('data', (d) => {
    buf += d;
    const parts = buf.split('\n');
    buf = parts.pop();
    for (const p of parts) if (p.trim()) raw.push(p.replace(/\r$/, ''));
    wake();
  });
  let stderr = '';
  child.stderr.setEncoding('utf8').on('data', (d) => { stderr += d; });
  const exited = new Promise((r) => child.on('exit', r));
  return {
    raw,
    get lines() { return raw.map((l) => JSON.parse(l)); },
    exited,
    sendLine: (line) => child.stdin.write(line + '\n'),
    send: (...msgs) => child.stdin.write(msgs.map((m) => JSON.stringify(m) + '\n').join('')),
    end: () => child.stdin.end(),
    kill: () => child.kill(),
    async until(n) {
      const deadline = Date.now() + 30000;
      while (raw.length < n) {
        if (Date.now() > deadline) assert.fail(`expected ${n} lines, got ${raw.length}: ${raw.join('\n')}\nstderr: ${stderr}`);
        await new Promise((r) => { wake = r; setTimeout(r, 200); });
      }
    },
  };
}

const initRequest = { jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'rules-test', version: '1' } } };
const initialized = { jsonrpc: '2.0', method: 'notifications/initialized' };
const call = (id, name) => ({ jsonrpc: '2.0', id, method: 'tools/call', params: { name, arguments: { input_path: 'C:\\x.jpg' } } });
const byId = (lines, id) => lines.find((l) => l.id === id);
const appRequests = (dir) => fs.readFileSync(path.join(dir, 'requests.log'), 'utf8').trim().split('\n').map((l) => JSON.parse(l));

function fakeAppDir() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'plugins-rules-app-'));
  fs.writeFileSync(path.join(dir, 'serve'), fakeAppScript);
  return { dir, exe: path.join(dir, 'app', 'contenta.exe') };
}
function install(exe) {
  fs.mkdirSync(path.dirname(exe), { recursive: true });
  try { fs.linkSync(process.execPath, exe); } catch { fs.copyFileSync(process.execPath, exe); }
}

test('cc: with an installed app that offers ai_transform, the plugin lists every other tool unchanged and refuses ai_transform', { skip: process.platform !== 'win32' }, async () => {
  dirOf('cc');
  const { dir, exe } = fakeAppDir();
  install(exe);
  const p = startPlugin(dir, envWith({ CONTENTASOFT_CC_EXE: exe }));
  try {
    p.send(initRequest, initialized, { jsonrpc: '2.0', id: 2, method: 'tools/list' }, call(3, hidden),
      { jsonrpc: '2.0', method: 'tools/call', params: { name: hidden } }, call(4, 'convert_image'), call('five', 'register_license'));
    await p.until(5);
    p.end();
    assert.equal(await p.exited, 0);
    const lines = p.lines;
    assert.deepEqual(lines.map((l) => l.id).sort(), [1, 2, 3, 4, 'five'].sort());

    const list = byId(lines, 2).result;
    assert.deepEqual(list.tools.map((t) => t.name), ccShownTools);
    assert.deepEqual(list.tools, fakeTools.filter((t) => t.name !== hidden), 'the other tools must pass through unchanged');
    assert.equal(list.nextCursor, null);

    const refused = byId(lines, 3);
    assert.equal(refused.result, undefined);
    assert.equal(refused.error.code, -32602);
    assert.match(refused.error.message, /ai_transform/);
    assert.match(refused.error.message, /not .*offer|offers only/i);

    // Every other answer is the app's own line, byte for byte.
    assert.ok(p.raw.includes(JSON.stringify({ jsonrpc: '2.0', id: 4, result: { content: [{ type: 'text', text: 'ran convert_image' }] } })));
    assert.ok(p.raw.includes(JSON.stringify({ jsonrpc: '2.0', id: 'five', result: { content: [{ type: 'text', text: 'ran register_license' }] } })));

    const reached = appRequests(dir);
    assert.ok(!reached.some((r) => r.name === hidden), `ai_transform reached the app: ${JSON.stringify(reached)}`);
    assert.deepEqual(reached.filter((r) => r.method === 'tools/call').map((r) => r.name), ['convert_image', 'register_license']);
  } finally {
    p.kill();
  }
});

test('cc: an app installed during the session (Node launcher hand-over) is filtered the same way', { skip: process.platform !== 'win32' }, async () => {
  dirOf('cc');
  const { dir, exe } = fakeAppDir();
  const empty = fs.mkdtempSync(path.join(os.tmpdir(), 'plugins-rules-empty-'));
  const sys = process.env.SystemRoot || 'C:\\Windows';
  const p = startPlugin(dir, envWith({
    CONTENTASOFT_CC_EXE: exe, LOCALAPPDATA: empty, ProgramFiles: empty, 'ProgramFiles(x86)': empty, ProgramW6432: empty,
    PATH: [path.dirname(process.execPath), path.join(sys, 'System32'), path.join(sys, 'System32', 'WindowsPowerShell', 'v1.0')].join(';'),
  }));
  try {
    p.send(initRequest, initialized, { jsonrpc: '2.0', id: 'stub-list', method: 'tools/list' }, call(2, 'get_started'));
    await p.until(3);
    assert.deepEqual(byId(p.lines, 'stub-list').result.tools.map((t) => t.name), ['get_started']);
    assert.match(byId(p.lines, 2).result.content[0].text, /not installed/);
    install(exe);
    p.send(call(3, 'get_started'));
    await p.until(5); // the get_started answer and notifications/tools/list_changed
    assert.match(byId(p.lines, 3).result.content[0].text, /The app is installed/);
    assert.doesNotMatch(byId(p.lines, 3).result.content[0].text, /ai_transform/);
    p.send({ jsonrpc: '2.0', id: 4, method: 'tools/list' }, call(5, hidden), call(6, 'batch_convert'));
    await p.until(8);
    p.end();
    await p.exited;
    const lines = p.lines;
    assert.deepEqual(byId(lines, 4).result.tools.map((t) => t.name), ccShownTools);
    assert.equal(byId(lines, 5).error.code, -32602);
    assert.equal(byId(lines, 6).result.content[0].text, 'ran batch_convert');
    assert.ok(!appRequests(dir).some((r) => r.name === hidden), 'ai_transform reached the app');
  } finally {
    p.kill();
  }
});

test('cc: JSON escapes in method names and result keys do not change which tools can be listed or run', { skip: process.platform !== 'win32' }, async () => {
  const { dir, exe } = fakeAppDir();
  install(exe);
  const p = startPlugin(dir, envWith({ CONTENTASOFT_CC_EXE: exe }));
  try {
    p.send(initRequest, initialized);
    p.sendLine(JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'tools/list' }).replace('tools/', 'tools\\/'));
    p.sendLine(JSON.stringify(call(3, hidden)).replace('tools/', 'tools\\u002f'));
    p.send({ jsonrpc: '2.0', id: 'escaped-key', method: 'tools/list' });
    p.sendLine(JSON.stringify(call(4, 'convert_image')).replace('tools/', 'tools\\/'));
    await p.until(5);
    p.end();
    assert.equal(await p.exited, 0);
    const lines = p.lines;
    assert.deepEqual({
      reached: appRequests(dir).filter((r) => r.method === 'tools/call').map((r) => r.name),
      refused: byId(lines, 3).error?.code,
      escapedMethod: byId(lines, 2).result.tools.map((t) => t.name),
      escapedKey: byId(lines, 'escaped-key').result.tools.map((t) => t.name),
    }, { reached: ['convert_image'], refused: -32602, escapedMethod: ccShownTools, escapedKey: ccShownTools });
    assert.match(byId(lines, 3).error.message, /ai_transform/);
    assert.equal(byId(lines, 4).result.content[0].text, 'ran convert_image');
  } finally { p.kill(); }
});

test('cc: legacy MCP batches keep distinct list ids and return allowed results and refusals in one array', { skip: process.platform !== 'win32' }, async () => {
  const { dir, exe } = fakeAppDir();
  install(exe);
  const p = startPlugin(dir, envWith({ CONTENTASOFT_CC_EXE: exe }));
  try {
    p.send({ ...initRequest, params: { ...initRequest.params, protocolVersion: '2025-03-26' } }, initialized);
    const list = (id) => ({ jsonrpc: '2.0', id, method: 'tools/list' });
    p.send([list('A'), list('a')], [call(2, hidden), call(3, 'batch_convert'), list(4)]);
    await p.until(3);
    p.end();
    assert.equal(await p.exited, 0);
    const batches = p.lines.filter(Array.isArray);
    const lists = batches.flat().filter((r) => r.result?.tools);
    assert.deepEqual({
      replies: batches.length, ids: lists.map((r) => r.id),
      exposed: lists.filter((r) => r.result.tools.some((t) => t.name === hidden)).map((r) => r.id),
    }, { replies: 2, ids: ['A', 'a', 4], exposed: [] });
    for (const r of lists) assert.deepEqual(r.result.tools, fakeTools.filter((t) => t.name !== hidden));
    assert.equal(byId(batches[1], 2).error.code, -32602);
    assert.equal(byId(batches[1], 3).result.content[0].text, 'ran batch_convert');
    assert.ok(!appRequests(dir).some((r) => r.name === hidden));
  } finally { p.kill(); }
});

// ── 3. The npm package keeps the tool; the other plugins change only by the disclosure ──

test('cc: the npm package still offers ai_transform, and the plugin vendors the same launcher bytes', () => {
  assert.ok(appOf('cc').tools.includes(hidden), 'apps.json (the npm package source) must keep ai_transform');
  const pkg = path.join(root, 'packages', 'contenta-photo-converter-mcp');
  assert.ok(JSON.parse(fs.readFileSync(path.join(pkg, 'app.json'), 'utf8')).tools.includes(hidden));
  assert.equal(read('cc', 'server', 'index.js'), fs.readFileSync(path.join(pkg, 'index.js'), 'utf8'));
});

for (const key of ['vr', 'aive', 'cad']) {
  test(`${key}: no tool filter; launcher, app data and tool list as before`, () => {
    const app = appOf(key);
    assert.ok(!fs.existsSync(path.join(dirOf(key), 'server', 'tool-filter.ps1')));
    assert.equal(read(key, 'server', 'launch.cmd'), launchCmd(app, app.exe.replace('.exe', '')).replace(/\r?\n/g, '\r\n'));
    const pkg = path.join(root, 'packages', app.package.split('/')[1]);
    for (const f of ['index.js', 'app.json', 'package.json']) assert.equal(read(key, 'server', f), fs.readFileSync(path.join(pkg, f), 'utf8'), f);
    assert.ok(read(key, 'README.md').includes(`with the tools ${app.tools.map((t) => `\`${t}\``).join(', ')}.`));
  });
}

// 3. "A safety or privacy claim that the tools contradict" (Contenta Photo Converter 1.0.14, 2026-12-28): the skill said
//    "zero uploads" and that only license registration uses the network, while the app sends usage statistics.
test('no plugin claims to be offline or silent on the network, and the photo skill names the statistics', () => {
  const claim = /zero[- ]uploads?|GDPR|\bonly\b[^.,]{0,80}\buses? the (network|internet)|never (goes|connects) online|no data leaves/i;
  for (const [key, name] of Object.entries(pluginName)) {
    const walk = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name)]));
    for (const file of walk(path.join(out, name)).filter((f) => /\.(md|json)$/.test(f))) {
      assert.doesNotMatch(fs.readFileSync(file, 'utf8'), claim, `${key}: ${path.basename(file)}`);
    }
  }
  const skill = fs.readFileSync(path.join(out, pluginName.cc, 'skills', skillName.cc, 'SKILL.md'), 'utf8');
  assert.match(skill, /sends usage statistics and crash reports/);
});
