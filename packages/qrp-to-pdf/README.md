# QuickReport (.qrp) to PDF

A `.qrp` file is a saved report from an application that uses QuickReport.
If you have an old invoice or statement, convert it to PDF to read it without the original application.

**Windows 10/11 only (no Linux/Mac).** [Download Contenta Converter](https://www.contenta-converter.com/download.php?utm_source=mcp&utm_medium=agent&utm_campaign=qrp-to-pdf) and install it on the PC with your reports.

## Convert from the command line

Open a terminal with `contenta` on your PATH. Replace the sample paths with yours.
For one report, run

```cmd
contenta convert "C:\Reports\Invoice.qrp" --format pdf --output "C:\PDFs"
```

For one PDF per report in a folder, use the filter to skip other files.

```cmd
contenta batch "C:\Reports" --include "*.qrp" --format pdf --output "C:\PDFs"
```

## Convert with an assistant

The npm launcher needs Node.js 18 or later. It finds `contenta.exe` in
`%LOCALAPPDATA%\Programs\ContentaConverter` or on PATH and runs `contenta serve` over stdio.
For a custom installation, set `CONTENTASOFT_CC_EXE` to the full executable path.

### Claude Code

```cmd
claude mcp add qrp-to-pdf -- cmd /c npx -y @contentasoft/qrp-to-pdf@1.0.13
```

### Claude Desktop and Cursor

Add this to Claude Desktop's `claude_desktop_config.json` or Cursor's `.cursor/mcp.json`.
If you already have an `mcpServers` section, add just the `qrp-to-pdf` entry.

```json
{
  "mcpServers": {
    "qrp-to-pdf": { "command": "cmd", "args": ["/c", "npx", "-y", "@contentasoft/qrp-to-pdf@1.0.13"] }
  }
}
```

### Codex

```cmd
codex mcp add qrp-to-pdf -- cmd /c npx -y @contentasoft/qrp-to-pdf@1.0.13
```

### Try a request

Reconnect your assistant and ask it to use the paths on your PC.

> Call `convert_image` with `input_path` set to `C:\Reports\Invoice.qrp`, `format` set to `pdf` and `output_dir` set to `C:\PDFs`.

> List the .qrp files in `C:\Reports`. Pass their absolute paths as `input_paths` to `batch_convert` with `format` set to `pdf` and `output_dir` set to `C:\PDFs`. Tell me which reports converted successfully.

## Trial and licence

The free trial has no end date: the first 10 outputs per PC come out clean, later ones carry a trial watermark (PDF albums, merged PDFs and slideshows are always marked on the trial). `contenta status` shows how many clean outputs are left; a batch spends one per file. Nothing stops working; a licence removes the limits.

[Buy once or see subscription prices](https://www.contenta-converter.com/buy.php?utm_source=mcp&utm_medium=agent&utm_campaign=qrp-to-pdf)

After buying, the licence key arrives by email. Once the app is installed and connected, your agent can call `register_license` with the purchase email and key in chat; you can also enter them on Contenta Converter's Register page or run `contenta register <email> <key>` in a terminal.

The launcher is MIT-licensed (see LICENSE). Contenta Converter is commercial software by ContentaSoft AB.
[Privacy policy](https://www.contenta-converter.com/privacy.php?utm_source=mcp&utm_medium=agent&utm_campaign=qrp-to-pdf)
