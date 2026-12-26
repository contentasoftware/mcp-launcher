import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { trial, trialTail, withMcpAttribution, attributedBuyUrl, afterBuyingLine } from '../scripts/texts.mjs';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const require = createRequire(import.meta.url);

const TARGET_VERSION = '1.0.13';
const LANDING_URL = 'https://www.contenta-software.com/aivideoenhancer/landings/vhs-restoration.php?utm_source=npm&utm_medium=cli&utm_campaign=rescue-old-tape';

const MAIN_PACKAGES = [
  { key: 'aive', dir: 'ai-video-enhancer-mcp', name: '@contentasoft/ai-video-enhancer-mcp', bin: 'ai-video-enhancer-mcp' },
  { key: 'cad', dir: 'cad-converter-mcp', name: '@contentasoft/cad-converter-mcp', bin: 'cad-converter-mcp' },
  { key: 'cc', dir: 'contenta-photo-converter-mcp', name: '@contentasoft/contenta-photo-converter-mcp', bin: 'contenta-photo-converter-mcp' },
  { key: 'vr', dir: 'videorecompress-mcp', name: '@contentasoft/videorecompress-mcp', bin: 'videorecompress-mcp' },
];

const starterDir = path.join(root, 'packages', 'rescue-old-tape');

const readJson = (p) => JSON.parse(fs.readFileSync(p, 'utf8'));

test('all four @contentasoft/*-mcp package.json and registry server.json manifests are valid JSON at 1.0.13', () => {
  const appsDoc = readJson(path.join(root, 'apps.json'));
  assert.equal(appsDoc.version, TARGET_VERSION, 'apps.json version must be 1.0.13');

  for (const item of MAIN_PACKAGES) {
    const pkgPath = path.join(root, 'packages', item.dir, 'package.json');
    const regPath = path.join(root, 'registry', `${item.key}.server.json`);
    const smitheryPath = path.join(root, 'packages', item.dir, 'smithery.yaml');

    const pkg = readJson(pkgPath);
    assert.equal(pkg.name, item.name, `${item.dir} package name`);
    assert.equal(pkg.version, TARGET_VERSION, `${item.dir} package.json version must be 1.0.13`);
    assert.deepEqual(pkg.bin, { [item.bin]: 'index.js' }, `${item.dir} bin mapping`);

    const reg = readJson(regPath);
    assert.equal(reg.version, TARGET_VERSION, `registry/${item.key}.server.json version must be 1.0.13`);
    assert.match(reg.description, /^.{1,100}$/u, `registry/${item.key}.server.json description: the MCP registry refuses more than 100 characters`);
    assert.equal(reg.packages?.[0]?.identifier, item.name, `registry/${item.key}.server.json package identifier`);
    assert.equal(reg.packages?.[0]?.version, TARGET_VERSION, `registry/${item.key}.server.json package version must be 1.0.13`);

    const smithery = fs.readFileSync(smitheryPath, 'utf8');
    assert.ok(smithery.includes(`${item.name}@${TARGET_VERSION}`), `${item.dir} smithery.yaml must pin @1.0.13`);
  }
});

test('cad-converter-mcp README and app.json accurately document web_ready_glb (CAD 1.2.6+) and omit unshipped print_ready_stl', () => {
  const cadDir = path.join(root, 'packages', 'cad-converter-mcp');
  const appsDoc = readJson(path.join(root, 'apps.json'));
  const cadEntry = appsDoc.apps.find((a) => a.key === 'cad');
  const app = readJson(path.join(cadDir, 'app.json'));
  const readme = fs.readFileSync(path.join(cadDir, 'README.md'), 'utf8');

  assert.ok(app.tools.includes('web_ready_glb'), 'cad app.json must include web_ready_glb');
  assert.ok(cadEntry.tools.includes('web_ready_glb'), 'apps.json cad.tools must include web_ready_glb');
  assert.ok(!cadEntry.tools.includes('print_ready_stl'), 'apps.json cad.tools must not include print_ready_stl');
  assert.ok(!app.tools.includes('print_ready_stl'), 'cad app.json must not include print_ready_stl');
  assert.doesNotMatch(readme, /print_ready_stl/, 'cad README must not reference print_ready_stl');
  assert.match(readme, /web_ready_glb/);
  assert.match(readme, /1\.2\.6\+/);
  assert.match(readme, /max_mb/);
  assert.match(readme, /withinBudget/);
  assert.doesNotMatch(readme, /\$\d/, 'cad README must not hardcode dollar prices');
});

