// Generates packages/<name>/ (one npm package per app) and registry/<key>.server.json from
// apps.json + src/launcher.js. Run `npm run build` after editing either; commit the output.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { askExamples, trial, trialTail, launcherTrialText, reference, withMcpAttribution, attributedBuyUrl, afterBuyingLine } from './texts.mjs';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const { version, apps } = JSON.parse(fs.readFileSync(path.join(root, 'apps.json'), 'utf8'));
const launcher = fs.readFileSync(path.join(root, 'src', 'launcher.js'), 'utf8');
const license = fs.readFileSync(path.join(root, 'LICENSE'), 'utf8');
const repoUrl = 'https://github.com/contentasoftware/mcp-launcher';

const write = (file, text) => {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text.replace(/\r\n/g, '\n'));
};

const toolHighlights = {
  cad: `
### Key tools

| Tool | What it does |
| --- | --- |
| \`web_ready_glb\` | One-call STEP/3D to web-ready GLB under a size budget (\`max_mb\`, default \`1\`) — **3D CAD Converter 1.2.6+**. Reports \`withinBudget\`, \`outputBytes\`, \`trianglesBefore\`, and \`trianglesAfter\`. |
| \`convert_cad\` | Convert one 3D/CAD file with explicit format, quality, up-axis, units, and compression options. |
| \`batch_convert_cad\` | Convert a whole folder of 3D/CAD files in one call. |
| \`get_file_info\` / \`get_bom\` / \`render_model\` | Inspect parts, dimensions, triangle count, bill of materials, and preview renders without converting. |
`,
  aive: `
### Key tools

| Tool | What it does |
| --- | --- |
| \`rescue_old_tape\` | Restore captured VHS, Hi8, and MiniDV tapes (deinterlace + clean + H.264 MP4) on **any Windows PC** — **AI Video Enhancer Studio 2026.7.38+**. |
| \`try_video_fix\` | Compare the original with the fix in a free 10-second preview clip before exporting the full video. |
| \`enhance_video\` | AI upscaling, denoising, stabilizing, and frame-rate conversion. **Note:** an **NVIDIA RTX GPU is still required for AI upscaling**. |
| \`get_file_info\` / \`get_status\` / \`list_presets\` | Inspect resolution, duration, frame rate, interlacing (\`isInterlaced\`), trial balance, and available presets. |
`,
  cc: `
### Key tools

| Tool | What it does |
| --- | --- |
| \`convert_image\` / \`batch_convert\` | Convert, resize, and apply effects to single images or whole folders across 100+ formats. |
| \`run_job\` / \`check_image\` / \`detect_format\` | Run repeatable conversion jobs and inspect real file formats and dimensions. |
| \`create_pdf_album\` / \`create_slideshow\` / \`merge_pdfs\` | Build PDF albums, slideshows, and merged PDFs locally. |
| \`read_metadata\` / \`write_metadata\` | Read and update image metadata (EXIF/XMP/IPTC). |
`,
  vr: `
### Key tools

| Tool | What it does |
| --- | --- |
| \`recompress_video\` / \`batch_recompress\` | Shrink single videos or whole folders with H.265/AV1 and GPU encoding. |
| \`estimate_savings\` | Preview expected output size and reduction before running a compression job. |
| \`get_file_info\` / \`list_presets\` / \`list_formats\` | Inspect codec, resolution, HDR metadata, and available presets/formats. |
`,
};

const toolHints = {
  cad: 'Your agent can use `web_ready_glb` to turn a STEP file into a GLB for the web in one call.',
  aive: 'Your agent can restore a tape with `rescue_old_tape` or preview a fix for shaky footage with `try_video_fix`, each in one call.',
};

