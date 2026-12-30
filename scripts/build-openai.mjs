// Generates the OpenAI plugin packages (ChatGPT + Codex plugin directory) from apps.json, two per app, each as
// dist/<variant>/<name>/ plus dist/<variant>/<name>.zip (package contents at the ZIP root). Portable Agent
// Plugins format: root plugin.json + extensions.com.openai.interface for the listing, skills/<skill>/SKILL.md,
// assets/.
//   dist/openai/          skills-only. The directory stopped taking new skills-only submissions (2026-10-18).
//   dist/openai-desktop/  desktop-only (developers.openai.com/plugins/deploy/desktop-only): the skill plus the
//                         app's local MCP server through the same server/ launchers as the Claude plugins, and
//                         requires_local_executor. Installs from the ChatGPT desktop app only; local MCP
//                         submissions need an allowlisted organization.
// Run `npm run openai`, then upload each ZIP at https://platform.openai.com/plugins.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { desktopWindow, cadFormats } from './texts.mjs';
import { writeCrlf, launchCmd, stubPs1 } from './launchers.mjs';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const contenta = path.resolve(root, '..');
const { version, apps } = JSON.parse(fs.readFileSync(path.join(root, 'apps.json'), 'utf8'));
const license = fs.readFileSync(path.join(root, 'LICENSE'), 'utf8');

// Listing copy: displayName <= 30, shortDescription <= 30, prompts <= 128 characters (OpenAI limits).
const listing = {
  cc: {
    name: 'contenta-photo-converter', skill: 'contenta-image-processing', icon: 'docs/brand/contenta-converter/contenta-converter-logo-1024.png',
    short: 'Batch convert images locally',
    category: 'Creativity',
    supportUrl: 'https://www.contenta-converter.com/support.php',
    purpose: 'Convert, resize, watermark and tag whole folders of images (camera RAW, HEIC, AVIF, PSD, PDF and 100+ formats) on your Windows PC.',
    prompts: [
      'Convert every HEIC photo in this folder to JPG at 2000 px wide.',
      'Split this 20-page scanned PDF into one PNG per page.',
      'Resize these product photos to 1000x1000 for my shop and add a watermark.',
    ],
  },
  vr: {
    name: 'videorecompress-studio', skill: 'contenta-video', icon: 'docs/brand/videorecompress/videorecompress-logo-1024.png',
    short: 'Shrink video files locally',
    category: 'Productivity',
    supportUrl: 'https://www.contenta-software.com/videorecompress/support.php',
    purpose: 'Shrink video files and free up disk space by recompressing them to H.265 or AV1 on your Windows PC, one file or a whole folder.',
    prompts: [
      'Compress all videos in this folder to H.265 and tell me how much space I saved.',
      'Make this video small enough to send on WhatsApp.',
      'Estimate how much smaller my phone videos get with AV1.',
    ],
  },
  aive: {
    name: 'contentasoft-ai-video-enhancer', skill: 'contenta-video-enhancer', icon: 'docs/app-icons-512/aive_icon_512.png',
    short: 'Upscale and fix videos locally',
    category: 'Creativity',
    supportUrl: 'https://www.contenta-software.com/aivideoenhancer/support.php',
    purpose: 'Upscale, stabilize, denoise and smooth videos on your Windows PC with your NVIDIA RTX GPU.',
    prompts: [
      'Upscale this old 480p family video to 1080p and reduce the noise.',
      'Stabilize this shaky drone clip and raise it to 60 fps.',
      'Pull 12 still frames from this video as thumbnails.',
    ],
  },
  cad: {
    name: 'contentasoft-cad-converter', skill: 'contenta-cad', icon: 'docs/app-icons-512/cad_icon_512.png',
    // The directory holds generic dictionary names; the product name alone is three common words.
    displayName: 'ContentaSoft 3D CAD Converter',
    short: 'Convert CAD and 3D files',
    category: 'Creativity',
    supportUrl: 'https://www.contenta-software.com/3dcadconverter/support.php',
    purpose: 'Turn STEP and IGES parts into GLB, 3MF, STL or STEP files for your customers, a whole folder at a time and at true size, on your Windows PC.',
    prompts: [
      'Convert every STEP file in this folder to GLB so my customer can view the parts in a browser.',
      'What are the overall dimensions of this STEP assembly, in millimetres?',
      'Convert these IGES files from our supplier to STEP.',
    ],
  },
};