test('ai-video-enhancer-mcp README and app.json document rescue_old_tape on any Windows PC while keeping NVIDIA RTX note for AI upscaling', () => {
  const aiveDir = path.join(root, 'packages', 'ai-video-enhancer-mcp');
  const app = readJson(path.join(aiveDir, 'app.json'));
  const readme = fs.readFileSync(path.join(aiveDir, 'README.md'), 'utf8');

  assert.ok(app.tools.includes('rescue_old_tape'), 'aive app.json must include rescue_old_tape');
  assert.match(readme, /rescue_old_tape/);
  assert.match(readme, /2026\.7\.38/);
  assert.match(readme, /VHS/i);
  assert.match(readme, /Hi8/i);
  assert.match(readme, /MiniDV/i);
  assert.match(readme, /deinterlace/i);
  assert.match(readme, /H\.264/i);
  assert.match(readme, /any Windows PC/i);
  assert.match(readme, /NVIDIA RTX.*required.*upscal/i);
  assert.doesNotMatch(readme, /@contentasoft\/rescue-old-tape/, 'aive README must not reference unshipped @contentasoft/rescue-old-tape');
  assert.doesNotMatch(readme, /\$\d/, 'aive README must not hardcode dollar prices');
});

test('packages/rescue-old-tape contains starter package files with valid v1.0.0 manifests', () => {
  const appsDoc = readJson(path.join(root, 'apps.json'));
  assert.equal(appsDoc.apps.length, 4, 'apps.json apps[] must stay at 4 main apps');
  assert.ok(!appsDoc.apps.some((a) => a.serverName === 'rescue-old-tape'), 'rescue-old-tape must not be added to apps[]');

  for (const name of ['package.json', 'server.json', 'index.js', 'app.json', 'README.md', 'LICENSE']) {
    assert.ok(fs.existsSync(path.join(starterDir, name)), `missing packages/rescue-old-tape/${name}`);
  }

  const pkg = readJson(path.join(starterDir, 'package.json'));
  assert.equal(pkg.name, '@contentasoft/rescue-old-tape');
  assert.equal(pkg.version, '1.0.0');
  assert.deepEqual(pkg.bin, { 'rescue-old-tape': 'index.js' });
  assert.equal(pkg.engines?.node, '>=18');
  assert.equal(pkg.publishConfig?.access, 'public');
  assert.equal(pkg.license, 'MIT');
  for (const kw of ['mcp', 'windows', 'vhs', 'hi8', 'minidv', 'deinterlace', 'tape']) {
    assert.ok(pkg.keywords.includes(kw), `rescue-old-tape keywords must include "${kw}"`);
  }

  const server = readJson(path.join(starterDir, 'server.json'));
  assert.match(server.description, /^.{1,100}$/u, 'the MCP registry refuses a description of more than 100 characters');
  assert.equal(server.$schema, 'https://static.modelcontextprotocol.io/schemas/2025-12-11/server.schema.json');
  assert.equal(server.name, 'com.contenta-software/rescue-old-tape');
  assert.equal(server.version, '1.0.0');
  assert.equal(server.packages?.[0]?.registryType, 'npm');
  assert.equal(server.packages?.[0]?.identifier, '@contentasoft/rescue-old-tape');
  assert.equal(server.packages?.[0]?.version, '1.0.0');
  assert.equal(server.packages?.[0]?.transport?.type, 'stdio');

  const app = readJson(path.join(starterDir, 'app.json'));
  assert.equal(app.serverName, 'rescue-old-tape');
  assert.equal(app.exe, 'aivideoenhancer.exe');
  assert.equal(app.overrideEnv, 'CONTENTASOFT_AIVE_EXE');
  assert.equal(app.installFolder, 'AIVideoEnhancerStudio');
  assert.ok(Array.isArray(app.tools) && app.tools.includes('rescue_old_tape'));

  const repoLicense = fs.readFileSync(path.join(root, 'LICENSE'), 'utf8').replace(/\r\n/g, '\n');
  const pkgLicense = fs.readFileSync(path.join(starterDir, 'LICENSE'), 'utf8').replace(/\r\n/g, '\n');
  assert.equal(pkgLicense, repoLicense);
});

