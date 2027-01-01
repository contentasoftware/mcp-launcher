import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as texts from '../scripts/texts.mjs';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const { apps } = JSON.parse(fs.readFileSync(path.join(root, 'apps.json'), 'utf8'));
const appOf = (key) => apps.find((a) => a.key === key);
const appTools = (key) => appOf(key).tools;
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
    allowed: ['recompress_video', 'batch_recompress', 'estimate_savings', 'get_file_info', 'get_license_status', 'register_license'],
  },
  cc: {
    fn: 'ccJobCommands',
    price: `$129 to buy once, or subscribe. Prices: ${texts.attributedBuyUrl('cc', 'plugin')}`,
    files: ['email-size-photos.md', 'folder-to-one-pdf.md', 'open-any-file.md'],
    allowed: ['convert_image', 'batch_convert', 'create_pdf_album', 'detect_format', 'get_file_info', 'get_license_status', 'register_license'],
  },
};

// Exercise the actual command bodies without building plugins or reading a sibling web checkout.
const fixtures = {
  cad: {
    fn: 'cadJobCommands',
    price: `$179 to buy once, or subscribe. Prices: ${texts.attributedBuyUrl('cad', 'plugin')}`,
    files: ['printable-stl.md', 'web-ready-glb.md', 'whats-in-this-file.md'],
  },
  aive: {
    fn: 'aiveJobCommands',
    price: `$129 to buy once, or subscribe. Prices: ${texts.attributedBuyUrl('aive', 'plugin')}`,
    files: ['rescue-old-tape.md', 'steady-shaky-video.md', 'whats-in-this-video.md'],
  },
  ...cases,
};
const registered = 'If the app reports that this PC is registered, give no purchase offer.';
const trial = 'On the trial, explain what happened to this file and what the next export will produce. Give the price, buy link and register_license step together in one message, once.';
const registration = 'After purchase, use register_license with the purchase email and licence key.';
const inspection = 'Stop after inspection unless the user asks for a converted copy.';
const consequences = {
  cad: /first 10 conversions.*full quality.*STEP, IGES and BREP parts are meshed at draft quality.*trial note/,
  aive: /first 5 full exports.*10-second clips stay free.*watermarked and capped at 1280x720/,
  vr: /first 10 files.*free and unrestricted.*watermarked and cut at ten minutes/,
  cc: /first 10 outputs.*clean.*later ones carry a trial watermark/,
};

function checkOffer(text, file) {
  for (const rule of [registered, trial, registration]) {
    assert.equal(count(text, rule), 1, `${file}: expected once: ${rule}`);
  }
  assert.ok(text.indexOf(registered) < text.indexOf(trial) && text.indexOf(trial) < text.indexOf(registration), file);
  assert.doesNotMatch(text, /tell (the user|them), once and plainly|with or without a licence/i, file);
}

for (const [key, { fn, price, files }] of Object.entries(fixtures)) {
  const commands = () => texts[fn]({ price, ...(key === 'aive' ? { freeExports: 5 } : { freeCount }) });
  test(`${key}: 3 commands gate one purchase reply on the actual licence and export result`, () => {
    const generated = commands();
    assert.deepEqual(generated.map(c => c.file).sort(), files);
    for (const { file, markdown } of generated) {
      const text = body(markdown);
      checkOffer(text, file);
      assert.match(text, /call `get_license_status`.*before/i, file);
      assert.match(text, /Only offer after a job result and a confirmed trial\. Skip estimates/, file);
      assert.match(text, /one offer per job/, file);
      assert.match(text, /unknown.*no (?:purchase )?offer/i, file);
      assert.match(text, /only files the tool (?:actually )?wrote/i, file);
      assert.match(text, /refused.*no file was written/i, file);
      assert.match(text, /after successful registration.*keep clean files.*retry.*without (?:another |an )?offer/i, file);
      assert.match(text, /trialNotice/, file);
      assert.match(text, /prefer.*price and buyUrl over status listPriceUsd and buyUrl.*exactly as returned/i, file);
      assert.match(text, /only for missing (?:fields|details)/i, file);
      assert.match(text, consequences[key], file);
      assert.equal(count(text, price), 1, file);
      assert.ok(text.indexOf(price) > text.indexOf(registration), file);
      assert.equal(count(text, texts.attributedBuyUrl(key, 'plugin')), 1, file);
      assert.equal(count(text, texts.withMcpAttribution(appOf(key).downloadUrl, 'plugin_command')), 1, file);
      assert.match(text, /do not pretend.*get_started.*no Windows PC.*no link.*no purchase offer/i, file);
      const inspect = /^(whats-in-|open-any-file)/.test(file);
      assert.equal(count(text, inspection), inspect ? 1 : 0, file);
      if (inspect) assert.ok(text.indexOf(inspection) < text.indexOf(trial), file);
      assert.ok(Buffer.byteLength(markdown) < 4096, `${file}: ${Buffer.byteLength(markdown)} bytes`);
    }
    const notes = texts.priceNotes(key, appOf(key).product, key, generated);
    assert.ok(notes.includes('When you use the trial, a command can explain the export limits and give the price, purchase link and registration step together. Registered customers receive no purchase offer.'));
    assert.doesNotMatch(notes, /with or without a licence/);
    assert.match(notes, /inspection alone gives no offer.*ask for a converted copy/);
    for (const { file } of generated) {
      assert.equal(notes.includes(`/${key}:${file.slice(0, -3)}`), /^(whats-in-|open-any-file)/.test(file), file);
    }
  });
}