// The directory's rules (developers.openai.com/plugins/plugin-guidelines) allow saying that a feature is
// not in the user's plan, but not freemium upsells, upgrade promotion or collecting credentials. The public
// skills say more than that (newsletter bonus, the register command, "prints Buy:"), so each OpenAI copy
// gets a neutral limit sentence instead of the Trial paragraph and loses the licence-key commands.
// Every edit must match exactly once: a skill that changes upstream fails the build instead of shipping
// the old wording.
const NO_KEYS = ' Licence keys are entered in the app, never through the agent.';
const openaiEdits = {
  cc: [
    [/^contenta ai-transform (.*?)# needs GEMINI_API_KEY$/m, 'contenta ai-transform $1# needs GEMINI_API_KEY set on this PC by the user; never ask for the key'],
    [/^contenta register <email> <key>\n/m, ''],
    [/^- Trial: .*$/m, '- Without a licence nothing is limited in time: the first 10 outputs on this computer are clean, later ones carry a watermark, and PDF albums, merged PDFs and slideshows always do. `contenta status --json` shows how many clean outputs are left (`license.freeFilesRemaining`); before a batch, check it and tell the user up front how many of the files will come out clean and that the rest will carry a watermark.' + NO_KEYS],
  ],
  vr: [
    [/^videorecompress register <email> <key>\n/m, ''],
    [/^- Trial: .*$/m, '- Without a licence nothing is limited in time: the first 10 files on this computer are unrestricted, later files are watermarked and cut at 10 minutes. Before a batch, check `videorecompress status --json` (`license.freeFilesRemaining`) and tell the user up front how many of the videos will come out clean and that the rest will be watermarked and cut at 10 minutes.' + NO_KEYS],
  ],
  aive: [
    [/ `aivideoenhancer register <email> <key>` registers a license key\./, ''],
    [/^- Trial: .*$/m, '- Without a licence nothing is limited in time: the first 5 full exports on this computer are full resolution without a watermark, later output is watermarked and capped at 1280x720. A remix render and an upscaled frame extraction each count as one export; `--clip` makes clean 10-second clips. Before a batch or a long job, run `aivideoenhancer status --json` (`license.freeFilesRemaining` is the full exports left) and tell the user up front how many are left and that later ones will be watermarked and capped at 1280x720.' + NO_KEYS],
  ],
  cad: [
    [/^cadconvert register <email> <key>.*\n/m, ''],
    [/^- Trial: .*$/m, '- Without a licence nothing is limited in time: 10 conversions at full quality. After that 3 trial exports a day are written; a file past them is left out (`trialLeftOut`, exit code 4). In a trial export, STEP/IGES/BREP to a mesh format is meshed at `draft` whatever `--quality` says, and every export carries a trial note (FBX gets draft only). Before a batch, convert one of its files with `convert --json`; when the result has `trialExport: true`, tell the user before converting the rest that STEP/IGES/BREP parts will be meshed at draft quality and carry a trial note.' + NO_KEYS],
  ],
};
const forOpenAI = (skill, key, desktop) => {
  for (const [re, to] of openaiEdits[key]) {
    if ((skill.match(new RegExp(re.source, re.flags.replace('g', '') + 'g')) || []).length !== 1) throw new Error(`${key}: expected exactly one match for ${re}`);
    skill = skill.replace(re, to);
  }
  const left = skill.match(/register <|register -k|newsletter|Buy:|^- Trial:/m);
  if (left) throw new Error(`${key}: OpenAI skill still contains "${left[0]}"`);
  // Codex on Windows runs PowerShell (learn.chatgpt.com/docs/windows/windows-app), so the examples are
  // PowerShell here: forward-slash paths work there too, but PowerShell expands no globs and has no /dev/null.
  skill = skill.replace(/```bash/g, '```powershell')
    .replace(/ \.\/photos\/\*\.jpg /g, ' (Get-ChildItem ./photos/*.jpg).FullName ')
    .replace(/2>\/dev\/null/g, '2>$null')
    .replace(/^- The examples are for Git Bash.*$/m, '- The examples are PowerShell, which Codex uses on Windows; forward-slash paths work there. In bash (WSL, Git Bash) write `./photos/*.jpg` instead of the `Get-ChildItem` form, since bash expands the glob itself.');
  // The MCP-first rule is for the plugin channels with MCP: the desktop-only package has one, skills-only has not.
  if ((skill.match(/^- \*\*MCP first:\*\*.*\n/gm) || []).length !== 1) throw new Error(`${key}: expected one MCP first line`);
  if (!desktop) skill = skill.replace(/^- \*\*MCP first:\*\*.*\n/m, '');
  // Codex reads only name and description from the frontmatter; allowed-tools is a Claude Code field.
  skill = skill.replace(/^allowed-tools:.*\n/m, '');
  return skill;
};

/**
 * Writes `dir` as a ZIP with the package contents at the archive root. Done here instead of with
 * PowerShell's Compress-Archive, which wrote backslash entry names under Windows PowerShell 5.1 (the
 * directory requires forward slashes) and skipped a file another process held open without failing.
 * Entry names use forward slashes and are sorted; the timestamp is fixed, so the same input gives the
 * same bytes. A file that cannot be read throws. Returns the entry names.
 */
function writeZip(zipPath, dir) {
  const names = [];
  const walk = (rel) => {
    for (const e of fs.readdirSync(path.join(dir, rel), { withFileTypes: true })) {
      const child = rel ? `${rel}/${e.name}` : e.name;
      if (e.isDirectory()) walk(child); else names.push(child);
    }
  };
  walk('');
  names.sort();
  const DOS_DATE = ((2026 - 1980) << 9) | (1 << 5) | 1; // 2026-01-01
  const UTF8 = 0x0800, DEFLATE = 8, VERSION = 20;
  const chunks = [];
  const central = [];
  let offset = 0;
  for (const name of names) {
    const data = fs.readFileSync(path.join(dir, name));
    const packed = zlib.deflateRawSync(data, { level: 9 });
    const nameBytes = Buffer.from(name, 'utf8');
    const crc = zlib.crc32(data);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(VERSION, 4); local.writeUInt16LE(UTF8, 6);
    local.writeUInt16LE(DEFLATE, 8); local.writeUInt16LE(0, 10); local.writeUInt16LE(DOS_DATE, 12);
    local.writeUInt32LE(crc, 14); local.writeUInt32LE(packed.length, 18); local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(nameBytes.length, 26); local.writeUInt16LE(0, 28);
    const head = Buffer.alloc(46);
    head.writeUInt32LE(0x02014b50, 0); head.writeUInt16LE(VERSION, 4); head.writeUInt16LE(VERSION, 6);
    head.writeUInt16LE(UTF8, 8); head.writeUInt16LE(DEFLATE, 10); head.writeUInt16LE(0, 12); head.writeUInt16LE(DOS_DATE, 14);
    head.writeUInt32LE(crc, 16); head.writeUInt32LE(packed.length, 20); head.writeUInt32LE(data.length, 24);
    head.writeUInt16LE(nameBytes.length, 28); head.writeUInt32LE(offset, 42);
    central.push(head, nameBytes);
    chunks.push(local, nameBytes, packed);
    offset += local.length + nameBytes.length + packed.length;
  }
  const centralSize = central.reduce((n, b) => n + b.length, 0);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(names.length, 8); end.writeUInt16LE(names.length, 10);
  end.writeUInt32LE(centralSize, 12); end.writeUInt32LE(offset, 16);
  fs.writeFileSync(zipPath, Buffer.concat([...chunks, ...central, end]));
  return names;
}

const termsUrl = (app) => app.privacyUrl.replace('privacy.php', 'terms.php');
const write = (file, data) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, data); };

