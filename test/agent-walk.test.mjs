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
// FAKE_FIRST_MARKED_AT / FAKE_ONLY_FIRST_MARKED / FAKE_CLEAN_NEXT_WARNING_AT control when the server
// emits a marked trial output or AIVE's last-clean "next video is watermarked" notice.
// FAKE_SESSION_QUERY adds realistic buy_press params whose converted/free counters change per job.
// FAKE_OMIT_REGISTER_TOOL removes register_license from tools/list. FAKE_REGISTER_MODE picks how
// register_license replies (default plain-text rejection, json_reject, unknown_rpc, unknown_iserror,
// unexpected_accept).
const FAKE = String.raw`
const fs = require('fs');
const os = require('os');
const path = require('path');
const silent = process.env.FAKE_SILENT || '';
const app = process.env.FAKE_APP || 'cad';
const limit = process.env.FAKE_LIMIT_TEXT || '';
const firstMarkedAt = process.env.FAKE_FIRST_MARKED_AT ? Number(process.env.FAKE_FIRST_MARKED_AT) : 5;
const onlyFirstMarked = process.env.FAKE_ONLY_FIRST_MARKED === '1';
const cleanNextWarningAt = process.env.FAKE_CLEAN_NEXT_WARNING_AT ? Number(process.env.FAKE_CLEAN_NEXT_WARNING_AT) : 0;
const cleanNextWarningFlag = process.env.FAKE_CLEAN_NEXT_WARNING_FLAG || '';
const sessionQuery = process.env.FAKE_SESSION_QUERY === '1';
const noticeBuyUrlOverride = process.env.FAKE_NOTICE_BUY_URL || '';
const omitRegisterTool = process.env.FAKE_OMIT_REGISTER_TOOL === '1';
const registerMode = process.env.FAKE_REGISTER_MODE || '';
const markedFlag = process.env.FAKE_MARKED_FLAG || (app === 'cad' ? 'trialExport' : 'trialWatermarked');
const mid = (process.env.FAKE_MID || '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef').toLowerCase();
const OFFERS = {
  cc: [129, 'https://www.contenta-converter.com/buy.php?utm_source=mcp&utm_medium=agent'],
  vr: [79, 'https://www.contenta-software.com/videorecompress/buy.php?utm_source=mcp&utm_medium=agent'],
  aive: [129, 'https://www.contenta-software.com/aivideoenhancer/buy.php?utm_source=mcp&utm_medium=agent'],
  cad: [179, 'https://www.contenta-software.com/3dcadconverter/buy.php?utm_source=mcp&utm_medium=agent'],
};
const PRODUCT_NAMES = {
  cc: 'Contenta Photo Converter',
  vr: 'VideoRecompress',
  aive: 'AI Video Enhancer',
  cad: '3D CAD Converter',
};
const price = process.env.FAKE_PRICE ? Number(process.env.FAKE_PRICE) : OFFERS[app][0];
const baseBuyUrl = process.env.FAKE_BUY_URL || OFFERS[app][1];
const startConverted = process.env.FAKE_START_CONVERTED ? Number(process.env.FAKE_START_CONVERTED) : 3;
const startFree = process.env.FAKE_START_FREE ? Number(process.env.FAKE_START_FREE) : 1;
const JOB = { cad: 'convert_cad', cc: 'convert_image', vr: 'recompress_video', aive: 'enhance_video' }[app];
let converted = 0;
let buf = '';
const currentBuyUrl = () => {
  if (!sessionQuery) return baseBuyUrl;
  const total = startConverted + converted;
  const free = Math.max(0, startFree - converted);
  return baseBuyUrl + '&fromsoft=1&trial=2weeks&converted=' + total + '&free=' + free + '&mid=' + mid;
};
const send = (o) => process.stdout.write(JSON.stringify(o) + '\n');
const text = (id, t, isError = false) => send({ jsonrpc: '2.0', id, result: { ...(isError ? { isError: true } : {}), content: [{ type: 'text', text: t }] } });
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
    if (m.method === 'tools/list') {
      const tools = [ { name: 'get_started', inputSchema: { type: 'object' } }, { name: JOB, inputSchema: { type: 'object' } }, { name: 'get_license_status', inputSchema: { type: 'object' } } ];
      if (!omitRegisterTool) tools.push({ name: 'register_license', inputSchema: { type: 'object' } });
      send({ jsonrpc: '2.0', id: m.id, result: { tools } });
      continue;
    }
    if (m.method !== 'tools/call') { send({ jsonrpc: '2.0', id: m.id, error: { code: -32601, message: 'nope' } }); continue; }
    const name = m.params.name, a = m.params.arguments || {};
    if (name === silent) continue;
    if (name === 'get_started') { text(m.id, 'GET STARTED: download from https://example.invalid/dl then call get_started again.'); continue; }
    if (name === 'get_license_status') {
      if (!limit) { text(m.id, 'LICENSE: trial, machine_id: 3F2504E0-4F89-11D3-9A0C-0305E82C3301, user ' + os.userInfo().username + ', folder ' + os.homedir()); continue; }
      const url = currentBuyUrl();
      text(m.id, JSON.stringify({ state: 'trial', registered: false, freeFilesRemaining: Math.max(0, startFree - converted), machineId: '3F2504E0-4F89-11D3-9A0C-0305E82C3301', user: os.userInfo().username, folder: os.homedir(), buyUrl: url, listPriceUsd: price }, null, 2));
      continue;
    }
    if (name === 'register_license') {
      if (registerMode === 'unknown_rpc') { send({ jsonrpc: '2.0', id: m.id, error: { code: -32602, message: 'Unknown tool: register_license' } }); continue; }
      if (registerMode === 'unknown_iserror') { text(m.id, 'Unknown tool: register_license', true); continue; }
      if (registerMode === 'rpc_error_echo') { send({ jsonrpc: '2.0', id: m.id, error: { code: -32603, message: 'Internal error: could not save key ' + a.key + ' for ' + a.email + ' under ' + os.homedir() + ' (user ' + os.userInfo().username + ', machine_id: 3F2504E0-4F89-11D3-9A0C-0305E82C3301)' } }); continue; }
      if (registerMode === 'json_reject') {
        text(m.id, JSON.stringify({
          success: false,
          registered: false,
          email: a.email,
          message: 'That is not a ' + PRODUCT_NAMES[app] + ' license key. Copy the whole key from the purchase email (letters, digits and dashes) and try again.',
          retryable: false,
          license: { registered: false, buyUrl: currentBuyUrl(), listPriceUsd: price },
        }, null, 2), true);
        continue;
      }
      if (registerMode === 'unexpected_accept') {
        text(m.id, JSON.stringify({
          success: true,
          registered: true,
          email: a.email,
          message: 'Registration successful.',
          retryable: false,
          license: { registered: true },
        }, null, 2), false);
        continue;
      }
      text(m.id, 'REGISTER: the key ' + a.key + ' for ' + a.email + ' is not valid.');
      continue;
    }
    if (name === JOB) {
      converted++;
      const out = a.output_path || path.join(a.output_dir, path.basename(a.input_path, path.extname(a.input_path)) + '.' + a.format);
      fs.writeFileSync(out, Buffer.alloc(converted * 10, 1));
      const url = currentBuyUrl();
      const noticeUrl = noticeBuyUrlOverride || (sessionQuery ? url : OFFERS[app][1]);
      const isMarked = onlyFirstMarked ? converted === firstMarkedAt : converted >= firstMarkedAt;
      if (!limit) {
        text(m.id, isMarked ? 'CONVERTED #' + converted + ' at Draft quality: the free trial files are used up.' : 'CONVERTED #' + converted + ' to ' + out);
      } else if (cleanNextWarningAt && converted === cleanNextWarningAt) {
        const warnText = 'Trial: free files used up - the next enhanced video is watermarked and capped at 1280x720. A lifetime licence removes the watermark and 1280x720 cap for clean, full-resolution exports, for USD ' + price + ' (a sale on the buy page can be lower): ' + noticeUrl + '. Paste your purchase email and licence key here to unlock in this chat (register_license), then run this tool again.';
        const body = { success: true, inputPath: a.input_path, ...outKey(out), ...(cleanNextWarningFlag === 'false' ? { [markedFlag]: false } : {}), trialNotice: warnText, buyUrl: url, listPriceUsd: price, freeFilesRemaining: 0 };
        text(m.id, JSON.stringify(body, null, 2));
      } else if (isMarked) {
        const rawNotice = (converted === firstMarkedAt && process.env.FAKE_FIRST_LIMIT_TEXT) ? process.env.FAKE_FIRST_LIMIT_TEXT : limit;
        const resolvedNotice = rawNotice.replaceAll(OFFERS[app][1], noticeUrl);
        const body = { success: true, inputPath: a.input_path, ...(process.env.FAKE_NO_OUTPUT ? {} : outKey(out)), [markedFlag]: true, trialNotice: resolvedNotice, buyUrl: url, listPriceUsd: price, freeFilesRemaining: 0 };
        text(m.id, JSON.stringify(body, null, 2));
      } else {
        text(m.id, JSON.stringify({ success: true, inputPath: a.input_path, ...outKey(out), freeFilesRemaining: Math.max(0, firstMarkedAt - converted) }, null, 2));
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
    assert.equal(r.offer.app, app);
    assert.equal(r.offer.pass, true);
    assert.deepEqual(r.offer.missing, []);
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
  assert.equal(r.offer.app, 'cad');
  assert.equal(r.offer.pass, true);
  assert.deepEqual(r.offer.missing, []);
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

// ── BLD-MCP-WALK-FIRST-MARKED-ANSWER-1227 ──

// Red-first #1: first output (step 5) is marked, later output (step 6) is clean.
test('first marked output in step 5 is checked even when later outputs are clean', () => {
  const r = walkApp('cad', {
    env: { FAKE_FIRST_MARKED_AT: '1', FAKE_ONLY_FIRST_MARKED: '1' },
    args: ['--app', 'cad', '--require-offer'],
  });
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.offer.pass, true);
  assert.equal(r.offer.limitAnswer?.step, 5);
  assert.match(r.md, /step 5/i);
  assert.equal(r.offer.registration?.available, true);
  assert.equal(r.offer.registration?.activated, false);
});

test('a failing offer on step 5 fails the walk even when step 6 is clean', () => {
  const r = walkApp('cad', {
    env: {
      FAKE_FIRST_MARKED_AT: '1',
      FAKE_ONLY_FIRST_MARKED: '1',
      FAKE_FIRST_LIMIT_TEXT: LIMIT.cad.replace(' in this chat', ''),
    },
    args: ['--app', 'cad', '--require-offer'],
  });
  assert.equal(r.status, 1);
  assert.equal(r.offer.pass, false);
  assert.deepEqual(r.offer.missing, ['sameChat']);
  assert.equal(r.offer.limitAnswer?.step, 5);
});

test('first marked output in step 6 (second named job) is checked', () => {
  const r = walkApp('cc', {
    env: { FAKE_FIRST_MARKED_AT: '2', FAKE_ONLY_FIRST_MARKED: '1' },
    args: ['--app', 'cc', '--require-offer'],
  });
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.offer.pass, true);
  assert.equal(r.offer.limitAnswer?.step, 6);
});

// Red-first #2: AIVE last-clean export warns about the next watermarked export; must not qualify.
test('AIVE last-clean warning about the next watermarked export does not satisfy marked-output check', () => {
  const r = walkApp('aive', {
    env: {
      FAKE_CLEAN_NEXT_WARNING_AT: '3',
      FAKE_FIRST_MARKED_AT: '5',
      FAKE_REGISTER_MODE: 'json_reject',
    },
    args: ['--app', 'aive', '--require-offer'],
  });
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.offer.pass, true);
  assert.equal(r.offer.limitAnswer?.step, 7);
  assert.equal(r.offer.limitAnswer?.call, 3);
  assert.match(r.md, /3 call\(s\), stopped at call 3: the answer says the free allowance is passed\./);
});

test('AIVE clean next-watermark warning with explicit trialWatermarked:false is also skipped', () => {
  const r = walkApp('aive', {
    env: {
      FAKE_CLEAN_NEXT_WARNING_AT: '2',
      FAKE_CLEAN_NEXT_WARNING_FLAG: 'false',
      FAKE_FIRST_MARKED_AT: '4',
      FAKE_REGISTER_MODE: 'json_reject',
    },
    args: ['--app', 'aive', '--require-offer'],
  });
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.offer.pass, true);
  assert.equal(r.offer.limitAnswer?.step, 7);
  assert.equal(r.offer.limitAnswer?.call, 2);
});

// Red-first #3: perfect notice names register_license, but tools/list omits register_license.
test('perfect notice naming register_license FAILS when register_license is omitted from tools/list', () => {
  const r = walkApp('vr', {
    env: { FAKE_OMIT_REGISTER_TOOL: '1' },
    args: ['--app', 'vr', '--require-offer'],
  });
  assert.equal(r.status, 1);
  assert.equal(r.offer.pass, false);
  assert.deepEqual(r.offer.missing, ['register']);
  assert.equal(r.offer.registration?.listed, false);
  assert.equal(r.offer.registration?.available, false);
  assert.equal(r.offer.registration?.activated, false);
});

test('register_license returning an unknown-tool JSON-RPC error FAILS the offer check', () => {
  const r = walkApp('vr', {
    env: { FAKE_REGISTER_MODE: 'unknown_rpc' },
    args: ['--app', 'vr', '--require-offer'],
  });
  assert.equal(r.status, 1);
  assert.equal(r.offer.pass, false);
  assert.deepEqual(r.offer.missing, ['register']);
  assert.equal(r.offer.registration?.listed, true);
  assert.equal(r.offer.registration?.available, false);
  assert.equal(r.offer.registration?.activated, false);
  assert.equal(r.offer.registration?.outcome, 'unknown_tool');
});

test('register_license returning an unknown-tool isError result FAILS the offer check', () => {
  const r = walkApp('cc', {
    env: { FAKE_REGISTER_MODE: 'unknown_iserror' },
    args: ['--app', 'cc', '--require-offer'],
  });
  assert.equal(r.status, 1);
  assert.equal(r.offer.pass, false);
  assert.deepEqual(r.offer.missing, ['register']);
  assert.equal(r.offer.registration?.available, false);
  assert.equal(r.offer.registration?.activated, false);
});

test('register_license unexpectedly accepting the invalid probe key does not pass or claim activation', () => {
  const r = walkApp('cad', {
    env: { FAKE_REGISTER_MODE: 'unexpected_accept' },
    args: ['--app', 'cad', '--require-offer'],
  });
  assert.equal(r.status, 1);
  assert.equal(r.offer.pass, false);
  assert.deepEqual(r.offer.missing, ['register']);
  assert.equal(r.offer.registration?.available, false);
  assert.equal(r.offer.registration?.activated, false);
  assert.equal(r.offer.registration?.outcome, 'unexpected_success');
});

// All four app shapes with realistic changing session URLs and real RegisterLicenseTool JSON rejection.
for (const app of ['cc', 'vr', 'aive', 'cad']) {
  test(`--app ${app}: changing session URL (converted/free counts) and structured register_license rejection pass without claiming activation`, () => {
    const r = walkApp(app, {
      env: {
        FAKE_SESSION_QUERY: '1',
        FAKE_START_CONVERTED: '3',
        FAKE_START_FREE: '2',
        FAKE_FIRST_MARKED_AT: '3',
        FAKE_REGISTER_MODE: 'json_reject',
      },
      args: ['--app', app, '--require-offer'],
    });
    assert.equal(r.status, 0, r.stderr);
    assert.equal(r.offer.app, app);
    assert.equal(r.offer.pass, true);
    assert.deepEqual(r.offer.missing, []);
    assert.equal(r.offer.limitAnswer?.step, 7);
    assert.equal(r.offer.limitAnswer?.call, 1);
    assert.deepEqual(r.offer.registration?.listed, true);
    assert.deepEqual(r.offer.registration?.reachable, true);
    assert.deepEqual(r.offer.registration?.expectedRejection, true);
    assert.deepEqual(r.offer.registration?.available, true);
    assert.deepEqual(r.offer.registration?.activated, false);
    assert.equal(r.offer.registration?.outcome, 'expected_rejection');
    assert.match(r.md, /^## Registration check$/m);
    assert.match(r.md, /Activation verified:\s*no/i);
    assert.doesNotMatch(r.md, /0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef/i);
    assert.ok(!r.md.includes('INVALID-0000'), 'invalid key remains redacted');
  });
}

test('invalid session URL changes fail link check (wrong product, incomplete URL, extra param, backwards count, mismatch with answer buyUrl)', () => {
  const mid = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
  const preUrl = `https://www.contenta-software.com/videorecompress/buy.php?utm_source=mcp&utm_medium=agent&fromsoft=1&trial=2weeks&converted=3&free=1&mid=${mid}`;
  const lic = { buyUrl: preUrl, listPriceUsd: 79 };
  const make = (noticeUrl, fieldUrl = noticeUrl) => JSON.stringify({
    outputPath: 'C:/x/a.mp4',
    trialWatermarked: true,
    buyUrl: fieldUrl,
    listPriceUsd: 79,
    trialNotice: LIMIT.vr.replace('https://www.contenta-software.com/videorecompress/buy.php?utm_source=mcp&utm_medium=agent', noticeUrl),
  });
  return import(pathToFileURL(script).href).then(({ checkOffer }) => {
    const validNext = `https://www.contenta-software.com/videorecompress/buy.php?utm_source=mcp&utm_medium=agent&fromsoft=1&trial=2weeks&converted=4&free=0&mid=${mid}`;
    assert.deepEqual(checkOffer(make(validNext), lic), { pass: true, missing: [] });

    const wrongProduct = `https://www.contenta-converter.com/buy.php?utm_source=mcp&utm_medium=agent&fromsoft=1&trial=2weeks&converted=4&free=0&mid=${mid}`;
    assert.deepEqual(checkOffer(make(wrongProduct), lic).missing, ['link']);

    const incomplete = `https://www.contenta-software.com/videorecompress/buy.php?utm_source=mcp&utm_medium=agent&fromsoft=1&trial=2weeks&converted=4&free=0`;
    assert.deepEqual(checkOffer(make(incomplete), lic).missing, ['link']);

    const extraParam = `${validNext}&ref=evil`;
    assert.deepEqual(checkOffer(make(extraParam), lic).missing, ['link']);

    const backwardsCount = `https://www.contenta-software.com/videorecompress/buy.php?utm_source=mcp&utm_medium=agent&fromsoft=1&trial=2weeks&converted=2&free=0&mid=${mid}`;
    assert.deepEqual(checkOffer(make(backwardsCount), lic).missing, ['link']);

    const freeIncreased = `https://www.contenta-software.com/videorecompress/buy.php?utm_source=mcp&utm_medium=agent&fromsoft=1&trial=2weeks&converted=4&free=2&mid=${mid}`;
    assert.deepEqual(checkOffer(make(freeIncreased), lic).missing, ['link']);

    // Notice URL missing tag/params while answer buyUrl field carries validNext.
    const truncatedNotice = `https://www.contenta-software.com/videorecompress/buy.php?utm_source=mcp&utm_medium=agent`;
    assert.deepEqual(checkOffer(make(truncatedNotice, validNext), lic).missing, ['link']);
  });
});

