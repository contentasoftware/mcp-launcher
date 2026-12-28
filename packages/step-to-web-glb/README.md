# STEP to Web-Ready GLB MCP server

Convert a STEP file to a web-ready GLB under 1 MB from an AI agent (Claude Code, Claude Desktop/Cowork, Codex,
Cursor, VS Code and other MCP clients) on your Windows PC.

**Windows 10/11 only (no Linux/Mac).** This starter uses **3D CAD Converter**, a Windows 10/11 desktop app with a
free trial: https://www.contenta-software.com/3dcadconverter/download.php?utm_source=mcp&utm_medium=agent&utm_campaign=step-to-web-glb

## The job: STEP to a web-ready GLB under 1 MB

Ask your agent to call `web_ready_glb` on a `.step` / `.stp` (or other supported 3D) file:

- `input_path` (required): path to the source 3D file.
- `max_mb` (optional, default `1`): target size budget in MB.
- `output_dir` (optional): where to write the resulting `.glb`.

Check the returned fields:

- `withinBudget`: `true` when the GLB fits under `max_mb`, `false` when it is still over the limit (do not treat an over-budget output as meeting the limit).
- `outputBytes`: output file size in bytes.
- `trianglesBefore` and `trianglesAfter`: triangle counts before and after compression.

The output GLB opens in three.js, Babylon.js and Blender 3.0 or later.

## How it works

This package is a thin Windows launcher. It finds 3D CAD Converter on your PC (`cadconvert.exe`, installed per-user in
`%LOCALAPPDATA%\Programs\CadConverter`, on your `PATH`, or via `CONTENTASOFT_CAD_EXE`) and runs
`cadconvert serve` over stdio.

It exposes `web_ready_glb` and the rest of 3D CAD Converter's MCP tools: `convert_cad`, `web_ready_glb`, `print_ready_stl`, `try_sample_part`, `get_step_tree`, `detect_format`, `get_file_info`, `list_formats`, `get_license_status`, `batch_convert_cad`, `get_bom`, `render_model`, `bake_environment`, `bake_impostor`, `bake_pbr`, `bake_ao`, `register_license`.
If 3D CAD Converter is not installed yet (or if run on Linux/macOS), the launcher serves a single `get_started`
tool with the download link and install steps.

For the full CAD MCP package, see `@contentasoft/cad-converter-mcp`.
Full CLI and MCP reference: https://github.com/brunojanvier77/ContentaSoft/blob/main/cad-converter/mcp-server.md (MCP tools and their parameters) and
https://github.com/brunojanvier77/ContentaSoft/blob/main/cad-converter/cli.md (the command line).

## Add it to your client (Windows 10/11)

Claude Code (Windows):

```
claude mcp add step-to-web-glb -- cmd /c npx -y @contentasoft/step-to-web-glb@1.0.14
```

Claude Desktop, Cursor and other clients that use `mcpServers` (JSON):

```json
{
  "mcpServers": {
    "step-to-web-glb": { "command": "cmd", "args": ["/c", "npx", "-y", "@contentasoft/step-to-web-glb@1.0.14"] }
  }
}
```

VS Code (`.vscode/mcp.json`, note the `servers` key):

```json
{
  "servers": {
    "step-to-web-glb": { "type": "stdio", "command": "cmd", "args": ["/c", "npx", "-y", "@contentasoft/step-to-web-glb@1.0.14"] }
  }
}
```

Codex (`codex mcp add step-to-web-glb -- cmd /c npx -y @contentasoft/step-to-web-glb@1.0.14`, or `~/.codex/config.toml`):

```toml
[mcp_servers.step-to-web-glb]
command = "cmd"
args = ["/c", "npx", "-y", "@contentasoft/step-to-web-glb@1.0.14"]
startup_timeout_sec = 60
tool_timeout_sec = 3600
```

The first start downloads this small package, which can take longer than a client's default startup timeout
(Codex: 10 s; Claude Code: set `MCP_TIMEOUT`); after that it starts at once.

Once 3D CAD Converter is installed you can also skip the launcher: `"command": "cadconvert", "args": ["serve"]`.

## What runs and what is sent

- The launcher itself sends nothing over the network and writes nothing to disk. It starts `cadconvert.exe`.
- 3D CAD Converter converts local files on your Windows PC. It sends anonymous usage telemetry (which tools ran, which MCP
  client connected, trial state) to ContentaSoft; turn it off in the app's settings. Privacy policy:
  https://www.contenta-software.com/3dcadconverter/privacy.php
- The free trial has no end date: the first 10 conversions per PC come out at full quality (plus a newsletter bonus); after that the command line, watch folders and this server together write 3 trial exports a day: STEP/IGES/BREP to a mesh is meshed at draft quality and every export carries a trial note. `cadconvert status` shows how many full-quality conversions are left. A licence removes the limits.
- Buy once or subscribe: https://www.contenta-software.com/3dcadconverter/buy.php?utm_source=mcp&utm_medium=agent&utm_campaign=step-to-web-glb
- After buying, the licence key arrives by email. Once the app is installed and connected, your agent can call `register_license` with the purchase email and key in chat; you can also enter them on 3D CAD Converter's Register page or run `cadconvert register <email> <key>` in a terminal.

## License

The launcher is MIT-licensed (see LICENSE). 3D CAD Converter itself is commercial software by ContentaSoft AB.
