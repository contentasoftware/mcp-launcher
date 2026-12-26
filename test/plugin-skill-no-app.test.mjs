// BLD-MCP-PLUGIN-SKILL-NO-APP-HANDOVER-1226: in a chat where the app cannot run (claude.ai in a browser or on a
// phone, a cloud session, a Mac or Linux), the plugin's local MCP server is ignored and the skill is all the person
// gets. Each generated skill carries one section for that case, directly before "## Running commands": help first
// with the tools Claude has there, then name the app once with what is free and the download link tagged
// utm_campaign=plugin_skill; no link for someone without a Windows PC. The README disclosure names the case.
// The plugins are generated into a temporary folder: D:\Contenta\Tools\mcp-plugins holds the plugin repositories.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import * as texts from '../scripts/texts.mjs';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const { apps } = JSON.parse(fs.readFileSync(path.join(root, 'apps.json'), 'utf8'));
const appOf = (key) => apps.find((a) => a.key === key);
const keys = ['cc', 'vr', 'aive', 'cad'];
const pluginName = { cc: 'contenta-photo-converter', vr: 'videorecompress-studio', aive: 'contentasoft-ai-video-enhancer', cad: 'contentasoft-cad-converter' };
const skillName = { cc: 'contenta-image-processing', vr: 'contenta-video', aive: 'contenta-video-enhancer', cad: 'contenta-cad' };
const count = (text, needle) => text.split(needle).length - 1;
const running = '## Running commands';

// The approved free sentences (card BLD-MCP-PLUGIN-SKILL-NO-APP-HANDOVER-1226). The section must say exactly these,
// and every number and condition in them must agree with trial[key] in texts.mjs.
const approved = {
  cad: 'The first 10 conversions are free at full quality and the trial has no end date',
  aive: 'The first 5 full exports are free, clean and full resolution, 10-second test clips stay free, and the trial has no end date',
  vr: 'The first 10 videos are free and unrestricted and the trial has no end date',
  cc: 'The first 10 outputs come out clean and the trial has no end date',
};

let on = null; // the build as shipped
let off = null; // the same build without the no-app hand-over
before(async () => {
  const { buildPlugins } = await import(pathToFileURL(path.join(root, 'scripts', 'build-plugins.mjs')).href);
  on = fs.mkdtempSync(path.join(os.tmpdir(), 'plugins-noapp-on-'));
  off = fs.mkdtempSync(path.join(os.tmpdir(), 'plugins-noapp-off-'));
  buildPlugins({ outRoot: on, log: () => {} });
  buildPlugins({ outRoot: off, log: () => {}, noAppHandover: false });
});
after(() => { for (const d of [on, off]) if (d) fs.rmSync(d, { recursive: true, force: true }); });

const read = (base, key, ...rel) => fs.readFileSync(path.join(base, pluginName[key], ...rel), 'utf8');
const skillOf = (base, key) => read(base, key, 'skills', skillName[key], 'SKILL.md');
const sectionOf = (key) => {
  assert.equal(typeof texts.noAppSection, 'function', 'texts.mjs exports no noAppSection(app)');
  const section = texts.noAppSection(appOf(key));
  assert.equal(typeof section, 'string');
  return section;
};
const taggedLink = (key) => texts.withMcpAttribution(appOf(key).downloadUrl, 'plugin_skill');
function walk(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    return e.isDirectory() ? walk(p) : [p];
  });
}

// ── 1. Once, before "## Running commands"; the rest of the skill unchanged ─────