test('packages/rescue-old-tape README documents rescue_old_tape, winget, landing UTM URL, trial, and RTX note', () => {
  const { apps } = readJson(path.join(root, 'apps.json'));
  const aive = apps.find((a) => a.key === 'aive');
  const appName = aive.appName || aive.product;
  const cli = aive.exe.replace('.exe', '');
  const readme = fs.readFileSync(path.join(starterDir, 'README.md'), 'utf8');

  assert.match(readme, /rescue_old_tape/);
  assert.match(readme, /2026\.7\.38/);
  assert.match(readme, /VHS/i);
  assert.match(readme, /Hi8/i);
  assert.match(readme, /MiniDV/i);
  assert.match(readme, /deinterlace/i);
  assert.match(readme, /H\.264/i);
  assert.match(readme, /any Windows PC/i);
  assert.match(readme, /NVIDIA RTX.*required.*upscal/i);
  assert.match(readme, /Windows 10\/11 only/i);
  assert.match(readme, /winget/i);
  assert.ok(readme.includes(LANDING_URL), `README must contain ${LANDING_URL}`);
  assert.ok(readme.includes(trial.aive), 'README must reuse trial.aive');
  assert.ok(readme.includes(trialTail), 'README must reuse trialTail');
  assert.ok(readme.includes(afterBuyingLine(appName, cli)), 'README must reuse afterBuyingLine');
  assert.ok(readme.includes(withMcpAttribution(aive.downloadUrl, 'rescue-old-tape')));
  assert.ok(readme.includes(attributedBuyUrl('aive', 'rescue-old-tape')));
  assert.doesNotMatch(readme, /\$\d/, 'README must not contain hardcoded dollar prices');
});

