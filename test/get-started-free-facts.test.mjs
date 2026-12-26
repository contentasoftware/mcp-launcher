import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { trial, trialTail } from '../scripts/texts.mjs';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const require = createRequire(import.meta.url);

// Derive the expected missing-app trial line from texts.mjs (single source of truth).
function expectedTrial(key) {
  const withoutStatus = trial[key]
    .replace(/ `[^`]+ status` shows [^.;]+; ([a-z])/, (_, ch) => ` ${ch.toUpperCase()}`)
    .replace(/ `[^`]+ status` shows [^.;]+\./, '');
  return `${withoutStatus} ${trialTail}`;
}

const PACKAGES = [
  {
    dir: 'contenta-photo-converter-mcp',
    appKey: 'cc',
    freePattern: /first 10 outputs per PC/i,
    statusClause: 'contenta status',
    downloadUrl: 'https://www.contenta-converter.com/download.php?utm_source=mcp&utm_medium=agent&utm_campaign=launcher',
    campaign: 'launcher',
    sharedLauncher: true,
    beforeHeader: 'To set it up:',
  },
  {
    dir: 'videorecompress-mcp',
    appKey: 'vr',
    freePattern: /first 10 files per PC/i,
    statusClause: 'videorecompress status',
    downloadUrl: 'https://www.contenta-software.com/videorecompress/download.php?utm_source=mcp&utm_medium=agent&utm_campaign=launcher',
    campaign: 'launcher',
    sharedLauncher: true,
    beforeHeader: 'To set it up:',
  },
  {
    dir: 'ai-video-enhancer-mcp',
    appKey: 'aive',
    freePattern: /first 5 full exports per PC.*10-second clips.*stay free/i,
    statusClause: 'aivideoenhancer status',
    downloadUrl: 'https://www.contenta-software.com/aivideoenhancer/download.php?utm_source=mcp&utm_medium=agent&utm_campaign=launcher',
    campaign: 'launcher',
    sharedLauncher: true,
    beforeHeader: 'To set it up:',
  },
  {
    dir: 'cad-converter-mcp',
    appKey: 'cad',
    freePattern: /first 10 conversions per PC/i,
    statusClause: 'cadconvert status',
    downloadUrl: 'https://www.contenta-software.com/3dcadconverter/download.php?utm_source=mcp&utm_medium=agent&utm_campaign=launcher',
    campaign: 'launcher',
    sharedLauncher: true,
    beforeHeader: 'To set it up:',
  },
  {
    dir: 'step-to-web-glb',
    appKey: 'cad',
    freePattern: /first 10 conversions per PC/i,
    statusClause: 'cadconvert status',
    downloadUrl: 'https://www.contenta-software.com/3dcadconverter/download.php?utm_source=mcp&utm_medium=agent&utm_campaign=launcher',
    campaign: 'launcher',
    sharedLauncher: true,
    beforeHeader: 'To set it up:',
  },
  {
    dir: 'qrp-to-pdf',
    appKey: 'cc',
    freePattern: /first 10 outputs per PC/i,
    statusClause: 'contenta status',
    downloadUrl: 'https://www.contenta-converter.com/download.php?utm_source=mcp&utm_medium=agent&utm_campaign=qrp-to-pdf',
    campaign: 'qrp-to-pdf',
    sharedLauncher: true,
    beforeHeader: 'To set it up:',
  },
  {
    dir: 'rescue-old-tape',
    appKey: 'aive',
    freePattern: /first 5 full exports per PC.*10-second clips.*stay free/i,
    statusClause: 'aivideoenhancer status',
    downloadUrl: 'https://www.contenta-software.com/aivideoenhancer/download.php?utm_source=mcp&utm_medium=agent&utm_campaign=rescue-old-tape',
    campaign: 'rescue-old-tape',
    sharedLauncher: false,
    beforeHeader: 'Install AI Video Enhancer Studio',
  },
];

