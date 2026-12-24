import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const script = path.join(root, 'scripts', 'agent-walk.mjs');

// A fake MCP server over newline-delimited JSON-RPC. FAKE_SILENT names a tool it never answers.
// Its answers carry a machine id, the user name and the sent key, which the transcript must not.
const FAKE = String.raw`
const fs = require('fs');
const os = require('os');
const silent = process.env.FAKE_SILENT || '';
let converted = 0;
let buf = '';
const send = (o) => process.stdout.write(JSON.stringify(o) + '\n');
const text = (id, t) => send({ jsonrpc: '2.0', id, result: { content: [{ type: 'text', text: t }] } });
process.stdin.on('data', (d) => {
  buf += d;
  let i;
  while ((i = buf.indexOf('\n')) >= 0) {
    const line = buf.slice(0, i); buf = buf.slice(i + 1);
    if (!line.trim()) continue;
    const m = JSON.parse(line);
    if (m.id === undefined) continue;
    if (m.method === 'initialize') { send({ jsonrpc: '2.0', id: m.id, result: { protocolVersion: m.params.protocolVersion, capabilities: { tools: {} }, serverInfo: { name: 'fake-cad', version: '0.0.1' }, instructions: 'Fake server says hello. Line two "quoted".' } }); continue; }
    if (m.method === 'tools/list') { send({ jsonrpc: '2.0', id: m.id, result: { tools: [ { name: 'get_started', inputSchema: { type: 'object' } }, { name: 'convert_cad', inputSchema: { type: 'object' } }, { name: 'get_license_status', inputSchema: { type: 'object' } }, { name: 'register_license', inputSchema: { type: 'object' } } ] } }); continue; }
    if (m.method !== 'tools/call') { send({ jsonrpc: '2.0', id: m.id, error: { code: -32601, message: 'nope' } }); continue; }
    const name = m.params.name, a = m.params.arguments || {};
    if (name === silent) continue;
    if (name === 'get_started') { text(m.id, 'GET STARTED: download from https://example.invalid/dl then call get_started again.'); continue; }
    if (name === 'get_license_status') { text(m.id, 'LICENSE: trial, machine_id: 3F2504E0-4F89-11D3-9A0C-0305E82C3301, user ' + os.userInfo().username + ', folder ' + os.homedir()); continue; }
    if (name === 'register_license') { text(m.id, 'REGISTER: the key ' + a.key + ' for ' + a.email + ' is not valid.'); continue; }
    if (name === 'convert_cad') {
      converted++;
      fs.writeFileSync(a.output_path, Buffer.alloc(converted * 10, 1));
      text(m.id, converted > 4 ? 'CONVERTED #' + converted + ' at Draft quality: the free trial files are used up.' : 'CONVERTED #' + converted + ' to ' + a.output_path);
      continue;
    }
    send({ jsonrpc: '2.0', id: m.id, error: { code: -32602, message: 'unknown tool' } });
  }
});
`;

function setup() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-walk-'));
  const fakeDir = path.join(dir, 'fake');
  fs.mkdirSync(fakeDir);
  fs.writeFileSync(path.join(fakeDir, 'index.js'), FAKE);
  const input = path.join(dir, 'part.step');
  fs.writeFileSync(input, 'ISO-10303-21;');
  return { dir, fakeDir, input, out: path.join(dir, 'out') };
}

function walk(s, extraArgs = [], env = {}) {
  const r = spawnSync(process.execPath, [script, '--local', s.fakeDir, '--file', s.input, '--out', s.out, ...extraArgs], {
    encoding: 'utf8',
    env: { ...process.env, ...env },
    timeout: 60000,
  });
  const md = path.join(s.out, 'transcript.md');
  return { status: r.status, stderr: r.stderr, md: fs.existsSync(md) ? fs.readFileSync(md, 'utf8') : '' };
}

const STEPS = ['initialize', 'tools/list', 'get_started', 'get_license_status', 'convert_cad to STL', 'convert_cad to GLB', 'convert_cad until the free allowance is passed', 'register_license with an invalid key'];

test('walk against a fake server: eight headed steps in order, answers word for word, exit 0', () => {
  const s = setup();
  const r = walk(s);
  assert.equal(r.status, 0, r.stderr);
  const heads = [...r.md.matchAll(/^## Step (\d)\. (.+)$/gm)];
  assert.deepEqual(heads.map((h) => Number(h[1])), [1, 2, 3, 4, 5, 6, 7, 8]);
  heads.forEach((h, i) => assert.ok(h[2].startsWith(STEPS[i]), `step ${i + 1}: ${h[2]}`));
  assert.ok(r.md.includes('Fake server says hello. Line two \\"quoted\\".'), 'initialize answer');
  assert.ok(r.md.includes('GET STARTED: download from https://example.invalid/dl then call get_started again.'));
  assert.ok(r.md.includes('CONVERTED #1 to '));
  assert.ok(r.md.includes('CONVERTED #2 to '));
  assert.ok(r.md.includes('CONVERTED #5 at Draft quality: the free trial files are used up.'));
  assert.ok(!r.md.includes('CONVERTED #6'), 'stops once the allowance is passed');
  assert.match(r.md, /REGISTER: the key \[redacted key\] for .+ is not valid\./);
  assert.match(r.md, /Time: \d+ ms/);
  assert.match(r.md, /part\.stl.* 10 bytes/);
  assert.match(r.md, /part\.glb.* 20 bytes/);
  // (5) no machine id, user name or licence key
  assert.ok(!/3F2504E0-4F89-11D3-9A0C-0305E82C3301/i.test(r.md), 'machine id');
  const user = os.userInfo().username;
  assert.ok(!new RegExp(`\\b${user.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i').test(r.md), 'user name');
  assert.ok(!r.md.includes('INVALID-0000'), 'licence key');
});

test('a step with no answer ends after the timeout with "no answer", the walk continues, exit 1', () => {
  const s = setup();
  const r = walk(s, ['--timeout', '500'], { FAKE_SILENT: 'get_license_status' });
  assert.equal(r.status, 1, r.stderr);
  const step4 = r.md.split('## Step 4.')[1].split('## Step 5.')[0];
  assert.match(step4, /no answer/);
  assert.ok(r.md.includes('## Step 8.'));
  assert.ok(r.md.includes('REGISTER: the key'), 'walk went on after the silent step');
});

test('--package and --local build the right start command', async () => {
  const { startCommand } = await import(pathToFileURL(script).href);
  const p = startCommand({ package: '@contentasoft/cad-converter-mcp@1.0.12' }, 'win32');
  assert.equal(p.command, 'cmd.exe');
  assert.deepEqual(p.args, ['/d', '/s', '/c', 'npx', '-y', '@contentasoft/cad-converter-mcp@1.0.12']);
  const pl = startCommand({ package: '@contentasoft/cad-converter-mcp@1.0.12' }, 'linux');
  assert.equal(pl.command, 'npx');
  assert.deepEqual(pl.args, ['-y', '@contentasoft/cad-converter-mcp@1.0.12']);
  const l = startCommand({ local: 'packages/cad-converter-mcp' }, 'win32');
  assert.equal(l.command, process.execPath);
  assert.deepEqual(l.args, [path.resolve('packages/cad-converter-mcp', 'index.js')]);
  const lf = startCommand({ local: 'x/server.js' }, 'win32');
  assert.deepEqual(lf.args, [path.resolve('x/server.js')]);
  assert.throws(() => startCommand({}, 'win32'), /--package or --local/);
});