for (const app of apps) {
  const dir = path.join(root, 'packages', app.package.split('/')[1]);
  const { tools, keywords: appKeywords, pluginRepo, ...appRest } = app;
  const keywords = Array.isArray(appKeywords) && appKeywords.length > 0
    ? appKeywords
    : ['mcp', 'model-context-protocol', 'windows', ...app.summary.split(/[ ,/]+/).filter((w) => w.length > 3).slice(0, 6)];

  write(path.join(dir, 'index.js'), launcher);
  write(path.join(dir, 'app.json'), JSON.stringify({ ...appRest, tools, trial: launcherTrialText(app.key) }, null, 2) + '\n');
  write(path.join(dir, 'LICENSE'), license);
  write(path.join(dir, 'package.json'), JSON.stringify({
    name: app.package,
    version,
    description: `MCP server for ${app.product} — ${app.registryDescription}`,
    mcpName: app.registryName,
    bin: { [app.bin]: 'index.js' },
    files: ['index.js', 'app.json', 'README.md', 'LICENSE', 'glama.json', 'smithery.yaml'],
    engines: { node: '>=18' },
    // A scoped package is private unless published with --access public; make "npm publish" do the right thing.
    publishConfig: { access: 'public' },
    license: 'MIT',
    author: 'ContentaSoft AB',
    homepage: app.websiteUrl,
    repository: { type: 'git', url: `git+${repoUrl}.git`, directory: `packages/${path.basename(dir)}` },
    keywords,
  }, null, 2) + '\n');

  write(path.join(dir, 'glama.json'), JSON.stringify({
    $schema: 'https://glama.ai/mcp/schemas/server.json',
    maintainers: ['contentasoftware'],
  }, null, 2) + '\n');

  write(path.join(dir, 'smithery.yaml'), [
    '# Smithery.ai MCP directory manifest',
    'startCommand:',
    '  type: stdio',
    '  configSchema:',
    '    type: object',
    '    properties: {}',
    `  commandFunction: |-`,
    `    (config) => ({ command: 'npx', args: ['-y', '${app.package}@${version}'] })`,
    '',
  ].join('\n'));

  // The app's own name where the listing name differs (CC lists as "Contenta Photo Converter", installs as "Contenta Converter").
  const appName = app.appName || app.product;
  const npx = `npx -y ${app.package}@${version}`;
  write(path.join(dir, 'README.md'), `# ${app.product} MCP server

<!-- mcp-name: ${app.registryName} -->

Lets an AI agent (Claude Code, Claude Desktop/Cowork, Codex, Cursor, VS Code and other MCP clients) use
**${app.product}** on your Windows PC: ${app.summary}.

${app.appName ? `${app.product} is the MCP server of **${appName}**, a` : `${app.product} is a`} Windows 10/11 desktop app with a free trial: ${withMcpAttribution(app.downloadUrl, 'npm')}

## How it works

This package is a small launcher. It finds ${appName} on your PC (\`${app.exe}\`, installed per-user in
\`%LOCALAPPDATA%\\Programs\\${app.installFolder}\` or on your \`PATH\`) and runs the app's own MCP server
(\`${app.exe.replace('.exe', '')} serve\`) over stdio. Tools: ${tools.map((t) => `\`${t}\``).join(', ')}.
${toolHighlights[app.key] || ''}
## What to ask your agent

${askExamples[app.key].map(prompt => `- ${prompt}`).join('\n')}
${toolHints[app.key] ? `\n${toolHints[app.key]}\n` : ''}
If the app is not installed yet, the launcher serves a single \`get_started\` tool that gives your agent the
download link and the install steps instead.

Full CLI and MCP reference: ${reference[app.key].mcp} (MCP tools and their parameters) and
${reference[app.key].cli} (the command line).

## Add it to your client

Claude Code (Windows):

\`\`\`
claude mcp add ${app.serverName} -- cmd /c ${npx}
\`\`\`

Claude Desktop, Cursor and other clients that use \`mcpServers\` (JSON):

\`\`\`json
{
  "mcpServers": {
    "${app.serverName}": { "command": "cmd", "args": ["/c", "npx", "-y", "${app.package}@${version}"] }
  }
}
\`\`\`

VS Code (\`.vscode/mcp.json\`, note the \`servers\` key):

\`\`\`json
{
  "servers": {
    "${app.serverName}": { "type": "stdio", "command": "cmd", "args": ["/c", "npx", "-y", "${app.package}@${version}"] }
  }
}
\`\`\`

Codex (\`codex mcp add ${app.serverName} -- cmd /c ${npx}\`, or \`~/.codex/config.toml\`):

\`\`\`toml
[mcp_servers.${app.serverName}]
command = "cmd"
args = ["/c", "npx", "-y", "${app.package}@${version}"]
startup_timeout_sec = 60
tool_timeout_sec = 3600
\`\`\`

The first start downloads this small package, which can take longer than a client's default startup timeout
(Codex: 10 s; Claude Code: set \`MCP_TIMEOUT\`); after that it starts at once. Long jobs such as video encodes can
exceed a client's default tool timeout too (Codex: 60 s; Claude Code: \`MCP_TOOL_TIMEOUT\`). The app is told to stop a
job when the client cancels it.

Once the app is installed you can also skip the launcher: \`"command": "${app.exe.replace('.exe', '')}", "args": ["serve"]\`.

## What runs and what is sent

- The launcher itself sends nothing over the network and writes nothing to disk. It starts \`${app.exe}\`.
- The app works on local files on your PC. It sends anonymous usage telemetry (which tools ran, which MCP
  client connected, trial state) to ContentaSoft; turn it off in the app's settings. Privacy policy:
  ${app.privacyUrl}${app.networkNote ? `\n- ${app.networkNote}` : ''}
- ${trial[app.key]} ${trialTail}
- Buy once or subscribe: ${attributedBuyUrl(app.key, 'npm')}
- ${afterBuyingLine(appName, app.exe.replace('.exe', ''))}

## License

The launcher is MIT-licensed (see LICENSE). ${appName} itself is commercial software by ContentaSoft AB.
`);

  write(path.join(root, 'registry', `${app.key}.server.json`), JSON.stringify({
    $schema: 'https://static.modelcontextprotocol.io/schemas/2025-12-11/server.schema.json',
    name: app.registryName,
    title: app.product,
    description: app.registryDescription,
    version,
    websiteUrl: app.websiteUrl,
    repository: { url: repoUrl, source: 'github', subfolder: `packages/${path.basename(dir)}` },
    packages: [{
      registryType: 'npm',
      identifier: app.package,
      version,
      transport: { type: 'stdio' },
    }],
  }, null, 2) + '\n');

  if (pluginRepo) {
    write(path.join(root, 'glama', `${pluginRepo}.Dockerfile`), [
      `# Dockerfile for the Glama listing of contentasoftware/${pluginRepo} (paste into Glama's server settings).`,
      `# The launcher needs no build step; on Linux it serves its get_started tool, which answers introspection.`,
      `FROM node:22-alpine`,
      `RUN npm install -g ${app.package}@${version}`,
      `ENTRYPOINT ["${app.bin}"]`,
      '',
    ].join('\n'));
  }

  console.log(`built ${app.package}@${version}`);
}

