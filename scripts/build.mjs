// Generates packages/<name>/ (one npm package per app) and registry/<key>.server.json from
// apps.json + src/launcher.js. Run `npm run build` after editing either; commit the output.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { trial, trialTail, reference, withMcpAttribution, attributedBuyUrl, afterBuyingLine } from './texts.mjs';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const { version, apps } = JSON.parse(fs.readFileSync(path.join(root, 'apps.json'), 'utf8'));
const launcher = fs.readFileSync(path.join(root, 'src', 'launcher.js'), 'utf8');
const license = fs.readFileSync(path.join(root, 'LICENSE'), 'utf8');
const repoUrl = 'https://github.com/contentasoftware/mcp-launcher';

const write = (file, text) => {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text.replace(/\r\n/g, '\n'));
};

for (const app of apps) {
  const dir = path.join(root, 'packages', app.package.split('/')[1]);
  const { tools, keywords: appKeywords, pluginRepo, ...appRest } = app;
  const keywords = Array.isArray(appKeywords) && appKeywords.length > 0
    ? appKeywords
    : ['mcp', 'model-context-protocol', 'windows', ...app.summary.split(/[ ,/]+/).filter((w) => w.length > 3).slice(0, 6)];

  write(path.join(dir, 'index.js'), launcher);
  write(path.join(dir, 'app.json'), JSON.stringify({ ...appRest, tools }, null, 2) + '\n');
  write(path.join(dir, 'LICENSE'), license);
  write(path.join(dir, 'package.json'), JSON.stringify({
    name: app.package,
    version,
    description: `MCP server for ${app.product} — ${app.registryDescription}`,
    mcpName: app.registryName,
    bin: { [app.bin]: 'index.js' },
    files: ['index.js', 'app.json', 'README.md', 'LICENSE', 'glama.json', 'smithery.yaml'],
    engines: { node: '>=18' },
    // A scoped package is private unless published with --access public; make "npm publish" do the right thing.
    publishConfig: { access: 'public' },
    license: 'MIT',
    author: 'ContentaSoft AB',
    homepage: app.websiteUrl,
    repository: { type: 'git', url: `git+${repoUrl}.git`, directory: `packages/${path.basename(dir)}` },
    keywords,
  }, null, 2) + '\n');

  write(path.join(dir, 'glama.json'), JSON.stringify({
    $schema: 'https://glama.ai/mcp/schemas/server.json',
    maintainers: ['contentasoftware'],
  }, null, 2) + '\n');

  write(path.join(dir, 'smithery.yaml'), [
    '# Smithery.ai MCP directory manifest',
    'startCommand:',
    '  type: stdio',
    '  configSchema:',
    '    type: object',
    '    properties: {}',
    `  commandFunction: |-`,
    `    (config) => ({ command: 'npx', args: ['-y', '${app.package}@${version}'] })`,
    '',
  ].join('\n'));

  // The app's own name where the listing name differs (CC lists as "Contenta Photo Converter", installs as "Contenta Converter").
  const appName = app.appName || app.product;
  const npx = `npx -y ${app.package}@${version}`;
  write(path.join(dir, 'README.md'), `# ${app.product} MCP server

<!-- mcp-name: ${app.registryName} -->

Lets an AI agent (Claude Code, Claude Desktop/Cowork, Codex, Cursor, VS Code and other MCP clients) use
**${app.product}** on your Windows PC: ${app.summary}.

${app.appName ? `${app.product} is the MCP server of **${appName}**, a` : `${app.product} is a`} Windows 10/11 desktop app with a free trial: ${withMcpAttribution(app.downloadUrl, 'npm')}

## How it works

This package is a small launcher. It finds ${appName} on your PC (\`${app.exe}\`, installed per-user in
\`%LOCALAPPDATA%\\Programs\\${app.installFolder}\` or on your \`PATH\`) and runs the app's own MCP server
(\`${app.exe.replace('.exe', '')} serve\`) over stdio. Tools: ${tools.map((t) => `\`${t}\``).join(', ')}.

