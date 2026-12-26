#!/usr/bin/env node
// ContentaSoft MCP launcher — generated into each package by scripts/build.mjs; edit src/launcher.js.
//
// The MCP server lives inside the Windows desktop app (`<cli> serve`). This launcher:
//   - finds the installed app and runs its MCP server, passing stdin/stdout straight through;
//   - when the app is not installed (or this is not Windows), or cannot be started, runs a one-tool
//     MCP server whose `get_started` tool tells the agent what to do. Once the user has installed the app,
//     the next `get_started` call starts the app's MCP server and hands the same connection over to it.
// It sends nothing over the network and writes nothing to disk. Zero dependencies.
'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');

const app = require('./app.json');

const LATEST_PROTOCOL = '2025-11-25';
const PROTOCOLS = [LATEST_PROTOCOL, '2025-06-18', '2025-03-26', '2024-11-05'];
/** JSON-RPC batching was removed from MCP in this version. */
const BATCHING_REMOVED_IN = '2025-06-18';

// ── Finding the app ─────────────────────────────────────────────────────────────

/** Case-insensitive environment lookup (a plain object, as in tests, is not case-insensitive like process.env). */
function getEnv(env, name) {
  if (env[name] !== undefined) return env[name];
  const key = Object.keys(env).find((k) => k.toLowerCase() === name.toLowerCase());
  return key === undefined ? undefined : env[key];
}

/** Expands %NAME% references; one that cannot be resolved is left as is (and then fails the absolute-path check). */
function expandVars(value, env) {
  return value.replace(/%([^%;\\/]+)%/g, (whole, name) => {
    const v = getEnv(env, name);
    return v === undefined ? whole : v;
  });
}

/**
 * Splits a Windows PATH the way Windows does: ';' separates entries except inside double quotes,
 * quotes are not part of the entry. Empty entries are dropped.
 */
function splitWindowsPath(value) {
  const entries = [];
  let cur = '';
  let quoted = false;
  for (const ch of value) {
    if (ch === '"') quoted = !quoted;
    else if (ch === ';' && !quoted) { entries.push(cur); cur = ''; }
    else cur += ch;
  }
  entries.push(cur);
  return entries.map((e) => e.trim()).filter(Boolean);
}

/**
 * Where the installer puts the CLI, in the order we look. Returns absolute, de-duplicated paths.
 * PATH entries that are relative ("." would run whatever is in the current directory) or UNC shares
 * (a dead server stalls startup for the client's whole timeout) are not searched.
 */
function candidatePaths(env, platform) {
  const out = [];
  const add = (p) => { if (p && !out.includes(p)) out.push(p); };
  const override = getEnv(env, app.overrideEnv);
  if (override) add(override);
  if (platform !== 'win32') return out;

  // Per-user install (the default: PrivilegesRequired=lowest, {autopf} = %LOCALAPPDATA%\Programs).
  const local = getEnv(env, 'LOCALAPPDATA');
  if (local) add(path.win32.join(local, 'Programs', app.installFolder, app.exe));

  // The installer adds the install folder to the user PATH.
  for (const raw of splitWindowsPath(getEnv(env, 'PATH') || '')) {
    const dir = expandVars(raw, env);
    if (!path.win32.isAbsolute(dir) || dir.startsWith('\\\\')) continue;
    add(path.win32.join(dir, app.exe));
  }

  // All-users install (chosen in the installer's privilege dialog); 32-bit Node sees ProgramFiles as the x86 folder.
  for (const name of ['ProgramFiles', 'ProgramW6432', 'ProgramFiles(x86)']) {
    const pf = getEnv(env, name);
    if (pf) add(path.win32.join(pf, app.installFolder, app.exe));
  }
  return out;
}

function findAll(env = process.env, platform = process.platform, exists = fs.existsSync) {
  return candidatePaths(env, platform).filter((p) => {
    try { return exists(p); } catch { return false; /* unreadable PATH entry */ }
  });
}