const cad = apps.find((a) => a.key === 'cad');
if (!cad) throw new Error('apps.json is missing the cad entry');

const starterSlug = 'step-to-web-glb';
const starterPkg = `@contentasoft/${starterSlug}`;
const starterDir = path.join(root, 'packages', starterSlug);
const cadAppName = cad.appName || cad.product;
const cadCli = cad.exe.replace('.exe', '');
const starterNpx = `npx -y ${starterPkg}@${version}`;
const starterKeywords = [
  'mcp',
  'mcp-server',
  'model-context-protocol',
  'windows',
  'step',
  'stp',
  'glb',
  'gltf',
  'web',
  'threejs',
  'babylonjs',
  'size-limit',
  'compress',
  'cad',
  '3d',
];

write(path.join(starterDir, 'index.js'), launcher);
write(path.join(starterDir, 'LICENSE'), license);
write(path.join(starterDir, 'app.json'), JSON.stringify({
  key: starterSlug,
  package: starterPkg,
  bin: starterSlug,
  serverName: starterSlug,
  product: cad.product,
  summary: 'converting STEP files to web-ready GLB files under 1 MB',
  exe: cad.exe,
  installFolder: cad.installFolder,
  overrideEnv: cad.overrideEnv,
  websiteUrl: cad.websiteUrl,
  downloadUrl: cad.downloadUrl,
  privacyUrl: cad.privacyUrl,
  networkNote: cad.networkNote,
  tools: cad.tools,
  trial: launcherTrialText('cad'),
}, null, 2) + '\n');

write(path.join(starterDir, 'package.json'), JSON.stringify({
  name: starterPkg,
  version,
  description: `Windows 10/11 MCP server for converting STEP files to web-ready GLB under 1 MB using ${cad.product}`,
  mcpName: `com.contenta-software/${starterSlug}`,
  bin: { [starterSlug]: 'index.js' },
  files: ['index.js', 'app.json', 'server.json', 'README.md', 'LICENSE'],
  engines: { node: '>=18' },
  // A scoped package is private unless published with --access public; make "npm publish" do the right thing.
  publishConfig: { access: 'public' },
  license: 'MIT',
  author: 'ContentaSoft AB',
  homepage: cad.websiteUrl,
  repository: { type: 'git', url: `git+${repoUrl}.git`, directory: `packages/${starterSlug}` },
  keywords: starterKeywords,
}, null, 2) + '\n');

write(path.join(starterDir, 'README.md'), `# STEP to Web-Ready GLB MCP server

Convert a STEP file to a web-ready GLB under 1 MB from an AI agent (Claude Code, Claude Desktop/Cowork, Codex,
Cursor, VS Code and other MCP clients) on your Windows PC.

**Windows 10/11 only (no Linux/Mac).** This starter uses **${cad.product}**, a Windows 10/11 desktop app with a
free trial: ${withMcpAttribution(cad.downloadUrl, starterSlug)}

## The job: STEP to a web-ready GLB under 1 MB

Ask your agent to call \`web_ready_glb\` on a \`.step\` / \`.stp\` (or other supported 3D) file:

- \`input_path\` (required): path to the source 3D file.
- \`max_mb\` (optional, default \`1\`): target size budget in MB.
- \`output_dir\` (optional): where to write the resulting \`.glb\`.

Check the returned fields:

- \`withinBudget\`: \`true\` when the GLB fits under \`max_mb\`, \`false\` when it is still over the limit (do not treat an over-budget output as meeting the limit).
- \`outputBytes\`: output file size in bytes.
- \`trianglesBefore\` and \`trianglesAfter\`: triangle counts before and after compression.

The output GLB opens in three.js, Babylon.js and Blender 3.0 or later.

## How it works

This package is a thin Windows launcher. It finds ${cadAppName} on your PC (\`${cad.exe}\`, installed per-user in
\`%LOCALAPPDATA%\\Programs\\${cad.installFolder}\`, on your \`PATH\`, or via \`${cad.overrideEnv}\`) and runs
\`${cadCli} serve\` over stdio.

It exposes \`web_ready_glb\` and the rest of ${cad.product}'s MCP tools: ${cad.tools.map((t) => `\`${t}\``).join(', ')}.
If ${cad.product} is not installed yet (or if run on Linux/macOS), the launcher serves a single \`get_started\`
tool with the download link and install steps.

For the full CAD MCP package, see \`@contentasoft/cad-converter-mcp\`.
Full CLI and MCP reference: ${reference.cad.mcp} (MCP tools and their parameters) and
${reference.cad.cli} (the command line).

## Add it to your client (Windows 10/11)

Claude Code (Windows):

\`\`\`
claude mcp add ${starterSlug} -- cmd /c ${starterNpx}
\`\`\`

Claude Desktop, Cursor and other clients that use \`mcpServers\` (JSON):

\`\`\`json
{
  "mcpServers": {
    "${starterSlug}": { "command": "cmd", "args": ["/c", "npx", "-y", "${starterPkg}@${version}"] }
  }
}
\`\`\`

VS Code (\`.vscode/mcp.json\`, note the \`servers\` key):

\`\`\`json
{
  "servers": {
    "${starterSlug}": { "type": "stdio", "command": "cmd", "args": ["/c", "npx", "-y", "${starterPkg}@${version}"] }
  }
}
\`\`\`

Codex (\`codex mcp add ${starterSlug} -- cmd /c ${starterNpx}\`, or \`~/.codex/config.toml\`):

\`\`\`toml
[mcp_servers.${starterSlug}]
command = "cmd"
args = ["/c", "npx", "-y", "${starterPkg}@${version}"]
startup_timeout_sec = 60
tool_timeout_sec = 3600
\`\`\`

The first start downloads this small package, which can take longer than a client's default startup timeout
(Codex: 10 s; Claude Code: set \`MCP_TIMEOUT\`); after that it starts at once.

Once ${cadAppName} is installed you can also skip the launcher: \`"command": "${cadCli}", "args": ["serve"]\`.

## What runs and what is sent

- The launcher itself sends nothing over the network and writes nothing to disk. It starts \`${cad.exe}\`.
- ${cadAppName} converts local files on your Windows PC. It sends anonymous usage telemetry (which tools ran, which MCP
  client connected, trial state) to ContentaSoft; turn it off in the app's settings. Privacy policy:
  ${cad.privacyUrl}
- ${trial.cad} ${trialTail}
- Buy once or subscribe: ${attributedBuyUrl('cad', starterSlug)}
- ${afterBuyingLine(cadAppName, cadCli)}

## License

The launcher is MIT-licensed (see LICENSE). ${cadAppName} itself is commercial software by ContentaSoft AB.
`);