async function callMissingAppStub(pkgDir) {
  const emptyDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mcpl-free-facts-'));
  const env = {
    CONTENTA_INTERNAL: '1',
    SystemRoot: process.env.SystemRoot || 'C:\\Windows',
    LOCALAPPDATA: emptyDir,
    APPDATA: emptyDir,
    USERPROFILE: emptyDir,
    ProgramFiles: emptyDir,
    ProgramW6432: emptyDir,
    'ProgramFiles(x86)': emptyDir,
    PATH: '',
  };
  const requests = [
    { jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-11-25', capabilities: {}, clientInfo: { name: 'test', version: '0.0.0' } } },
    { jsonrpc: '2.0', method: 'notifications/initialized' },
    { jsonrpc: '2.0', id: 2, method: 'tools/list' },
    { jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'get_started', arguments: {} } },
  ];
  try {
    const { code, stdout, stderr } = await new Promise((resolve, reject) => {
      const child = spawn(process.execPath, [path.join(pkgDir, 'index.js')], { env, stdio: ['pipe', 'pipe', 'pipe'] });
      let out = '';
      let err = '';
      child.stdout.on('data', (chunk) => { out += chunk; });
      child.stderr.on('data', (chunk) => { err += chunk; });
      child.on('error', reject);
      child.on('close', (exitCode) => resolve({ code: exitCode, stdout: out, stderr: err }));
      child.stdin.end(requests.map((r) => JSON.stringify(r)).join('\n') + '\n');
    });
    assert.equal(code, 0, `${path.basename(pkgDir)} exited ${code}: ${stderr}`);
    const messages = stdout.trim().split(/\r?\n/).map((line) => JSON.parse(line));
    return {
      tools: messages.find((m) => m.id === 2)?.result?.tools || [],
      text: messages.find((m) => m.id === 3)?.result?.content?.[0]?.text || '',
    };
  } finally {
    fs.rmSync(emptyDir, { recursive: true, force: true });
  }
}

for (const spec of PACKAGES) {
  test(`${spec.dir}: missing app get_started states free facts, no end date, assistant instruction, and full UTM link`, async () => {
    const pkgDir = path.join(root, 'packages', spec.dir);
    const appJson = JSON.parse(fs.readFileSync(path.join(pkgDir, 'app.json'), 'utf8'));
    const wantTrial = expectedTrial(spec.appKey);

    assert.equal(appJson.trial, wantTrial, `${spec.dir}/app.json must carry the derived trial text from scripts/texts.mjs`);

    const { tools, text } = await callMissingAppStub(pkgDir);
    assert.equal(tools.length, 1);
    assert.equal(tools[0].name, 'get_started');
    assert.match(tools[0].description, /free trial, no end date/, `${spec.dir} get_started description must mention "free trial, no end date"`);

    if (process.platform === 'win32') {
      assert.ok(text.includes(wantTrial), `${spec.dir} get_started must include exact trial text:\n${text}`);
      assert.match(text, spec.freePattern, `${spec.dir} get_started must name free allowance`);
      assert.match(text, /no end date/i, `${spec.dir} get_started must say no end date`);
      assert.ok(text.includes(trialTail), `${spec.dir} get_started must include trialTail`);
      assert.ok(!text.includes(spec.statusClause), `${spec.dir} get_started must omit status command when not installed`);

      // Trial line appears before setup steps, with a line telling the assistant to share it and keep the link unchanged.
      const trialIdx = text.indexOf(wantTrial);
      const headerIdx = text.indexOf(spec.beforeHeader);
      assert.ok(trialIdx > 0, `${spec.dir} trial text must appear after the first paragraph`);
      assert.ok(trialIdx < headerIdx, `${spec.dir} trial text must appear before "${spec.beforeHeader}"`);
      const between = text.slice(trialIdx + wantTrial.length, headerIdx);
      assert.match(between, /Tell the user/i, `${spec.dir} must ask the assistant to tell the user`);
      assert.match(between, /unchanged/i, `${spec.dir} must ask the assistant to pass the link on unchanged`);

      // Download URL stands intact on one line with all three UTM tags.
      const linkLine = text.split('\n').find((line) => line.includes(spec.downloadUrl));
      assert.ok(linkLine, `${spec.dir} download link must appear intact on one line: ${spec.downloadUrl}`);
      const urlMatch = linkLine.match(/https?:\/\/\S+/);
      assert.ok(urlMatch, `${spec.dir} download link line must contain a URL`);
      const parsed = new URL(urlMatch[0]);
      assert.equal(parsed.searchParams.get('utm_source'), 'mcp');
      assert.equal(parsed.searchParams.get('utm_medium'), 'agent');
      assert.equal(parsed.searchParams.get('utm_campaign'), spec.campaign);

      // No false claims.
      assert.doesNotMatch(text, /30-day trial/i);
      assert.doesNotMatch(text, /\b(macOS|Mac|Linux)\b/i);
    } else {
      assert.match(text, /Windows 10 and 11 only/);
    }
  });
}