function findCli(env = process.env, platform = process.platform, exists = fs.existsSync) {
  return findAll(env, platform, exists)[0] || null;
}

// ── Texts ───────────────────────────────────────────────────────────────────────

function withAttribution(url) {
  return url + (url.includes('?') ? '&' : '?') + 'utm_source=mcp&utm_medium=agent&utm_campaign=launcher';
}

/**
 * The one line that installs the app from its Microsoft Store listing, or null when app.json has no install entry
 * or its id holds anything but letters, digits and dots. The launcher never runs it: get_started shows it, and the
 * user runs it or approves it. Claude's plugin directory refuses a plugin that installs software itself.
 */
function installCommand() {
  const w = app.install && app.install.winget;
  if (!w || typeof w.id !== 'string' || !/^[A-Za-z0-9.]+$/.test(w.id) || w.source !== 'msstore') return null;
  return `winget install --id ${w.id} --exact --source msstore --accept-package-agreements --accept-source-agreements`;
}

/** `state` is { exe, error } when the app was found but could not be started. */
function getStartedText(platform, state, newlyInstalledExe, handedOver) {
  if (platform !== 'win32') {
    return `${app.product} is a Windows desktop app (${app.summary}). It runs on Windows 10 and 11 only, ` +
      `so its tools can't be used on this computer. More: ${withAttribution(app.websiteUrl)}`;
  }
  if (state && state.exe) {
    return [
      `${app.product} is installed (${state.exe}) but its MCP server could not be started: ${state.error}`,
      '',
      'What to try:',
      `1. Run "${state.exe}" serve in a terminal to see the error.`,
      '2. If it is blocked by antivirus or a missing file, reinstall the app: ' + withAttribution(app.downloadUrl),
      '3. Restart the AI client or reconnect this MCP server.',
    ].join('\n');
  }
  const licence = `After buying, the licence key arrives by email. Once the app is installed and this server has reconnected, you can call register_license with the purchase email and key in this chat. The user can also enter them on the app's Register page or run ${app.exe.replace('.exe', '')} register <email> <key> in a terminal.`;
  if (newlyInstalledExe && handedOver) {
    return `${app.product} is now installed (${newlyInstalledExe}) and its tools (${app.tools.join(', ')}) are available in this chat now. ` +
      `No need to download it again. If the tools do not appear, reconnect this MCP server or restart the AI client.\n\n${licence}`;
  }
  if (newlyInstalledExe) {
    return `${app.product} is now installed (${newlyInstalledExe}). Reconnect this MCP server or restart the AI client; ` +
      `its tools (${app.tools.join(', ')}) then become available. No need to download it again.\n\n${licence}`;
  }
  // scripts/launchers.mjs (stubPs1) builds the same text for stub.ps1; test/one-step-install.test.mjs keeps them equal.
  const line = installCommand();
  return [
    `${app.product} is not installed on this computer. It is a Windows desktop app for ${app.summary}; ` +
      `its MCP tools (${app.tools.join(', ')}) run on this PC, on local files.`,
    '',
    ...(app.trial ? [
      app.trial,
      'Tell the user these trial terms and pass the download link below on unchanged, including its utm parameters.',
      '',
    ] : []),
    'To set it up:',
    ...(line ? [
      '',
      `  ${line}`,
      '',
      'This is one command for you to approve: winget, the package manager that comes with Windows 10 and 11, ' +
        `installs ${app.appName || app.product} from the Microsoft Store listing, which downloads ContentaSoft's signed installer. ` +
        'Running it also accepts the terms of the Store and of the app. Nothing is installed until you run it.',
      'In Cowork, paste the line into the Run box (Windows key + R) yourself: commands I run there do not reach your PC.',
      '',
      'Or by hand:',
    ] : []),
    `1. Download the free trial: ${withAttribution(app.downloadUrl)}`,
    '2. Run the installer. It installs for the current user and needs no administrator rights. The setup file is small and downloads the app itself (up to about 250 MB); ' +
      'if SmartScreen or an antivirus blocks it, or the download stalls, the same page has an offline installer.',
    '',
    'Then call get_started again when it is installed: this server then starts the app\'s own MCP server with the tools above. ' +
      'If they do not appear, reconnect this MCP server or restart the AI client.',
    '',
    licence,
  ].join('\n');
}

