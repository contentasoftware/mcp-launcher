import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { trial, trialTail, afterBuyingLine, attributedBuyUrl, withMcpAttribution } from '../scripts/texts.mjs';

const slug = 'qrp-to-pdf';
const dir = new URL('../packages/qrp-to-pdf/', import.meta.url);
const read = file => fs.readFileSync(new URL(file, dir), 'utf8');
const { version, apps } = JSON.parse(read('../../apps.json'));
const cc = apps.find(app => app.key === 'cc');

test('QRP starter reuses the STEP launcher and Converter settings without adding an app', () => {
  assert.deepEqual(fs.readdirSync(dir).sort(), ['LICENSE', 'README.md', 'app.json', 'index.js', 'package.json', 'server.json']);
  assert.equal(apps.length, 4);
  assert.equal(read('index.js'), read('../step-to-web-glb/index.js'));
  assert.equal(read('LICENSE'), read('../../LICENSE'));
  const pkg = JSON.parse(read('package.json'));
  assert.equal(pkg.name, '@contentasoft/qrp-to-pdf');
  assert.equal(pkg.version, version);
  assert.deepEqual(pkg.bin, { [slug]: 'index.js' });
  assert.equal(pkg.engines.node, '>=18');
  for (const word of ['quickreport', 'qrp', 'pdf', 'windows', 'mcp']) assert.ok(pkg.keywords.includes(word));
  const app = JSON.parse(read('app.json'));
  assert.equal(app.serverName, slug);
  assert.equal(app.package, pkg.name);
  for (const key of ['product', 'exe', 'installFolder', 'overrideEnv', 'tools']) {
    assert.deepEqual(app[key], cc[key], key);
  }
});

test('QRP starter ships an MCP Registry manifest matching its npm package', () => {
  const pkg = JSON.parse(read('package.json'));
  assert.equal(pkg.mcpName, 'com.contenta-software/qrp-to-pdf');
  assert.ok(pkg.files.includes('server.json'));

  const server = JSON.parse(read('server.json'));
  assert.equal(server.$schema, 'https://static.modelcontextprotocol.io/schemas/2025-12-11/server.schema.json');
  assert.equal(server.name, pkg.mcpName);
  assert.equal(server.title, 'QuickReport (.qrp) to PDF (Contenta Photo Converter)');
  assert.match(server.description, /^.{1,100}$/u);
  assert.equal(server.version, version);
  assert.equal(server.websiteUrl, cc.websiteUrl);
  assert.deepEqual(server.repository, {
    url: 'https://github.com/contentasoftware/mcp-launcher',
    source: 'github',
    subfolder: 'packages/qrp-to-pdf',
  });
  assert.deepEqual(server.packages, [
    { registryType: 'npm', identifier: pkg.name, version: pkg.version, transport: { type: 'stdio' } },
  ]);
});

test('get_started preserves the starter campaign when the shared launcher adds its own tags', () => {
  const { getStartedText } = createRequire(import.meta.url)('../packages/qrp-to-pdf/index.js');
  for (const [platform, target] of [['win32', cc.downloadUrl], ['linux', cc.websiteUrl]]) {
    const url = new URL(getStartedText(platform).match(/https?:\/\/\S+/)[0]);
    url.hash = '';
    assert.equal(url.href, withMcpAttribution(target, slug));
  }
});

test('README covers single and batch PDF conversion, setup, shared terms and campaign links', () => {
  const doc = read('README.md');
  for (const phrase of ['QuickReport', 'Windows 10/11 only', 'contenta convert', 'contenta batch',
    '--include "*.qrp"', '--format pdf', 'convert_image', 'input_path', 'batch_convert', 'input_paths',
    'Claude Code', 'Claude Desktop', 'Cursor', 'Codex', 'claude mcp add qrp-to-pdf', 'codex mcp add qrp-to-pdf',
    trial.cc, trialTail, afterBuyingLine(cc.appName, 'contenta'),
    withMcpAttribution(cc.downloadUrl, slug), attributedBuyUrl('cc', slug)]) {
    assert.ok(doc.includes(phrase), phrase);
  }
  assert.doesNotMatch(doc, /csv|\$\d/i);
  const config = JSON.parse(doc.match(/```json\s+([\s\S]*?)```/)[1]);
  assert.deepEqual(config.mcpServers[slug], {
    command: 'cmd', args: ['/c', 'npx', '-y', `@contentasoft/qrp-to-pdf@${version}`],
  });
  for (const [url] of doc.matchAll(/https?:\/\/[^\s)]+/g)) {
    assert.equal(new URL(url).searchParams.get('utm_campaign'), slug, url);
  }
});