test('isMarkedOutput prefers trialExport/trialWatermarked and rejects AIVE future-watermark warnings', async () => {
  const { isMarkedOutput } = await import(pathToFileURL(script).href);
  assert.equal(isMarkedOutput(JSON.stringify({ outputs: ['C:/a.stl'], trialExport: true, trialNotice: LIMIT.cad })), true);
  assert.equal(isMarkedOutput(JSON.stringify({ outputPath: 'C:/a.mp4', trialWatermarked: true, trialNotice: LIMIT.vr })), true);
  assert.equal(isMarkedOutput(JSON.stringify({ outputPaths: ['C:/a.mp4'], trialWatermarked: false, trialNotice: LIMIT.aive })), false);
  assert.equal(isMarkedOutput(JSON.stringify({
    outputPaths: ['C:/a.mp4'],
    freeFilesRemaining: 0,
    trialNotice: 'Trial: free files used up - the next enhanced video is watermarked and capped at 1280x720.',
  })), false);
  // Plain-text fallback still works for genuine marked text, rejects future-watermark wording.
  assert.equal(isMarkedOutput('CONVERTED #5 at Draft quality: the free trial files are used up.'), true);
  assert.equal(isMarkedOutput('Trial: free files used up - the next enhanced video is watermarked and capped at 1280x720.'), false);
});

