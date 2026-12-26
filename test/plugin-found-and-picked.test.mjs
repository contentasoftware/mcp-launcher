// BLD-MCP-PLUGIN-FOUND-AND-PICKED-1226: plugin texts that make Claude pick and suggest us. CAD's "Suggested in chat"
// row grew on 1.0.3, whose skill description listed the situations ("Use when the user asks to convert STEP ...");
// Anthropic's build page asks for the situations a user is in, not a summary of the file. So:
//   1. each generated SKILL.md description comes from texts.mjs (skillDescription): one line, 300-700 characters,
//      "Use when", "Windows 10/11 only", and no tool or feature outside apps.json and the committed skill;
//   2. the body of each skill is unchanged;
//   3. plugin.json and marketplace.json descriptions start with a verb (apps.json registryDescription), carry no
//      "from your AI agent" and fit 160 characters;
//   4. every job command holds one fallback line for a chat where its tools are missing, before its price line,
//      and the price line is unchanged.
// The plugins are generated into a temporary folder: D:\Contenta\Tools\mcp-plugins holds the plugin repositories.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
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
const commandFilesOf = {
  cad: ['printable-stl.md', 'web-ready-glb.md', 'whats-in-this-file.md'],
  aive: ['rescue-old-tape.md', 'steady-shaky-video.md', 'whats-in-this-video.md'],
  vr: ['free-up-space.md', 'shrink-for-sharing.md', 'whats-in-this-video.md'],
  cc: ['email-size-photos.md', 'folder-to-one-pdf.md', 'open-any-file.md'],
};
const count = (text, needle) => text.split(needle).length - 1;
const frontmatter = (md) => (md.match(/^---\n([\s\S]*?)\n---\n/) || [])[1];
const body = (md) => md.replace(/^---\n[\s\S]*?\n---\n/, '');
const descriptionOf = (md) => (frontmatter(md).match(/^description: (.*)$/m) || [])[1];

// Words a description may not use: removed features (CC upscale, workflows, platform presets), the AI picture tool the
// photo plugin leaves out, unreleased tools, internal names, and the copy standard's banned phrases.
const banned = [/upscal/i, /workflow/i, /platform preset/i, /ai[ _-]transform/i, /gemini/i, /generative/i, /remove[ -]?background/i,
  /try_video_fix/, /print_ready_stl/, /\bRIFE\b/, /30-day/i, /\bunlock/i, /\bmac\b(?!hine)/i, /\blinux\b/i];
const allowedUpscale = { aive: true }; // upscaling is AI Video Enhancer's own feature, and only its own

let on = null; // the build as shipped
let off = null; // the same build with the texts of the base (source skill description, old listing line, no fallback)
before(async () => {
  const { buildPlugins } = await import(pathToFileURL(path.join(root, 'scripts', 'build-plugins.mjs')).href);
  on = fs.mkdtempSync(path.join(os.tmpdir(), 'plugins-picked-on-'));
  off = fs.mkdtempSync(path.join(os.tmpdir(), 'plugins-picked-off-'));
  buildPlugins({ outRoot: on, log: () => {} });
  buildPlugins({ outRoot: off, log: () => {}, foundAndPicked: false });
});
after(() => { for (const d of [on, off]) if (d) fs.rmSync(d, { recursive: true, force: true }); });

const read = (base, key, ...rel) => fs.readFileSync(path.join(base, pluginName[key], ...rel), 'utf8');
const skillOf = (base, key) => read(base, key, 'skills', skillName[key], 'SKILL.md');
// The committed skill of the public docs repo (read only): its working tree can hold an unreleased edit.
const committedSkill = (key) => execFileSync('git', ['-C', path.join(texts.toolsRoot, 'ContentaSoft'), 'show', `HEAD:skills/${skillName[key]}/SKILL.md`], { encoding: 'utf8' });

// ── 1. The skill description: from texts.mjs, situations, one line ─────────────