test('non-Windows, cannot-start, and newly-installed texts stay unchanged without trial wording', () => {
  for (const spec of PACKAGES) {
    const pkgDir = path.join(root, 'packages', spec.dir);
    const mod = require(path.join(pkgDir, 'index.js'));
    const wantTrial = expectedTrial(spec.appKey);

    if (spec.sharedLauncher) {
      for (const platform of ['darwin', 'linux']) {
        const text = mod.getStartedText(platform);
        assert.match(text, /Windows 10 and 11 only/);
        assert.ok(!text.includes(wantTrial), `${spec.dir} ${platform} text must not include trial text`);
        assert.doesNotMatch(text, /no end date/i);
      }

      const cannotStart = mod.getStartedText('win32', { exe: 'C:\\x\\app.exe', error: 'EACCES' });
      assert.match(cannotStart, /could not be started/);
      assert.ok(!cannotStart.includes(wantTrial), `${spec.dir} cannot-start text must not include trial text`);
      assert.doesNotMatch(cannotStart, /no end date/i);

      for (const handedOver of [false, true]) {
        const installed = mod.getStartedText('win32', null, 'C:\\x\\app.exe', handedOver);
        assert.match(installed, /The app is installed/);
        assert.ok(!installed.includes(wantTrial), `${spec.dir} newly-installed text must not include trial text`);
        assert.doesNotMatch(installed, /no end date/i);
      }
    } else {
      const nonWin = mod.missingBinaryMessage('darwin');
      assert.match(nonWin, /Windows 10 and 11 only/);
      assert.ok(!nonWin.includes(wantTrial), `${spec.dir} darwin text must not include trial text`);
      assert.doesNotMatch(nonWin, /no end date/i);
    }
  }
});

test('trial sentences live only in scripts/texts.mjs and are not duplicated in src/launcher.js', () => {
  const launcherSrc = fs.readFileSync(path.join(root, 'src', 'launcher.js'), 'utf8');
  for (const [key, sentence] of Object.entries(trial)) {
    assert.ok(!launcherSrc.includes(sentence), `src/launcher.js must not duplicate trial.${key}`);
    assert.ok(!launcherSrc.includes(expectedTrial(key)), `src/launcher.js must not duplicate derived trial.${key}`);
  }
  assert.ok(!launcherSrc.includes(trialTail), 'src/launcher.js must not duplicate trialTail');
  assert.ok(!launcherSrc.includes('first 10 outputs'), 'src/launcher.js must not hardcode CC trial count');
  assert.ok(!launcherSrc.includes('first 10 files'), 'src/launcher.js must not hardcode VR trial count');
  assert.ok(!launcherSrc.includes('first 5 full exports'), 'src/launcher.js must not hardcode AIVE trial count');
  assert.ok(!launcherSrc.includes('first 10 conversions'), 'src/launcher.js must not hardcode CAD trial count');
});