// ── Stub MCP server (app not installed / not startable) ─────────────────────────

const err = (id, code, message) => ({ jsonrpc: '2.0', id, error: { code, message } });
const validId = (id) => typeof id === 'string' || (typeof id === 'number' && Number.isFinite(id));

const textResult = (id, text) => ({ jsonrpc: '2.0', id, result: { content: [{ type: 'text', text }] } });

/**
 * Per-connection state: the negotiated protocol version decides whether batches are legal. `probe` looks
 * for the app again and `start` starts its MCP server; both can be replaced in tests. The hand-over to an
 * app installed during the session needs `write` (a line to the client) and `exit`, which runStub sets.
 */
function newSession(platform = process.platform, state = null, probe = () => findAll(), start = startApp) {
  return {
    platform, state, probe, start, version: null,
    init: null, // { params } of the client's initialize request, replayed to the app at the hand-over
    write: null, exit: null, onHandOver: null, startTimeoutMs: 20000,
    request: null, // get_started calls of one input line waiting for the hand-over: { exes, replies, reply }
    pending: false, queue: [], child: null, inputEnded: false,
  };
}

function handleMessage(msg, session, inBatch) {
  if (!msg || typeof msg !== 'object' || Array.isArray(msg)) return err(null, -32600, 'A JSON-RPC message must be an object');

  const hasId = Object.prototype.hasOwnProperty.call(msg, 'id');
  if (hasId && msg.id !== null && !validId(msg.id)) return err(null, -32600, 'id must be a string or a number');
  const id = hasId && validId(msg.id) ? msg.id : null;

  if (typeof msg.method !== 'string' || msg.method === '') {
    // A response from the client: nothing is owed. Anything else without a method is invalid.
    if (!('method' in msg) && ('result' in msg || 'error' in msg)) return null;
    return err(id, -32600, 'Missing method');
  }

  const isNotificationMethod = msg.method.startsWith('notifications/');
  // JSON-RPC: no id = notification. Some clients write "id": null on notifications; MCP forbids a null id on requests.
  if (!hasId || (msg.id === null && isNotificationMethod)) return null; // we have no notification to act on
  if (msg.id === null) return err(null, -32600, 'id must not be null');
  if (inBatch && msg.method === 'initialize') return err(id, -32600, 'initialize must not be part of a JSON-RPC batch');

  const reply = (result) => ({ jsonrpc: '2.0', id, result });
  const { platform, state } = session;

  switch (msg.method) {
    case 'initialize': {
      const requested = msg.params && typeof msg.params.protocolVersion === 'string' ? msg.params.protocolVersion : '';
      session.version = PROTOCOLS.includes(requested) ? requested : LATEST_PROTOCOL;
      session.init = { params: msg.params };
      return reply({
        protocolVersion: session.version,
        // The list changes when get_started hands the connection over to an app installed meanwhile.
        capabilities: { tools: { listChanged: true } },
        serverInfo: { name: app.serverName, version: require('./package.json').version },
        instructions: `${app.product} is not installed on this computer (or could not be started). Call get_started for what to do.`,
      });
    }
    case 'ping':
      return reply({});
    case 'tools/list':
      return reply({
        tools: [{
          name: 'get_started',
          title: `Set up ${app.product}`,
          description: `${app.product} (${app.summary}) is not installed on this computer (or could not be started), so its tools are not available yet. ` +
            'Call this tool to get the download link (free trial, no end date) and the steps to show the user.',
          inputSchema: { type: 'object', properties: {} },
          annotations: { title: `Set up ${app.product}`, readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
        }],
      });
    case 'tools/call': {
      const params = msg.params;
      if (!params || typeof params !== 'object' || Array.isArray(params)) return err(id, -32602, 'Missing params');
      if (params.name !== 'get_started') {
        return err(id, -32602, `Unknown tool: ${params.name}. ${app.product} is not available; call get_started.`);
      }
      let found = [];
      if (platform === 'win32' && state === null) {
        try { found = [].concat(session.probe() || []); } catch { /* Keep the original setup instructions. */ }
      }
      if (found.length && session.write && session.init) {
        // Installed since this server started: receiveLine starts the app, then fills in this reply's text
        // and writes the line's answer (in a batch: the whole array, so the batch is answered as one).
        const pendingReply = textResult(id, '');
        if (!session.request) session.request = { exes: found, replies: [], reply: null };
        session.request.replies.push(pendingReply);
        return pendingReply;
      }
      return textResult(id, getStartedText(platform, state, found[0]));
    }
    default:
      return err(id, -32601, `Method not found: ${msg.method}`);
  }
}

/** One input line → its answer (an object, or an array for a batch), or null. */
function answerLine(line, session) {
  let parsed;
  try { parsed = JSON.parse(line.replace(/^﻿/, '')); } catch (e) {
    return err(null, -32700, 'Parse error');
  }
  if (Array.isArray(parsed)) {
    if (parsed.length === 0) return err(null, -32600, 'Empty batch');
    if (session.version && session.version >= BATCHING_REMOVED_IN) {
      return err(null, -32600, `JSON-RPC batches are not part of MCP ${session.version}; send one message per line`);
    }
    const replies = parsed.map((m) => handleMessage(m, session, true)).filter(Boolean);
    return replies.length ? replies : null;
  }
  return handleMessage(parsed, session, false);
}

/** One input line → the line to write, or null. Exported for tests. */
function handleLine(line, platform = process.platform, session = newSession(platform)) {
  const r = answerLine(line, session);
  return r ? JSON.stringify(r) : null;
}

// ── Hand-over: the app was installed while the stub was serving ─────────────────

/** The id of the initialize request the launcher replays to the app; its reply stays in the launcher. */
const HANDOVER_ID = 'contentasoft-launcher-handover';

const log = (text) => process.stderr.write(`[${app.serverName} launcher] ${text}\n`);

/**
 * Splits a byte stream into lines at "\n" and passes each one on as a Buffer that ends with "\n", bytes
 * untouched (readline would also split inside a JSON string that holds U+2028). `end` flushes a last
 * line that has no newline.
 */
function lineSplitter(onLine) {
  let rest = Buffer.alloc(0);
  return {
    push(chunk) {
      let data = rest.length ? Buffer.concat([rest, chunk]) : chunk;
      let at;
      while ((at = data.indexOf(10)) !== -1) {
        const line = data.subarray(0, at + 1);
        data = data.subarray(at + 1);
        onLine(line);
      }
      rest = data;
    },
    end() {
      if (!rest.length) return;
      const line = Buffer.concat([rest, Buffer.from('\n')]);
      rest = Buffer.alloc(0);
      onLine(line);
    },
  };
}

/** Starts the app's MCP server with stdin/stdout piped, so the launcher can pass lines both ways. */
function startApp(exe) {
  return spawn(exe, ['serve'], { stdio: ['pipe', 'pipe', 'inherit'], windowsHide: true });
}

/**
 * Answers the get_started call(s) of one input line (`request`) by starting the newly installed app on
 * this connection: the app gets the client's own initialize request (under HANDOVER_ID) and, once it has
 * answered, the client gets the line's answer (one reply, or the whole array of a batch) and
 * notifications/tools/list_changed; from then on lines pass through both ways. Client lines that arrive
 * meanwhile wait in session.queue. If no candidate starts and answers, the stub stays and get_started
 * answers with the reconnect text.
 */
function handOver(session, request, index = 0) {
  session.pending = true;
  const { exes } = request;
  const answer = (text) => {
    for (const r of request.replies) r.result.content[0].text = text;
    session.write(JSON.stringify(request.reply) + '\n');
  };
  const exe = exes[index];
  if (exe === undefined) {
    session.pending = false;
    answer(getStartedText(session.platform, null, exes[0]));
    drainQueue(session);
    return;
  }
  log(`${exe} was installed after this server started; starting ${exe} serve on this connection`);
  let child;
  try {
    child = session.start(exe);
  } catch (e) {
    log(`could not start ${exe}: ${e.message}`);
    handOver(session, request, index + 1);
    return;
  }
  let settled = false;
  let timer = null;
  const giveUp = (why) => {
    if (settled) return;
    settled = true;
    clearTimeout(timer);
    log(`${exe} serve did not take over: ${why}`);
    try { child.kill(); } catch { /* already gone */ }
    handOver(session, request, index + 1);
  };
  timer = setTimeout(() => giveUp('no answer to initialize'), session.startTimeoutMs);
  const active = () => session.child === child;
  const early = []; // anything the app writes before its initialize reply reaches the client after the switch

  child.on('error', (e) => { if (settled) log(`${exe} failed: ${e.message}`); else giveUp(e.message); });
  // 'close' (not 'exit'): the app's last lines have been read by then.
  child.on('close', (code, signal) => {
    if (active()) session.exit(exitCodeFor(code, signal));
    else giveUp(`it ended with exit code ${exitCodeFor(code, signal)}`);
  });
  child.stdin.on('error', () => { /* the app closed its stdin; 'close' reports the end */ });

  const fromApp = lineSplitter((line) => {
    if (active()) { session.write(line); return; }
    if (settled) return; // a candidate we gave up on
    let msg = null;
    try { msg = JSON.parse(line.toString('utf8')); } catch { /* not ours */ }
    const isInitReply = msg && typeof msg === 'object' && msg.id === HANDOVER_ID && ('result' in msg || 'error' in msg);
    if (!isInitReply) { early.push(line); return; }
    if (!msg.result || typeof msg.result !== 'object') { giveUp('it refused initialize'); return; }
    if (msg.result.protocolVersion !== session.version) {
      // The client was told session.version and cannot be asked to initialize again.
      giveUp(`it speaks MCP ${msg.result.protocolVersion}, the client was told ${session.version}`);
      return;
    }
    settled = true;
    clearTimeout(timer);
    answer(getStartedText(session.platform, null, exe, true));
    session.write(JSON.stringify({ jsonrpc: '2.0', method: 'notifications/tools/list_changed' }) + '\n');
    for (const l of early) session.write(l);
    child.stdin.write(JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }) + '\n');
    session.child = child;
    session.pending = false;
    for (const l of session.queue.splice(0)) child.stdin.write(l);
    if (session.inputEnded) child.stdin.end();
    if (session.onHandOver) session.onHandOver(child);
  });
  child.stdout.on('data', fromApp.push);
  child.stdout.on('end', fromApp.end);

  child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: HANDOVER_ID, method: 'initialize', params: session.init.params }) + '\n');
}

