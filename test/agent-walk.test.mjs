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
// FAKE_APP picks the job tool it lists (cad by default). With FAKE_LIMIT_TEXT it answers like the
// real apps on master: a JSON body whose trialNotice is that text once the free allowance is passed,
// and get_license_status gives JSON with buyUrl / listPriceUsd (FAKE_BUY_URL / FAKE_PRICE override
// them, FAKE_NO_OUTPUT leaves the written file out of the limit answer).
const FAKE = String.raw`
const fs = require('fs');
const os = require('os');
const path = require('path');
const silent = process.env.FAKE_SILENT || '';
const app = process.env.FAKE_APP || 'cad';
const limit = process.env.FAKE_LIMIT_TEXT || '';
const OFFERS = {
  cc: [129, 'https://www.contenta-converter.com/buy.php?utm_source=mcp&utm_medium=agent'],
  vr: [79, 'https://www.contenta-software.com/videorecompress/buy.php?utm_source=mcp&utm_medium=agent'],
  aive: [129, 'https://www.contenta-software.com/aivideoenhancer/buy.php?utm_source=mcp&utm_medium=agent'],
  cad: [179, 'https://www.contenta-software.com/3dcadconverter/buy.php?utm_source=mcp&utm_medium=agent'],
};
const price = process.env.FAKE_PRICE ? Number(process.env.FAKE_PRICE) : OFFERS[app][0];
const buyUrl = process.env.FAKE_BUY_URL || OFFERS[app][1];
const JOB = { cad: 'convert_cad', cc: 'convert_image', vr: 'recompress_video', aive: 'enhance_video' }[app];
let converted = 0;
let buf = '';
const send = (o) => process.stdout.write(JSON.stringify(o) + '\n');
const text = (id, t) => send({ jsonrpc: '2.0', id, result: { content: [{ type: 'text', text: t }] } });
const outKey = (out) => (app === 'aive' ? { outputPaths: [out] } : app === 'cad' ? { outputs: [out] } : { outputPath: out });
process.stdin.on('data', (d) => {
  buf += d;
  let i;
  while ((i = buf.indexOf('\n')) >= 0) {
    const line = buf.slice(0, i); buf = buf.slice(i + 1);
    if (!line.trim()) continue;
    const m = JSON.parse(line);
    if (m.id === undefined) continue;
    if (m.method === 'initialize') { send({ jsonrpc: '2.0', id: m.id, result: { protocolVersion: m.params.protocolVersion, capabilities: { tools: {} }, serverInfo: { name: 'fake-' + app, version: '0.0.1' }, instructions: 'Fake server says hello. Line two "quoted".' } }); continue; }
    if (m.method === 'tools/list') { send({ jsonrpc: '2.0', id: m.id, result: { tools: [ { name: 'get_started', inputSchema: { type: 'object' } }, { name: JOB, inputSchema: { type: 'object' } }, { name: 'get_license_status', inputSchema: { type: 'object' } }, { name: 'register_license', inputSchema: { type: 'object' } } ] } }); continue; }
    if (m.method !== 'tools/call') { send({ jsonrpc: '2.0', id: m.id, error: { code: -32601, message: 'nope' } }); continue; }
    const name = m.params.name, a = m.params.arguments || {};
    if (name === silent) continue;
    if (name === 'get_started') { text(m.id, 'GET STARTED: download from https://example.invalid/dl then call get_started again.'); continue; }
    if (name === 'get_license_status') {
      if (!limit) { text(m.id, 'LICENSE: trial, machine_id: 3F2504E0-4F89-11D3-9A0C-0305E82C3301, user ' + os.userInfo().username + ', folder ' + os.homedir()); continue; }
      text(m.id, JSON.stringify({ state: 'trial', registered: false, freeFilesRemaining: 0, machineId: '3F2504E0-4F89-11D3-9A0C-0305E82C3301', user: os.userInfo().username, folder: os.homedir(), buyUrl, listPriceUsd: price }, null, 2));
      continue;
    }
    if (name === 'register_license') { text(m.id, 'REGISTER: the key ' + a.key + ' for ' + a.email + ' is not valid.'); continue; }
    if (name === JOB) {
      converted++;
      const out = a.output_path || path.join(a.output_dir, path.basename(a.input_path, path.extname(a.input_path)) + '.' + a.format);
      fs.writeFileSync(out, Buffer.alloc(converted * 10, 1));
      if (!limit) {
        text(m.id, converted > 4 ? 'CONVERTED #' + converted + ' at Draft quality: the free trial files are used up.' : 'CONVERTED #' + converted + ' to ' + out);
      } else if (converted > 4) {
        const body = { success: true, inputPath: a.input_path, ...(process.env.FAKE_NO_OUTPUT ? {} : outKey(out)), trialWatermarked: true, trialNotice: limit, buyUrl, listPriceUsd: price, freeFilesRemaining: 0 };
        text(m.id, JSON.stringify(body, null, 2));
      } else {
        text(m.id, JSON.stringify({ success: true, inputPath: a.input_path, ...outKey(out), freeFilesRemaining: 5 - converted }, null, 2));
      }
      continue;
    }
    send({ jsonrpc: '2.0', id: m.id, error: { code: -32602, message: 'unknown tool' } });
  }
});
`;

