// Generates the four Claude plugin bundles (one per app) from apps.json into
// D:\Contenta\Tools\mcp-plugins\<plugin>\ — each folder is its own git repo, submitted to the
// Claude directory as a plugin bundle (plugin at the repo root). Skills are copied from the public
// docs repo (ContentaSoft/skills/<skill>/SKILL.md). Run `npm run plugins`, then
// `claude plugin validate <folder>` for each. `node scripts/build-plugins.mjs --out <folder>` (or
// buildPlugins({ outRoot }) from a test) generates somewhere else.
//
// Each repo is also its own one-plugin marketplace (.claude-plugin/marketplace.json with source "./"),
// because Claude Code can only install from a marketplace: a user types
//   /plugin marketplace add contentasoftware/<repo>   then   /plugin install <plugin>@<repo>
// The marketplace name is the repository name, so the two commands read naturally.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { writeCrlf, launchCmd, stubPs1, toolFilterPs1 } from './launchers.mjs';
import { toolsRoot, trial, trialTail, afterBuyingLine, repoName, claudeInstall, askExamples, audience, desktopWindow, priceLine, developer, telemetrySwitch, localWork, cadFormats, priceNotes, reference, withMcpAttribution, noAppSection, skillDescription, listingDescription, noToolsLine, cadJobCommands, aiveJobCommands, vrJobCommands, ccJobCommands } from './texts.mjs';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const { version, apps } = JSON.parse(fs.readFileSync(path.join(root, 'apps.json'), 'utf8'));
const license = fs.readFileSync(path.join(root, 'LICENSE'), 'utf8');
const docsSkills = path.join(toolsRoot, 'ContentaSoft', 'skills');

// Plugin names must be distinctive (directory review holds generic names), so the two apps whose
// product names are generic words carry the brand.
const plugin = {
  cc: { name: 'contenta-photo-converter', skill: 'contenta-image-processing', icon: 'docs/brand/contenta-converter/contenta-converter-logo-1024.png', hiddenTools: ['ai_transform'] },
  vr: { name: 'videorecompress-studio', skill: 'contenta-video', icon: 'docs/brand/videorecompress/videorecompress-logo-1024.png' },
  aive: { name: 'contentasoft-ai-video-enhancer', skill: 'contenta-video-enhancer', icon: 'docs/app-icons-512/aive_icon_512.png' },
  cad: { name: 'contentasoft-cad-converter', skill: 'contenta-cad', icon: 'docs/app-icons-512/cad_icon_512.png' },
};
const contenta = toolsRoot;

// The Claude directory refuses a plugin with a tool that returns an AI-generated media file (Contenta Photo Converter
// 1.0.12, 2026-12-26: ai_transform). The photo plugin leaves that tool out of every text, and its launcher runs the
// app's server through tool-filter.ps1, an allow-list of the plugin's other tools, so the tool is neither listed nor
// run even though the app (and the npm package, built from apps.json by build.mjs) keep it. The skill comes from
// the public docs repo, which keeps the CLI's ai-transform, so its lines about it are cut here; each edit must
// match exactly once.
const skillEdits = {
  cc: [
    ['contenta ai-transform <input> --prompt "..." [--output path]   # needs GEMINI_API_KEY\n', ''],
    ['contenta ai-transform <input> --remove-background [--bg-mode white|transparent|custom --bg-color #RRGGBB]\n', ''],
    [" Opt-in `ai-transform` / `ai_transform` sends the image to Google and requires the user's own `GEMINI_API_KEY`.", ''],
    [', a malformed profile, or no Gemini key; nothing was done)', ', or a malformed profile; nothing was done)'],
    ["- `ai-transform` sends the image to Google and bills the user's own Gemini key; confirm before using it. `--prompt` is required unless `--remove-background` is given.\n", ''],
    ['then output carries one, including `ai-transform` results.', 'then output carries one.'],
  ],
};
// The plugin README says the skill gives the buy link and no price, so the public skill's list price is cut here.
const listPrice = /The list price is \$\d+ one-time for a lifetime licence \(a sale on the buy page can be lower\)\. /;
const withoutPrice = (key, text) => {
  if (text.split(listPrice).length !== 2) throw new Error(`${key} skill: expected exactly one list price sentence`);
  return text.replace(listPrice, '');
};
const editSkill = (key, text) => (skillEdits[key] || []).reduce((t, [from, to]) => { // on LF text, as write() stores it
  if (t.split(from).length !== 2) throw new Error(`${key} skill: expected exactly one ${JSON.stringify(from)}`);
  return t.replace(from, () => to);
}, withoutPrice(key, text));

