import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as texts from '../scripts/texts.mjs';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const appTools = (key) => JSON.parse(fs.readFileSync(path.join(root, 'apps.json'), 'utf8')).apps.find((a) => a.key === key).tools;
const count = (text, needle) => text.split(needle).length - 1;
const frontmatter = (md) => {
  const m = md.match(/^---\n([\s\S]*?)\n---\n/);
  return m ? m[1] : null;
};
const body = (md) => md.replace(/^---\n[\s\S]*?\n---\n/, '');
const freeCount = 10;

// Same shape as priceLine(key): "$79 to buy once, or subscribe. Prices: <url>" (priceLine reads the buy page, which a
// worktree does not have next to it).
const cases = {
  vr: {
    fn: 'vrJobCommands',
    price: `$79 to buy once, or subscribe. Prices: ${texts.attributedBuyUrl('vr', 'plugin')}`,
    files: ['free-up-space.md', 'shrink-for-sharing.md', 'whats-in-this-video.md'],
    allowed: ['recompress_video', 'batch_recompress', 'estimate_savings', 'get_file_info', 'get_license_status'],
  },
  cc: {
    fn: 'ccJobCommands',
    price: `$129 to buy once, or subscribe. Prices: ${texts.attributedBuyUrl('cc', 'plugin')}`,
    files: ['email-size-photos.md', 'folder-to-one-pdf.md', 'open-any-file.md'],
    allowed: ['convert_image', 'batch_convert', 'create_pdf_album', 'detect_format', 'get_file_info', 'get_license_status'],
  },
};

for (const [key, c] of Object.entries(cases)) {
  const commands = () => texts[c.fn]({ price: c.price, freeCount });
  const tools = appTools(key);

  test(`${c.fn} is exported as a function`, () => {
    assert.equal(typeof texts[c.fn], 'function');
  });

  test(`${c.fn} returns exactly the three command files`, () => {
    assert.deepEqual(commands().map((x) => x.file).sort(), c.files);
  });

  test(`${key}: each command has a frontmatter description and argument-hint`, () => {
    for (const { file, markdown } of commands()) {
      const fm = frontmatter(markdown);
      assert.ok(fm, `${file}: no frontmatter`);
      assert.match(fm, /^description: \S.*$/m, `${file}: no description`);
      assert.match(fm, /^argument-hint: \S.*$/m, `${file}: no argument-hint`);
    }
  });

  test(`${key}: bodies name only tools the ${key} MCP server has`, () => {
    for (const a of c.allowed) assert.ok(tools.includes(a), `allowed list names ${a}, which apps.json ${key} lacks`);
    for (const { file, markdown } of commands()) {
      const named = tools.filter((t) => new RegExp(`\\b${t}\\b`).test(markdown));
      assert.ok(named.length > 0, `${file}: names no tool`);
      for (const t of named) assert.ok(c.allowed.includes(t), `${file}: names ${t}`);
      // Any backticked verb_noun word that looks like a tool must be a real tool of this app.
      for (const m of markdown.matchAll(/`([a-z]+(?:_[a-z]+)+)`/g)) {
        // get_started is the launcher's one tool when the app is missing (the fallback line, texts.noToolsLine).
        if (m[1] !== 'get_started' && /^(get|list|detect|convert|batch|create|recompress|estimate|merge|check|read|write|run|ai|register)_/.test(m[1])) {
          assert.ok(tools.includes(m[1]), `${file}: unknown tool ${m[1]}`);
        }
      }
    }
  });

  test(`${key}: each body says the price exactly once and the free count exactly once`, () => {
    for (const { file, markdown } of commands()) {
      assert.equal(count(body(markdown), c.price), 1, `${file}: price`);
      assert.equal(count(body(markdown), String(freeCount)), 1, `${file}: free count`);
    }
  });

  test(`${key}: no body uses banned words`, () => {
    for (const { file, markdown } of commands()) {
      for (const w of ['unlock', '30-day', 'trial days', 'expires']) {
        assert.ok(!markdown.toLowerCase().includes(w), `${file}: contains ${w}`);
      }
    }
  });
}

const byFile = (key) => Object.fromEntries(texts[cases[key].fn]({ price: cases[key].price, freeCount }).map((x) => [x.file, x.markdown]));

test('vr shrink-for-sharing: file info, estimate, then recompress with a messaging preset; sizes before and after', () => {
  const md = byFile('vr')['shrink-for-sharing.md'];
  const order = ['get_file_info', 'estimate_savings', 'recompress_video'].map((t) => md.indexOf(t));
  assert.ok(order.every((i) => i >= 0) && order[0] < order[1] && order[1] < order[2], 'tools out of order');
  assert.match(md, /preset `whatsapp`/);
  assert.match(md, /preset `email_attachment`/);
  assert.match(md, /inputSize/);
  assert.match(md, /outputSize/);
});

