import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { stubPs1 } from '../scripts/launchers.mjs';

const require = createRequire(import.meta.url);
const { apps, version } = require('../apps.json');
const read = (file) => readFileSync(new URL('../' + file, import.meta.url), 'utf8');
const prompts = 'Windows may ask you to accept the Store terms, and may ask for a Microsoft account. If it does and you prefer not to, use the download page instead.';
const installed = 'The app is installed. If its tools do not appear, start a new session; in Cowork always start a new session.';
const overclaim = /available in this chat|then become available|tools (?:will |should )?(?:appear|show up) (?:now|automatically|immediately)|without (?:a )?(?:new session|restart)|restart the AI client|Running it also accepts/i;

for (const app of apps) {
  const dir = 'packages/' + app.package.split('/').pop();
  const launcher = require('../' + dir + '/index.js');
  const script = stubPs1(app, version);
  // Inspect the generated strings without running PowerShell. The one-step tests also
  // compare the live stub replies with Node using a stand-in MCP server on Windows.
  const stub = (name) => script.split('\n').find(line => line.startsWith('$' + name + 'Text = '));
  const broken = launcher.getStartedText('win32', { exe: app.exe, error: 'EACCES' });
  const replies = {
    Node: [
      launcher.getStartedText('win32'),
      launcher.getStartedText('win32', null, app.exe, true),
      launcher.getStartedText('win32', null, app.exe, false),
      broken,
    ],
    'stub.ps1': [stub('missing'), stub('handedOver'), stub('installed')],
  };

  for (const [name, [missing, ...found]] of Object.entries(replies)) {
    test(app.key + ' ' + name + ' warns about prompts after the Store line and before the download', () => {
      const line = launcher.installCommand();
      assert.ok(line && missing.includes(line));
      assert.equal(missing.split(prompts).length, 2, 'expected the approved Store warning once');
      assert.ok(missing.indexOf(line) < missing.indexOf(prompts));
      assert.ok(missing.indexOf(prompts) < missing.indexOf(launcher.withAttribution(app.downloadUrl)));
    });

    test(app.key + ' ' + name + ' gives the same session advice whenever the app is found', () => {
      for (const text of found) {
        assert.ok(text.includes(installed), 'expected the approved new-session advice');
        assert.ok(!text.includes(prompts));
      }
    });

    test(app.key + ' ' + name + ' promises neither automatic tool refresh nor automatic consent', () => {
      for (const text of [missing, ...found]) assert.doesNotMatch(text, overclaim);
    });
  }

  test(app.key + ' package matches the launcher and holds the install line for a clean PC run', () => {
    assert.equal(read(dir + '/index.js'), read('src/launcher.js'));
    const note = read(dir + '/RELEASE.md');
    assert.ok(note.includes('The install line goes live only when the table in [the clean PC record](../../docs/install-line-clean-pc.md) has a completed, passing row for this app.'));
    const record = read('docs/install-line-clean-pc.md');
    const row = '| ' + (app.appName || app.product) + ' |';
    assert.ok(record.includes(row + ' `' + launcher.installCommand() + '` |'));
    assert.ok(record.split('## Results\n')[1]?.includes(row), 'missing results row for ' + app.key);
  });
}