for (const desktop of [false, true]) {
const out = path.join(root, 'dist', desktop ? 'openai-desktop' : 'openai');
fs.rmSync(out, { recursive: true, force: true });
for (const app of apps) {
  const l = listing[app.key];
  const cli = app.exe.replace('.exe', '');
  const appName = app.appName || app.product; // the installed app's name where the listing name differs
  const displayName = l.displayName || app.product;
  for (const [k, v] of [['short', l.short], ['displayName', displayName]]) if (v.length > 30) throw new Error(`${app.key} ${k} > 30: ${v}`);
  for (const p of l.prompts) if (p.length > 128) throw new Error(`${app.key} prompt > 128: ${p}`);
  const dir = path.join(out, l.name);

  const icon = fs.readFileSync(path.join(contenta, l.icon));
  write(path.join(dir, 'assets', 'icon.png'), icon);
  write(path.join(dir, 'assets', 'logo.png'), icon);

  // The skill drives the app's CLI. Codex runs it on the user's PC; ChatGPT on the web cannot run local
  // programs, so the skills-only skill says so up front instead of failing. The desktop-only package runs on
  // the user's PC with the app's MCP tools.
  const skill = forOpenAI(fs.readFileSync(path.join(contenta, 'ContentaSoft', 'skills', l.skill, 'SKILL.md'), 'utf8').replace(/\r\n/g, '\n'), app.key, desktop);
  const end = skill.indexOf('\n---', 4) + 4;
  const note = desktop
    ? `\n\n> **Requires ${appName} installed on this Windows PC** (download: ${app.downloadUrl}). This plugin's MCP` +
      ` server \`${app.serverName}\` runs the app's own tools on the user's computer; when the app is missing it offers one` +
      ` tool, \`get_started\`, with the download link. The commands below run the app's command-line tool for what the` +
      ` MCP tools do not cover (in PowerShell on Windows; the examples are written for it).\n`
    : `\n\n> **Requires ${appName} installed on this Windows PC** (download: ${app.downloadUrl}).` +
      ` The commands below run the app's command-line tool on the user's own computer, so they work in Codex and other` +
      ` local agents (Codex on Windows runs them in PowerShell; the examples are written for it). In ChatGPT, which` +
      ` cannot run programs on the user's computer, use this skill to choose the right command and give it to the user` +
      ` to run. Codex can also use the app's MCP tools: \`codex mcp add ${app.serverName} -- ${cli} serve\`.\n`;
  write(path.join(dir, 'skills', l.skill, 'SKILL.md'), skill.slice(0, end) + note + skill.slice(end));
  write(path.join(dir, 'LICENSE'), license);

  // Desktop-only: the app's own MCP server, started by the same launchers as the Claude plugins (cmd.exe only
  // when the app is installed; else the Node launcher, else the PowerShell get_started stub).
  if (desktop) {
    const pkgDir = path.join(root, 'packages', app.package.split('/')[1]);
    for (const f of ['index.js', 'app.json', 'package.json']) {
      write(path.join(dir, 'server', f), fs.readFileSync(path.join(pkgDir, f), 'utf8').replace(/\r\n/g, '\n'));
    }
    writeCrlf(path.join(dir, 'server', 'launch.cmd'), launchCmd(app, cli, 'ChatGPT desktop plugin'));
    write(path.join(dir, 'server', 'stub.ps1'), stubPs1(app, version, 'ChatGPT desktop plugin'));
    write(path.join(dir, 'mcp.json'), JSON.stringify({
      $schema: 'https://agent-plugins.org/schemas/1.0.0/mcp.schema.json',
      mcpServers: {
        [app.serverName]: { type: 'stdio', command: 'cmd', args: ['/c', '${PLUGIN_ROOT}/server/launch.cmd'], cwd: '${PLUGIN_ROOT}' },
      },
    }, null, 2) + '\n');
  }

  write(path.join(dir, 'plugin.json'), JSON.stringify({
    $schema: 'https://agent-plugins.org/schemas/1.0.0/plugin.schema.json',
    name: l.name,
    version,
    description: `${app.product} for Windows: ${app.summary}, on local files.`,
    author: { name: 'ContentaSoft AB', url: 'https://www.contenta-software.com/' },
    homepage: app.websiteUrl,
    repository: 'https://github.com/contentasoftware/mcp-launcher',
    license: 'MIT',
    keywords: [...new Set(['windows', 'batch', 'local', ...app.summary.split(/[ ,/]+/).map((w) => w.toLowerCase()).filter((w) => w.length > 3 && !['with', 'from', 'that', 'this', 'your', 'into'].includes(w))])].slice(0, 7),
    extensions: {
      'com.openai': {
        interface: {
          displayName,
          shortDescription: l.short,
          longDescription:
            (desktop
              ? `${l.purpose} ${appName} is a Windows desktop app for ${app.summary}; this plugin connects the agent to ` +
                `the app's own tools on your PC, so you ask in plain words and the work runs on your own computer, on your ` +
                `own files. The app sends usage statistics and crash reports to ContentaSoft, never your files; turn them off ` +
                `in the app's Settings, Privacy.${app.key === 'cc' ? ' ai_transform sends the image to Google Gemini with your own Gemini API key.' : ''} It needs ${appName} installed (${app.downloadUrl}). ${desktopWindow(appName)}`
              : `${l.purpose} ${appName} is a Windows desktop app for ${app.summary}; this skill teaches the agent its ` +
                `command-line tool (${cli}), so you ask in plain words and the work runs on your own PC, ` +
                `on your own files. The app sends usage statistics and crash reports to ContentaSoft, never your files; turn them off ` +
                `in the app's Settings, Privacy.${app.key === 'cc' ? ' ai_transform sends the image to Google Gemini with your own Gemini API key.' : ''} It needs ${appName} installed (${app.downloadUrl}). In Codex the ` +
                `agent runs the commands for you; in ChatGPT it tells you which command to run. ${desktopWindow(appName)}`) +
            `${app.key === 'cad' ? ` ${cadFormats.native}` : ''} Support: bruno@contenta-software.com`,
          developerName: 'ContentaSoft AB',
          category: l.category,
          websiteURL: app.websiteUrl,
          // https only (the dashboard rejects mailto:); AIVE and CAD have no support page, so their contact is in the text.
          ...(l.supportUrl ? { supportURL: l.supportUrl } : {}),
          privacyPolicyURL: app.privacyUrl,
          termsOfServiceURL: termsUrl(app),
          defaultPrompt: l.prompts,
          composerIcon: './assets/icon.png',
          logo: './assets/logo.png',
        },
        ...(desktop ? { requires_local_executor: true } : {}),
      },
    },
  }, null, 2) + '\n');

  // The directory forbids pricing, trial and promotion text in the listing (the skill's neutral limit
  // sentence is checked in forOpenAI).
  const listingText = fs.readFileSync(path.join(dir, 'plugin.json'), 'utf8');
  const promo = listingText.match(/\$\d|subscription|free trial|buy\.php|one-time|discount/i);
  if (promo) throw new Error(`${l.name}: OpenAI listing contains "${promo[0]}"`);

  const zip = path.join(out, `${l.name}.zip`);
  const entries = writeZip(zip, dir);
  const needed = ['plugin.json', 'LICENSE', `skills/${l.skill}/SKILL.md`, 'assets/icon.png', 'assets/logo.png',
    ...(desktop ? ['mcp.json', 'server/launch.cmd', 'server/stub.ps1', 'server/index.js', 'server/app.json'] : [])];
  for (const need of needed) {
    if (!entries.includes(need)) throw new Error(`${l.name}.zip is missing ${need}`);
  }
  console.log(`openai${desktop ? '-desktop' : ''} package ${l.name} -> ${zip} (${fs.statSync(zip).size} bytes, ${entries.length} files)`);
}
}