console.log(`built ${starterPkg}@${version}`);

const aive = apps.find((a) => a.key === 'aive');
if (!aive) throw new Error('apps.json is missing the aive entry');

const tapeSlug = 'rescue-old-tape';
const tapePkg = `@contentasoft/${tapeSlug}`;
const tapeVersion = '1.0.0';
const tapeDir = path.join(root, 'packages', tapeSlug);
const aiveAppName = aive.appName || aive.product;
const aiveCli = aive.exe.replace('.exe', '');
const tapeLandingUrl = 'https://www.contenta-software.com/aivideoenhancer/landings/vhs-restoration.php?utm_source=npm&utm_medium=cli&utm_campaign=rescue-old-tape';
const tapeDownloadUrl = withMcpAttribution(aive.downloadUrl, tapeSlug);
const tapeBuyUrl = attributedBuyUrl('aive', tapeSlug);
const tapeNpx = `npx -y ${tapePkg}@${tapeVersion}`;
const tapeKeywords = [
  'mcp',
  'mcp-server',
  'model-context-protocol',
  'windows',
  'vhs',
  'hi8',
  'minidv',
  'video8',
  'deinterlace',
  'tape',
  'restoration',
  'h264',
  'mp4',
  'video',
  'cli',
];

const tapeIndexJs = `#!/usr/bin/env node
// @contentasoft/rescue-old-tape — thin Windows CLI/MCP starter for AI Video Enhancer Studio 2026.7.38+.
// Delegates to aivideoenhancer.exe via safe arg-array spawnSync (shell: false).
// Zero network calls, zero disk writes, zero dependencies.
'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const app = require('./app.json');

const LANDING_URL = ${JSON.stringify(tapeLandingUrl)};
const DOWNLOAD_URL = ${JSON.stringify(tapeDownloadUrl)};
const LATEST_PROTOCOL = '2025-11-25';
const PROTOCOLS = [LATEST_PROTOCOL, '2025-06-18', '2025-03-26', '2024-11-05'];
const SUBCOMMANDS = new Set(['serve', 'enhance', 'batch', 'info', 'status', 'presets', 'formats', 'register', 'watch']);

function getEnv(env, name) {
  if (env[name] !== undefined) return env[name];
  const key = Object.keys(env).find((k) => k.toLowerCase() === name.toLowerCase());
  return key === undefined ? undefined : env[key];
}

function expandVars(value, env) {
  return value.replace(/%([^%;\\\\/]+)%/g, (whole, name) => {
    const v = getEnv(env, name);
    return v === undefined ? whole : v;
  });
}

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

function candidatePaths(env, platform) {
  const out = [];
  const add = (p) => { if (p && !out.includes(p)) out.push(p); };
  const override = getEnv(env, app.overrideEnv);
  if (override) add(override);
  if (platform !== 'win32') return out;

  const local = getEnv(env, 'LOCALAPPDATA');
  if (local) add(path.win32.join(local, 'Programs', app.installFolder, app.exe));

  for (const raw of splitWindowsPath(getEnv(env, 'PATH') || '')) {
    const dir = expandVars(raw, env);
    if (!path.win32.isAbsolute(dir) || dir.startsWith('\\\\\\\\')) continue;
    add(path.win32.join(dir, app.exe));
  }

  for (const name of ['ProgramFiles', 'ProgramW6432', 'ProgramFiles(x86)']) {
    const pf = getEnv(env, name);
    if (pf) add(path.win32.join(pf, app.installFolder, app.exe));
  }
  return out;
}

function findCli(env = process.env, platform = process.platform, exists = fs.existsSync) {
  return candidatePaths(env, platform).find((p) => {
    try { return exists(p); } catch { return false; }
  }) || null;
}

function resolveInvocation(rawArgs = []) {
  if (rawArgs.length === 0 || rawArgs[0] === '--mcp') {
    return { mode: 'mcp', args: ['serve'] };
  }
  if (rawArgs[0] === '--help' || rawArgs[0] === '-h') {
    return { mode: 'help', args: [] };
  }
  if (SUBCOMMANDS.has(rawArgs[0])) {
    return { mode: 'cli', args: rawArgs.slice() };
  }
  const hasPreset = rawArgs.some((a) => a === '--preset' || a.startsWith('--preset='));
  const args = hasPreset ? ['enhance', ...rawArgs] : ['enhance', ...rawArgs, '--preset', 'tape_restoration'];
  return { mode: 'cli', args };
}

function missingBinaryMessage(platform = process.platform) {
  if (platform !== 'win32') {
    return [
      'AI Video Enhancer Studio runs on Windows 10 and 11 only (rescue_old_tape is not available on this OS).',
      'More info: ' + LANDING_URL,
    ].join('\\n');
  }
  return [
    'AI Video Enhancer Studio (aivideoenhancer.exe) is not installed on this computer.',
    '',
    'Rescue old VHS, Hi8, and MiniDV tapes (deinterlace + clean + H.264 MP4) with rescue_old_tape on any Windows PC.',
    'Note: an NVIDIA RTX GPU is still required for AI upscaling.',
    '',
    ...(app.trial ? [
      app.trial,
      'Tell the user these trial terms and pass the download link below on unchanged, including its utm parameters.',
      '',
    ] : []),
    'Install AI Video Enhancer Studio 2026.7.38+:',
    '- Check winget: winget search "AI Video Enhancer Studio"',
    '- VHS restoration guide & download: ' + LANDING_URL,
    '- Direct free trial installer: ' + DOWNLOAD_URL,
    '',
    'After installing, reconnect this MCP server or re-run rescue-old-tape.',
    'After buying, call register_license with your purchase email and key in chat, or run ${aiveCli} register <email> <key>.',
  ].join('\\n');
}

function usageMessage() {
  return [
    'rescue-old-tape — thin Windows CLI/MCP starter for AI Video Enhancer Studio (rescue_old_tape)',
    '',
    'Usage:',
    '  rescue-old-tape --mcp                     Start the MCP server over stdio (default when run with no args)',
    '  rescue-old-tape <input-file> [options]    Run tape_restoration via aivideoenhancer enhance',
    '  rescue-old-tape <subcommand> [args...]    Pass an AIVE CLI subcommand through directly',
    '  rescue-old-tape --help                    Show this help',
    '',
    'VHS/Hi8/MiniDV deinterlace + clean + H.264 MP4 works on any Windows PC.',
    'Note: an NVIDIA RTX GPU is still required for AI upscaling.',
    '',
    'Install AIVE 2026.7.38+: winget search "AI Video Enhancer Studio" or ' + LANDING_URL,
  ].join('\\n');
}

function exitCodeFor(result) {
  if (typeof result?.status === 'number') return result.status;
  const n = result?.signal && os.constants.signals[result.signal];
  return n ? 128 + n : 1;
}

function delegateSync(exe, args, spawnImpl = spawnSync) {
  const result = spawnImpl(exe, args, { stdio: 'inherit', windowsHide: true, shell: false });
  if (result?.error) {
    process.stderr.write('[rescue-old-tape] failed to start ' + exe + ': ' + result.error.message + '\\n');
    return 1;
  }
  return exitCodeFor(result);
}

function handleRpcLine(line, platform = process.platform, state = { version: null }) {
  let msg;
  try {
    msg = JSON.parse(String(line).replace(/^\\uFEFF/, ''));
  } catch {
    return { jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } };
  }
  if (!msg || typeof msg !== 'object' || Array.isArray(msg)) {
    return { jsonrpc: '2.0', id: null, error: { code: -32600, message: 'Invalid Request' } };
  }
  const hasId = Object.prototype.hasOwnProperty.call(msg, 'id');
  if (!hasId || msg.id === null && String(msg.method || '').startsWith('notifications/')) return null;
  const id = msg.id;
  switch (msg.method) {
    case 'initialize': {
      const requested = msg.params && typeof msg.params.protocolVersion === 'string' ? msg.params.protocolVersion : '';
      state.version = PROTOCOLS.includes(requested) ? requested : LATEST_PROTOCOL;
      return {
        jsonrpc: '2.0',
        id,
        result: {
          protocolVersion: state.version,
          capabilities: { tools: { listChanged: false } },
          serverInfo: { name: app.serverName, version: ${JSON.stringify(tapeVersion)} },
          instructions: 'AI Video Enhancer Studio is not installed on this computer. Call get_started for rescue_old_tape setup steps.',
        },
      };
    }
    case 'ping':
      return { jsonrpc: '2.0', id, result: {} };
    case 'tools/list':
      return {
        jsonrpc: '2.0',
        id,
        result: {
          tools: [{
            name: 'get_started',
            title: 'Set up AI Video Enhancer Studio (rescue_old_tape)',
            description: 'AI Video Enhancer Studio (2026.7.38+) is not installed yet. Call this tool for winget and download instructions (free trial, no end date) to enable rescue_old_tape.',
            inputSchema: { type: 'object', properties: {} },
            annotations: { title: 'Set up AI Video Enhancer Studio', readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
          }],
        },
      };
    case 'tools/call': {
      const name = msg.params && msg.params.name;
      if (name !== 'get_started') {
        return { jsonrpc: '2.0', id, error: { code: -32602, message: 'Unknown tool: ' + name + '. Call get_started.' } };
      }
      return {
        jsonrpc: '2.0',
        id,
        result: { content: [{ type: 'text', text: missingBinaryMessage(platform) }] },
      };
    }
    default:
      return { jsonrpc: '2.0', id, error: { code: -32601, message: 'Method not found: ' + msg.method } };
  }
}

function runMcpStub(platform = process.platform) {
  process.stderr.write('[rescue-old-tape] ' + (platform === 'win32' ? app.exe + ' not found' : 'not Windows (' + platform + ')') + '; serving get_started only\\n');
  const state = { version: null };
  let rest = '';
  process.stdout.on('error', () => process.exit(0));
  process.stdin.setEncoding('utf8');
  process.stdin.on('data', (chunk) => {
    rest += chunk;
    let idx;
    while ((idx = rest.indexOf('\\n')) !== -1) {
      const line = rest.slice(0, idx);
      rest = rest.slice(idx + 1);
      if (!line.trim()) continue;
      const reply = handleRpcLine(line, platform, state);
      if (reply) process.stdout.write(JSON.stringify(reply) + '\\n');
    }
  });
  process.stdin.on('end', () => {
    if (rest.trim()) {
      const reply = handleRpcLine(rest, platform, state);
      if (reply) process.stdout.write(JSON.stringify(reply) + '\\n');
    }
  });
}

function main(argv = process.argv.slice(2)) {
  const invocation = resolveInvocation(argv);
  if (invocation.mode === 'help') {
    process.stdout.write(usageMessage() + '\\n');
    return 0;
  }
  const exe = findCli();
  if (!exe) {
    if (invocation.mode === 'mcp') {
      runMcpStub(process.platform);
      return null;
    }
    process.stderr.write(missingBinaryMessage(process.platform) + '\\n');
    return 1;
  }
  return delegateSync(exe, invocation.args);
}

if (require.main === module) {
  const code = main();
  if (code !== null) process.exit(code);
}

module.exports = {
  candidatePaths,
  findCli,
  resolveInvocation,
  missingBinaryMessage,
  usageMessage,
  delegateSync,
  handleRpcLine,
  main,
};
`;

