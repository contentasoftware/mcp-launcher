#!/usr/bin/env node
// agent-walk: starts one of our MCP packages over stdio and drives it the way an AI assistant does,
// saving every request and answer word for word in one Markdown transcript (BLD-MCP-AGENT-WALK-KIT).
//
//   node scripts/agent-walk.mjs --package @contentasoft/cad-converter-mcp@1.0.12 --file part.step
//   node scripts/agent-walk.mjs --local packages/cad-converter-mcp --file part.step [--out dir] [--timeout ms]
//
// It installs no program and signs in nowhere: get_started is only asked for its text, and
// register_license gets an obviously invalid key. The transcript leaves out the machine id, the user
// name, the home folder, the host name and the key that was sent. Exit 0 when every step got an
// answer, otherwise 1. No dependencies beyond Node itself.

import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const DEFAULT_TIMEOUT_MS = 60000;
export const MAX_ALLOWANCE_CALLS = 15;
export const INVALID_KEY = 'INVALID-0000-0000-0000-WALK';
export const INVALID_EMAIL = 'agent-walk@example.invalid';
// Words that say the free allowance is passed (trial output is Draft quality / watermarked / trial-marked).
const ALLOWANCE_PASSED = /draft quality|used up|watermark|trial-marked|no free|free (files|conversions|allowance) (are |is )?(over|gone|exhausted)/i;

/** The command that starts the server: npx for a published package, node for a local folder or .js file. */
export function startCommand(opts, platform = process.platform) {
  if (opts.package) {
    const args = ['-y', opts.package];
    // npx is npx.cmd on Windows, which Node only spawns through a shell.
    return platform === 'win32' ? { command: 'cmd.exe', args: ['/d', '/s', '/c', 'npx', ...args] } : { command: 'npx', args };
  }
  if (opts.local) {
    const p = path.resolve(opts.local);
    return { command: process.execPath, args: [/\.[cm]?js$/i.test(p) ? p : path.join(p, 'index.js')] };
  }
  throw new Error('Give --package or --local: --package name@version, --local <folder or .js file>.');
}

export function parseArgs(argv) {
  const o = { timeout: DEFAULT_TIMEOUT_MS };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const next = () => {
      if (i + 1 >= argv.length) throw new Error(`${a} needs a value`);
      return argv[++i];
    };
    if (a === '--package') o.package = next();
    else if (a === '--local') o.local = next();
    else if (a === '--file') o.file = next();
    else if (a === '--out') o.out = next();
    else if (a === '--timeout') o.timeout = Number(next());
    else if (a === '--help' || a === '-h') o.help = true;
    else throw new Error(`Unknown argument: ${a}`);
  }
  return o;
}