test('cad: bracket.step last clean GLB, refusal, registered retry and independent missing-rule failures', () => {
  const { price } = fixtures.cad;
  const { file, markdown } = texts.cadJobCommands({ price, freeCount }).find(c => c.file === 'web-ready-glb.md');
  const text = body(markdown).replace('$ARGUMENTS', 'bracket.step');
  assert.match(text, /Make bracket\.step .*\n[\s\S]*web_ready_glb/);
  checkOffer(text, file);
  assert.match(text, /nextExportWarning.*clean.*next.*trial note/i);
  assert.match(text, /Only for a written GLB.*path.*withinBudget/);
  assert.match(text, /trialLeftOut.*no output/);
  for (const rule of [registered, registration]) {
    assert.throws(() => checkOffer(text.replace(rule, ''), file), { code: 'ERR_ASSERTION' });
  }
});

test('aive: a free tape clip explains the next full export before asking to process the whole video', () => {
  const { price } = fixtures.aive;
  const { markdown } = texts.aiveJobCommands({ price, freeExports: 5 }).find(c => c.file === 'rescue-old-tape.md');
  const text = body(markdown).replace('$ARGUMENTS', 'tape.mp4');
  assert.match(text, /Restore tape\.mp4/);
  assert.match(text, /only returned paths.*clipPath.*comparePaths/);
  assert.match(text, /10-second clip is free.*does not use a free export/);
  assert.match(text, /nextFullExport.*before asking for consent/);
  assert.match(text, /whole tape.*only when the user says yes/);
});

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
  const md = body(byFile('vr')['shrink-for-sharing.md']).replace('$ARGUMENTS', 'holiday.mp4');
  assert.match(md, /Make holiday\.mp4 small enough/);
  const order = ['get_file_info', 'estimate_savings', 'recompress_video'].map((t) => md.indexOf(t));
  assert.ok(order.every((i) => i >= 0) && order[0] < order[1] && order[1] < order[2], 'tools out of order');
  assert.match(md, /preset `whatsapp`/);
  assert.match(md, /preset `email_attachment`/);
  assert.match(md, /For a written copy.*inputSize.*outputSize.*outputPath/);
  assert.match(md, /only when the user says yes.*recompress_video/i);
  assert.match(md, /trialWatermarked.*Never claim a watermark or make an offer.*streamCopied/);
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
  const md = body(byFile('cc')['folder-to-one-pdf.md']).replace('$ARGUMENTS', 'Scans');
  assert.match(md, /Put the images in Scans into one PDF/);
  assert.match(md, /If the PDF was written.*path.*page count.*size/);
  assert.match(md, /create_pdf_album/);
  assert.match(md, /confirmed trial.*warn before running.*always marked.*even while free outputs are left/i);
  assert.ok(md.indexOf('always marked') < md.indexOf('create_pdf_album'));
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
  for (const md of Object.values(byFile('vr'))) assert.match(md, /first 10 files on this PC are free and unrestricted; later ones are watermarked and cut at ten minutes/);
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

for (const [key, name] of [['vr', 'VideoRecompress Studio'], ['cc', 'Contenta Photo Converter']]) {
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