const write = (file, text) => {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text.replace(/\r\n/g, '\n'));
};
// In a chat where the app cannot run (claude.ai in a browser or on a phone, a cloud session, a Mac or Linux) a plugin's
// local MCP server is ignored and only its skills and commands load, so the skill gets one section for that case
// (texts.mjs noAppSection), directly before its one "## Running commands" heading. The source skill stays as it is.
const running = '\n## Running commands\n';
const withNoAppSection = (skillName, text, section) => {
  if (text.split(running).length !== 2) throw new Error(`${skillName} skill: expected exactly one "## Running commands" heading`);
  return text.replace(running, () => `\n${section}\n${running}`);
};

// The skill's description line is texts.mjs skillDescription[key] (the situations a user is in), in place of the
// source's; the rest of the skill stays as the source has it. Exactly one description line, or the build stops.
const withDescription = (skillName, text, description) => {
  if (typeof description !== 'string' || !description) throw new Error(`${skillName} skill: no skillDescription in texts.mjs`);
  const re = /^description: .*$/m;
  if ((text.match(/^---\n[\s\S]*?\n---\n/)?.[0].match(/^description: /gm) || []).length !== 1) throw new Error(`${skillName} skill: expected exactly one description line in its front matter`);
  return text.replace(re, () => `description: ${description}`);
};

