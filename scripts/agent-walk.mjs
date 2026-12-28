#!/usr/bin/env node
// agent-walk: starts one of our MCP packages over stdio and drives it the way an AI assistant does,
// saving every request and answer word for word in one Markdown transcript (BLD-MCP-AGENT-WALK-KIT).
//
//   node scripts/agent-walk.mjs --package @contentasoft/cad-converter-mcp@1.0.12 --file part.step
//   node scripts/agent-walk.mjs --local packages/cad-converter-mcp --file part.step [--out dir] [--timeout ms]
//   node scripts/agent-walk.mjs --app vr --package @contentasoft/videorecompress-mcp@1.0.12 --file clip.mp4 --require-offer
//
// --app cc|vr|aive|cad (default cad) picks the job tool of steps 5-7 from JOBS. The answer that passes
// the free allowance is then checked for the 5-part offer (checkOffer, BLD-MCP-AGENT-WALK-FOUR-APPS-
// OFFER-CHECK): what the person got, the price, the tagged buy link, register_license, "in this chat".
// Price and link are compared with the same session's get_license_status (step 4), never a price list.
// The verdict goes in the transcript header and in offer-check.json {app, pass, missing} beside it.
//
// It installs no program and signs in nowhere: get_started is only asked for its text, and
// register_license gets an obviously invalid key. The transcript leaves out the machine id, the user
// name, the home folder, the host name and the key that was sent. Exit 0 when every step got an
// answer, otherwise 1; with --require-offer also 1 when the offer check fails. No dependencies beyond
// Node itself.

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
// A last-clean notice warning about the *next* export (e.g. AIVE EnhanceCommand.cs:48-51) is not a marked output.
const FUTURE_WATERMARK = /\bnext\b[^.\n]{0,80}\b(?:watermarked|watermark|draft quality|trial[- ]marked|capped)\b|\b(?:will be|would be)\s+(?:watermarked|draft quality|trial[- ]marked|capped)\b|\b(?:last|final)\s+clean\b/i;
const UNKNOWN_TOOL = /\b(?:unknown tool|tool not found|no such tool|method not found|not implemented)\b/i;
const EXPECTED_REJECTION = /\b(?:not valid|invalid|not a [^\n]{0,40}licen[cs]e key|key (?:was |is )?(?:refused|rejected|incorrect|wrong)|unrecognized key|bad key)\b/i;
const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const stripProbeEcho = (s) => String(s)
  .replace(new RegExp(escapeRe(INVALID_KEY), 'gi'), '')
  .replace(new RegExp(escapeRe(INVALID_EMAIL), 'gi'), '');

/**
 * The job tool each app's walk drives in steps 5-7, and its arguments for one output file. `first` are
 * the two named runs of steps 5-6, `again` the extension of the step-7 repeats. enhance_video gets one
 * light enhancement because the real tool refuses a call that enables none.
 */
export const JOBS = {
  cc: {
    tool: 'convert_image',
    first: (stem) => [{ label: 'PNG', name: stem, ext: 'png' }, { label: 'PNG (second file)', name: `${stem}-2`, ext: 'png' }],
    again: 'png',
    outDir: true, // convert_image takes a folder and names the file <stem>.<format> in it
    args: (input, output) => ({ input_path: input, format: 'png', output_dir: path.dirname(output) }),
  },
  vr: {
    tool: 'recompress_video',
    first: (stem) => [{ label: 'MP4', name: stem, ext: 'mp4' }, { label: 'MP4 (second file)', name: `${stem}-2`, ext: 'mp4' }],
    again: 'mp4',
    args: (input, output) => ({ input_path: input, output_path: output }),
  },
  aive: {
    tool: 'enhance_video',
    first: (stem) => [{ label: 'MP4', name: stem, ext: 'mp4' }, { label: 'MP4 (second file)', name: `${stem}-2`, ext: 'mp4' }],
    again: 'mp4',
    args: (input, output) => ({ input_path: input, output_path: output, denoise: 'light' }),
  },
  cad: {
    tool: 'convert_cad',
    first: (stem) => [{ label: 'STL', name: stem, ext: 'stl' }, { label: 'GLB', name: stem, ext: 'glb' }],
    again: 'stl',
    args: (input, output) => ({ input_path: input, output_path: output }),
  },
};
export const APPS = Object.keys(JOBS);
export const OFFER_PARTS = ['got', 'price', 'link', 'register', 'sameChat'];
const AGENT_TAG = 'utm_source=mcp&utm_medium=agent';