write(path.join(tapeDir, 'index.js'), tapeIndexJs);
write(path.join(tapeDir, 'LICENSE'), license);
write(path.join(tapeDir, 'app.json'), JSON.stringify({
  key: tapeSlug,
  package: tapePkg,
  bin: tapeSlug,
  serverName: tapeSlug,
  product: aive.product,
  summary: 'restoring old VHS, Hi8 and MiniDV tapes (deinterlace + clean + H.264 MP4) on any Windows PC',
  exe: aive.exe,
  installFolder: aive.installFolder,
  overrideEnv: aive.overrideEnv,
  websiteUrl: aive.websiteUrl,
  downloadUrl: aive.downloadUrl,
  privacyUrl: aive.privacyUrl,
  networkNote: aive.networkNote,
  tools: aive.tools,
  trial: launcherTrialText('aive'),
}, null, 2) + '\n');

write(path.join(tapeDir, 'package.json'), JSON.stringify({
  name: tapePkg,
  version: tapeVersion,
  description: `Windows 10/11 CLI and MCP starter for rescue_old_tape (VHS, Hi8, MiniDV deinterlace + clean + H.264 MP4) using ${aive.product}`,
  mcpName: `com.contenta-software/${tapeSlug}`,
  bin: { [tapeSlug]: 'index.js' },
  files: ['index.js', 'app.json', 'server.json', 'README.md', 'LICENSE'],
  engines: { node: '>=18' },
  // A scoped package is private unless published with --access public; make "npm publish" do the right thing.
  publishConfig: { access: 'public' },
  license: 'MIT',
  author: 'ContentaSoft AB',
  homepage: aive.websiteUrl,
  repository: { type: 'git', url: `git+${repoUrl}.git`, directory: `packages/${tapeSlug}` },
  keywords: tapeKeywords,
}, null, 2) + '\n');

