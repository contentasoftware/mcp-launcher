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

test('AIVE descriptions state any Windows PC (NVIDIA RTX for AI upscaling only) and list neither try_video_fix nor print_ready_stl, which no released app has', () => {
  const appsDoc = JSON.parse(fs.readFileSync(path.join(root, 'apps.json'), 'utf8'));
  const aive = appsDoc.apps.find((a) => a.key === 'aive');
  const cad = appsDoc.apps.find((a) => a.key === 'cad');
  const aivePkgApp = JSON.parse(fs.readFileSync(path.join(root, 'packages', 'ai-video-enhancer-mcp', 'app.json'), 'utf8'));
  const cadPkgApp = JSON.parse(fs.readFileSync(path.join(root, 'packages', 'cad-converter-mcp', 'app.json'), 'utf8'));
  const aiveReg = JSON.parse(fs.readFileSync(path.join(root, 'registry', 'aive.server.json'), 'utf8'));
  const localWorkAive = texts.localWork.aive.join(' ');

  for (const [label, value] of [
    ['apps.json aive.summary', aive.summary],
    ['apps.json aive.registryDescription', aive.registryDescription],
    ['packages/ai-video-enhancer-mcp/app.json summary', aivePkgApp.summary],
    ['packages/ai-video-enhancer-mcp/app.json registryDescription', aivePkgApp.registryDescription],
    ['registry/aive.server.json description', aiveReg.description],
    ['texts.localWork.aive', localWorkAive],
  ]) {
    assert.match(value, /any Windows PC/, `${label} must state 'any Windows PC'`);
    assert.match(value, /NVIDIA RTX.*AI upscaling|AI upscaling.*NVIDIA RTX/i, `${label} must scope NVIDIA RTX to AI upscaling`);
    assert.doesNotMatch(value, /on an NVIDIA RTX GPU/i, `${label} must not claim 'on an NVIDIA RTX GPU'`);
    assert.doesNotMatch(value, /locally on your NVIDIA GPU/i, `${label} must not claim 'locally on your NVIDIA GPU'`);
    assert.doesNotMatch(value, /on its own GPU/i, `${label} must not claim 'on its own GPU'`);
  }

  assert.ok(!aive.tools.includes('try_video_fix'), 'apps.json aive.tools must not include try_video_fix');
  assert.ok(!aivePkgApp.tools.includes('try_video_fix'), 'packages/ai-video-enhancer-mcp/app.json tools must not include try_video_fix');
  // The generator counts too: a rebuild must not put an unreleased tool back into the published files.
  const generator = fs.readFileSync(path.join(root, 'scripts', 'build.mjs'), 'utf8');
  assert.doesNotMatch(generator, /try_video_fix|print_ready_stl/, 'scripts/build.mjs must not name an unreleased tool');
  for (const dir of fs.readdirSync(path.join(root, 'packages'))) {
    for (const file of ['README.md', 'app.json']) {
      const text = fs.readFileSync(path.join(root, 'packages', dir, file), 'utf8');
      assert.doesNotMatch(text, /try_video_fix|print_ready_stl/, `packages/${dir}/${file} must not name an unreleased tool`);
    }
  }
  assert.ok(!cad.tools.includes('print_ready_stl'), 'apps.json cad.tools must not include print_ready_stl');
  assert.ok(!cadPkgApp.tools.includes('print_ready_stl'), 'packages/cad-converter-mcp/app.json tools must not include print_ready_stl');
});
