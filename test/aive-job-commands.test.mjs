import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as texts from '../scripts/texts.mjs';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
// Same shape as priceLine('aive'): "$129 to buy once, or subscribe. Prices: <url>".
const price = `$129 to buy once, or subscribe. Prices: ${texts.attributedBuyUrl('aive', 'plugin')}`;
const freeExports = 5;
const allowedTools = ['rescue_old_tape', 'enhance_video', 'get_file_info', 'list_presets', 'get_license_status', 'register_license'];
// Every tool of the AIVE MCP server (apps.json); a tool name in a body must be one of these to be detected.
const aiveTools = JSON.parse(fs.readFileSync(path.join(root, 'apps.json'), 'utf8')).apps.find((a) => a.key === 'aive').tools;

const commands = () => texts.aiveJobCommands({ price, freeExports });
const byFile = () => Object.fromEntries(commands().map((c) => [c.file, c.markdown]));
const count = (text, needle) => text.split(needle).length - 1;
const countWord = (text, n) => (text.match(new RegExp(`(?<![\\d.])${n}(?![\\d.]|-second)`, 'g')) || []).length;
const frontmatter = (md) => {
  const m = md.match(/^---\n([\s\S]*?)\n---\n/);
  return m ? m[1] : null;
};
const body = (md) => md.replace(/^---\n[\s\S]*?\n---\n/, '');

test('aiveJobCommands is exported as a function', () => {
  assert.equal(typeof texts.aiveJobCommands, 'function');
});

test('aiveJobCommands returns exactly the three command files', () => {
  assert.deepEqual(commands().map((c) => c.file).sort(), ['rescue-old-tape.md', 'steady-shaky-video.md', 'whats-in-this-video.md']);
});

test('each command has a frontmatter description and argument-hint', () => {
  for (const { file, markdown } of commands()) {
    const fm = frontmatter(markdown);
    assert.ok(fm, `${file}: no frontmatter`);
    assert.match(fm, /^description: \S.*$/m, `${file}: no description`);
    assert.match(fm, /^argument-hint: \S.*$/m, `${file}: no argument-hint`);
  }
});

test('bodies name only verified AIVE tools', () => {
  for (const tool of allowedTools) assert.ok(aiveTools.includes(tool), tool);
  assert.ok(aiveTools.includes('try_video_fix'), 'apps.json aive.tools must list try_video_fix (released in 2026.7.40)');
  for (const { file, markdown } of commands()) {
    const named = aiveTools.filter((t) => new RegExp(`\\b${t}\\b`).test(markdown));
    assert.ok(named.length > 0, `${file}: names no tool`);
    for (const t of named) assert.ok(allowedTools.includes(t), `${file}: names ${t}`);
    for (const m of markdown.matchAll(/`([a-z]+(?:_[a-z]+)+)`/g)) {
      // get_started is the launcher's one tool when the app is missing (the fallback line, texts.noToolsLine).
      assert.ok(allowedTools.includes(m[1]) || m[1] === 'get_started' || !/^(get|list|enhance|register|batch|extract|remix|rescue)_/.test(m[1]), `${file}: unknown tool ${m[1]}`);
    }
  }
});

test('rescue-old-tape runs a free tape_restoration clip with a before/after', () => {
  const md = byFile()['rescue-old-tape.md'];
  assert.match(md, /get_file_info/);
  assert.match(md, /enhance_video/);
  assert.match(md, /preset `?tape_restoration`?/);
  assert.match(md, /\bclip\b/);
  assert.match(md, /compare `?true`?/);
  assert.match(md, /clipPath/);
  assert.match(md, /comparePaths/);
  assert.match(md, /does not use (up )?(a|any) free export/i);
  // One-call tool first; enhance_video only as the fallback for an app without rescue_old_tape.
  assert.match(md, /\brescue_old_tape\b/);
  assert.ok(md.search(/\brescue_old_tape\b/) < md.search(/\benhance_video\b/), 'rescue_old_tape must come before enhance_video');
  assert.ok(md.search(/\bget_file_info\b/) < md.search(/\brescue_old_tape\b/), 'get_file_info stays step 1');
  const fallback = md.slice(md.search(/\benhance_video\b/));
  assert.ok(/not in (this server's|the) tool list/.test(md) && md.search(/not in (this server's|the) tool list/) < md.search(/\benhance_video\b/), 'the fallback is conditional on the tool list');
  assert.match(fallback, /preset `?tape_restoration`?/);
  assert.match(fallback, /\bclip\b/);
  assert.match(fallback, /compare `?true`?/);
});