// noAppHandover: false builds the plugins without that section and its README bullet (the test compares the two).
// foundAndPicked: false builds them with the texts from before BLD-MCP-PLUGIN-FOUND-AND-PICKED-1226 (the source skill's
// description, the "<product> on your Windows PC from your AI agent" listing line, commands without noToolsLine), so
// the test can show that nothing else changes and the kill rule has the old texts at hand.
export function buildPlugins({ outRoot = path.join(toolsRoot, 'mcp-plugins'), log = console.log, noAppHandover = true, foundAndPicked = true } = {}) {
for (const app of apps) {
  const p = plugin[app.key];
  const dir = path.join(outRoot, p.name);
  const cli = app.exe.replace('.exe', '');
  const appName = app.appName || app.product; // the installed app's name where the listing name differs
  const hidden = p.hiddenTools || [];
  const tools = app.tools.filter((t) => !hidden.includes(t)); // what this plugin offers
  const shown = hidden.length ? { ...app, tools } : app;
  const repo = repoName(p.name);
  const cmds = claudeInstall(p.name);
  const description = foundAndPicked ? listingDescription(app) : `${app.product} on your Windows PC from your AI agent: ${app.summary}. Runs locally on your files.`;
  const keywords = Array.isArray(app.keywords) && app.keywords.length > 0
    ? app.keywords
    : [...new Set(['windows', 'batch', 'mcp', ...app.summary.split(/[ ,/]+/).filter((w) => w.length > 3).slice(0, 5)])];

  write(path.join(dir, '.claude-plugin', 'plugin.json'), JSON.stringify({
    name: p.name,
    displayName: app.product,
    version,
    description,
    author: { name: 'ContentaSoft AB', url: 'https://www.contenta-software.com/' },
    homepage: app.websiteUrl,
    repository: `https://github.com/contentasoftware/${repo}`,
    license: 'MIT',
    keywords,
  }, null, 2) + '\n');

  // The repo is its own one-plugin marketplace: that is the only way Claude Code installs from GitHub.
  write(path.join(dir, '.claude-plugin', 'marketplace.json'), JSON.stringify({
    name: repo,
    owner: { name: 'ContentaSoft AB', url: 'https://www.contenta-software.com/' },
    description: foundAndPicked ? description : `${app.product} for AI agents on Windows: ${app.summary}.`,
    plugins: [{
      name: p.name,
      source: './',
      description,
      version,
      tags: keywords,
    }],
  }, null, 2) + '\n');

  // The Node launcher's readable source is vendored into the plugin (the same bytes as the npm package)
  // and used when Node.js exists and the app does not. The batch launcher is what the plugin runs: with the
  // app installed it needs nothing but cmd.exe; without the app and without Node it runs the PowerShell stub.
  const pkgDir = path.join(root, 'packages', app.package.split('/')[1]);
  for (const f of ['index.js', 'app.json', 'package.json']) {
    write(path.join(dir, 'server', f), fs.readFileSync(path.join(pkgDir, f), 'utf8'));
  }
  if (hidden.length) {
    // The Node launcher names the tools in get_started: the plugin's list, and no network note about a hidden tool.
    const appJson = JSON.parse(fs.readFileSync(path.join(pkgDir, 'app.json'), 'utf8'));
    appJson.tools = appJson.tools.filter((t) => !hidden.includes(t));
    if (hidden.some((t) => (appJson.networkNote || '').includes(t))) appJson.networkNote = '';
    write(path.join(dir, 'server', 'app.json'), JSON.stringify(appJson, null, 2) + '\n');
    write(path.join(dir, 'server', 'tool-filter.ps1'), toolFilterPs1(app, tools));
  }
  writeCrlf(path.join(dir, 'server', 'launch.cmd'), launchCmd(shown, cli, undefined, { toolFilter: hidden.length > 0 }));
  write(path.join(dir, 'server', 'stub.ps1'), stubPs1(shown, version));
  write(path.join(dir, '.mcp.json'), JSON.stringify({
    mcpServers: {
      [app.serverName]: { command: 'cmd', args: ['/c', '${CLAUDE_PLUGIN_ROOT}/server/launch.cmd'] },
    },
  }, null, 2) + '\n');

  // Listing icon (square PNG, 512-2048 px). The directory keeps the first icon it sees, forever.
  fs.mkdirSync(path.join(dir, '.claude-plugin'), { recursive: true });
  fs.copyFileSync(path.join(contenta, p.icon), path.join(dir, '.claude-plugin', 'icon.png'));

  // The skill pre-approves only the app's own CLI (the directory holds a bare `allowed-tools: Bash`), in both
  // shells: Claude Code on Windows often uses its PowerShell tool. Space form, as the permission docs write it;
  // `<cli>.exe` is a different first word, so it gets its own rule. The grant lasts for the turn that invokes the skill.
  const skillSrc = editSkill(app.key, fs.readFileSync(path.join(docsSkills, p.skill, 'SKILL.md'), 'utf8').replace(/\r\n/g, '\n'));
  // Plus the plugin's own MCP server: Claude Code names its tools mcp__plugin_<plugin>_<server>__<tool>, and the
  // server-level rule covers them all, so "MCP first" costs no prompt in the skill's turn either.
  const allowed = [...[cli, `${cli}.exe`].flatMap((c) => [`Bash(${c} *)`, `PowerShell(${c} *)`]),
    `mcp__plugin_${p.name}_${app.serverName}`].join(' ');
  const narrowed = skillSrc.replace(/^allowed-tools:\s*Bash\s*$/m, `allowed-tools: ${allowed}`);
  if (narrowed === skillSrc) throw new Error(`${p.skill}: no 'allowed-tools: Bash' line to narrow`);
  const described = foundAndPicked ? withDescription(p.skill, narrowed, skillDescription[app.key]) : narrowed;
  write(path.join(dir, 'skills', p.skill, 'SKILL.md'), noAppHandover ? withNoAppSection(p.skill, described, noAppSection(app)) : described);
  write(path.join(dir, 'LICENSE'), license);
  // The Claude directory's scanner refuses any line-ending rule other than eol=lf ("*.cmd text
  // eol=crlf" kept every version since 1.0.3 from being fetched). launch.cmd is written CRLF by
  // writeCrlf and stored as-is: -text, no eol setting, as the scanner asks for .cmd files.
  write(path.join(dir, '.gitattributes'), '* text=auto eol=lf\n*.cmd -text\n');

  // CAD only: three job commands (/printable-stl, /web-ready-glb, /whats-in-this-file) for first results in one step.
  const jobCommands = app.key === 'cad' ? cadJobCommands({ price: priceLine('cad'), freeCount: 10 }) : [];
  // AIVE only: three job commands (/rescue-old-tape, /steady-shaky-video, /whats-in-this-video), a free clip first.
  if (app.key === 'aive') jobCommands.push(...aiveJobCommands({ price: priceLine('aive'), freeExports: 5 }));
  // VR only: /shrink-for-sharing, /free-up-space (estimate first, batch on yes), /whats-in-this-video.
  if (app.key === 'vr') jobCommands.push(...vrJobCommands({ price: priceLine('vr'), freeCount: 10 }));
  // CC only: /email-size-photos, /folder-to-one-pdf (trial albums are always marked), /open-any-file.
  if (app.key === 'cc') jobCommands.push(...ccJobCommands({ price: priceLine('cc'), freeCount: 10 }));
  // Each command carries noToolsLine (texts.mjs) after its steps; the build with the old texts takes it out again.
  if (!foundAndPicked) for (const c of jobCommands) c.markdown = c.markdown.replace(`${noToolsLine(app)}\n\n`, '');
  for (const { file, markdown } of jobCommands) write(path.join(dir, 'commands', file), markdown);
  const commandsList = jobCommands.length ? `
## Commands

${jobCommands.map(({ file, markdown }) => `- \`/${p.name}:${file.replace(/\.md$/, '')}\`: ${markdown.match(/^description: (.*)$/m)[1]}.`).join('\n')}
` : '';

  const dev = developer[app.key];
  const sw = telemetrySwitch[app.key];
  const formats = app.key === 'cad' ? `