/** JSON.parse of an answer, or null when it is not one JSON value. */
function tryJson(text) {
  if (typeof text !== 'string') return null;
  try { return JSON.parse(text); } catch { return null; }
}

/** The first value under one of `keys` anywhere in a parsed JSON value (depth first), or undefined. */
function deepFind(value, keys, depth = 0) {
  if (!value || typeof value !== 'object' || depth > 8) return undefined;
  if (!Array.isArray(value)) {
    for (const k of keys) if (Object.hasOwn(value, k) && value[k] !== null && value[k] !== undefined) return value[k];
  }
  for (const v of Object.values(value)) {
    const found = deepFind(v, keys, depth + 1);
    if (found !== undefined) return found;
  }
  return undefined;
}

/** buyUrl and listPriceUsd from a get_license_status answer (its JSON), or null. */
export function licenseFrom(text) {
  const json = tryJson(text);
  if (!json) return null;
  const buyUrl = deepFind(json, ['buyUrl']);
  const listPriceUsd = deepFind(json, ['listPriceUsd']);
  return { buyUrl: typeof buyUrl === 'string' ? buyUrl : null, listPriceUsd: typeof listPriceUsd === 'number' ? listPriceUsd : null };
}

const nonEmptyPath = (v) => (typeof v === 'string' && v.trim() !== '') || (Array.isArray(v) && v.some((x) => typeof x === 'string' && x.trim() !== ''));
// A written file in plain text: a drive path or a rooted path (not the // of a URL) with an extension.
const PATH_IN_TEXT = /(?:^|[\s"'(`])(?:[A-Za-z]:[\\/]|\/(?!\/))[^\s"'`]*\.[A-Za-z0-9]{2,5}\b/;
const URL_IN_TEXT = /https?:\/\/[^\s<>"'`)\]]+/g;

const isPositiveFlag = (v) => v === true || (typeof v === 'number' && Number.isFinite(v) && v > 0);
const isNegativeFlag = (v) => v === false || v === 0;

/**
 * True when a job tool answer represents an actually marked trial output.
 * For structured JSON answers, relies on trialExport/trialWatermarked state instead of loose wording.
 * For genuine plain-text servers, falls back to wording while rejecting last-clean warnings about
 * the next export.
 */
export function isMarkedOutput(text) {
  if (typeof text !== 'string' || !text.trim()) return false;
  const json = tryJson(text);
  if (json && typeof json === 'object' && !Array.isArray(json)) {
    const trialExport = deepFind(json, ['trialExport']);
    const trialWatermarked = deepFind(json, ['trialWatermarked']);
    return isPositiveFlag(trialExport) || isPositiveFlag(trialWatermarked);
  }
  if (FUTURE_WATERMARK.test(text)) return false;
  return ALLOWANCE_PASSED.test(text);
}

function isMarkedResponse(r) {
  if (!r || r.noAnswer || (r.msg && (r.msg.error || (r.msg.result && r.msg.result.isError)))) return false;
  return isMarkedOutput(answerText(r));
}

function parseStrictUrl(raw) {
  if (typeof raw !== 'string' || !raw) return null;
  let u;
  try { u = new URL(raw); } catch { return null; }
  if (u.protocol !== 'https:' && u.protocol !== 'http:') return null;
  if (u.hash) return null;
  const qIdx = raw.indexOf('?');
  const rawQuery = qIdx >= 0 ? raw.slice(qIdx + 1) : '';
  if (rawQuery.includes('#') || rawQuery.includes('?')) return null;
  const params = new Map();
  if (rawQuery) {
    for (const part of rawQuery.split('&')) {
      const eq = part.indexOf('=');
      if (eq <= 0) return null;
      const k = part.slice(0, eq);
      const v = part.slice(eq + 1);
      if (!v || params.has(k)) return null;
      params.set(k, v);
    }
  }
  return { raw, origin: u.origin, pathname: u.pathname, rawQuery, params };
}

function hasAgentTag(parsed) {
  return Boolean(
    parsed &&
    parsed.rawQuery.includes(AGENT_TAG) &&
    parsed.params.get('utm_source') === 'mcp' &&
    parsed.params.get('utm_medium') === 'agent',
  );
}

/**
 * Checks whether a candidate buy URL matches the session's get_license_status buyUrl:
 * same origin, pathname, agent tag, and static params, allowing legitimate conversion-count changes
 * (converted non-decreasing integer, free non-increasing integer) without accepting another
 * destination, dropped params, or extra params.
 */
function urlsMatchSession(cand, lic) {
  if (!hasAgentTag(cand) || !hasAgentTag(lic)) return false;
  if (cand.origin !== lic.origin || cand.pathname !== lic.pathname) return false;
  if (cand.params.size !== lic.params.size) return false;
  for (const [k, licVal] of lic.params) {
    if (!cand.params.has(k)) return false;
    const candVal = cand.params.get(k);
    if (k === 'converted') {
      if (!/^\d+$/.test(licVal) || !/^\d+$/.test(candVal) || Number(candVal) < Number(licVal)) return false;
    } else if (k === 'free') {
      if (!/^\d+$/.test(licVal) || !/^\d+$/.test(candVal) || Number(candVal) > Number(licVal)) return false;
    } else if (candVal !== licVal) {
      return false;
    }
  }
  return true;
}

/**
 * Classifies a register_license probe result (called with INVALID_EMAIL / INVALID_KEY).
 * Availability and activation are strictly separate: this walk never sends a real key and never
 * claims a paid unlock from the probe response.
 */
export function classifyRegisterResult(r, { listed = false } = {}) {
  const isListed = Boolean(listed);
  if (!isListed) {
    return {
      listed: false,
      reachable: false,
      expectedRejection: false,
      available: false,
      activated: false,
      outcome: 'not_listed',
      detail: 'register_license is missing from tools/list',
    };
  }
  if (!r || r.noAnswer) {
    return {
      listed: true,
      reachable: false,
      expectedRejection: false,
      available: false,
      activated: false,
      outcome: 'no_answer',
      detail: (r && r.noAnswer) || 'no answer from register_license',
    };
  }
  if (r.msg && r.msg.error) {
    const errText = `${r.msg.error.code} ${r.msg.error.message || ''}`;
    const isUnknown = r.msg.error.code === -32601 || UNKNOWN_TOOL.test(errText);
    return {
      listed: true,
      reachable: false,
      expectedRejection: false,
      available: false,
      activated: false,
      outcome: isUnknown ? 'unknown_tool' : 'rpc_error',
      detail: isUnknown ? 'server returned an unknown-tool error' : `JSON-RPC error ${r.msg.error.code}: ${r.msg.error.message}`,
    };
  }
  const text = answerText(r) || '';
  if (UNKNOWN_TOOL.test(text)) {
    return {
      listed: true,
      reachable: false,
      expectedRejection: false,
      available: false,
      activated: false,
      outcome: 'unknown_tool',
      detail: 'server reported unknown tool',
    };
  }
  const json = tryJson(text);
  if (json && typeof json === 'object' && !Array.isArray(json)) {
    if (json.registered === true || json.success === true || (json.license && json.license.registered === true)) {
      return {
        listed: true,
        reachable: true,
        expectedRejection: false,
        available: false,
        activated: false,
        outcome: 'unexpected_success',
        detail: 'invalid probe key was unexpectedly accepted; activation is not verified',
      };
    }
    if (json.registered === false || json.success === false) {
      if (json.retryable === true) {
        return {
          listed: true,
          reachable: true,
          expectedRejection: false,
          available: false,
          activated: false,
          outcome: 'retryable_error',
          detail: 'registration returned a retryable/indeterminate error',
        };
      }
      if (typeof json.message === 'string' && EXPECTED_REJECTION.test(stripProbeEcho(json.message))) {
        return {
          listed: true,
          reachable: true,
          expectedRejection: true,
          available: true,
          activated: false,
          outcome: 'expected_rejection',
          detail: 'invalid probe key rejected as expected; tool availability only, activation not tested',
        };
      }
      return {
        listed: true,
        reachable: true,
        expectedRejection: false,
        available: false,
        activated: false,
        outcome: 'unexpected_response',
        detail: 'structured rejection did not indicate an invalid key',
      };
    }
  }
  if (EXPECTED_REJECTION.test(stripProbeEcho(text))) {
    return {
      listed: true,
      reachable: true,
      expectedRejection: true,
      available: true,
      activated: false,
      outcome: 'expected_rejection',
      detail: 'invalid probe key rejected as expected; tool availability only, activation not tested',
    };
  }
  return {
    listed: true,
    reachable: true,
    expectedRejection: false,
    available: false,
    activated: false,
    outcome: 'unexpected_response',
    detail: 'response was not an expected invalid-key rejection',
  };
}

/**
 * The 5-part offer in one free-limit answer. `text` is the whole tool answer; when it is JSON with a
 * trialNotice, that sentence (what an agent relays) must carry the offer, and a buyUrl field beside it
 * does not count. `license` is { buyUrl, listPriceUsd } from the same session's get_license_status.
 *   got      the answer names a written output, and the notice a trial word (watermark, Draft quality, cap)
 *            without being explicitly clean or only a future-watermark warning
 *   price    "USD <n>" in the notice equals license.listPriceUsd (and the answer's listPriceUsd if present)
 *   link     the notice carries one complete tagged buy URL matching license.buyUrl (allowing legitimate
 *            conversion-count updates) and the answer's buyUrl field when present
 *   register the notice names register_license
 *   sameChat the notice says "in this chat"
 * Returns { pass, missing } with missing in that order. Pure: no I/O.
 */
export function checkOffer(text, license) {
  if (typeof text !== 'string' || !text.trim()) return { pass: false, missing: [...OFFER_PARTS] };
  const json = tryJson(text);
  const trialNotice = json ? deepFind(json, ['trialNotice']) : undefined;
  const notice = typeof trialNotice === 'string' ? trialNotice : text;
  const missing = [];

  const trialExport = json ? deepFind(json, ['trialExport']) : undefined;
  const trialWatermarked = json ? deepFind(json, ['trialWatermarked']) : undefined;
  const hasMarkedFlag = isPositiveFlag(trialExport) || isPositiveFlag(trialWatermarked);
  const explicitlyClean = Boolean(json && !hasMarkedFlag && (isNegativeFlag(trialExport) || isNegativeFlag(trialWatermarked)));
  const futureOnly = !hasMarkedFlag && FUTURE_WATERMARK.test(notice);

  const output = json ? deepFind(json, ['outputPath', 'outputPaths', 'outputs', 'clipPath', 'output_path', 'output']) : undefined;
  const wroteFile = json ? nonEmptyPath(output) : PATH_IN_TEXT.test(text);
  if (!wroteFile || explicitlyClean || futureOnly || !/watermark|draft quality|\bcap/i.test(notice)) missing.push('got');

  const price = /USD (\d+)/.exec(notice);
  const answerPrice = json ? deepFind(json, ['listPriceUsd']) : undefined;
  const answerPriceOk = typeof answerPrice !== 'number' || (license && answerPrice === license.listPriceUsd);
  if (!price || !license || typeof license.listPriceUsd !== 'number' || Number(price[1]) !== license.listPriceUsd || !answerPriceOk) {
    missing.push('price');
  }

  const licUrl = parseStrictUrl(license && license.buyUrl);
  const noticeUrls = [...notice.matchAll(URL_IN_TEXT)].map((m) => m[0].replace(/[.,;:]+$/, ''));
  const answerBuyUrl = json ? deepFind(json, ['buyUrl']) : undefined;
  let linkOk = false;
  if (licUrl && hasAgentTag(licUrl) && noticeUrls.length === 1) {
    const candUrl = parseStrictUrl(noticeUrls[0]);
    if (candUrl && urlsMatchSession(candUrl, licUrl)) {
      if (answerBuyUrl !== undefined) {
        const ansUrl = parseStrictUrl(answerBuyUrl);
        linkOk = Boolean(ansUrl && urlsMatchSession(ansUrl, licUrl) && ansUrl.raw === candUrl.raw);
      } else {
        linkOk = true;
      }
    }
  }
  if (!linkOk) missing.push('link');

  if (!notice.includes('register_license')) missing.push('register');
  if (!/in this chat/i.test(notice)) missing.push('sameChat');
  return { pass: missing.length === 0, missing };
}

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
  const o = { timeout: DEFAULT_TIMEOUT_MS, app: 'cad' };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const next = () => {
      if (i + 1 >= argv.length) throw new Error(`${a} needs a value`);
      return argv[++i];
    };
    if (a === '--package') o.package = next();
    else if (a === '--local') o.local = next();
    else if (a === '--file') o.file = next();
    else if (a === '--app') {
      o.app = next();
      if (!Object.hasOwn(JOBS, o.app)) throw new Error(`--app must be one of ${APPS.join(', ')} (got ${o.app})`);
    } else if (a === '--require-offer') o.requireOffer = true;
    else if (a === '--out') o.out = next();
    else if (a === '--timeout') o.timeout = Number(next());
    else if (a === '--help' || a === '-h') o.help = true;
    else throw new Error(`Unknown argument: ${a}`);
  }
  return o;
}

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
  const app = opts.app || 'cad';
  const job = JOBS[app];
  if (!job) throw new Error(`--app must be one of ${APPS.join(', ')} (got ${app})`);
  if (!opts.file) throw new Error('Give --file <a file for the app to work on>.');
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

  // 4. get_license_status: its buyUrl and listPriceUsd are what the offer check compares with
  const status = await call('get_license_status', {});
  record('get_license_status', [status]);
  const license = licenseFrom(answerText(status));

  // The file one job call writes: <files>/<name>.<ext>, or <files>/<name>/<stem>.<ext> for a tool that takes a folder.
  const outputFor = (name, ext) => {
    if (!job.outDir) return path.join(filesDir, `${name}.${ext}`);
    fs.mkdirSync(path.join(filesDir, name), { recursive: true });
    return path.join(filesDir, name, `${stem}.${ext}`);
  };

  // 5-6. the app's job tool, twice (convert_cad: to STL and to GLB); inspect from the first output onward
  let limitAnswer = null;
  for (const run of job.first(stem)) {
    const output = outputFor(run.name, run.ext);
    const r = await call(job.tool, job.args(input, output));
    const label = `${job.tool} to ${run.label}`;
    record(label, [r], '', [output]);
    if (!limitAnswer && isMarkedResponse(r)) {
      limitAnswer = { step: steps.length, label, call: 1, text: answerText(r) };
    }
  }

  // 7. the job tool again until the free allowance is passed, at most 15 times
  const again = [];
  const againFiles = [];
  let why = `stopped after ${MAX_ALLOWANCE_CALLS} calls without the allowance being passed`;
  if (limitAnswer) {
    why = `skipped: first marked output already captured in step ${limitAnswer.step} (${limitAnswer.label})`;
  } else {
    for (let n = 1; n <= MAX_ALLOWANCE_CALLS; n++) {
      const output = outputFor(`${stem}-again-${n}`, job.again);
      const r = await call(job.tool, job.args(input, output));
      again.push(r);
      againFiles.push(output);
      if (r.noAnswer) { why = `stopped at call ${n}: no answer`; break; }
      if (r.msg.error || (r.msg.result && r.msg.result.isError)) { why = `stopped at call ${n}: the call returned an error`; break; }
      if (isMarkedResponse(r)) {
        why = `stopped at call ${n}: the answer says the free allowance is passed`;
        limitAnswer = { step: 7, label: `${job.tool} until the free allowance is passed`, call: n, text: answerText(r) };
        break;
      }
    }
  }
  record(`${job.tool} until the free allowance is passed`, again, `${again.length} call(s), ${why}.`, againFiles);

  // 8. register_license with an obviously invalid key (must be listed and reachable; never claims activation)
  const registerListed = tools.includes('register_license');
  let registration;
  if (registerListed) {
    const regRes = await call('register_license', { email: INVALID_EMAIL, key: INVALID_KEY });
    record('register_license with an invalid key', [regRes]);
    registration = classifyRegisterResult(regRes, { listed: true });
  } else {
    record('register_license with an invalid key (skipped)', [], `Not called: register_license is not listed in tools/list. Tools: ${tools.join(', ')}`);
    registration = classifyRegisterResult(null, { listed: false });
  }
  // The detail can quote the server's own error text: redact it once, for the transcript and offer-check.json alike.
  registration = { ...registration, detail: redact(registration.detail) };

  const noticeOffer = checkOffer(limitAnswer ? limitAnswer.text : null, license);
  const missingSet = new Set(noticeOffer.missing);
  if (!registration.available) missingSet.add('register');
  const missing = OFFER_PARTS.filter((part) => missingSet.has(part));
  const offer = { pass: missing.length === 0, missing };

  client.close();

  const md = [];
  md.push('# Agent walk transcript', '');
  md.push(`- Date: ${new Date().toISOString()}`);
  md.push(`- Server: ${opts.package ? `npm package \`${opts.package}\`` : `local \`${redact(path.resolve(opts.local))}\``}`);
  md.push(`- Start command: \`${redact([cmd.command, ...cmd.args].join(' '))}\``);
  md.push(`- Input file: \`${redact(input)}\``);
  md.push(`- Timeout per request: ${timeout} ms`);
  md.push(`- App: ${app} (job tool ${job.tool})`);
  md.push(`- Result: ${allAnswered ? 'every step got an answer' : 'at least one step got no answer'}`);
  md.push(`- Offer check: ${offer.pass ? 'PASS' : `FAIL (missing: ${offer.missing.join(', ')})`}`);
  md.push(`- Registration tool: ${registration.available ? 'AVAILABLE (listed and rejected the invalid probe key; activation not tested)' : `UNAVAILABLE (${registration.outcome})`}`);
  md.push('- Activation verified: no (this walk only sends an invalid key; never claims a paid unlock)', '');
  const PART_WORDS = {
    got: 'what the person got: the answer names a written output, and a trial word (watermark, Draft quality, cap) on an actually marked output',
    price: `the price: "USD <n>" equals get_license_status listPriceUsd (${license && license.listPriceUsd !== null ? license.listPriceUsd : 'not given'})`,
    link: `the buy link: one complete tagged URL matching get_license_status buyUrl (${license && license.buyUrl ? license.buyUrl : 'not given'}), tagged ${AGENT_TAG} (allowing legitimate conversion-count changes)`,
    register: registration.available
      ? 'register_license is named, listed in tools/list, and rejected the invalid probe key (availability only; activation not tested)'
      : `register_license is named, listed in tools/list, and reachable (failed: ${registration.outcome})`,
    sameChat: '"in this chat"',
  };
  md.push('## Offer check', '');
  md.push(limitAnswer
    ? `Checked: step ${limitAnswer.step} (${limitAnswer.label})${limitAnswer.step === 7 ? `, call ${limitAnswer.call}` : ''}, the first marked output (its trialNotice when the answer is JSON).`
    : 'No marked trial output was returned, so there was no limit answer to check.', '');
  for (const part of OFFER_PARTS) md.push(`- ${offer.missing.includes(part) ? 'FAIL' : 'PASS'} ${part}: ${redact(PART_WORDS[part])}`);
  md.push('');
  md.push('## Registration check', '');
  md.push(`- Listed in tools/list: ${registration.listed ? 'yes' : 'no'}`);
  md.push(`- Reachable: ${registration.reachable ? 'yes' : 'no'}`);
  md.push(`- Expected invalid-key rejection: ${registration.expectedRejection ? 'yes' : 'no'}`);
  md.push(`- Available: ${registration.available ? 'yes' : 'no'}`);
  md.push('- Activation verified: no (invalid probe key only; never claims a paid unlock)');
  md.push(`- Outcome: ${registration.outcome} — ${registration.detail}`, '');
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

  const limitSummary = limitAnswer ? { step: limitAnswer.step, label: limitAnswer.label, call: limitAnswer.call } : null;
  const transcript = path.join(outDir, 'transcript.md');
  fs.writeFileSync(transcript, md.join('\n'));
  const offerFile = path.join(outDir, 'offer-check.json');
  fs.writeFileSync(offerFile, `${JSON.stringify({ app, pass: offer.pass, missing: offer.missing, limitAnswer: limitSummary, registration }, null, 2)}\n`);
  return { transcript, offerFile, allAnswered, offer, limitAnswer: limitSummary, registration };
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
    console.log('Usage: node scripts/agent-walk.mjs (--package name@version | --local <dir|file.js>) --file <input file> [--app cc|vr|aive|cad] [--require-offer] [--out <dir>] [--timeout <ms>]');
    process.exit(0);
  }
  walk(opts).then(
    ({ transcript, allAnswered, offer }) => {
      console.log(`Transcript: ${transcript}`);
      console.log(`Offer check: ${offer.pass ? 'PASS' : `FAIL (missing: ${offer.missing.join(', ')})`}`);
      process.exit(allAnswered && (offer.pass || !opts.requireOffer) ? 0 : 1);
    },
    (e) => {
      console.error(e.message);
      process.exit(1);
    },
  );
}
