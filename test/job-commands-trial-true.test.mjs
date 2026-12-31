// BLD-MCP-JOB-COMMANDS-TRIAL-TRUE-AND-LINKS-1226: in a real claude.ai chat (2026-12-26, plugin 1.0.13) Claude read
// "after that a licence is $179" aloud as "then it needs a licence", and, sent to a skill section a lone command does
// not carry, searched the site and gave untagged links. Each job command of the four plugins must say what really
// happens after the free count, and carry the tagged download link itself in its no-tools paragraph.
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
const pluginName = { cc: 'contenta-photo-converter', vr: 'videorecompress-studio', aive: 'contentasoft-ai-video-enhancer', cad: 'contentasoft-cad-converter' };
const keys = Object.keys(pluginName);
const count = (text, needle) => text.split(needle).length - 1;
const body = (md) => md.replace(/^---\n[\s\S]*?\n---\n/, '');
/** What the trial does after the free count, in each app's words. */
const afterFree = {
  cad: /After that you get trial exports: STEP, IGES and BREP parts are meshed at draft quality and exports carry a trial note\. A licence removes both: /,
  aive: /After that nothing stops working: full exports are watermarked and capped at 1280x720\. A licence removes both: /,
  vr: /; later ones are watermarked and cut at ten minutes\. /,
  cc: /; later ones carry a trial watermark\. /,
};
const closing = (name) => `Use the download link exactly as written when applicable. Do not search the web or the site for another link to ${name}, and never say that a licence is needed to keep using it. Stop here with no purchase offer.`;
/** The directory has no size rule for a command; this keeps each one a short page (the largest base file is under 3 KB). */
const maxBytes = 4096;

let out = null;
before(async () => {
  out = fs.mkdtempSync(path.join(os.tmpdir(), 'job-commands-trial-true-'));
  const { buildPlugins } = await import(pathToFileURL(path.join(root, 'scripts', 'build-plugins.mjs')).href);
  buildPlugins({ outRoot: out, log: () => {} });
});
after(() => { if (out) fs.rmSync(out, { recursive: true, force: true }); });

const commandsOf = (key) => {
  const dir = path.join(out, pluginName[key], 'commands');
  const files = fs.readdirSync(dir).filter((f) => f.endsWith('.md')).sort();
  assert.equal(files.length, 3, `${key}: three job commands`);
  return files.map((f) => ({ f, md: fs.readFileSync(path.join(dir, f), 'utf8') }));
};

for (const key of keys) {
  const app = appOf(key);
  const name = app.appName || app.product;
  const price = texts.priceLine(key);
  const link = texts.withMcpAttribution(app.downloadUrl, 'plugin_command');

  test(`${key}: no command says a licence follows the free count without saying what happens (criterion 1)`, () => {
    for (const { f, md } of commandsOf(key)) {
      assert.doesNotMatch(md, /after that a licence is/i, f);
      for (const sentence of body(md).split(/(?<=[.;:])\s+/)) {
        // A sentence with a free count that goes straight on to a licence.
        assert.doesNotMatch(sentence, /\b\d+\b[^.;]*\bfree\b[^.;]*\blicen[cs]e\b/i, `${f}: "${sentence}"`);
      }
    }
  });

  test(`${key}: every command says what happens after the free count, with the tagged prices link (criterion 2)`, () => {
    assert.match(price, /utm_source=mcp&utm_medium=agent/);
    for (const { f, md } of commandsOf(key)) {
      const text = body(md);
      assert.equal(count(text, price), 1, `${f}: the price line once`);
      const line = text.split('\n').find((l) => l.includes(price));
      assert.match(line, /confirmed trial only.*fallback only for missing fields/, f);
      assert.match(text, /If the app reports that this PC is registered, give no purchase offer\./, f);
      assert.match(text, /On the trial, .*price, buy link and register_license step together in one message, once\./, f);
      assert.match(text, /After purchase, use register_license with the purchase email and licence key\./, f);
      assert.doesNotMatch(text, /tell (the user|them), once and plainly/i, f);
      assert.match(line, afterFree[key], `${f}: the offer says what happens after the free count`);
      assert.ok(line.indexOf(line.match(afterFree[key])[0]) < line.indexOf(price), `${f}: what happens comes before the price`);
    }
  });

  test(`${key}: every command carries the tagged download link once, in its no-tools paragraph, with the closing clauses (criterion 3)`, () => {
    assert.match(link, /utm_source=mcp&utm_medium=agent&utm_campaign=plugin_command$/);
    for (const { f, md } of commandsOf(key)) {
      const text = body(md);
      assert.equal(count(text, 'utm_campaign=plugin_command'), 1, `${f}: one plugin_command link`);
      assert.equal(count(text, link), 1, `${f}: the download link itself`);
      const para = text.split('\n\n').find((p) => p.includes(link));
      assert.match(para, /^If none of the tools named above is in your tool list /, `${f}: the link is in the no-tools paragraph`);
      assert.ok(para.includes(`do not pretend that ${name} ran`), `${f}: do not pretend`);
      assert.ok(para.includes('call `get_started` if it is in the list'), `${f}: get_started`);
      assert.doesNotMatch(para, /buy\.php|give .*prices link/i, f);
      assert.ok(para.includes(closing(name)), `${f}: the approved closing sentence`);
      assert.match(para, /no Windows PC[^.]*no link/, `${f}: no link for a person without a Windows PC`);
      assert.doesNotMatch(para, /skill's section/, `${f}: a lone command has no skill section to point to`);
    }
  });

  test(`${key}: no command names the 3-a-day rule, a Mac or Linux version, or a 30-day trial; each stays short (criteria 4, 5)`, () => {
    for (const { f, md } of commandsOf(key)) {
      assert.doesNotMatch(md, /\b(3|three)\b[^.\n]*\b(a|per) day\b/i, f);
      assert.doesNotMatch(md, /\b(Mac|macOS|Linux)\b[^.\n]*\bversion\b|\bversion\b[^.\n]*\b(Mac|macOS|Linux)\b/i, f);
      assert.doesNotMatch(md, /30-day/i, f);
      assert.ok(Buffer.byteLength(md) < maxBytes, `${f}: ${Buffer.byteLength(md)} bytes`);
    }
  });
}