## Formats

- Reads ${cadFormats.read}.
- Writes ${cadFormats.write}.
- ${cadFormats.native}
` : '';
  write(path.join(dir, 'README.md'), `# ${app.product} plugin

**Windows 10/11 only.** There is no Mac or Linux version: on a Mac or Linux machine the plugin installs, but its
server cannot start.

Use **${app.product}**${appName !== app.product ? ` (the ${appName} app)` : ''} from your AI agent on your Windows PC: ${app.summary}. You ask in plain words and the
agent does the work on files on your computer. It works with any agent that runs local MCP servers: Cursor,
Claude Code, Codex, VS Code, Windsurf and others.
${audience[app.key] ? `\n${audience[app.key]}\n` : ''}
## Ask your agent

${askExamples[app.key].map((e) => `- "${e}"`).join('\n')}

${desktopWindow(appName)}

## Price and trial

- ${priceLine(app.key)}
- ${trial[app.key]} ${trialTail}
- ${afterBuyingLine(appName, cli)}

${priceNotes(app.key, appName, p.name, jobCommands, { noApp: noAppHandover })}
${formats}${commandsList}
## Install

**Claude Code** (Windows): two commands, typed inside Claude Code. This repository is its own one-plugin
marketplace, named after the repository:

\`\`\`
${cmds.marketplaceAdd}
${cmds.install}
\`\`\`

From a terminal the same is \`${cmds.cliAdd}\` and \`${cmds.cliInstall}\`.
Cowork and the Claude.ai directory: install **${app.product}** from the directory once it is listed.

**Cursor, Claude Desktop, VS Code, Codex and other MCP clients** (\`mcpServers\` JSON):
\`"${app.serverName}": { "command": "cmd", "args": ["/c", "npx", "-y", "${app.package}"] }\` (needs Node.js 18+), or,
once the app is installed, \`"${app.serverName}": { "command": "${cli}", "args": ["serve"] }\` with no Node.js at all.
Client-by-client instructions: https://www.npmjs.com/package/${app.package}

## What you need

- Windows 10 or 11 with **${appName}** installed. It has a free trial: ${withMcpAttribution(app.downloadUrl, 'plugin')}
  (if it is not installed yet, the \`get_started\` tool gives the agent the download link and the steps).
- Nothing else for the Claude Code plugin: its launcher is a Windows batch file (\`server/launch.cmd\`) that starts the
  app's own MCP server. Node.js is not required; only the \`npx\` route for other clients needs it.
- An agent that runs on that computer. Browser chat apps cannot start local programs, so they cannot use these
  tools.

## What is included

- **MCP server** \`${app.serverName}\` with the tools ${tools.map((t) => `\`${t}\``).join(', ')}. Each tool
  says whether it only reads files, writes new files, may overwrite files, or uses the internet.