test('packages/rescue-old-tape/index.js uses safe arg-array execution (no shell concatenation) and delegates MCP & CLI args', () => {
  const indexPath = path.join(starterDir, 'index.js');
  const src = fs.readFileSync(indexPath, 'utf8');
  assert.doesNotMatch(src, /shell\s*:\s*true/, 'must not enable shell: true');
  assert.doesNotMatch(src, /\bexecSync\s*\(/, 'must not call execSync');
  assert.doesNotMatch(src, /\bexec\s*\(/, 'must not call exec');

  const starter = require(indexPath);
  assert.deepEqual(starter.resolveInvocation(['--mcp']), { mode: 'mcp', args: ['serve'] });
  assert.deepEqual(starter.resolveInvocation([]), { mode: 'mcp', args: ['serve'] });
  assert.deepEqual(starter.resolveInvocation(['--help']), { mode: 'help', args: [] });

  const trickyPath = 'C:\\My Tapes\\birthday & party (1998).avi';
  assert.deepEqual(starter.resolveInvocation([trickyPath]), {
    mode: 'cli',
    args: ['enhance', trickyPath, '--preset', 'tape_restoration'],
  });
  assert.deepEqual(starter.resolveInvocation([trickyPath, '--preset', 'old_video_restoration']), {
    mode: 'cli',
    args: ['enhance', trickyPath, '--preset', 'old_video_restoration'],
  });
  assert.deepEqual(starter.resolveInvocation(['status']), {
    mode: 'cli',
    args: ['status'],
  });

  const calls = [];
  const fakeSpawn = (exe, args, opts) => {
    calls.push({ exe, args, opts });
    return { status: 0, error: undefined };
  };
  const exe = 'C:\\Apps\\aivideoenhancer.exe';
  assert.equal(starter.delegateSync(exe, ['serve'], fakeSpawn), 0);
  assert.equal(starter.delegateSync(exe, ['enhance', trickyPath, '--preset', 'tape_restoration'], fakeSpawn), 0);
  assert.deepEqual(calls, [
    { exe, args: ['serve'], opts: { stdio: 'inherit', windowsHide: true, shell: false } },
    { exe, args: ['enhance', trickyPath, '--preset', 'tape_restoration'], opts: { stdio: 'inherit', windowsHide: true, shell: false } },
  ]);
});

test('packages/rescue-old-tape CLI prints winget and UTM landing URL when AIVE is not installed', () => {
  const emptyDir = fs.mkdtempSync(path.join(os.tmpdir(), 'rescue-old-tape-empty-'));
  const env = {
    CONTENTA_INTERNAL: '1',
    SystemRoot: process.env.SystemRoot || 'C:\\Windows',
    LOCALAPPDATA: emptyDir,
    APPDATA: emptyDir,
    USERPROFILE: emptyDir,
    ProgramFiles: emptyDir,
    ProgramW6432: emptyDir,
    'ProgramFiles(x86)': emptyDir,
    PATH: '',
  };

  try {
    const res = spawnSync(process.execPath, [path.join(starterDir, 'index.js'), 'C:\\tapes\\home.avi'], {
      env,
      encoding: 'utf8',
    });
    assert.notEqual(res.status, 0, 'CLI must exit non-zero when AIVE is missing');
    const combined = `${res.stdout}\n${res.stderr}`;
    assert.match(combined, /winget/i);
    assert.ok(combined.includes(LANDING_URL), `missing-binary output must include ${LANDING_URL}: ${combined}`);
    assert.match(combined, /NVIDIA RTX/i);
  } finally {
    fs.rmSync(emptyDir, { recursive: true, force: true });
  }
});

test('packages/rescue-old-tape --mcp stub returns get_started with winget and UTM landing URL when AIVE is missing', async () => {
  const emptyDir = fs.mkdtempSync(path.join(os.tmpdir(), 'rescue-old-tape-mcp-empty-'));
  const env = {
    CONTENTA_INTERNAL: '1',
    SystemRoot: process.env.SystemRoot || 'C:\\Windows',
    LOCALAPPDATA: emptyDir,
    APPDATA: emptyDir,
    USERPROFILE: emptyDir,
    ProgramFiles: emptyDir,
    ProgramW6432: emptyDir,
    'ProgramFiles(x86)': emptyDir,
    PATH: '',
  };
  const requests = [
    { jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-11-25', capabilities: {}, clientInfo: { name: 'test', version: '0.0.0' } } },
    { jsonrpc: '2.0', method: 'notifications/initialized' },
    { jsonrpc: '2.0', id: 2, method: 'tools/list' },
    { jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'get_started', arguments: {} } },
  ];

  try {
    const { code, stdout, stderr } = await new Promise((resolve, reject) => {
      const child = spawn(process.execPath, [path.join(starterDir, 'index.js'), '--mcp'], {
        env,
        stdio: ['pipe', 'pipe', 'pipe'],
      });
      let out = '';
      let err = '';
      child.stdout.on('data', (chunk) => { out += chunk; });
      child.stderr.on('data', (chunk) => { err += chunk; });
      child.on('error', reject);
      child.on('close', (exitCode) => resolve({ code: exitCode, stdout: out, stderr: err }));
      child.stdin.end(requests.map((r) => JSON.stringify(r)).join('\n') + '\n');
    });

    assert.equal(code, 0, `stub exited ${code}: ${stderr}`);
    const lines = stdout.trim().split(/\r?\n/).map((line) => JSON.parse(line));
    const init = lines.find((m) => m.id === 1);
    const list = lines.find((m) => m.id === 2);
    const call = lines.find((m) => m.id === 3);

    assert.equal(init?.result?.serverInfo?.name, 'rescue-old-tape');
    assert.equal(init?.result?.serverInfo?.version, '1.0.0');
    assert.deepEqual(list?.result?.tools?.map((t) => t.name), ['get_started']);

    const text = call?.result?.content?.[0]?.text || '';
    assert.ok(text.includes(LANDING_URL), `get_started must include ${LANDING_URL}: ${text}`);
    if (process.platform === 'win32') {
      assert.match(text, /winget/i);
      assert.match(text, /rescue_old_tape/);
      assert.match(text, /NVIDIA RTX/i);
    } else {
      assert.match(text, /Windows 10 and 11 only/);
    }
  } finally {
    fs.rmSync(emptyDir, { recursive: true, force: true });
  }
});
