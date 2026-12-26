import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { trial, trialTail, withMcpAttribution, attributedBuyUrl, afterBuyingLine } from '../scripts/texts.mjs';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const pkgDir = path.join(root, 'packages', 'step-to-web-glb');
const readApps = () => JSON.parse(fs.readFileSync(path.join(root, 'apps.json'), 'utf8'));
const readCad = () => {
  const { version, apps } = readApps();
  const cad = apps.find((a) => a.key === 'cad');
  assert.ok(cad, 'apps.json must contain a cad entry');
  return { version, apps, cad };
};

test('packages/step-to-web-glb contains the starter files and leaves apps[] unchanged', () => {
  const { apps } = readApps();
  assert.equal(apps.length, 4, 'apps.json apps[] must stay untouched (4 apps)');
  assert.ok(!apps.some((a) => a.serverName === 'step-to-web-glb'), 'step-to-web-glb must not be added to apps[]');

  for (const name of ['package.json', 'server.json', 'index.js', 'app.json', 'README.md', 'LICENSE']) {
    assert.ok(fs.existsSync(path.join(pkgDir, name)), `missing packages/step-to-web-glb/${name}`);
  }
});

test('STEP starter ships an MCP Registry manifest matching its npm package', () => {
  const { version, cad } = readCad();
  const pkg = JSON.parse(fs.readFileSync(path.join(pkgDir, 'package.json'), 'utf8'));
  assert.equal(pkg.mcpName, 'com.contenta-software/step-to-web-glb');
  assert.ok(pkg.files.includes('server.json'));

  const server = JSON.parse(fs.readFileSync(path.join(pkgDir, 'server.json'), 'utf8'));
  assert.equal(server.$schema, 'https://static.modelcontextprotocol.io/schemas/2025-12-11/server.schema.json');
  assert.equal(server.name, pkg.mcpName);
  assert.equal(server.title, 'STEP to Web-Ready GLB (3D CAD Converter)');
  assert.match(server.description, /^.{1,100}$/u);
  assert.equal(server.version, version);
  assert.equal(server.websiteUrl, cad.websiteUrl);
  assert.deepEqual(server.repository, {
    url: 'https://github.com/contentasoftware/mcp-launcher',
    source: 'github',
    subfolder: 'packages/step-to-web-glb',
  });
  assert.deepEqual(server.packages, [
    { registryType: 'npm', identifier: pkg.name, version: pkg.version, transport: { type: 'stdio' } },
  ]);
});

test('index.js is byte-identical to src/launcher.js and LICENSE matches repo LICENSE', () => {
  const launcherBytes = fs.readFileSync(path.join(root, 'src', 'launcher.js'));
  const indexBytes = fs.readFileSync(path.join(pkgDir, 'index.js'));
  assert.ok(indexBytes.equals(launcherBytes), 'packages/step-to-web-glb/index.js must be byte-identical to src/launcher.js');

  const repoLicense = fs.readFileSync(path.join(root, 'LICENSE'), 'utf8').replace(/\r\n/g, '\n');
  const pkgLicense = fs.readFileSync(path.join(pkgDir, 'LICENSE'), 'utf8').replace(/\r\n/g, '\n');
  assert.equal(pkgLicense, repoLicense, 'packages/step-to-web-glb/LICENSE must match repo LICENSE');
});

