import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as texts from '../scripts/texts.mjs';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));

test('withMcpAttribution tags bare URLs, preserves existing query params, and is idempotent', () => {
  assert.equal(typeof texts.withMcpAttribution, 'function');

  assert.equal(
    texts.withMcpAttribution('https://www.contenta-converter.com/download.php', 'npm'),
    'https://www.contenta-converter.com/download.php?utm_source=mcp&utm_medium=agent&utm_campaign=npm',
  );
  assert.equal(
    texts.withMcpAttribution('https://www.contenta-converter.com/buy.php?lang=fr', 'plugin'),
    'https://www.contenta-converter.com/buy.php?lang=fr&utm_source=mcp&utm_medium=agent&utm_campaign=plugin',
  );

  const already = 'https://www.contenta-converter.com/buy.php?utm_source=mcp&utm_medium=agent&utm_campaign=launcher';
  assert.equal(texts.withMcpAttribution(already, 'plugin'), already);

  const alreadySecond = 'https://www.contenta-converter.com/download.php?lang=de&utm_source=newsletter';
  assert.equal(texts.withMcpAttribution(alreadySecond, 'npm'), alreadySecond);
});

test('attributedBuyUrl returns tagged buy.php URLs for cc, vr, aive and cad', () => {
  assert.equal(typeof texts.attributedBuyUrl, 'function');

  const expected = {
    cc: 'https://www.contenta-converter.com/buy.php',
    vr: 'https://www.contenta-software.com/videorecompress/buy.php',
    aive: 'https://www.contenta-software.com/aivideoenhancer/buy.php',
    cad: 'https://www.contenta-software.com/3dcadconverter/buy.php',
  };

  for (const [key, base] of Object.entries(expected)) {
    assert.equal(
      texts.attributedBuyUrl(key),
      `${base}?utm_source=mcp&utm_medium=agent&utm_campaign=plugin`,
    );
    assert.equal(
      texts.attributedBuyUrl(key, 'npm'),
      `${base}?utm_source=mcp&utm_medium=agent&utm_campaign=npm`,
    );
  }
});