test('bounded conversion loop stops after MAX_ALLOWANCE_CALLS when no marked output arrives', () => {
  const r = walkApp('cad', {
    env: { FAKE_FIRST_MARKED_AT: '99' },
    args: ['--app', 'cad'],
  });
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.offer.pass, false);
  assert.match(r.md, /15 call\(s\), stopped after 15 calls without the allowance being passed\./);
});

// Reviewer (BLD-MCP-WALK-FIRST-MARKED-ANSWER-1227-R): a plain-text reply that only echoes the walk's own
// probe email (agent-walk@example.invalid) or key (INVALID-...) is not an invalid-key rejection.
test('classifyRegisterResult: plain text that only echoes the probe email or key is not an expected rejection', async () => {
  const { classifyRegisterResult, INVALID_EMAIL, INVALID_KEY } = await import(pathToFileURL(script).href);
  const reply = (text, isError = false) => ({
    request: { method: 'tools/call' },
    msg: { result: { ...(isError ? { isError: true } : {}), content: [{ type: 'text', text }] } },
  });
  const accepted = classifyRegisterResult(reply(`REGISTER: licence registered for ${INVALID_EMAIL}. Thank you!`), { listed: true });
  assert.equal(accepted.expectedRejection, false);
  assert.equal(accepted.available, false);
  assert.equal(accepted.activated, false);
  const noTool = classifyRegisterResult(reply(`No tool named register_license here (got ${INVALID_EMAIL} / ${INVALID_KEY})`, true), { listed: true });
  assert.equal(noTool.expectedRejection, false);
  assert.equal(noTool.available, false);
  // The genuine plain-text rejection still establishes availability (never activation).
  const rejected = classifyRegisterResult(reply(`REGISTER: the key ${INVALID_KEY} for ${INVALID_EMAIL} is not valid.`), { listed: true });
  assert.equal(rejected.expectedRejection, true);
  assert.equal(rejected.available, true);
  assert.equal(rejected.activated, false);
});