test('steady-shaky-video runs a stabilize medium clip with a before/after', () => {
  const md = byFile()['steady-shaky-video.md'];
  assert.match(md, /get_file_info/);
  assert.match(md, /enhance_video/);
  assert.match(md, /stabilize `?medium`?/);
  assert.doesNotMatch(md, /\brescue_old_tape\b/);
  assert.match(md, /\bclip\b/);
  assert.match(md, /compare `?true`?/);
  assert.match(md, /does not use (up )?(a|any) free export/i);
  // No released app has try_video_fix, so the command must not name it.
  assert.doesNotMatch(md, /\btry_video_fix\b/);
  assert.ok(md.search(/\bget_file_info\b/) < md.search(/\benhance_video\b/), 'get_file_info stays step 1');
});

test('whats-in-this-video only reads the file and picks a preset', () => {
  const md = byFile()['whats-in-this-video.md'];
  assert.match(md, /get_file_info/);
  assert.doesNotMatch(md, /\benhance_video\b/);
  assert.doesNotMatch(md, /\brescue_old_tape\b/);
  assert.match(md, /isInterlaced/);
  assert.match(md, /576/);
  assert.match(md, /tape_restoration/);
});

test('each body says the price exactly once and the free-export count exactly once', () => {
  for (const { file, markdown } of commands()) {
    assert.match(body(markdown), /nextFullExport.*before asking for consent/, file);
    assert.match(body(markdown), /10-second clips stay free.*full exports are watermarked and capped at 1280x720/, file);
    if (file !== 'whats-in-this-video.md') assert.match(body(markdown), /Run it only when the user says yes/, file);
    assert.equal(count(body(markdown), price), 1, `${file}: price`);
    assert.equal(countWord(body(markdown), freeExports), 1, `${file}: free-export count`);
  }
});

test('no body uses banned words', () => {
  for (const { file, markdown } of commands()) {
    for (const w of ['unlock', '30-day', 'RIFE', 'trial days']) {
      assert.ok(!markdown.toLowerCase().includes(w.toLowerCase()), `${file}: contains ${w}`);
    }
  }
});

test('build-plugins.mjs writes AIVE commands behind one aive guard', () => {
  const src = fs.readFileSync(path.join(root, 'scripts', 'build-plugins.mjs'), 'utf8');
  assert.match(src, /aiveJobCommands\(\{ price: priceLine\('aive'\), freeExports: 5 \}\)/);
  const call = src.indexOf('aiveJobCommands({');
  const guard = src.lastIndexOf("app.key === 'aive'", call);
  assert.ok(guard > 0 && call - guard < 200, 'aiveJobCommands call is not behind an app.key === \'aive\' guard');
  assert.equal(count(src, 'aiveJobCommands('), 1);
});

test('each command holds the no-tools fallback once, after its steps and before its price line', () => {
  const line = texts.noToolsLine(JSON.parse(fs.readFileSync(path.join(root, 'apps.json'), 'utf8')).apps.find((a) => a.key === 'aive'));
  for (const { file, markdown } of commands()) {
    const text = body(markdown);
    assert.equal(count(text, line), 1, `${file}: fallback line`);
    assert.ok(text.indexOf(line) < text.indexOf(price), `${file}: the fallback comes before the price line`);
    assert.ok(text.lastIndexOf('\n3. ') < text.indexOf(line), `${file}: the fallback comes after the steps`);
  }
});