test('every packages/*/README.md download.php and buy.php link carries utm_source=mcp&utm_medium=agent&utm_campaign=npm', () => {
  const pkgRoot = path.join(root, 'packages');
  const { apps } = JSON.parse(fs.readFileSync(path.join(root, 'apps.json'), 'utf8'));
  const appByDir = new Map(apps.map((app) => [app.package.split('/')[1], app]));

  const readmes = fs.readdirSync(pkgRoot, { withFileTypes: true })
    .filter((d) => d.isDirectory() && appByDir.has(d.name))
    .map((d) => path.join(pkgRoot, d.name, 'README.md'))
    .filter((p) => fs.existsSync(p))
    .sort();

  assert.equal(readmes.length, 4);

  let linkCount = 0;
  for (const file of readmes) {
    const rel = path.relative(root, file);
    const dirName = path.basename(path.dirname(file));
    const app = appByDir.get(dirName);
    assert.ok(app, `${rel} has no matching entry in apps.json`);
    const appName = app.appName || app.product;
    const cli = app.exe.replace('.exe', '');

    const content = fs.readFileSync(file, 'utf8');
    const urls = content.match(/https?:\/\/[^\s)>"']*(?:download|buy)\.php[^\s)>"']*/g) || [];
    assert.ok(urls.length > 0, `${rel} has no download.php or buy.php URL`);
    for (const url of urls) {
      linkCount++;
      assert.equal((url.match(/\?/g) || []).length, 1, `${rel} must have exactly one '?': ${url}`);
      const parsed = new URL(url);
      assert.equal(parsed.searchParams.get('utm_source'), 'mcp', `${rel}: ${url}`);
      assert.equal(parsed.searchParams.get('utm_medium'), 'agent', `${rel}: ${url}`);
      assert.equal(parsed.searchParams.get('utm_campaign'), 'npm', `${rel}: ${url}`);
    }

    const buyUrls = urls.filter((url) => url.includes('buy.php'));
    assert.equal(buyUrls.length, 1, `${rel} must contain exactly one buy.php URL`);
    assert.equal(buyUrls[0], texts.attributedBuyUrl(app.key, 'npm'), `${rel} buy.php URL mismatch`);

    const expectedAfterBuying = texts.afterBuyingLine(appName, cli);
    assert.ok(content.includes('register_license'), `${rel} must mention register_license`);
    assert.ok(content.includes(expectedAfterBuying), `${rel} must include afterBuyingLine(appName, cli)`);
    assert.doesNotMatch(content, /does not need to go through/i, `${rel} must not contain old chat disclaimer`);
    assert.doesNotMatch(content, /\$\d/, `${rel} must not contain hardcoded dollar prices`);
  }
  assert.ok(linkCount >= 8);
});

test('packages/step-to-web-glb/README.md download.php and buy.php links carry utm_source=mcp&utm_medium=agent&utm_campaign=step-to-web-glb', () => {
  const { apps } = JSON.parse(fs.readFileSync(path.join(root, 'apps.json'), 'utf8'));
  const cad = apps.find((app) => app.key === 'cad');
  assert.ok(cad, 'apps.json is missing the cad entry');
  const appName = cad.appName || cad.product;
  const cli = cad.exe.replace('.exe', '');

  const file = path.join(root, 'packages', 'step-to-web-glb', 'README.md');
  const rel = path.relative(root, file);
  const content = fs.readFileSync(file, 'utf8');
  const urls = content.match(/https?:\/\/[^\s)>"']*(?:download|buy)\.php[^\s)>"']*/g) || [];
  assert.ok(urls.length >= 2, `${rel} must contain download.php and buy.php URLs`);
  for (const url of urls) {
    assert.equal((url.match(/\?/g) || []).length, 1, `${rel} must have exactly one '?': ${url}`);
    const parsed = new URL(url);
    assert.equal(parsed.searchParams.get('utm_source'), 'mcp', `${rel}: ${url}`);
    assert.equal(parsed.searchParams.get('utm_medium'), 'agent', `${rel}: ${url}`);
    assert.equal(parsed.searchParams.get('utm_campaign'), 'step-to-web-glb', `${rel}: ${url}`);
  }

  const buyUrls = urls.filter((url) => url.includes('buy.php'));
  assert.equal(buyUrls.length, 1, `${rel} must contain exactly one buy.php URL`);
  assert.equal(buyUrls[0], texts.attributedBuyUrl('cad', 'step-to-web-glb'), `${rel} buy.php URL mismatch`);

  const expectedAfterBuying = texts.afterBuyingLine(appName, cli);
  assert.ok(content.includes('register_license'), `${rel} must mention register_license`);
  assert.ok(content.includes(expectedAfterBuying), `${rel} must include afterBuyingLine(appName, cli)`);
  assert.doesNotMatch(content, /does not need to go through/i, `${rel} must not contain old chat disclaimer`);
  assert.doesNotMatch(content, /\$\d/, `${rel} must not contain hardcoded dollar prices`);
});

test('afterBuyingLine names register_license, Register page, and CLI register command without old sentence', () => {
  assert.equal(typeof texts.afterBuyingLine, 'function');

  const line = texts.afterBuyingLine('Contenta Converter', 'contenta');
  assert.match(line, /register_license/);
  assert.match(line, /purchase email and key/i);
  assert.match(line, /Contenta Converter's Register page/);
  assert.match(line, /`contenta register <email> <key>`/);
  assert.doesNotMatch(line, /does not need to go through/i);
});

test('build-plugins.mjs calls afterBuyingLine(appName, cli) and drops the old chat disclaimer', () => {
  const src = fs.readFileSync(path.join(root, 'scripts', 'build-plugins.mjs'), 'utf8');
  assert.match(src, /\bafterBuyingLine\b.*from\s+['"]\.\/texts\.mjs['"]/);
  assert.ok(src.includes('- ${afterBuyingLine(appName, cli)}'));
  assert.ok(!src.includes('The key does not need to go through the chat.'));
});