function drainQueue(session) {
  while (session.queue.length && !session.pending && !session.child) receiveLine(session.queue.shift(), session);
}

/**
 * One line from the client (string or Buffer): answered by the stub, passed to the app after a
 * hand-over, or kept in order while a hand-over is being tried. Exported for tests.
 */
function receiveLine(line, session) {
  if (session.child || session.pending) {
    const raw = Buffer.isBuffer(line) ? line : Buffer.from(line);
    const whole = raw.length && raw[raw.length - 1] === 10 ? raw : Buffer.concat([raw, Buffer.from('\n')]);
    if (session.child) session.child.stdin.write(whole);
    else session.queue.push(whole);
    return;
  }
  const text = line.toString('utf8');
  if (!text.trim()) return;
  const reply = answerLine(text, session);
  const request = session.request;
  session.request = null;
  if (request) {
    request.reply = reply; // written by handOver once the get_started text is known
    handOver(session, request);
  } else if (reply) session.write(JSON.stringify(reply) + '\n');
}

function runStub(reason, state = null) {
  log(`${reason}; serving get_started only`);
  const session = newSession(process.platform, state);
  session.write = (line) => process.stdout.write(line);
  // After a hand-over the app's end is ours; leave once the lines already written have gone out.
  session.exit = (code) => process.stdout.write('', () => process.exit(code));
  session.onHandOver = killOnSignals;
  // The client closing our stdout is the end of the session, not a crash.
  process.stdout.on('error', () => process.exit(0));
  const fromClient = lineSplitter((line) => receiveLine(line, session));
  process.stdin.on('data', fromClient.push);
  process.stdin.on('end', () => {
    fromClient.end();
    session.inputEnded = true;
    if (session.child) session.child.stdin.end(); // the app's own stdin-EOF shutdown
  });
  // No process.exit() here: stdout may still hold unflushed replies (a pipe is asynchronous on some
  // platforms). Once stdin has ended nothing keeps the event loop alive, so the process ends by itself.
}