test('vr free-up-space: estimate one file first, batch only on yes, total saved', () => {
  const md = byFile('vr')['free-up-space.md'];
  assert.ok(md.indexOf('estimate_savings') < md.indexOf('batch_recompress'));
  assert.match(md, /only when the user says yes/i);
  assert.match(md, /total/i);
  assert.match(md, /output_dir/);
});

test('vr whats-in-this-video reads the file only and uses no free file', () => {
  const md = byFile('vr')['whats-in-this-video.md'];
  assert.match(md, /get_file_info/);
  for (const t of ['recompress_video', 'batch_recompress', 'estimate_savings']) assert.doesNotMatch(md, new RegExp(`\\b${t}\\b`));
  assert.match(md, /does not use (up )?(a|any) free file/i);
});

test('cc email-size-photos: batch_convert to JPG with a size cap, sizes reported', () => {
  const md = byFile('cc')['email-size-photos.md'];
  assert.match(md, /batch_convert/);
  assert.match(md, /format `jpg`/);
  assert.match(md, /max_bytes/);
  assert.match(md, /size/i);
});

test('cc folder-to-one-pdf: create_pdf_album and says a trial album is always marked', () => {
  const md = byFile('cc')['folder-to-one-pdf.md'];
  assert.match(md, /create_pdf_album/);
  assert.match(md, /always marked/i);
  assert.ok(texts.trial.cc.includes('PDF albums, merged PDFs and slideshows are always marked on the trial'), 'trial.cc no longer says albums are marked');
});

test('cc open-any-file: detect_format and get_file_info, then convert_image to JPG or PNG on yes', () => {
  const md = byFile('cc')['open-any-file.md'];
  const order = ['detect_format', 'get_file_info', 'convert_image'].map((t) => md.indexOf(t));
  assert.ok(order.every((i) => i >= 0) && order[0] < order[1] && order[1] < order[2], 'tools out of order');
  assert.match(md, /`jpg`/);
  assert.match(md, /`png`/);
  assert.match(md, /only when the user says yes/i);
});

test('vr and cc offers match their trial sentences', () => {
  assert.match(texts.trial.vr, /first 10 files per PC are unrestricted, later ones are watermarked/);
  assert.match(texts.trial.cc, /first 10 outputs per PC come out clean, later ones carry a trial watermark/);
  for (const md of Object.values(byFile('vr'))) assert.match(md, /first 10 files on this PC are free and unrestricted; later ones are watermarked/);
  for (const md of Object.values(byFile('cc'))) assert.match(md, /first 10 outputs on this PC come out clean; later ones carry a trial watermark/);
});

test('build-plugins.mjs writes vr and cc commands behind their own guards, cad and aive calls unchanged', () => {
  const src = fs.readFileSync(path.join(root, 'scripts', 'build-plugins.mjs'), 'utf8');
  assert.match(src, /cadJobCommands\(\{ price: priceLine\('cad'\), freeCount: 10 \}\)/);
  assert.match(src, /aiveJobCommands\(\{ price: priceLine\('aive'\), freeExports: 5 \}\)/);
  for (const [key, fn] of [['vr', 'vrJobCommands'], ['cc', 'ccJobCommands']]) {
    assert.match(src, new RegExp(`${fn}\\(\\{ price: priceLine\\('${key}'\\), freeCount: 10 \\}\\)`));
    const call = src.indexOf(`${fn}({`);
    const guard = src.lastIndexOf(`app.key === '${key}'`, call);
    assert.ok(guard > 0 && call - guard < 200, `${fn} call is not behind an app.key === '${key}' guard`);
    assert.equal(count(src, `${fn}(`), 1);
  }
});

for (const [key, name] of [['vr', 'VideoRecompress Studio'], ['cc', 'Contenta Converter']]) {
  test(`${key}: each command holds the no-tools fallback once, after its steps and before its price line`, () => {
    const line = texts.noToolsLine(JSON.parse(fs.readFileSync(path.join(root, 'apps.json'), 'utf8')).apps.find((a) => a.key === key));
    for (const [file, markdown] of Object.entries(byFile(key))) {
      const text = body(markdown);
      assert.equal(count(text, line), 1, `${file}: fallback line`);
      assert.ok(text.indexOf(line) < text.indexOf(cases[key].price), `${file}: the fallback comes before the price line`);
      assert.ok(text.lastIndexOf('\n2. ') < text.indexOf(line), `${file}: the fallback comes after the steps`);
    }
  });
}
