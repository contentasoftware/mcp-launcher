# AI Video Enhancer Studio MCP server

<!-- mcp-name: com.contenta-software/ai-video-enhancer -->

Lets an AI agent (Claude Code, Claude Desktop/Cowork, Codex, Cursor, VS Code and other MCP clients) use
**AI Video Enhancer Studio** on your Windows PC: stabilizing, denoising, old-tape restoration, upscaling and frame-rate conversion of videos on any Windows PC (NVIDIA RTX for AI upscaling).

AI Video Enhancer Studio is a Windows 10/11 desktop app with a free trial: https://www.contenta-software.com/aivideoenhancer/download.php?utm_source=mcp&utm_medium=agent&utm_campaign=npm

## How it works

This package is a small launcher. It finds AI Video Enhancer Studio on your PC (`aivideoenhancer.exe`, installed per-user in
`%LOCALAPPDATA%\Programs\AIVideoEnhancerStudio` or on your `PATH`) and runs the app's own MCP server
(`aivideoenhancer serve`) over stdio. Tools: `enhance_video`, `try_video_fix`, `rescue_old_tape`, `get_file_info`, `get_status`, `list_presets`, `list_formats`, `get_license_status`, `register_license`.

### Key tools

| Tool | What it does |
| --- | --- |
| `rescue_old_tape` | Restore captured VHS, Hi8, and MiniDV tapes (deinterlace + clean + H.264 MP4) on **any Windows PC** — **AI Video Enhancer Studio 2026.7.38+**. |
| `try_video_fix` | Compare the original with the fix in a free 10-second preview clip before exporting the full video. |
| `enhance_video` | AI upscaling, denoising, stabilizing, and frame-rate conversion. **Note:** an **NVIDIA RTX GPU is still required for AI upscaling**. |
| `get_file_info` / `get_status` / `list_presets` | Inspect resolution, duration, frame rate, interlacing (`isInterlaced`), trial balance, and available presets. |

## What to ask your agent

- Clean up and upscale the old family videos I copied from VHS tapes.
- Steady this shaky GoPro clip.
- Make a before-and-after video so I can see the difference.

Your agent can restore a tape with `rescue_old_tape` or preview a fix for shaky footage with `try_video_fix`, each in one call.

If the app is not installed yet, the launcher serves a single `get_started` tool that gives your agent the
download link and the install steps instead.

Full CLI and MCP reference: https://github.com/brunojanvier77/ContentaSoft/blob/main/ai-video-enhancer/mcp-server.md (MCP tools and their parameters) and
https://github.com/brunojanvier77/ContentaSoft/blob/main/ai-video-enhancer/cli.md (the command line).

## Add it to your client

Claude Code (Windows):

```
claude mcp add ai-video-enhancer -- cmd /c npx -y @contentasoft/ai-video-enhancer-mcp@1.0.15
```

Claude Desktop, Cursor and other clients that use `mcpServers` (JSON):

```json
{
  "mcpServers": {
    "ai-video-enhancer": { "command": "cmd", "args": ["/c", "npx", "-y", "@contentasoft/ai-video-enhancer-mcp@1.0.15"] }
  }
}
```

VS Code (`.vscode/mcp.json`, note the `servers` key):

```json
{
  "servers": {
    "ai-video-enhancer": { "type": "stdio", "command": "cmd", "args": ["/c", "npx", "-y", "@contentasoft/ai-video-enhancer-mcp@1.0.15"] }
  }
}
```

Codex (`codex mcp add ai-video-enhancer -- cmd /c npx -y @contentasoft/ai-video-enhancer-mcp@1.0.15`, or `~/.codex/config.toml`):

```toml
[mcp_servers.ai-video-enhancer]
command = "cmd"
args = ["/c", "npx", "-y", "@contentasoft/ai-video-enhancer-mcp@1.0.15"]
startup_timeout_sec = 60
tool_timeout_sec = 3600
```

The first start downloads this small package, which can take longer than a client's default startup timeout
(Codex: 10 s; Claude Code: set `MCP_TIMEOUT`); after that it starts at once. Long jobs such as video encodes can
exceed a client's default tool timeout too (Codex: 60 s; Claude Code: `MCP_TOOL_TIMEOUT`). The app is told to stop a
job when the client cancels it.

Once the app is installed you can also skip the launcher: `"command": "aivideoenhancer", "args": ["serve"]`.

## What runs and what is sent

- The launcher itself sends nothing over the network and writes nothing to disk. It starts `aivideoenhancer.exe`.
- The app works on local files on your PC. It sends anonymous usage telemetry (which tools ran, which MCP
  client connected, trial state) to ContentaSoft; turn it off in the app's settings. Privacy policy:
  https://www.contenta-software.com/aivideoenhancer/privacy.php
- The free trial has no end date: the first 5 full exports per PC are clean and full resolution, later ones are watermarked and capped at 1280x720; 10-second clips (`--clip`) stay free. `aivideoenhancer status` shows how many full exports are left. A licence removes the limits.
- Buy once or subscribe: https://www.contenta-software.com/aivideoenhancer/buy.php?utm_source=mcp&utm_medium=agent&utm_campaign=npm
- After buying, the licence key arrives by email. Once the app is installed and connected, your agent can call `register_license` with the purchase email and key in chat; you can also enter them on AI Video Enhancer Studio's Register page or run `aivideoenhancer register <email> <key>` in a terminal.

## License

The launcher is MIT-licensed (see LICENSE). AI Video Enhancer Studio itself is commercial software by ContentaSoft AB.