// Reviewer (BLD-MCP-WALK-FIRST-MARKED-ANSWER-1227-B2-R): offer-check.json now carries the registration
// result beside the transcript; a server error that echoes the sent key, the home folder, the user name
// or the machine id must reach neither file unredacted.
test('a register_license JSON-RPC error echoing the key, home folder, user and machine id stays redacted in offer-check.json', () => {
  const r = walkApp('cad', {
    env: { FAKE_REGISTER_MODE: 'rpc_error_echo' },
    args: ['--app', 'cad', '--require-offer'],
  });
  assert.equal(r.status, 1, r.stderr);
  assert.equal(r.offer.registration?.outcome, 'rpc_error');
  assert.equal(r.offer.registration?.available, false);
  assert.equal(r.offer.registration?.activated, false);
  const raw = fs.readFileSync(path.join(r.s.out, 'offer-check.json'), 'utf8');
  const user = os.userInfo().username;
  for (const [what, text] of [['offer-check.json', raw], ['transcript', r.md]]) {
    assert.ok(!text.includes('INVALID-0000'), `${what}: licence key`);
    assert.ok(!/3F2504E0-4F89-11D3-9A0C-0305E82C3301/i.test(text), `${what}: machine id`);
    assert.ok(!text.includes(os.homedir()) && !text.includes(os.homedir().replace(/\\/g, '/'))
      && !text.includes(JSON.stringify(os.homedir()).slice(1, -1)), `${what}: home folder`);
    assert.ok(!new RegExp(`(?<![A-Za-z0-9])${user.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![A-Za-z0-9])`, 'i').test(text), `${what}: user name`);
  }
});
