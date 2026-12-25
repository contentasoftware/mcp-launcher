import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));

test('every built MCP package carries curated discovery keywords, directory manifests, and version-synced Glama Dockerfiles', () => {
  const { version, apps } = JSON.parse(fs.readFileSync(path.join(root, 'apps.json'), 'utf8'));
  const bannedStopwords = new Set(['other', 'files', 'whole', 'folder', 'shrinking']);

  for (const app of apps) {
    const slug = app.package.split('/')[1];
    const pkgDir = path.join(root, 'packages', slug);
    const pkg = JSON.parse(fs.readFileSync(path.join(pkgDir, 'package.json'), 'utf8'));

    assert.equal(pkg.version, version, `${slug} package.json version`);
    assert.ok(pkg.keywords.includes('mcp'), `${slug} keywords must include mcp`);
    assert.ok(pkg.keywords.includes('mcp-server'), `${slug} keywords must include mcp-server`);
    assert.ok(pkg.keywords.length >= 12, `${slug} should carry >=12 high-intent search keywords`);
    for (const kw of pkg.keywords) {
      assert.ok(!bannedStopwords.has(kw.toLowerCase()), `${slug} keyword "${kw}" is a low-signal stopword`);
    }

    const glama = JSON.parse(fs.readFileSync(path.join(pkgDir, 'glama.json'), 'utf8'));
    assert.equal(glama.$schema, 'https://glama.ai/mcp/schemas/server.json');
    assert.ok(glama.maintainers.includes('contentasoftware'));

    const smithery = fs.readFileSync(path.join(pkgDir, 'smithery.yaml'), 'utf8');
    assert.ok(smithery.includes(`${app.package}@${version}`), `${slug} smithery.yaml version pin`);

    const dockerfile = fs.readFileSync(path.join(root, 'glama', `${app.pluginRepo}.Dockerfile`), 'utf8');
    assert.ok(dockerfile.includes(`${app.package}@${version}`), `${app.pluginRepo}.Dockerfile must match apps.json version ${version}`);

    const reg = JSON.parse(fs.readFileSync(path.join(root, 'registry', `${app.key}.server.json`), 'utf8'));
    assert.equal(reg.version, version);
    assert.equal(reg.packages[0].version, version);
  }
});

test('AIVE manifests state any Windows PC and do not claim RTX-only', () => {
  const { apps } = JSON.parse(fs.readFileSync(path.join(root, 'apps.json'), 'utf8'));
  const aive = apps.find((a) => a.key === 'aive');
  const pkgApp = JSON.parse(fs.readFileSync(path.join(root, 'packages', 'ai-video-enhancer-mcp', 'app.json'), 'utf8'));
  const reg = JSON.parse(fs.readFileSync(path.join(root, 'registry', 'aive.server.json'), 'utf8'));

  for (const [label, value] of [
    ['apps.json aive.summary', aive.summary],
    ['apps.json aive.registryDescription', aive.registryDescription],
    ['packages/ai-video-enhancer-mcp/app.json summary', pkgApp.summary],
    ['packages/ai-video-enhancer-mcp/app.json registryDescription', pkgApp.registryDescription],
    ['registry/aive.server.json description', reg.description],
  ]) {
    assert.match(value, /any Windows PC/, `${label} must state 'any Windows PC'`);
    assert.doesNotMatch(value, /on an NVIDIA RTX GPU/i, `${label} must not claim 'on an NVIDIA RTX GPU'`);
    assert.doesNotMatch(value, /locally on your NVIDIA GPU/i, `${label} must not claim 'locally on your NVIDIA GPU'`);
  }
});
