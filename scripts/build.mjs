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