for (const key of keys) {
  test(`${key}: the skill holds the section once, directly before "## Running commands"`, () => {
    const skill = skillOf(on, key);
    const section = sectionOf(key);
    assert.match(section, /^## [^\n]+\n/, 'the section starts with its own level-2 heading');
    assert.ok(!section.endsWith('\n'), 'the build adds the blank line before the next heading');
    assert.equal(count(skill, section), 1, 'the section must appear exactly once');
    assert.equal(count(skill, `\n${running}\n`), 1);
    assert.ok(skill.includes(`\n\n${section}\n\n${running}\n`), 'the section must sit directly before "## Running commands"');
    assert.equal(count(skill, section.split('\n')[0]), 1, 'the section heading appears once');
  });

  test(`${key}: apart from the section, the skill is byte-identical to the build without it`, () => {
    const skill = skillOf(on, key);
    const without = skill.replace(`${sectionOf(key)}\n\n`, '');
    assert.equal(without, skillOf(off, key));
    assert.ok(!skillOf(off, key).includes('plugin_skill'), 'the build without the hand-over carries no plugin_skill link');
  });

  test(`${key}: apart from the skill section and one README bullet, every generated file is unchanged`, () => {
    const files = walk(path.join(on, pluginName[key])).map((f) => path.relative(path.join(on, pluginName[key]), f)).sort();
    const offFiles = walk(path.join(off, pluginName[key])).map((f) => path.relative(path.join(off, pluginName[key]), f)).sort();
    assert.deepEqual(files, offFiles);
    const skillRel = path.join('skills', skillName[key], 'SKILL.md');
    for (const rel of files) {
      if (rel === skillRel || rel === 'README.md') continue;
      assert.ok(fs.readFileSync(path.join(on, pluginName[key], rel)).equals(fs.readFileSync(path.join(off, pluginName[key], rel))), rel);
    }
    const readme = read(on, key, 'README.md').split('\n');
    const readmeOff = read(off, key, 'README.md').split('\n');
    assert.equal(readme.length, readmeOff.length + 1, 'the README gains exactly one line');
    const added = readme.filter((l, i) => l !== readmeOff[i])[0];
    assert.deepEqual(readme.filter((l) => l !== added), readmeOff, 'nothing else in the README changes');
  });

  test(`${key}: the source skill in ContentaSoft/skills has exactly one "## Running commands" and no section`, () => {
    const src = fs.readFileSync(path.join(texts.toolsRoot, 'ContentaSoft', 'skills', skillName[key], 'SKILL.md'), 'utf8').replace(/\r\n/g, '\n');
    assert.equal(count(src, `\n${running}\n`), 1);
    assert.ok(!src.includes('plugin_skill'));
  });
}

// ── 2. The link, Windows 10/11, no price, the order of the steps ──────────────

for (const key of keys) {
  test(`${key}: the section holds the tagged download link once, Windows 10/11, and no buy link or price`, () => {
    const section = sectionOf(key);
    const link = taggedLink(key);
    assert.equal(link, `${appOf(key).downloadUrl}?utm_source=mcp&utm_medium=agent&utm_campaign=plugin_skill`);
    assert.equal(count(section, link), 1, 'the complete tagged link must appear exactly once');
    assert.equal(count(section, 'https://'), 1, 'no other link');
    assert.equal(count(section, 'utm_campaign=plugin_skill'), 1);
    assert.ok(section.includes('Windows 10/11'));
    assert.doesNotMatch(section, /buy\.php|\$\s?\d|\bprice|\bpric(es|ing)\b|\bbuy\b|\bsubscri/i);
    assert.doesNotMatch(section, /30-day|day trial/i);
  });

  test(`${key}: the section says its steps in the order of the card`, () => {
    const section = sectionOf(key);
    const name = appOf(key).appName || appOf(key).product;
    const at = (re) => {
      const m = section.match(re);
      assert.ok(m, `the section does not say ${re}`);
      return m.index;
    };
    const order = [
      at(/only on the user's own Windows 10\/11 PC/),
      at(/browser or on a phone, in a cloud session, on a Mac or on Linux/),
      at(/[Nn]ever say or suggest that it ran/),
      at(/[Hh]elp first, with the tools you already have here/),
      at(new RegExp(`not made by ${name}`)),
      at(/once, in at most two sentences, and only when it fits/),
      at(/whole folder/),
      at(/too large or too private/),
      at(/a job you could not do here/),
      section.indexOf(taggedLink(key)),
      at(/Windows only/),
      at(/no link/),
      at(/Claude Code or in a Cowork task on that same PC/),
      at(/also works by itself/),
    ];
    assert.deepEqual(order, [...order].sort((a, b) => a - b), `steps out of order: ${order}`);
  });

  test(`${key}: the section names no rival and does not ask to prefer our app over a tool the user chose`, () => {
    const section = sectionOf(key);
    assert.doesNotMatch(section, /freecad|blender|fusion|onshape|ffmpeg|handbrake|topaz|davinci|resolve|photoshop|lightroom|gimp|adobe|irfanview|xnconvert|cloudconvert|imagemagick/i);
    assert.doesNotMatch(section, /\binstead of\b|\brather than\b|\bprefer\b|\bbetter than\b|\bswitch\b/i);
  });
}

// ── 3. The free sentence agrees with trial[key] ──────────────────────────────────

test('claim test: every number and condition of the approved free sentences agrees with trial[key]', () => {
  assert.deepEqual(Object.keys(approved).sort(), Object.keys(texts.trial).sort(), 'one approved sentence per app');
  for (const [key, sentence] of Object.entries(approved)) {
    const trial = texts.trial[key];
    assert.ok(sentence.endsWith('the trial has no end date'), key);
    assert.match(trial, /^The free trial has no end date: /, `${key}: trial[key] no longer says the trial has no end date`);
    const first = sentence.match(/^The first (\d+) /);
    assert.ok(first, `${key}: no count in ${sentence}`);
    assert.ok(trial.includes(`the first ${first[1]} `), `${key}: "${first[1]}" is not the first-count in trial.${key}`);
    const numbers = [...sentence.matchAll(/\d+/g)].map((m) => m[0]);
    for (const n of numbers) assert.ok(new RegExp(`\\b${n}\\b`).test(trial), `${key}: ${n} is not in trial.${key}`);
  }
  // The conditions, word for word as trial[key] puts them.
  assert.match(texts.trial.cad, /the first 10 conversions per PC come out at full quality/);
  assert.match(texts.trial.aive, /the first 5 full exports per PC are clean and full resolution/);
  assert.match(texts.trial.aive, /10-second clips \(`--clip`\) stay free/);
  assert.match(texts.trial.vr, /the first 10 files per PC are unrestricted/);
  assert.match(texts.trial.cc, /the first 10 outputs per PC come out clean/);
});

for (const key of keys) {
  test(`${key}: the section's free sentence is the approved one, derived from trial[key]`, () => {
    assert.equal(typeof texts.noAppFree, 'function', 'texts.mjs exports no noAppFree(key)');
    assert.equal(texts.noAppFree(key), approved[key]);
    const section = sectionOf(key);
    assert.equal(count(section, approved[key]), 1);
    assert.ok(section.includes(`${approved[key]}: ${taggedLink(key)}`), 'the free sentence leads into the link');
  });
}

test('the free sentence follows trial[key]: a changed count changes the sentence', () => {
  const saved = texts.trial.vr;
  try {
    texts.trial.vr = saved.replace('the first 10 files', 'the first 12 files');
    assert.equal(texts.noAppFree('vr'), approved.vr.replace('10', '12'));
  } finally {
    texts.trial.vr = saved;
  }
  assert.throws(() => texts.noAppFree('xx'));
});

// ── 4. The README disclosure names the case ───────────────────────────────────────

for (const key of keys) {
  test(`${key}: the README disclosure says the skill may add, once, what is free and the download link when the app is not available`, () => {
    const readme = read(on, key, 'README.md');
    const start = readme.indexOf('**Lines about the price in answers.**');
    assert.ok(start >= 0);
    const end = readme.indexOf('\n## ', start);
    const block = readme.slice(start, end);
    const line = block.split('\n').find((l) => /not available/.test(l));
    assert.ok(line, 'no bullet names the case where the app or its tools are not available');
    assert.match(line, /^- /);
    assert.match(line, /the app or its tools are not available/);
    assert.match(line, /once/);
    assert.match(line, /what is free/);
    assert.match(line, /download link/);
    assert.match(line, /no price/);
    assert.match(line, /Windows/);
    assert.doesNotMatch(read(off, key, 'README.md'), /its tools are not available/);
  });
}

// ── 5. Photo plugin: no AI picture tool ───────────────────────────────────────────

test('cc: the section names no AI picture tool', () => {
  const section = sectionOf('cc');
  assert.doesNotMatch(section, /ai[_ -]?transform|gemini|generative|background removal|remove[- ]background|\bAI\b/i);
  assert.doesNotMatch(read(on, 'cc', 'skills', skillName.cc, 'SKILL.md'), /ai[_-]transform|gemini/i);
});