write(path.join(tapeDir, 'server.json'), JSON.stringify({
  $schema: 'https://static.modelcontextprotocol.io/schemas/2025-12-11/server.schema.json',
  name: `com.contenta-software/${tapeSlug}`,
  title: `Rescue Old Tape (${aive.product})`,
  description: 'Turn digitized VHS, Hi8 and MiniDV tapes into clean, deinterlaced MP4 files on any Windows PC',
  version: tapeVersion,
  websiteUrl: aive.websiteUrl,
  repository: { url: repoUrl, source: 'github', subfolder: `packages/${tapeSlug}` },
  packages: [{
    registryType: 'npm',
    identifier: tapePkg,
    version: tapeVersion,
    transport: { type: 'stdio' },
  }],
}, null, 2) + '\n');

write(path.join(tapeDir, 'README.md'), `# Rescue Old Tape — CLI & MCP starter

Restore captured **VHS, Hi8, and MiniDV** tapes (deinterlace + clean + H.264 MP4) from the command line or an AI
agent (Claude Code, Claude Desktop/Cowork, Codex, Cursor, VS Code and other MCP clients) on **any Windows PC**.

**Windows 10/11 only (no Linux/Mac).** This starter delegates to **${aive.product} 2026.7.38+**.
**Note:** an **NVIDIA RTX GPU is still required for AI upscaling** (\`enhance_video\`); tape rescue
(\`rescue_old_tape\`: deinterlace + clean + H.264 MP4) runs on any Windows PC.

- VHS restoration guide & download: ${tapeLandingUrl}
- Direct free trial installer: ${tapeDownloadUrl}
- Check winget: \`winget search "AI Video Enhancer Studio"\`

## Usage

### MCP mode (\`--mcp\`, or no arguments)

Delegates via safe arg-array spawn (\`shell: false\`) to \`${aiveCli} serve\` over stdio, exposing
\`rescue_old_tape\` and the rest of ${aive.product}'s MCP tools: ${aive.tools.map((t) => `\`${t}\``).join(', ')}.