const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Removes what identifies the machine, the person or a licence from text bound for the transcript. */
export function makeRedactor(extraSecrets = []) {
  const rules = [];
  for (const s of extraSecrets.filter(Boolean)) rules.push([new RegExp(escapeRe(s), 'gi'), '[redacted key]']);
  const home = os.homedir();
  if (home) {
    for (const h of new Set([home, home.replace(/\\/g, '/'), home.replace(/\\/g, '\\\\')])) rules.push([new RegExp(escapeRe(h), 'gi'), '[home]']);
  }
  // Licence keys in answers: grouped alphanumeric blocks like ABCDE-12345-FGHIJ-67890.
  rules.push([/\b(?:[A-Z0-9]{4,6}-){3,}[A-Z0-9]{4,6}\b/g, '[redacted key]']);
  // Machine ids: named fields first, then GUIDs and long hex strings.
  rules.push([/((?:machine|hardware|device|install(?:ation)?)[ _-]?id"?\s*[:=]\s*"?)([^\s",}]+)/gi, '$1[redacted id]']);
  rules.push([/\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi, '[redacted id]']);
  rules.push([/\b[0-9a-f]{32,}\b/gi, '[redacted id]']);
  let user = '';
  try { user = os.userInfo().username; } catch { /* no user info */ }
  for (const w of [user, process.env.USERNAME, process.env.USER, os.hostname()]) {
    if (w && w.length >= 3) rules.push([new RegExp(`(?<![A-Za-z0-9])${escapeRe(w)}(?![A-Za-z0-9])`, 'gi'), '[redacted]']);
  }
  return (text) => rules.reduce((t, [re, to]) => t.replace(re, to), String(text));
}

/** An MCP client over newline-delimited JSON-RPC on the child's stdio. */
class StdioClient {
  constructor(cmd) {
    this.child = spawn(cmd.command, cmd.args, { stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true });
    this.nextId = 1;
    this.pending = new Map();
    this.stderr = '';
    this.exited = null;
    let buf = '';
    this.child.stdout.setEncoding('utf8');
    this.child.stdout.on('data', (d) => {
      buf += d;
      let i;
      while ((i = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, i).replace(/\r$/, '');
        buf = buf.slice(i + 1);
        if (line.trim()) this.onLine(line);
      }
    });
    this.child.stderr.setEncoding('utf8');
    this.child.stderr.on('data', (d) => { this.stderr = (this.stderr + d).slice(-8000); });
    const gone = (why) => {
      if (this.exited) return;
      this.exited = why;
      for (const p of this.pending.values()) p.resolve({ noAnswer: `no answer (the server ${why})` });
      this.pending.clear();
    };
    this.child.on('exit', (code, signal) => gone(`exited with ${signal || `code ${code}`}`));
    this.child.on('error', (e) => gone(`could not start: ${e.message}`));
    this.child.stdin.on('error', () => { /* reported through exit */ });
  }

  onLine(line) {
    let msg;
    try { msg = JSON.parse(line); } catch { return; }
    if (msg.id === undefined || msg.id === null || !this.pending.has(msg.id)) return; // notifications, server requests
    const p = this.pending.get(msg.id);
    this.pending.delete(msg.id);
    p.resolve({ raw: line, msg });
  }

  notify(method, params) {
    if (!this.exited) this.child.stdin.write(JSON.stringify({ jsonrpc: '2.0', method, ...(params ? { params } : {}) }) + '\n');
  }

  /** Resolves with { request, raw, msg, ms } or { request, noAnswer, ms }; never rejects. */
  request(method, params, timeoutMs) {
    const id = this.nextId++;
    const request = { jsonrpc: '2.0', id, method, ...(params ? { params } : {}) };
    const t0 = Date.now();
    return new Promise((resolve) => {
      const done = (r) => { clearTimeout(timer); resolve({ request, ms: Date.now() - t0, ...r }); };
      const timer = setTimeout(() => {
        this.pending.delete(id);
        done({ noAnswer: `no answer after ${timeoutMs} ms` });
      }, timeoutMs);
      if (this.exited) return done({ noAnswer: `no answer (the server ${this.exited})` });
      this.pending.set(id, { resolve: done });
      this.child.stdin.write(JSON.stringify(request) + '\n');
    });
  }

  close() {
    try { this.child.stdin.end(); } catch { /* already closed */ }
    const c = this.child;
    setTimeout(() => { if (c.exitCode === null && c.signalCode === null) c.kill(); }, 2000).unref();
  }
}

/** The full answer text: a tool's text content as is, anything else as the JSON the server sent. */
function answerText(r) {
  if (r.noAnswer) return null;
  const { msg } = r;
  if (msg.error) return `JSON-RPC error ${msg.error.code}: ${msg.error.message}${msg.error.data !== undefined ? `\n${JSON.stringify(msg.error.data, null, 2)}` : ''}`;
  const content = msg.result && Array.isArray(msg.result.content) ? msg.result.content : null;
  if (r.request.method === 'tools/call' && content) {
    return content.map((c) => (c.type === 'text' ? c.text : JSON.stringify(c, null, 2))).join('\n\n');
  }
  return JSON.stringify(msg.result, null, 2);
}

const fence = (text, lang = '') => {
  const longest = Math.max(2, ...[...String(text).matchAll(/`+/g)].map((m) => m[0].length));
  const f = '`'.repeat(longest + 1);
  return `${f}${lang}\n${text}\n${f}`;
};

function fileLine(p, redact) {
  try {
    const st = fs.statSync(p);
    return `- \`${redact(p)}\`: ${st.size} bytes`;
  } catch {
    return `- \`${redact(p)}\`: not produced`;
  }
}

export async function walk(opts) {
  const cmd = startCommand(opts);
  if (!opts.file) throw new Error('Give --file <a CAD file to convert>.');
  const input = path.resolve(opts.file);
  const outDir = path.resolve(opts.out || `agent-walk-${new Date().toISOString().replace(/[:.]/g, '-')}`);
  const filesDir = path.join(outDir, 'files');
  fs.mkdirSync(filesDir, { recursive: true });
  const timeout = Number.isFinite(opts.timeout) && opts.timeout > 0 ? opts.timeout : DEFAULT_TIMEOUT_MS;
  const redact = makeRedactor([INVALID_KEY]);
  const stem = path.basename(input, path.extname(input));

  const client = new StdioClient(cmd);
  const steps = [];
  let allAnswered = true;
  const call = (name, args) => client.request('tools/call', { name, arguments: args }, timeout);

  const record = (title, results, note = '', files = []) => {
    for (const r of results) if (r.noAnswer) allAnswered = false;
    steps.push({ title, results, note, files });
  };

  // 1. initialize
  const init = await client.request('initialize', {
    protocolVersion: '2025-06-18',
    capabilities: {},
    clientInfo: { name: 'contenta-agent-walk', version: '1.0.0' },
  }, timeout);
  record('initialize', [init]);
  if (!init.noAnswer) client.notify('notifications/initialized');

  // 2. tools/list
  const list = await client.request('tools/list', {}, timeout);
  record('tools/list', [list]);
  const tools = (!list.noAnswer && list.msg.result && Array.isArray(list.msg.result.tools)) ? list.msg.result.tools.map((t) => t.name) : [];

  // 3. get_started, when the app is missing (the launcher stub lists it then)
  if (tools.includes('get_started') || list.noAnswer) record('get_started', [await call('get_started', {})]);
  else record('get_started (skipped)', [], `Not called: the server does not list get_started, so the app is installed. Tools: ${tools.join(', ')}`);

  // 4. get_license_status
  record('get_license_status', [await call('get_license_status', {})]);

  // 5-6. convert_cad to STL and to GLB
  for (const fmt of ['stl', 'glb']) {
    const output = path.join(filesDir, `${stem}.${fmt}`);
    record(`convert_cad to ${fmt.toUpperCase()}`, [await call('convert_cad', { input_path: input, output_path: output })], '', [output]);
  }

  // 7. convert_cad again until the free allowance is passed, at most 15 times
  const again = [];
  const againFiles = [];
  let why = `stopped after ${MAX_ALLOWANCE_CALLS} calls without the allowance being passed`;
  for (let n = 1; n <= MAX_ALLOWANCE_CALLS; n++) {
    const output = path.join(filesDir, `${stem}-again-${n}.stl`);
    const r = await call('convert_cad', { input_path: input, output_path: output });
    again.push(r);
    againFiles.push(output);
    if (r.noAnswer) { why = `stopped at call ${n}: no answer`; break; }
    if (r.msg.error || (r.msg.result && r.msg.result.isError)) { why = `stopped at call ${n}: the call returned an error`; break; }
    if (ALLOWANCE_PASSED.test(answerText(r))) { why = `stopped at call ${n}: the answer says the free allowance is passed`; break; }
  }
  record('convert_cad until the free allowance is passed', again, `${again.length} call(s), ${why}.`, againFiles);

  // 8. register_license with an obviously invalid key
  record('register_license with an invalid key', [await call('register_license', { email: INVALID_EMAIL, key: INVALID_KEY })]);

  client.close();

  const md = [];
  md.push('# Agent walk transcript', '');
  md.push(`- Date: ${new Date().toISOString()}`);
  md.push(`- Server: ${opts.package ? `npm package \`${opts.package}\`` : `local \`${redact(path.resolve(opts.local))}\``}`);
  md.push(`- Start command: \`${redact([cmd.command, ...cmd.args].join(' '))}\``);
  md.push(`- Input file: \`${redact(input)}\``);
  md.push(`- Timeout per request: ${timeout} ms`);
  md.push(`- Result: ${allAnswered ? 'every step got an answer' : 'at least one step got no answer'}`, '');
  steps.forEach((s, i) => {
    md.push(`## Step ${i + 1}. ${s.title}`, '');
    if (s.note) md.push(s.note, '');
    s.results.forEach((r, j) => {
      if (s.results.length > 1) md.push(`### Call ${j + 1}`, '');
      md.push('Request:', '', fence(redact(JSON.stringify(r.request, null, 2)), 'json'), '');
      md.push(`Time: ${r.ms} ms`, '');
      if (r.noAnswer) md.push(`Answer: **${r.noAnswer}**`, '');
      else md.push(`Answer${r.msg.result && r.msg.result.isError ? ' (isError)' : ''}:`, '', fence(redact(answerText(r))), '');
    });
    if (s.files.length) md.push('Produced files:', '', ...s.files.map((f) => fileLine(f, redact)), '');
  });
  if (client.stderr.trim()) md.push('## Server stderr (last lines)', '', fence(redact(client.stderr.trim().split(/\r?\n/).slice(-40).join('\n'))), '');

  const transcript = path.join(outDir, 'transcript.md');
  fs.writeFileSync(transcript, md.join('\n'));
  return { transcript, allAnswered };
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  let opts;
  try {
    opts = parseArgs(process.argv.slice(2));
  } catch (e) {
    console.error(e.message);
    process.exit(2);
  }
  if (opts.help) {
    console.log('Usage: node scripts/agent-walk.mjs (--package name@version | --local <dir|file.js>) --file <cad file> [--out <dir>] [--timeout <ms>]');
    process.exit(0);
  }
  walk(opts).then(
    ({ transcript, allAnswered }) => {
      console.log(`Transcript: ${transcript}`);
      process.exit(allAnswered ? 0 : 1);
    },
    (e) => {
      console.error(e.message);
      process.exit(1);
    },
  );
}