// ── Pass-through to the installed app ───────────────────────────────────────────

/** Exit code to report for a child that ended: its own code, or 128+n for a signal (shell convention). */
function exitCodeFor(code, signal) {
  if (typeof code === 'number') return code;
  const n = signal && os.constants.signals[signal];
  return n ? 128 + n : 1;
}

/** Tries each existing candidate in turn; the stub only takes over once none could be started. */
function runCli(candidates, index = 0, lastError = null) {
  if (index >= candidates.length) {
    const first = candidates[0];
    runStub(`could not start ${first}: ${lastError ? lastError.message : 'unknown error'}`,
      { exe: first, error: lastError ? lastError.message : 'unknown error' });
    return;
  }
  const exe = candidates[index];
  process.stderr.write(`[${app.serverName} launcher] starting ${exe} serve\n`);
  let child;
  try {
    child = spawn(exe, ['serve'], { stdio: 'inherit', windowsHide: true });
  } catch (e) {
    // Node throws (instead of emitting 'error') for some failures: a file that is not a valid executable
    // ("spawn UNKNOWN"), an argument problem. Same handling as the asynchronous case below.
    runCli(candidates, index + 1, lastError || e);
    return;
  }
  let started = false;
  child.on('spawn', () => { started = true; });
  child.on('error', (e) => {
    // Could not even start (blocked, corrupt, access denied): try the next install, then the stub.
    if (!started) runCli(candidates, index + 1, lastError || e);
    else { process.stderr.write(`[${app.serverName} launcher] ${exe} failed: ${e.message}\n`); process.exit(1); }
  });
  child.on('exit', (code, signal) => process.exit(exitCodeFor(code, signal)));
  killOnSignals(child);
}

/** Windows has no real signals: kill() ends the app at once. Its own stdin-EOF shutdown is the polite path. */
function killOnSignals(child) {
  for (const sig of ['SIGINT', 'SIGTERM', 'SIGHUP', 'SIGBREAK']) {
    try { process.on(sig, () => child.kill()); } catch { /* signal not available on this platform */ }
  }
}

function main() {
  const found = findAll();
  if (found.length) runCli(found);
  else runStub(process.platform === 'win32' ? `${app.exe} not found` : `not Windows (${process.platform})`);
}

if (require.main === module) main();

module.exports = {
  candidatePaths, findCli, findAll, splitWindowsPath, expandVars, handleLine, receiveLine, newSession,
  getStartedText, withAttribution, exitCodeFor, installCommand,
};