- **Skill** \`${p.skill}\`: how and when the agent should use those tools and the \`${cli}\` command line.${jobCommands.length ? `\n- **Commands** in \`commands/\`: ${jobCommands.map(({ file }) => `\`${file}\``).join(', ')}.` : ''}

## For developers

- Windows 10 and 11, 64-bit only. There is no macOS or Linux version.
- \`${cli}\` never waits for input or shows a dialog, so it runs unattended from Task Scheduler or a script.
  ${dev.scheduleNote}

  \`\`\`
  ${dev.schedule}
  \`\`\`
- ${dev.json}
- Exit codes: ${dev.exit}
- The skill (\`skills/${p.skill}/SKILL.md\`) tells the agent which commands to use.

## Full CLI and MCP reference

Every \`${cli}\` command, option and exit code, the JSON output and every MCP tool with its parameters:

- Command line: ${reference[app.key].cli}
- MCP server: ${reference[app.key].mcp}

## Privacy

${localWork[app.key].filter((b) => !hidden.some((t) => b.includes(t))).map((b) => `- ${b}`).join('\n')}
- The app sends usage statistics (which tools ran, which MCP client connected, trial state) and crash reports to
  ContentaSoft, tagged with a hashed machine ID. They never contain your files; a crash report can contain a file
  name, but folder paths are removed. To turn them off, open the app and
  go to Settings, Privacy: Send usage statistics and crash reports. The same switch covers the command line and the
  MCP server. On a PC where nobody opens the app, set \`"${sw.key}": false\` in \`${sw.file}\`.
- Privacy policy, with the full list of what is sent: ${app.privacyUrl}

## What runs

- As a Claude plugin it runs \`server/launch.cmd\` from the plugin folder, which looks for \`${app.exe}\` in the app's
  install folder (\`%LOCALAPPDATA%\\Programs\\${app.installFolder}\`), on your \`PATH\` or in \`Program Files\`, and runs
  \`${cli} serve\`. Nothing is downloaded. If the app is missing, the bundled Node launcher (\`server/index.js\`, the same
  bytes as the npm package \`${app.package}\`, MIT, no dependencies; source: https://github.com/contentasoftware/mcp-launcher)
  or, without Node.js, the Windows PowerShell stub \`server/stub.ps1\` serves one tool, \`get_started\`. Neither sends
  anything over the network.${hidden.length ? `
- \`launch.cmd\` runs \`${cli} serve\` and the Node launcher through \`server/tool-filter.ps1\` (Windows PowerShell). It
  keeps the plugin to the tools listed under What is included: the tool list shows only those, and a call to any other
  tool the app has is refused without reaching the app. Everything else passes through unchanged.` : ''}
- While Claude Code uses the skill, it can use the plugin's MCP tools and run the app's own command-line tool in Bash or
  PowerShell without asking (\`allowed-tools: ${allowed}\`). That permission ends when you send your next message.
  Other commands follow your own Claude Code permission settings.

## License

This plugin and the launcher are MIT-licensed (see LICENSE). ${appName} itself is commercial software by
ContentaSoft AB.
`);

  log(`plugin ${p.name} -> ${dir}`);
}
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const at = process.argv.indexOf('--out');
  buildPlugins(at > 0 ? { outRoot: path.resolve(process.argv[at + 1]) } : {});
}