If the app is not installed yet, the launcher serves a single \`get_started\` tool that gives your agent the
download link and the install steps instead.

Full CLI and MCP reference: ${reference[app.key].mcp} (MCP tools and their parameters) and
${reference[app.key].cli} (the command line).

## Add it to your client

Claude Code (Windows):

\`\`\`
claude mcp add ${app.serverName} -- cmd /c ${npx}
\`\`\`

Claude Desktop, Cursor and other clients that use \`mcpServers\` (JSON):

\`\`\`json
{
  "mcpServers": {
    "${app.serverName}": { "command": "cmd", "args": ["/c", "npx", "-y", "${app.package}@${version}"] }
  }
}
\`\`\`

VS Code (\`.vscode/mcp.json\`, note the \`servers\` key):

\`\`\`json
{
  "servers": {
    "${app.serverName}": { "type": "stdio", "command": "cmd", "args": ["/c", "npx", "-y", "${app.package}@${version}"] }
  }
}
\`\`\`

Codex (\`codex mcp add ${app.serverName} -- cmd /c ${npx}\`, or \`~/.codex/config.toml\`):

\`\`\`toml
[mcp_servers.${app.serverName}]
command = "cmd"
args = ["/c", "npx", "-y", "${app.package}@${version}"]
startup_timeout_sec = 60
tool_timeout_sec = 3600
\`\`\`

The first start downloads this small package, which can take longer than a client's default startup timeout
(Codex: 10 s; Claude Code: set \`MCP_TIMEOUT\`); after that it starts at once. Long jobs such as video encodes can
exceed a client's default tool timeout too (Codex: 60 s; Claude Code: \`MCP_TOOL_TIMEOUT\`). The app is told to stop a
job when the client cancels it.

Once the app is installed you can also skip the launcher: \`"command": "${app.exe.replace('.exe', '')}", "args": ["serve"]\`.

## What runs and what is sent

- The launcher itself sends nothing over the network and writes nothing to disk. It starts \`${app.exe}\`.
- The app works on local files on your PC. It sends anonymous usage telemetry (which tools ran, which MCP
  client connected, trial state) to ContentaSoft; turn it off in the app's settings. Privacy policy:
  ${app.privacyUrl}${app.networkNote ? `\n- ${app.networkNote}` : ''}
- ${trial[app.key]} ${trialTail}
- Buy once or subscribe: ${attributedBuyUrl(app.key, 'npm')}
- ${afterBuyingLine(appName, app.exe.replace('.exe', ''))}

## License

The launcher is MIT-licensed (see LICENSE). ${appName} itself is commercial software by ContentaSoft AB.
`);

  write(path.join(root, 'registry', `${app.key}.server.json`), JSON.stringify({
    $schema: 'https://static.modelcontextprotocol.io/schemas/2025-12-11/server.schema.json',
    name: app.registryName,
    title: app.product,
    description: app.registryDescription,
    version,
    websiteUrl: app.websiteUrl,
    repository: { url: repoUrl, source: 'github', subfolder: `packages/${path.basename(dir)}` },
    packages: [{
      registryType: 'npm',
      identifier: app.package,
      version,
      transport: { type: 'stdio' },
    }],
  }, null, 2) + '\n');

  if (pluginRepo) {
    write(path.join(root, 'glama', `${pluginRepo}.Dockerfile`), [
      `# Dockerfile for the Glama listing of contentasoftware/${pluginRepo} (paste into Glama's server settings).`,
      `# The launcher needs no build step; on Linux it serves its get_started tool, which answers introspection.`,
      `FROM node:22-alpine`,
      `RUN npm install -g ${app.package}@${version}`,
      `ENTRYPOINT ["${app.bin}"]`,
      '',
    ].join('\n'));
  }

  console.log(`built ${app.package}@${version}`);
}

const cad = apps.find((a) => a.key === 'cad');
if (!cad) throw new Error('apps.json is missing the cad entry');

const starterSlug = 'step-to-web-glb';
const starterPkg = `@contentasoft/${starterSlug}`;
const starterDir = path.join(root, 'packages', starterSlug);
const cadAppName = cad.appName || cad.product;
const cadCli = cad.exe.replace('.exe', '');
const starterNpx = `npx -y ${starterPkg}@${version}`;
const starterKeywords = [
  'mcp',
  'mcp-server',
  'model-context-protocol',
  'windows',
  'step',
  'stp',
  'glb',
  'gltf',
  'web',
  'threejs',
  'babylonjs',
  'size-limit',
  'compress',
  'cad',
  '3d',
];

write(path.join(starterDir, 'index.js'), launcher);
write(path.join(starterDir, 'LICENSE'), license);
write(path.join(starterDir, 'app.json'), JSON.stringify({
  key: starterSlug,
  package: starterPkg,
  bin: starterSlug,
  serverName: starterSlug,
  product: cad.product,
  summary: 'converting STEP files to web-ready GLB files under 1 MB',
  exe: cad.exe,
  installFolder: cad.installFolder,
  overrideEnv: cad.overrideEnv,
  websiteUrl: cad.websiteUrl,
  downloadUrl: cad.downloadUrl,
  privacyUrl: cad.privacyUrl,
  networkNote: cad.networkNote,
  tools: cad.tools,
}, null, 2) + '\n');