// Each app's free-limit answer on master, word for word from the app tests (2026-12-24), with the
// price and agent buy link those tests take from ProductOffer filled in:
//   CC   CliTrialNoticeTests.AgentOffer after TrialNotice.McpSingle's fact (da47219b)
//   VR   TrialNoticeTests.AssertMcpOffer, single file (fef7202)
//   AIVE McpBuyAttributionTests.LimitAnswer_GivesOneAgentLinkPriceAndRegistrationStep, watermarked (d07ad48)
//   CAD  McpTrialExportAnswerTests.AssertDegradedTrialFields (47f4be4)
const LIMIT = {
  cc: 'Trial: no clean outputs left, so this result carries the trial watermark. A lifetime licence removes the trial watermark and end card for clean outputs, for USD 129 (a sale on the buy page can be lower): https://www.contenta-converter.com/buy.php?utm_source=mcp&utm_medium=agent. Paste your purchase email and licence key here to unlock in this chat (register_license), then run this tool again.',
  vr: 'This file carries the trial watermark and is capped at 10 minutes: the free files are used up. A lifetime licence removes the watermark and 10-minute cap for USD 79 (a sale on the buy page can be lower): https://www.contenta-software.com/videorecompress/buy.php?utm_source=mcp&utm_medium=agent. Paste your purchase email and licence key here to unlock in this chat (register_license), then run this tool again.',
  aive: 'Trial: 1 of 1 enhanced file(s) carry the trial watermark and are capped at 1280x720 - the free full exports are used up. Clips stay free: the clip parameter ("clip": "<start>") writes 10 seconds clean at full resolution. A lifetime licence removes the watermark and 1280x720 cap for clean, full-resolution exports, for USD 129 (a sale on the buy page can be lower): https://www.contenta-software.com/aivideoenhancer/buy.php?utm_source=mcp&utm_medium=agent. Paste your purchase email and licence key here to unlock in this chat (register_license), then run this tool again.',
  cad: 'Trial export: Draft quality with a trial note in the file. A lifetime licence removes Draft quality and the trial note for full-quality exports, for USD 179 (a sale on the buy page can be lower): https://www.contenta-software.com/3dcadconverter/buy.php?utm_source=mcp&utm_medium=agent. Paste your purchase email and licence key here to unlock in this chat (register_license), then run this tool again.',
};
const JOB_TOOL = { cad: 'convert_cad', cc: 'convert_image', vr: 'recompress_video', aive: 'enhance_video' };
const INPUT = { cad: 'part.step', cc: 'photo.jpg', vr: 'clip.mp4', aive: 'clip.mp4' };