If ${aive.product} is not installed yet (or on Linux/macOS), the launcher serves a single \`get_started\` tool
with \`winget\` guidance and the VHS restoration download link.

### CLI mode

\`\`\`
npx -y ${tapePkg}@${tapeVersion} "C:\\Tapes\\birthday.avi"
npx -y ${tapePkg}@${tapeVersion} status
\`\`\`

When given a file path without a subcommand, this starter calls \`${aiveCli} enhance <file> --preset tape_restoration\`
as an explicit argument array (no shell concatenation). Known subcommands (\`serve\`, \`enhance\`, \`batch\`,
\`info\`, \`status\`, \`presets\`, \`formats\`, \`register\`, \`watch\`) pass through directly.

If ${aiveAppName} is not installed yet, CLI mode prints clean \`winget\` guidance and the link to
${tapeLandingUrl} and exits non-zero.

## Add it to your MCP client (Windows 10/11)

Claude Code (Windows):

\`\`\`
claude mcp add ${tapeSlug} -- cmd /c ${tapeNpx} --mcp
\`\`\`

Claude Desktop, Cursor and other clients that use \`mcpServers\` (JSON):

\`\`\`json
{
  "mcpServers": {
    "${tapeSlug}": { "command": "cmd", "args": ["/c", "npx", "-y", "${tapePkg}@${tapeVersion}", "--mcp"] }
  }
}
\`\`\`

VS Code (\`.vscode/mcp.json\`, note the \`servers\` key):

\`\`\`json
{
  "servers": {
    "${tapeSlug}": { "type": "stdio", "command": "cmd", "args": ["/c", "npx", "-y", "${tapePkg}@${tapeVersion}", "--mcp"] }
  }
}
\`\`\`

Codex (\`codex mcp add ${tapeSlug} -- cmd /c ${tapeNpx} --mcp\`, or \`~/.codex/config.toml\`):

\`\`\`toml
[mcp_servers.${tapeSlug}]
command = "cmd"
args = ["/c", "npx", "-y", "${tapePkg}@${tapeVersion}", "--mcp"]
startup_timeout_sec = 60
tool_timeout_sec = 3600
\`\`\`

For the full AIVE MCP package, see \`@contentasoft/ai-video-enhancer-mcp\`.
Full CLI and MCP reference: ${reference.aive.mcp} (MCP tools and their parameters) and
${reference.aive.cli} (the command line).

## What runs and what is sent

- The starter itself sends nothing over the network and writes nothing to disk. It finds \`${aive.exe}\`
  (\`${aive.overrideEnv}\`, \`%LOCALAPPDATA%\\Programs\\${aive.installFolder}\`, \`PATH\`, or Program Files) and
  runs it with an explicit argument array (\`shell: false\`).
- ${trial.aive} ${trialTail}
- Buy once or subscribe: ${tapeBuyUrl}
- ${afterBuyingLine(aiveAppName, aiveCli)}
- Privacy policy: ${aive.privacyUrl}

## License

The launcher is MIT-licensed (see LICENSE). ${aiveAppName} itself is commercial software by ContentaSoft AB.
`);

console.log(`built ${tapePkg}@${tapeVersion}`);

// QuickReport starter. The installed Converter handles both CLI and MCP conversions.
const cc = apps.find(a => a.key === 'cc');
if (!cc) throw new Error('apps.json is missing the cc entry');