for (const key of keys) {
  test(`${key}: the skill description comes from texts.mjs and is one line of 300 to 700 characters`, () => {
    assert.equal(typeof texts.skillDescription, 'object', 'texts.mjs exports no skillDescription');
    const want = texts.skillDescription[key];
    assert.equal(typeof want, 'string', `texts.skillDescription.${key} is missing`);
    const fm = frontmatter(skillOf(on, key));
    assert.equal(count(fm, '\ndescription: ') + (fm.startsWith('description: ') ? 1 : 0), 1, 'one description line');
    assert.equal(descriptionOf(skillOf(on, key)), want);
    assert.ok(!/[\r\n]/.test(want), 'one line');
    assert.ok(want.length >= 300 && want.length <= 700, `${key}: ${want.length} characters`);
  });

  test(`${key}: the description says what it does, then "Use when the user asks to", and ends "Windows 10/11 only."`, () => {
    const d = texts.skillDescription[key];
    const at = d.indexOf('Use when the user asks to ');
    assert.ok(at > 0, 'a sentence of what it does comes first, then "Use when the user asks to"');
    assert.match(d.slice(0, at), /^[A-Z][a-z]+\b[^.]*\. $/, 'one sentence of what it does, starting with a verb');
    assert.ok(d.endsWith('Windows 10/11 only.'), 'ends with "Windows 10/11 only."');
    assert.equal(count(d, 'Windows 10/11 only'), 1);
    // Plain YAML scalar: a ": " or " #" would break the front matter, a leading quote or bracket would change its type.
    assert.ok(!d.includes(': ') && !d.includes(' #'), 'no ": " or " #" in a plain YAML value');
    assert.match(d, /^[A-Za-z]/);
  });

  test(`${key}: the description names the app and no tool or feature outside apps.json and the committed skill`, () => {
    const d = texts.skillDescription[key];
    const app = appOf(key);
    const name = app.appName || app.product;
    const cli = app.exe.replace(/\.exe$/, '');
    assert.ok(d.includes(name), `names ${name}`);
    assert.ok(d.includes(cli), `names the ${cli} command line`);
    for (const re of banned) {
      if (re.source === 'upscal' && allowedUpscale[key]) continue;
      assert.doesNotMatch(d, re);
    }
    // A snake_case word would be a tool: it must be one this plugin offers.
    const offered = app.tools.filter((t) => !(key === 'cc' && t === 'ai_transform'));
    for (const m of d.matchAll(/\b[a-z]+(?:_[a-z]+)+\b/g)) assert.ok(offered.includes(m[0]), `${key}: ${m[0]} is not a tool of this plugin`);
    // Every format or product word in capitals must appear in the committed skill (the released app's own text).
    const skill = committedSkill(key);
    for (const m of d.matchAll(/\b[A-Z][A-Z0-9]{1,}(?:[./][A-Z0-9]+)*\b/g)) {
      if (['RTX', 'NVIDIA', 'PC', 'CAD'].includes(m[0])) continue;
      assert.ok(skill.includes(m[0]), `${key}: ${m[0]} is not in the committed skill`);
    }
  });
}

test('the situations of the card are in each description', () => {
  const d = texts.skillDescription;
  for (const w of ['STEP', 'IGES', 'STL', '3MF', 'GLB', 'web page', '3D print', 'units', 'what is in a 3D file', 'folder of parts']) assert.ok(d.cad.includes(w), `cad: ${w}`);
  for (const w of ['VHS', 'camcorder', 'shaky', 'noisy', 'upscale', '30 or 60 fps', 'before/after']) assert.ok(d.aive.includes(w), `aive: ${w}`);
  assert.match(d.aive, /any Windows PC/);
  assert.match(d.aive, /AI upscaling uses an NVIDIA RTX/);
  for (const w of ['too big to send', 'email', 'phone', 'drone', 'dashcam', 'H.265', 'AV1', 'space']) assert.ok(d.vr.includes(w), `vr: ${w}`);
  for (const w of ['RAW', 'HEIC', 'JPG', 'shop', 'email', 'watermark', 'one PDF', 'nothing else opens']) assert.ok(d.cc.includes(w), `cc: ${w}`);
});

// ── 2. The body of each skill is unchanged ─────────────────────────────────────

for (const key of keys) {
  test(`${key}: apart from its description line, the skill is byte-identical to the build with the old texts`, () => {
    const skill = skillOf(on, key);
    const old = skillOf(off, key);
    assert.equal(body(skill), body(old), 'the body is unchanged');
    const oldDescription = descriptionOf(old);
    assert.equal(skill.replace(`description: ${texts.skillDescription[key]}\n`, () => `description: ${oldDescription}\n`), old);
  });
}

// ── 3. The listing line: verb first, no "from your AI agent", 160 characters ──