function setup(inputName = 'part.step') {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-walk-'));
  const fakeDir = path.join(dir, 'fake');
  fs.mkdirSync(fakeDir);
  fs.writeFileSync(path.join(fakeDir, 'index.js'), FAKE);
  const input = path.join(dir, inputName);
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
  const oc = path.join(s.out, 'offer-check.json');
  return {
    status: r.status,
    stderr: r.stderr,
    md: fs.existsSync(md) ? fs.readFileSync(md, 'utf8') : '',
    offer: fs.existsSync(oc) ? JSON.parse(fs.readFileSync(oc, 'utf8')) : null,
  };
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

// ── BLD-MCP-AGENT-WALK-FOUR-APPS-OFFER-CHECK ──

/** Walks one app against the fake answering with that app's master limit wording (or a changed one). */
function walkApp(app, { limit = LIMIT[app], env = {}, args = ['--app', app] } = {}) {
  const s = setup(INPUT[app]);
  return { s, ...walk(s, args, { FAKE_APP: app, FAKE_LIMIT_TEXT: limit, ...env }) };
}

for (const app of ['cc', 'vr', 'aive', 'cad']) {
  test(`--app ${app}: the walk calls ${JOB_TOOL[app]}, stops at the free limit and the offer check passes`, () => {
    const r = walkApp(app);
    assert.equal(r.status, 0, r.stderr);
    const heads = [...r.md.matchAll(/^## Step (\d)\. (.+)$/gm)].map((h) => h[2]);
    assert.equal(heads.length, 8, heads.join(' | '));
    assert.ok(heads[4].startsWith(JOB_TOOL[app]) && heads[5].startsWith(JOB_TOOL[app]), heads.join(' | '));
    assert.ok(heads[6].startsWith(`${JOB_TOOL[app]} until the free allowance is passed`), heads[6]);
    assert.match(r.md, /\d call\(s\), stopped at call 3: the answer says the free allowance is passed\./);
    for (const other of Object.values(JOB_TOOL).filter((t) => t !== JOB_TOOL[app])) {
      assert.ok(!r.md.includes(`"name": "${other}"`), `${app} must not call ${other}`);
    }
    assert.deepEqual(r.offer, { app, pass: true, missing: [] });
    assert.match(r.md, /^- Offer check: PASS/m);
    assert.match(r.md, /^## Offer check$/m);
    // (6) still no machine id, user name or licence key
    assert.ok(!/3F2504E0-4F89-11D3-9A0C-0305E82C3301/i.test(r.md), 'machine id');
    const user = os.userInfo().username;
    assert.ok(!new RegExp(`(?<![A-Za-z0-9])${user.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![A-Za-z0-9])`, 'i').test(r.md), 'user name');
    assert.ok(!r.md.includes(os.homedir()) && !r.md.includes(os.homedir().replace(/\\/g, '/')), 'home folder');
    assert.ok(!r.md.includes('INVALID-0000'), 'licence key');
  });
}

const MUTATIONS = [
  ['the utm tag removed', 'link', { limit: LIMIT.vr.replace('?utm_source=mcp&utm_medium=agent', '') }],
  ['register_license removed', 'register', { limit: LIMIT.vr.replace(' (register_license)', '') }],
  ["'in this chat' removed", 'sameChat', { limit: LIMIT.vr.replace(' in this chat', '') }],
  ['the USD price not get_license_status listPriceUsd', 'price', { env: { FAKE_PRICE: '99' } }],
  ['the buy link not get_license_status buyUrl', 'link', { env: { FAKE_BUY_URL: 'https://www.contenta-software.com/videorecompress/buy2.php?utm_source=mcp&utm_medium=agent' } }],
  ['no written output named', 'got', { env: { FAKE_NO_OUTPUT: '1' } }],
];
for (const [what, part, change] of MUTATIONS) {
  test(`offer check FAILs and names '${part}' when ${what}`, () => {
    const r = walkApp('vr', change);
    assert.equal(r.status, 0, 'without --require-offer the exit code stays "every step answered"');
    assert.equal(r.offer.app, 'vr');
    assert.equal(r.offer.pass, false);
    assert.deepEqual(r.offer.missing, [part]);
    assert.match(r.md, new RegExp(`^- Offer check: FAIL \\(missing: ${part}\\)`, 'm'));
  });
}

test('--require-offer exits 1 on an offer FAIL and 0 on a PASS', () => {
  const bad = walkApp('cc', { limit: LIMIT.cc.replace(' in this chat', ''), args: ['--app', 'cc', '--require-offer'] });
  assert.equal(bad.status, 1, bad.stderr);
  assert.equal(bad.offer.pass, false);
  const good = walkApp('cc', { args: ['--app', 'cc', '--require-offer'] });
  assert.equal(good.status, 0, good.stderr);
  assert.equal(good.offer.pass, true);
});

test('without --app the walk is still the CAD walk (convert_cad) and writes offer-check.json for cad', () => {
  const r = walkApp('cad', { args: [] });
  assert.equal(r.status, 0, r.stderr);
  assert.ok(r.md.includes('"name": "convert_cad"'));
  assert.deepEqual(r.offer, { app: 'cad', pass: true, missing: [] });
});

test('--app rejects an unknown app', () => {
  const s = setup();
  const r = walk(s, ['--app', 'pdf']);
  assert.equal(r.status, 2);
  assert.match(r.stderr, /--app must be one of cc, vr, aive, cad/);
});

test('checkOffer is pure: price and link come from the license JSON, no price list', async () => {
  const { checkOffer } = await import(pathToFileURL(script).href);
  const lic = { listPriceUsd: 79, buyUrl: 'https://www.contenta-software.com/videorecompress/buy.php?utm_source=mcp&utm_medium=agent' };
  const answer = JSON.stringify({ outputPath: 'C:/x/a.mp4', trialNotice: LIMIT.vr, buyUrl: lic.buyUrl, listPriceUsd: 79 });
  assert.deepEqual(checkOffer(answer, lic), { pass: true, missing: [] });
  // The same wording read with another product's license fails on price and link.
  assert.deepEqual(checkOffer(answer, { listPriceUsd: 129, buyUrl: 'https://www.contenta-converter.com/buy.php?utm_source=mcp&utm_medium=agent' }).missing, ['price', 'link']);
  // The buyUrl field beside the notice does not rescue a notice whose link lost its tag.
  const untagged = JSON.stringify({ outputPath: 'C:/x/a.mp4', trialNotice: LIMIT.vr.replace('?utm_source=mcp&utm_medium=agent', ''), buyUrl: lic.buyUrl });
  assert.deepEqual(checkOffer(untagged, lic).missing, ['link']);
  // A license whose own buyUrl has no agent tag cannot pass the link part.
  const plain = { listPriceUsd: 79, buyUrl: 'https://www.contenta-software.com/videorecompress/buy.php' };
  assert.deepEqual(checkOffer(JSON.stringify({ outputPath: 'C:/x/a.mp4', trialNotice: LIMIT.vr.replace('?utm_source=mcp&utm_medium=agent', '') }), plain).missing, ['link']);
  // No license at all: price and link cannot be checked.
  assert.deepEqual(checkOffer(answer, null).missing, ['price', 'link']);
  // Plain text answers (not JSON) are checked as they are.
  assert.deepEqual(checkOffer(`Wrote C:/x/a.mp4. ${LIMIT.vr}`, lic), { pass: true, missing: [] });
  assert.equal(checkOffer(null, lic).pass, false);
});
