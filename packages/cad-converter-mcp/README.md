# 3D CAD Converter MCP server

<!-- mcp-name: com.contenta-software/cad-converter -->

Lets an AI agent (Claude Code, Claude Desktop/Cowork, Codex, Cursor, VS Code and other MCP clients) use
**3D CAD Converter** on your Windows PC: converting STEP, IGES, STL, OBJ, FBX, glTF, 3MF and other 3D/CAD files.

3D CAD Converter is a Windows 10/11 desktop app with a free trial: https://www.contenta-software.com/3dcadconverter/download.php?utm_source=mcp&utm_medium=agent&utm_campaign=npm

## How it works

This package is a small launcher. It finds 3D CAD Converter on your PC (`cadconvert.exe`, installed per-user in
`%LOCALAPPDATA%\Programs\CadConverter` or on your `PATH`) and runs the app's own MCP server
(`cadconvert serve`) over stdio. Tools: `convert_cad`, `web_ready_glb`, `print_ready_stl`, `try_sample_part`, `get_step_tree`, `detect_format`, `get_file_info`, `list_formats`, `get_license_status`, `batch_convert_cad`, `get_bom`, `render_model`, `bake_environment`, `bake_impostor`, `bake_pbr`, `bake_ao`, `register_license`.

### Key tools

| Tool | What it does |
| --- | --- |
| `web_ready_glb` | One-call STEP/3D to web-ready GLB under a size budget (`max_mb`, default `1`) — **3D CAD Converter 1.2.6+**. Reports `withinBudget`, `outputBytes`, `trianglesBefore`, and `trianglesAfter`. |
| `convert_cad` | Convert one 3D/CAD file with explicit format, quality, up-axis, units, and compression options. |
| `batch_convert_cad` | Convert a whole folder of 3D/CAD files in one call. |
| `get_file_info` / `get_bom` / `render_model` | Inspect parts, dimensions, triangle count, bill of materials, and preview renders without converting. |

## What to ask your agent

- Convert every STEP file in this folder to GLB so my customer can view the parts in a browser.
- What are the overall dimensions of this STEP assembly, in millimetres?
- Convert these IGES files from our supplier to STEP.

Your agent can use `web_ready_glb` to turn a STEP file into a GLB for the web in one call.

If the app is not installed yet, the launcher serves a single `get_started` tool that gives your agent the
download link and the install steps instead.

Full CLI and MCP reference: https://github.com/brunojanvier77/ContentaSoft/blob/main/cad-converter/mcp-server.md (MCP tools and their parameters) and
https://github.com/brunojanvier77/ContentaSoft/blob/main/cad-converter/cli.md (the command line).

## Add it to your client

Claude Code (Windows):

```
claude mcp add cad-converter -- cmd /c npx -y @contentasoft/cad-converter-mcp@1.0.14
```

Claude Desktop, Cursor and other clients that use `mcpServers` (JSON):

```json
{
  "mcpServers": {
    "cad-converter": { "command": "cmd", "args": ["/c", "npx", "-y", "@contentasoft/cad-converter-mcp@1.0.14"] }
  }
}
```

VS Code (`.vscode/mcp.json`, note the `servers` key):

```json
{
  "servers": {
    "cad-converter": { "type": "stdio", "command": "cmd", "args": ["/c", "npx", "-y", "@contentasoft/cad-converter-mcp@1.0.14"] }
  }
}
```

Codex (`codex mcp add cad-converter -- cmd /c npx -y @contentasoft/cad-converter-mcp@1.0.14`, or `~/.codex/config.toml`):

```toml
[mcp_servers.cad-converter]
command = "cmd"
args = ["/c", "npx", "-y", "@contentasoft/cad-converter-mcp@1.0.14"]
startup_timeout_sec = 60
tool_timeout_sec = 3600
```

The first start downloads this small package, which can take longer than a client's default startup timeout
(Codex: 10 s; Claude Code: set `MCP_TIMEOUT`); after that it starts at once. Long jobs such as video encodes can
exceed a client's default tool timeout too (Codex: 60 s; Claude Code: `MCP_TOOL_TIMEOUT`). The app is told to stop a
job when the client cancels it.

Once the app is installed you can also skip the launcher: `"command": "cadconvert", "args": ["serve"]`.

## What runs and what is sent

- The launcher itself sends nothing over the network and writes nothing to disk. It starts `cadconvert.exe`.
- The app works on local files on your PC. It sends anonymous usage telemetry (which tools ran, which MCP
  client connected, trial state) to ContentaSoft; turn it off in the app's settings. Privacy policy:
  https://www.contenta-software.com/3dcadconverter/privacy.php
- The free trial has no end date: the first 10 conversions per PC come out at full quality (plus a newsletter bonus); after that the command line, watch folders and this server together write 3 trial exports a day: STEP/IGES/BREP to a mesh is meshed at draft quality and every export carries a trial note. `cadconvert status` shows how many full-quality conversions are left. A licence removes the limits.
- Buy once or subscribe: https://www.contenta-software.com/3dcadconverter/buy.php?utm_source=mcp&utm_medium=agent&utm_campaign=npm
- After buying, the licence key arrives by email. Once the app is installed and connected, your agent can call `register_license` with the purchase email and key in chat; you can also enter them on 3D CAD Converter's Register page or run `cadconvert register <email> <key>` in a terminal.

## License

The launcher is MIT-licensed (see LICENSE). 3D CAD Converter itself is commercial software by ContentaSoft AB.