for (const key of keys) {
  test(`${key}: plugin.json and marketplace.json descriptions start with a verb and fit 160 characters`, () => {
    const app = appOf(key);
    const plugin = JSON.parse(read(on, key, '.claude-plugin', 'plugin.json'));
    const market = JSON.parse(read(on, key, '.claude-plugin', 'marketplace.json'));
    const lines = [['plugin.json', plugin.description], ['marketplace.json', market.description], ['marketplace.json plugins[0]', market.plugins[0].description]];
    for (const [label, d] of lines) {
      assert.ok(d.startsWith(app.registryDescription), `${label} starts with apps.json registryDescription`);
      assert.match(d, /^[A-Z][a-z]+(-[a-z]+)?\b/, `${label} starts with a verb`);
      assert.ok(!d.startsWith(app.product), `${label} does not start with the product name`);
      assert.doesNotMatch(d, /from your AI agent/i, label);
      assert.ok(d.length <= 160, `${label}: ${d.length} characters`);
    }
    assert.equal(plugin.description, market.plugins[0].description);
    const withTail = `${app.registryDescription.replace(/\.?$/, '.')} Runs on your own PC.`;
    if (withTail.length <= 160) assert.equal(plugin.description, withTail, '" Runs on your own PC." is added where it fits');
  });
}

// ── 4. The commands: one fallback line each, price line unchanged ──────────────

for (const key of keys) {
  test(`${key}: each command holds the fallback line once, before its price line, and nothing else changes`, () => {
    assert.equal(typeof texts.noToolsLine, 'function', 'texts.mjs exports no noToolsLine(app)');
    const app = appOf(key);
    const name = app.appName || app.product;
    const line = texts.noToolsLine(app);
    assert.match(line, /^If none of the tools named above is in your tool list /);
    assert.match(line, /browser/);
    assert.match(line, /phone/);
    assert.match(line, /Mac/);
    assert.match(line, /not installed/);
    assert.match(line, /do not pretend/i);
    assert.match(line, /`get_started`/);
    // In claude.ai a command loads alone, without the skill's section, so the line carries the tagged link itself
    // (BLD-MCP-JOB-COMMANDS-TRIAL-TRUE-AND-LINKS-1226).
    const link = texts.withMcpAttribution(app.downloadUrl, 'plugin_command');
    assert.equal(count(line, link), 1, 'carries the tagged download link');
    assert.doesNotMatch(line, /skill's section/);
    assert.ok(!/\d/.test(line.replace(link, '').replace(/3D/g, '')), 'no number: a free count appears once per command');

    const dir = path.join(on, pluginName[key], 'commands');
    assert.deepEqual(fs.readdirSync(dir).sort(), commandFilesOf[key]);
    const price = texts.priceLine(key);
    for (const f of commandFilesOf[key]) {
      const md = read(on, key, 'commands', f);
      const old = read(off, key, 'commands', f);
      assert.equal(count(md, line), 1, `${f}: the fallback line once`);
      assert.equal(count(old, line), 0, `${f}: the old build has no fallback`);
      assert.equal(md.replace(`${line}\n\n`, ''), old, `${f}: apart from the fallback line, the command is unchanged`);
      const lines = md.split('\n');
      const at = lines.indexOf(line);
      const priceAt = lines.findIndex((l) => l.includes(price));
      assert.ok(at > 0 && priceAt > at, `${f}: the fallback comes after the steps and before the price line`);
      assert.ok(lines.slice(0, at).some((l) => /^\d+\. /.test(l)), `${f}: after the steps`);
      assert.equal(lines[at - 1], '', `${f}: its own paragraph`);
      assert.equal(lines[priceAt], old.split('\n').find((l) => l.includes(price)), `${f}: price line unchanged`);
    }
  });
}

test('every file outside the skill description, the two manifests and the commands is unchanged', () => {
  for (const key of keys) {
    const base = path.join(on, pluginName[key]);
    const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]));
    for (const file of walk(base)) {
      const rel = path.relative(base, file);
      if (/^(skills|commands)[\\/]/.test(rel) || /[\\/](plugin|marketplace)\.json$/.test(rel)) continue;
      assert.ok(fs.readFileSync(file).equals(fs.readFileSync(path.join(off, pluginName[key], rel))), `${key}: ${rel}`);
    }
  }
});