test('package.json and app.json mirror cad settings with step-to-web-glb metadata', () => {
  const { version, cad } = readCad();
  const pkg = JSON.parse(fs.readFileSync(path.join(pkgDir, 'package.json'), 'utf8'));
  const app = JSON.parse(fs.readFileSync(path.join(pkgDir, 'app.json'), 'utf8'));

  assert.equal(pkg.name, '@contentasoft/step-to-web-glb');
  assert.equal(pkg.version, version);
  assert.equal(pkg.engines?.node, '>=18');
  assert.equal(pkg.publishConfig?.access, 'public');
  assert.deepEqual(pkg.bin, { 'step-to-web-glb': 'index.js' });
  assert.equal(pkg.license, 'MIT');
  for (const kw of ['step', 'glb', 'gltf', 'web', 'mcp', 'windows', 'threejs', 'size-limit']) {
    assert.ok(pkg.keywords.includes(kw), `package.json keywords must include "${kw}"`);
  }

  assert.equal(app.serverName, 'step-to-web-glb');
  assert.equal(app.exe, 'cadconvert.exe');
  assert.equal(app.overrideEnv, 'CONTENTASOFT_CAD_EXE');
  assert.equal(app.installFolder, cad.installFolder);
  assert.equal(app.websiteUrl, cad.websiteUrl);
  assert.equal(app.downloadUrl, cad.downloadUrl);
  assert.equal(app.privacyUrl, cad.privacyUrl);
  assert.ok(Array.isArray(app.tools) && app.tools.includes('web_ready_glb'), 'app.json tools must list web_ready_glb');
});

test('README.md documents web_ready_glb, Windows-only support, honest trial wording, and attributed links', () => {
  const { cad } = readCad();
  const appName = cad.appName || cad.product;
  const cli = cad.exe.replace('.exe', '');
  const readme = fs.readFileSync(path.join(pkgDir, 'README.md'), 'utf8');

  assert.match(readme, /web_ready_glb/);
  assert.match(readme, /input_path/);
  assert.match(readme, /max_mb/);
  assert.match(readme, /withinBudget/);
  assert.match(readme, /Windows 10\/11 only/i);
  assert.match(readme, /no Linux\/Mac|Linux and macOS are not supported|not .*Linux.*macOS/i);
  assert.doesNotMatch(readme, /cadconvert\s+web\b/i, 'must not claim cadconvert web is released');
  assert.doesNotMatch(readme, /\$\d/, 'must not contain hardcoded dollar prices');

  assert.ok(readme.includes(trial.cad), 'README must reuse trial.cad');
  assert.ok(readme.includes(trialTail), 'README must reuse trialTail');
  assert.ok(readme.includes(afterBuyingLine(appName, cli)), 'README must reuse afterBuyingLine');

  const expectedDownload = withMcpAttribution(cad.downloadUrl, 'step-to-web-glb');
  const expectedBuy = attributedBuyUrl('cad', 'step-to-web-glb');
  assert.ok(readme.includes(expectedDownload), `README must contain ${expectedDownload}`);
  assert.ok(readme.includes(expectedBuy), `README must contain ${expectedBuy}`);

  const urls = readme.match(/https?:\/\/[^\s)>"']*(?:download|buy)\.php[^\s)>"']*/g) || [];
  assert.ok(urls.length >= 2, 'README must contain download.php and buy.php URLs');
  for (const url of urls) {
    const parsed = new URL(url);
    assert.equal(parsed.searchParams.get('utm_source'), 'mcp', url);
    assert.equal(parsed.searchParams.get('utm_medium'), 'agent', url);
    assert.equal(parsed.searchParams.get('utm_campaign'), 'step-to-web-glb', url);
  }
});

test('stdio stub returns get_started with the CAD download URL when CAD is not installed', async () => {
  const { version, cad } = readCad();
  const emptyDir = fs.mkdtempSync(path.join(os.tmpdir(), 'step-to-web-glb-empty-'));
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
      const child = spawn(process.execPath, [path.join(pkgDir, 'index.js')], { env, stdio: ['pipe', 'pipe', 'pipe'] });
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

    assert.equal(init?.result?.serverInfo?.name, 'step-to-web-glb');
    assert.equal(init?.result?.serverInfo?.version, version);
    assert.deepEqual(list?.result?.tools?.map((t) => t.name), ['get_started']);

    const text = call?.result?.content?.[0]?.text || '';
    if (process.platform === 'win32') {
      assert.ok(text.includes(cad.downloadUrl), `get_started must include ${cad.downloadUrl}: ${text}`);
      assert.match(text, /utm_source=mcp&utm_medium=agent&utm_campaign=launcher/);
      assert.match(text, /web_ready_glb/);
    } else {
      assert.match(text, /Windows 10 and 11 only/);
    }
  } finally {
    fs.rmSync(emptyDir, { recursive: true, force: true });
  }
});
