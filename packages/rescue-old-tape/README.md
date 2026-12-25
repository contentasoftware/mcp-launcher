# Rescue Old Tape — CLI & MCP starter

Restore captured **VHS, Hi8, and MiniDV** tapes (deinterlace + clean + H.264 MP4) from the command line or an AI
agent (Claude Code, Claude Desktop/Cowork, Codex, Cursor, VS Code and other MCP clients) on **any Windows PC**.

**Windows 10/11 only (no Linux/Mac).** This starter delegates to **AI Video Enhancer Studio 2026.7.38+**.
**Note:** an **NVIDIA RTX GPU is still required for AI upscaling** (`enhance_video`); tape rescue
(`rescue_old_tape`: deinterlace + clean + H.264 MP4) runs on any Windows PC.

- VHS restoration guide & download: https://www.contenta-software.com/aivideoenhancer/landings/vhs-restoration.php?utm_source=npm&utm_medium=cli&utm_campaign=rescue-old-tape
- Direct free trial installer: https://www.contenta-software.com/aivideoenhancer/download.php?utm_source=mcp&utm_medium=agent&utm_campaign=rescue-old-tape
- Check winget: `winget search "AI Video Enhancer Studio"`

## Usage

### MCP mode (`--mcp`, or no arguments)

Delegates via safe arg-array spawn (`shell: false`) to `aivideoenhancer serve` over stdio, exposing
`rescue_old_tape` and the rest of AI Video Enhancer Studio's MCP tools: `enhance_video`, `rescue_old_tape`, `try_video_fix`, `get_file_info`, `get_status`, `list_presets`, `list_formats`, `get_license_status`, `register_license`.

If AI Video Enhancer Studio is not installed yet (or on Linux/macOS), the launcher serves a single `get_started` tool
with `winget` guidance and the VHS restoration download link.

### CLI mode

```
npx -y @contentasoft/rescue-old-tape@1.0.0 "C:\Tapes\birthday.avi"
npx -y @contentasoft/rescue-old-tape@1.0.0 status
```

When given a file path without a subcommand, this starter calls `aivideoenhancer enhance <file> --preset tape_restoration`
as an explicit argument array (no shell concatenation). Known subcommands (`serve`, `enhance`, `batch`,
`info`, `status`, `presets`, `formats`, `register`, `watch`) pass through directly.

If AI Video Enhancer Studio is not installed yet, CLI mode prints clean `winget` guidance and the link to
https://www.contenta-software.com/aivideoenhancer/landings/vhs-restoration.php?utm_source=npm&utm_medium=cli&utm_campaign=rescue-old-tape and exits non-zero.

## Add it to your MCP client (Windows 10/11)

Claude Code (Windows):

```
claude mcp add rescue-old-tape -- cmd /c npx -y @contentasoft/rescue-old-tape@1.0.0 --mcp
```

Claude Desktop, Cursor and other clients that use `mcpServers` (JSON):

```json
{
  "mcpServers": {
    "rescue-old-tape": { "command": "cmd", "args": ["/c", "npx", "-y", "@contentasoft/rescue-old-tape@1.0.0", "--mcp"] }
  }
}
```

VS Code (`.vscode/mcp.json`, note the `servers` key):

```json
{
  "servers": {
    "rescue-old-tape": { "type": "stdio", "command": "cmd", "args": ["/c", "npx", "-y", "@contentasoft/rescue-old-tape@1.0.0", "--mcp"] }
  }
}
```

Codex (`codex mcp add rescue-old-tape -- cmd /c npx -y @contentasoft/rescue-old-tape@1.0.0 --mcp`, or `~/.codex/config.toml`):

```toml
[mcp_servers.rescue-old-tape]
command = "cmd"
args = ["/c", "npx", "-y", "@contentasoft/rescue-old-tape@1.0.0", "--mcp"]
startup_timeout_sec = 60
tool_timeout_sec = 3600
```

For the full AIVE MCP package, see `@contentasoft/ai-video-enhancer-mcp`.
Full CLI and MCP reference: https://github.com/brunojanvier77/ContentaSoft/blob/main/ai-video-enhancer/mcp-server.md (MCP tools and their parameters) and
https://github.com/brunojanvier77/ContentaSoft/blob/main/ai-video-enhancer/cli.md (the command line).

## What runs and what is sent

- The starter itself sends nothing over the network and writes nothing to disk. It finds `aivideoenhancer.exe`
  (`CONTENTASOFT_AIVE_EXE`, `%LOCALAPPDATA%\Programs\AIVideoEnhancerStudio`, `PATH`, or Program Files) and
  runs it with an explicit argument array (`shell: false`).
- The free trial has no end date: the first 5 full exports per PC are clean and full resolution, later ones are watermarked and capped at 1280x720; 10-second clips (`--clip`) stay free. `aivideoenhancer status` shows how many full exports are left. Nothing stops working; a licence removes the limits.
- Buy once or subscribe: https://www.contenta-software.com/aivideoenhancer/buy.php?utm_source=mcp&utm_medium=agent&utm_campaign=rescue-old-tape
- After buying, the licence key arrives by email. Once the app is installed and connected, your agent can call `register_license` with the purchase email and key in chat; you can also enter them on AI Video Enhancer Studio's Register page or run `aivideoenhancer register <email> <key>` in a terminal.
- Privacy policy: https://www.contenta-software.com/aivideoenhancer/privacy.php

## License

The launcher is MIT-licensed (see LICENSE). AI Video Enhancer Studio itself is commercial software by ContentaSoft AB.
