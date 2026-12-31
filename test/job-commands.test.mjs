import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as texts from '../scripts/texts.mjs';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const price = `$179 to buy once, or subscribe. Prices: ${texts.attributedBuyUrl('cad', 'plugin')}`;
const freeCount = 10;
const allowedTools = ['web_ready_glb', 'convert_cad', 'batch_convert_cad', 'get_file_info', 'render_model', 'get_license_status', 'register_license'];
// Every tool of the CAD MCP server (apps.json); a tool name in a body must be one of these to be detected.
const cadTools = JSON.parse(fs.readFileSync(path.join(root, 'apps.json'), 'utf8')).apps.find((a) => a.key === 'cad').tools;

const commands = () => texts.cadJobCommands({ price, freeCount });
const count = (text, needle) => text.split(needle).length - 1;
const frontmatter = (md) => {
  const m = md.match(/^---\n([\s\S]*?)\n---\n/);
  return m ? m[1] : null;
};
const body = (md) => md.replace(/^---\n[\s\S]*?\n---\n/, '');

test('cadJobCommands is exported as a function', () => {
  assert.equal(typeof texts.cadJobCommands, 'function');
});

test('cadJobCommands returns exactly the three command files', () => {
  assert.deepEqual(commands().map((c) => c.file).sort(), ['printable-stl.md', 'web-ready-glb.md', 'whats-in-this-file.md']);
});

test('each command has a frontmatter description and argument-hint', () => {
  for (const { file, markdown } of commands()) {
    const fm = frontmatter(markdown);
    assert.ok(fm, `${file}: no frontmatter`);
    assert.match(fm, /^description: \S.*$/m, `${file}: no description`);
    assert.match(fm, /^argument-hint: \S.*$/m, `${file}: no argument-hint`);
  }
});

test('bodies name only verified CAD tools', () => {
  for (const tool of allowedTools) assert.ok(cadTools.includes(tool), tool);
  assert.ok(cadTools.includes('print_ready_stl'), 'apps.json cad.tools must list print_ready_stl (released in 1.2.8)');
  for (const { file, markdown } of commands()) {
    const named = cadTools.filter((t) => new RegExp(`\\b${t}\\b`).test(markdown));
    assert.ok(named.length > 0, `${file}: names no tool`);
    for (const t of named) assert.ok(allowedTools.includes(t), `${file}: names ${t}`);
    // No snake_case word that looks like a tool call but is not a real tool.
    for (const m of markdown.matchAll(/`([a-z]+(?:_[a-z]+)+)`/g)) {
      assert.ok(allowedTools.includes(m[1]) || !/_(cad|info|model|status|format|formats|bom|license)$/.test(m[1]), `${file}: unknown tool ${m[1]}`);
    }
  }
});

test('web-ready-glb and printable-stl carry the right settings', () => {
  const byFile = Object.fromEntries(commands().map((c) => [c.file, c.markdown]));
  const glb = byFile['web-ready-glb.md'];
  assert.match(glb, /format `?glb`?/);
  assert.match(glb, /compress `?true`?/);
  assert.match(glb, /max_size_mb `?1`?\b/);
  assert.match(glb, /withinBudget/);
  // One-call tool first; convert_cad only as the fallback for an app without web_ready_glb.
  assert.match(glb, /\bweb_ready_glb\b/);
  assert.match(glb, /max_mb `?1`?\b/);
  assert.ok(glb.search(/\bweb_ready_glb\b/) < glb.search(/\bconvert_cad\b/), 'web_ready_glb must come before convert_cad');
  const fallback = glb.slice(glb.search(/\bconvert_cad\b/));
  assert.ok(/not in (this server's|the) tool list/.test(glb) && glb.search(/not in (this server's|the) tool list/) < glb.search(/\bconvert_cad\b/), 'the fallback is conditional on the tool list');
  assert.match(fallback, /format `?glb`?/);
  assert.match(fallback, /compress `?true`?/);
  assert.match(fallback, /max_size_mb `?1`?\b/);
  assert.match(fallback, /up_axis `?y`?/);
  const stl = byFile['printable-stl.md'];
  assert.doesNotMatch(stl, /\bprint_ready_stl\b/, 'printable-stl.md must not reference print_ready_stl');
  assert.match(stl, /\bconvert_cad\b/);
  assert.match(stl, /format `?stl`?/);
  assert.match(stl, /quality `?fine`?/);
  assert.match(stl, /up_axis `?z`?/);
  assert.match(stl, /units `?mm`?/);
  assert.match(stl, /output_dir/);
  assert.match(stl, /batch_convert_cad/);
  assert.doesNotMatch(stl, /\bweb_ready_glb\b/);
  const info = byFile['whats-in-this-file.md'];
  assert.match(info, /get_file_info/);
  assert.match(info, /render_model/);
  assert.doesNotMatch(info, /\bconvert_cad\b/);
});

test('each body says the price exactly once and the free count exactly once', () => {
  for (const { file, markdown } of commands()) {
    assert.match(body(markdown), /trialLeftOut.*no output/, file);
    assert.match(body(markdown), /nextExportWarning.*last clean full-quality file.*next export.*trial note/, file);
    assert.match(body(markdown), /STEP, IGES and BREP parts are meshed at draft quality and exports carry a trial note/, file);
    assert.equal(count(body(markdown), price), 1, `${file}: price`);
    assert.equal(count(body(markdown), String(freeCount)), 1, `${file}: free count`);
  }
});

test('no body uses banned words', () => {
  for (const { file, markdown } of commands()) {
    for (const w of ['unlock', '30-day', 'RIFE', 'meshopt', 'KTX2', 'gltfpack', 'trial days']) {
      assert.ok(!markdown.toLowerCase().includes(w.toLowerCase()), `${file}: contains ${w}`);
    }
  }
});

test('build-plugins.mjs writes commands only for the cad plugin', () => {
  const src = fs.readFileSync(path.join(root, 'scripts', 'build-plugins.mjs'), 'utf8');
  assert.match(src, /cadJobCommands\(\{ price: priceLine\('cad'\), freeCount: 10 \}\)/);
  const call = src.indexOf('cadJobCommands({');
  const guard = src.lastIndexOf("app.key === 'cad'", call);
  assert.ok(guard > 0 && call - guard < 200, 'cadJobCommands call is not behind an app.key === \'cad\' guard');
  assert.match(src, /path\.join\(dir, 'commands', file\)/);
  assert.equal(count(src, 'cadJobCommands('), 1);
});

test('each command holds the no-tools fallback once, after its steps and before its price line', () => {
  const line = texts.noToolsLine(JSON.parse(fs.readFileSync(path.join(root, 'apps.json'), 'utf8')).apps.find((a) => a.key === 'cad'));
  for (const { file, markdown } of commands()) {
    const text = body(markdown);
    assert.equal(count(text, line), 1, `${file}: fallback line`);
    assert.ok(text.indexOf(line) < text.indexOf(price), `${file}: the fallback comes before the price line`);
    assert.ok(text.lastIndexOf('\n3. ') < text.indexOf(line), `${file}: the fallback comes after the steps`);
  }
});
