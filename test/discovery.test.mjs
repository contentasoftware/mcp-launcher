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
