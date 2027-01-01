# Store install check on a clean Windows PC

**Release on hold for all four apps as of 2026-12-26.** This worktree allows no
desktop windows or installs. Windows Sandbox could not be opened for this run.
Inside Sandbox, `winget --version` and `winget source list` were both **not run**.
Store availability is unknown. No winget command ran on the licensed host.
Bruno must complete the manual check before release.

On 2026-12-28 Bruno had the line removed from all four apps for 1.0.14. To bring one back after a pass, add
`"install": { "winget": { "id": "<id below>", "source": "msstore" } }` to the app in `apps.json`.

The install line goes live only when the results table has a completed, passing
row for that app. A pending row or a test with a stand-in does not count.
If the Store requires a Microsoft account or the clean PC run fails, remove the
line for that app and keep only the download page. The decision deadline is
**2027-01-31**. Keep unverified lines on hold.

## Exact lines from get_started

| App | Command |
| --- | --- |
| Contenta Photo Converter | `winget install --id XP9LW30VP3QWJN --exact --source msstore --accept-package-agreements --accept-source-agreements` |
| VideoRecompress Studio | `winget install --id XPFD8TK4Q1S8KL --exact --source msstore --accept-package-agreements --accept-source-agreements` |
| AI Video Enhancer Studio | `winget install --id XP9K52T0JDGBMG --exact --source msstore --accept-package-agreements --accept-source-agreements` |
| 3D CAD Converter | `winget install --id XPFFX7DPP437CL --exact --source msstore --accept-package-agreements --accept-source-agreements` |

## Manual check for Bruno

1. Start with a clean Windows environment that has never had the app. Never
   use the licensed host. In a fresh **Windows Sandbox**, run `winget --version`
   and `winget source list` inside the guest. Record the version and the
   `msstore` entry or the exact errors below. If either command fails, the
   source is missing or it does not work, stop and record why. Bruno must
   arrange a separate clean PC check if Sandbox cannot support the run.
2. With the Store signed out, set `CONTENTA_INTERNAL=1` for the clients and
   their child processes before starting either client. Use the candidate
   plugin with no executable path override. In Claude Code and Cowork, call
   `get_started` while the app is missing. Check the command against the table
   and keep both sessions open.
3. In the eligible Sandbox, run the app's exact line once in a terminal.
   Record the prompts in order and the outcome. If asked for an account,
   decline and record whether installation can continue. Do not sign in.
   If installation fails, record the error and stop. Record the actual
   installed executable path, omitting personal details.
4. Call `get_started` again in each original session. Record whether the
   launcher handed over to the app's MCP server. Check for the tool list
   change and an app tool in `tools/list` if visible. Record an unobservable
   handover as unknown. Record tool visibility separately from handover.
5. Always start a new session in Cowork. Start one in Claude Code if tools
   are missing. Check whether a fresh plugin start through `server/launch.cmd`
   finds the app without an override and lists its tools. Record the result
   for each client and when tools appeared. No file conversion is needed.
6. Pass only after installation without a required account, successful
   discovery and verified handover in both clients. Use a fresh environment
   for the next app. Record the date, Windows version and client versions.

## Results

| App | Date and environment | winget version and Store source | Prompts shown | Microsoft account asked / required | Installed path | launch.cmd finds app | Claude Code get_started handover and tools | Cowork get_started handover and tools | Result |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Contenta Photo Converter | | | | | | | | | Pending |
| VideoRecompress Studio | | | | | | | | | Pending |
| AI Video Enhancer Studio | | | | | | | | | Pending |
| 3D CAD Converter | | | | | | | | | Pending |