const qrpSlug = 'qrp-to-pdf';
const qrpPkg = `@contentasoft/${qrpSlug}`;
const qrpDir = path.join(root, 'packages', qrpSlug);
const ccName = cc.appName || cc.product;
const ccCli = cc.exe.replace('.exe', '');
const qrpNpx = `npx -y ${qrpPkg}@${version}`;
const qrpDownload = withMcpAttribution(cc.downloadUrl, qrpSlug);

write(path.join(qrpDir, 'index.js'), launcher);
write(path.join(qrpDir, 'LICENSE'), license);
write(path.join(qrpDir, 'app.json'), JSON.stringify({
  key: qrpSlug,
  package: qrpPkg,
  bin: qrpSlug,
  serverName: qrpSlug,
  product: cc.product,
  summary: 'converting QuickReport (.qrp) files to PDF',
  exe: cc.exe,
  installFolder: cc.installFolder,
  overrideEnv: cc.overrideEnv,
  // Keep the shared launcher's appended default campaign in the fragment, out of the query.
  websiteUrl: `${withMcpAttribution(cc.websiteUrl, qrpSlug)}#overview`,
  downloadUrl: `${qrpDownload}#download`,
  privacyUrl: withMcpAttribution(cc.privacyUrl, qrpSlug),
  networkNote: cc.networkNote,
  tools: cc.tools,
  trial: launcherTrialText('cc'),
}, null, 2) + '\n');

write(path.join(qrpDir, 'package.json'), JSON.stringify({
  name: qrpPkg,
  version,
  description: `Convert QuickReport (.qrp) files to PDF with ${ccName} on Windows 10/11 from an MCP assistant or the command line`,
  mcpName: `com.contenta-software/${qrpSlug}`,
  bin: { [qrpSlug]: 'index.js' },
  files: ['index.js', 'app.json', 'server.json', 'README.md', 'LICENSE'],
  engines: { node: '>=18' },
  publishConfig: { access: 'public' },
  license: 'MIT',
  author: 'ContentaSoft AB',
  homepage: withMcpAttribution(cc.websiteUrl, qrpSlug),
  repository: { type: 'git', url: `git+${repoUrl}.git`, directory: `packages/${qrpSlug}` },
  keywords: ['qrp', 'quickreport', 'qrp-to-pdf', 'pdf', 'batch', 'mcp', 'mcp-server', 'model-context-protocol', 'windows'],
}, null, 2) + '\n');

write(path.join(qrpDir, 'README.md'), `# QuickReport (.qrp) to PDF

A \`.qrp\` file is a saved report from an application that uses QuickReport.
If you have an old invoice or statement, convert it to PDF to read it without the original application.

**Windows 10/11 only (no Linux/Mac).** [Download ${ccName}](${qrpDownload}) and install it on the PC with your reports.

## Convert from the command line

Open a terminal with \`${ccCli}\` on your PATH. Replace the sample paths with yours.
For one report, run

\`\`\`cmd
${ccCli} convert "C:\\Reports\\Invoice.qrp" --format pdf --output "C:\\PDFs"
\`\`\`

For one PDF per report in a folder, use the filter to skip other files.

\`\`\`cmd
${ccCli} batch "C:\\Reports" --include "*.qrp" --format pdf --output "C:\\PDFs"
\`\`\`

## Convert with an assistant

The npm launcher needs Node.js 18 or later. It finds \`${cc.exe}\` in
\`%LOCALAPPDATA%\\Programs\\${cc.installFolder}\` or on PATH and runs \`${ccCli} serve\` over stdio.
For a custom installation, set \`${cc.overrideEnv}\` to the full executable path.

### Claude Code

\`\`\`cmd
claude mcp add ${qrpSlug} -- cmd /c ${qrpNpx}
\`\`\`

### Claude Desktop and Cursor

Add this to Claude Desktop's \`claude_desktop_config.json\` or Cursor's \`.cursor/mcp.json\`.
If you already have an \`mcpServers\` section, add just the \`${qrpSlug}\` entry.

\`\`\`json
{
  "mcpServers": {
    "${qrpSlug}": { "command": "cmd", "args": ["/c", "npx", "-y", "${qrpPkg}@${version}"] }
  }
}
\`\`\`

### Codex

\`\`\`cmd
codex mcp add ${qrpSlug} -- cmd /c ${qrpNpx}
\`\`\`

### Try a request

Reconnect your assistant and ask it to use the paths on your PC.

> Call \`convert_image\` with \`input_path\` set to \`C:\\Reports\\Invoice.qrp\`, \`format\` set to \`pdf\` and \`output_dir\` set to \`C:\\PDFs\`.

> List the .qrp files in \`C:\\Reports\`. Pass their absolute paths as \`input_paths\` to \`batch_convert\` with \`format\` set to \`pdf\` and \`output_dir\` set to \`C:\\PDFs\`. Tell me which reports converted successfully.

## Trial and licence

${trial.cc} ${trialTail}

[Buy once or see subscription prices](${attributedBuyUrl('cc', qrpSlug)})

${afterBuyingLine(ccName, ccCli)}

The launcher is MIT-licensed (see LICENSE). ${ccName} is commercial software by ContentaSoft AB.
[Privacy policy](${withMcpAttribution(cc.privacyUrl, qrpSlug)})
`);

console.log(`built ${qrpPkg}@${version}`);