write(path.join(starterDir, 'package.json'), JSON.stringify({
  name: starterPkg,
  version,
  description: `Windows 10/11 MCP server for converting STEP files to web-ready GLB under 1 MB using ${cad.product}`,
  bin: { [starterSlug]: 'index.js' },
  files: ['index.js', 'app.json', 'README.md', 'LICENSE'],
  engines: { node: '>=18' },
  // A scoped package is private unless published with --access public; make "npm publish" do the right thing.
  publishConfig: { access: 'public' },
  license: 'MIT',
  author: 'ContentaSoft AB',
  homepage: cad.websiteUrl,
  repository: { type: 'git', url: `git+${repoUrl}.git`, directory: `packages/${starterSlug}` },
  keywords: starterKeywords,
}, null, 2) + '\n');

write(path.join(starterDir, 'README.md'), `# STEP to Web-Ready GLB MCP server

Convert a STEP file to a web-ready GLB under 1 MB from an AI agent (Claude Code, Claude Desktop/Cowork, Codex,
Cursor, VS Code and other MCP clients) on your Windows PC.

**Windows 10/11 only (no Linux/Mac).** This starter uses **${cad.product}**, a Windows 10/11 desktop app with a
free trial: ${withMcpAttribution(cad.downloadUrl, starterSlug)}

## The job: STEP to a web-ready GLB under 1 MB

Ask your agent to call \`web_ready_glb\` on a \`.step\` / \`.stp\` (or other supported 3D) file:

- \`input_path\` (required): path to the source 3D file.
- \`max_mb\` (optional, default \`1\`): target size budget in MB.
- \`output_dir\` (optional): where to write the resulting \`.glb\`.

Check the returned fields:

- \`withinBudget\`: \`true\` when the GLB fits under \`max_mb\`, \`false\` when it is still over the limit (do not treat an over-budget output as meeting the limit).
- \`outputBytes\`: output file size in bytes.
- \`trianglesBefore\` and \`trianglesAfter\`: triangle counts before and after compression.

The output GLB opens in three.js, Babylon.js and Blender 3.0 or later.

## How it works

This package is a thin Windows launcher. It finds ${cadAppName} on your PC (\`${cad.exe}\`, installed per-user in
\`%LOCALAPPDATA%\\Programs\\${cad.installFolder}\`, on your \`PATH\`, or via \`${cad.overrideEnv}\`) and runs
\`${cadCli} serve\` over stdio.

It exposes \`web_ready_glb\` and the rest of ${cad.product}'s MCP tools: ${cad.tools.map((t) => `\`${t}\``).join(', ')}.
If ${cad.product} is not installed yet (or if run on Linux/macOS), the launcher serves a single \`get_started\`
tool with the download link and install steps.

For the full CAD MCP package, see \`@contentasoft/cad-converter-mcp\`.
Full CLI and MCP reference: ${reference.cad.mcp} (MCP tools and their parameters) and
${reference.cad.cli} (the command line).

## Add it to your client (Windows 10/11)

Claude Code (Windows):

\`\`\`
claude mcp add ${starterSlug} -- cmd /c ${starterNpx}
\`\`\`

Claude Desktop, Cursor and other clients that use \`mcpServers\` (JSON):

\`\`\`json
{
  "mcpServers": {
    "${starterSlug}": { "command": "cmd", "args": ["/c", "npx", "-y", "${starterPkg}@${version}"] }
  }
}
\`\`\`

VS Code (\`.vscode/mcp.json\`, note the \`servers\` key):

\`\`\`json
{
  "servers": {
    "${starterSlug}": { "type": "stdio", "command": "cmd", "args": ["/c", "npx", "-y", "${starterPkg}@${version}"] }
  }
}
\`\`\`

Codex (\`codex mcp add ${starterSlug} -- cmd /c ${starterNpx}\`, or \`~/.codex/config.toml\`):

\`\`\`toml
[mcp_servers.${starterSlug}]
command = "cmd"
args = ["/c", "npx", "-y", "${starterPkg}@${version}"]
startup_timeout_sec = 60
tool_timeout_sec = 3600
\`\`\`

The first start downloads this small package, which can take longer than a client's default startup timeout
(Codex: 10 s; Claude Code: set \`MCP_TIMEOUT\`); after that it starts at once.

Once ${cadAppName} is installed you can also skip the launcher: \`"command": "${cadCli}", "args": ["serve"]\`.

## What runs and what is sent

- The launcher itself sends nothing over the network and writes nothing to disk. It starts \`${cad.exe}\`.
- ${cadAppName} converts local files on your Windows PC. It sends anonymous usage telemetry (which tools ran, which MCP
  client connected, trial state) to ContentaSoft; turn it off in the app's settings. Privacy policy:
  ${cad.privacyUrl}
- ${trial.cad} ${trialTail}
- Buy once or subscribe: ${attributedBuyUrl('cad', starterSlug)}
- ${afterBuyingLine(cadAppName, cadCli)}

## License

The launcher is MIT-licensed (see LICENSE). ${cadAppName} itself is commercial software by ContentaSoft AB.
`);

console.log(`built ${starterPkg}@${version}`);
