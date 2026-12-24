// Texts shared by the npm README (build.mjs) and the Claude plugin bundles (build-plugins.mjs), so the
// trial and install wording is the same on every surface. Keep each sentence true for the shipped builds.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const contenta = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

/** One honest trial sentence per app, matching the app's own status command. */
export const trial = {
  cc: 'The free trial has no end date: the first 10 outputs per PC come out clean, later ones carry a trial watermark (PDF albums, merged PDFs and slideshows are always marked on the trial). `contenta status` shows how many clean outputs are left; a batch spends one per file.',
  vr: 'The free trial has no end date: the first 10 files per PC are unrestricted, later ones are watermarked and cut at 10 minutes. `videorecompress status` shows how many free files are left; a batch spends one per file.',
  aive: 'The free trial has no end date: the first 5 full exports per PC are clean and full resolution, later ones are watermarked and capped at 1280x720; 10-second clips (`--clip`) stay free. `aivideoenhancer status` shows how many full exports are left.',
  cad: 'The free trial has no end date: the first 10 conversions per PC come out at full quality (plus a newsletter bonus); after that STEP/IGES/BREP to a mesh is meshed at draft quality and every export carries a trial note. `cadconvert status` shows how many full-quality conversions are left.',
};

export const trialTail = 'Nothing stops working; a licence removes the limits.';

/** Licence-registration line shared by the generated Claude plugin READMEs. */
export const afterBuyingLine = (appName, cli) =>
  `After buying, the licence key arrives by email. Once the app is installed and connected, your agent can call \`register_license\` with the purchase email and key in chat; you can also enter them on ${appName}'s Register page or run \`${cli} register <email> <key>\` in a terminal.`;

/**
 * Plain-language requests that open each Claude README, for buyers who never use a command line.
 * Each one maps to a recipe or command in the app's skill; keep it that way.
 */
export const askExamples = {
  cc: [
    'Make every photo in my Products folder a 2000 x 2000 square on a white background for Amazon.',
    'Convert the HEIC photos from my iPhone to JPG so I can email them.',
    'Shrink these listing photos to under 500 KB each.',
  ],
  vr: [
    'Shrink the videos in my phone backup folder and tell me how much space I got back.',
    'Compress my drone footage, but test one clip first and show me the quality score.',
    'Make this video small enough to send on WhatsApp.',
  ],
  aive: [
    'Clean up and upscale the old family videos I copied from VHS tapes.',
    'Steady this shaky GoPro clip.',
    'Make a before-and-after video so I can see the difference.',
  ],
  cad: [
    'Convert every STEP file in this folder to GLB so my customer can view the parts in a browser.',
    'What are the overall dimensions of this STEP assembly, in millimetres?',
    'Convert these IGES files from our supplier to STEP.',
  ],
};

/** Who the listing is for, where it is not the general reader. CAD: engineers and machine shops (Bruno, 2026-10-19). */
export const audience = {
  cad: 'For engineers and machine shops: turn STEP and IGES parts into GLB previews and 3MF, STL or STEP deliverables for your customers, a whole folder at a time. Parts come out at their true size. Conversion runs on this PC: your files are not uploaded, and converting needs no internet connection.',
};

export const desktopWindow = (product) =>
  `${product} also works without an agent: open it from the Start menu and work in its own window.`;

/** Buy page per app. Claude README only: the OpenAI directory forbids pricing, trial and promotion text. */
const buyPage = {
  cc: 'web/contenta-converter.com/buy.php',
  vr: 'web/contenta-software.com/videorecompress/buy.php',
  aive: 'web/contenta-software.com/aivideoenhancer/buy.php',
  cad: 'web/contenta-software.com/3dcadconverter/buy.php',
};
const buyUrl = {
  cc: 'https://www.contenta-converter.com/buy.php',
  vr: 'https://www.contenta-software.com/videorecompress/buy.php',
  aive: 'https://www.contenta-software.com/aivideoenhancer/buy.php',
  cad: 'https://www.contenta-software.com/3dcadconverter/buy.php',
};

/** Tag download/buy links with MCP attribution, preserving existing query params and skipping if already tagged. */
export function withMcpAttribution(url, campaign) {
  if (/(?:[?&])utm_source=/.test(url)) return url;
  return `${url}${url.includes('?') ? '&' : '?'}utm_source=mcp&utm_medium=agent&utm_campaign=${encodeURIComponent(campaign)}`;
}

/** Return the buy.php URL for an app key tagged with MCP attribution. */
export function attributedBuyUrl(key, campaign = 'plugin') {
  if (!buyUrl[key]) throw new Error(`Unknown app key: ${key}`);
  return withMcpAttribution(buyUrl[key], campaign);
}

/**
 * "$129 to buy once, or subscribe..." The price is read from the buy page's getPrice() table (its first
 * 'lifetime' entry is the USD default), so the README never carries a second copy of the number.
 */
export function priceLine(key) {
  const php = fs.readFileSync(path.join(contenta, buyPage[key]), 'utf8');
  const m = php.match(/'lifetime'\s*=>\s*'(\$\d+)'/);
  if (!m) throw new Error(`${key}: no 'lifetime' price in ${buyPage[key]}`);
  return `${m[1]} to buy once, or subscribe. Prices: ${attributedBuyUrl(key, 'plugin')}`;
}

/** Developer facts per app: the schedule example, and what --json prints and the exit codes mean (one contract for all four). Match the skills. */
const cliJson = 'Every command takes `--json` and prints one JSON object on stdout (logs go to stderr): `success`, `exitCode`, `error`, `warnings`, `errors` and `outputs`, plus the trial fields when they apply. Add `--progress` for one `{"type":"progress",...}` line per finished file before that object.';
const cliExit = '0 done · 1 unexpected error · 2 invalid arguments · 3 input not found or unreadable · 4 some items failed (the others are written) · 5 nothing succeeded · 6 the licence or trial refused the run · 130 cancelled. The four ContentaSoft command lines share this table.';
export const developer = {
  cc: {
    scheduleNote: 'To convert each new photo saved to a folder while you are signed in, start `watch` at logon; it runs until you sign out or close its window:',
    schedule: 'schtasks /create /tn "Contenta Converter watch" /sc onlogon /tr "contenta watch D:\\Inbox -o D:\\Ready --format webp"',
    json: cliJson,
    exit: cliExit,
  },
  vr: {
    scheduleNote: 'To compress each new video saved to a folder while you are signed in, start `watch` at logon; it runs until you sign out or close its window:',
    schedule: 'schtasks /create /tn "VideoRecompress Studio watch" /sc onlogon /tr "videorecompress watch D:\\Camera -o D:\\Compressed --preset phone_archive"',
    json: cliJson,
    exit: cliExit,
  },
  aive: {
    scheduleNote: 'A nightly run with `--skip-existing` enhances only the videos that have no output yet:',
    schedule: 'schtasks /create /tn "AI Video Enhancer Studio nightly" /sc daily /st 02:00 /tr "aivideoenhancer batch D:\\Tapes -o D:\\Restored --preset old_video_restoration --skip-existing"',
    json: cliJson,
    exit: cliExit,
  },
  cad: {
    scheduleNote: 'To convert each new file saved to a folder while you are signed in, start `watch` at logon; it runs until you sign out or close its window:',
    schedule: 'schtasks /create /tn "3D CAD Converter watch" /sc onlogon /tr "cadconvert watch D:\\Parts -o D:\\Meshes --format 3mf --quality fine"',
    json: cliJson,
    exit: cliExit,
  },
};

/** The generated CLI and MCP reference per app (scripts/generate-cli-docs.py writes it into the public docs repo). */
const docsRepo = 'https://github.com/brunojanvier77/ContentaSoft/blob/main';
export const reference = {
  cc: { cli: `${docsRepo}/contenta-converter/cli.md`, mcp: `${docsRepo}/contenta-converter/mcp-server.md` },
  vr: { cli: `${docsRepo}/videorecompress/cli.md`, mcp: `${docsRepo}/videorecompress/mcp-server.md` },
  aive: { cli: `${docsRepo}/ai-video-enhancer/cli.md`, mcp: `${docsRepo}/ai-video-enhancer/mcp-server.md` },
  cad: { cli: `${docsRepo}/cad-converter/cli.md`, mcp: `${docsRepo}/cad-converter/mcp-server.md` },
};

/** Where each app keeps the usage-statistics switch, for machines where nobody opens the app. */
export const telemetrySwitch = {
  cc: { file: '%APPDATA%\\ContentaConverter\\settings.json', key: 'allowUsageMetrics' },
  vr: { file: '%APPDATA%\\VideoRecompressStudio\\settings.json', key: 'allowUsageMetrics' },
  aive: { file: '%APPDATA%\\AIVideoEnhancerStudio\\settings.json', key: 'AllowTelemetry' },
  cad: { file: '%APPDATA%\\CadConverter\\settings.json', key: 'AllowUsageMetrics' },
};

/**
 * Where the files are processed, one bullet each. No offline or no-upload claim next to an AI feature (copy
 * standard, section 4): AIVE says only where the work runs, and CC names its one Gemini tool separately.
 */
export const localWork = {
  cc: [
    'Converting, resizing, effects, metadata, PDF albums and slideshows run on this PC and need no internet connection.',
    'One tool uses the internet: `ai_transform` sends the image to Google Gemini on your own Gemini API key. The skill tells the agent to ask you first.',
  ],
  vr: ['Videos are compressed on this PC. They are not uploaded, and compressing needs no internet connection.'],
  aive: ['Videos are enhanced on this PC, on its own GPU.'],
  cad: ['Files are converted on this PC. They are not uploaded, and converting needs no internet connection.'],
};

/** CAD only: the format list buyers asked for, and what to do with native CAD files. Matches `cadconvert formats`. */
export const cadFormats = {
  read: 'STEP (.step, .stp), IGES (.iges, .igs), BREP, STL, OBJ, PLY, 3MF, glTF and GLB, FBX, Collada (.dae), VRML (.wrl, .vrml, .wrz), X3D, OFF, AMF, DXF, DWG, USD and USDZ',
  write: 'STEP, IGES, BREP, STL, OBJ, PLY, 3MF, glTF, GLB, FBX, Collada, VRML, X3D and OFF',
  native: 'SolidWorks (.sldprt, .sldasm), Fusion (.f3d), Inventor (.ipt, .iam), Creo (.prt), CATIA (.CATPart), Parasolid (.x_t) and ACIS (.sat) files do not open directly. Export the part or assembly as STEP from your CAD program, then convert the STEP file.',
};

/** The plugin's marketplace is the plugin's own repository, so the marketplace name is the repository name. */
export const repoName = (pluginName) => `${pluginName}-plugin`;

export function claudeInstall(pluginName) {
  const repo = repoName(pluginName);
  return { marketplaceAdd: `/plugin marketplace add contentasoftware/${repo}`, install: `/plugin install ${pluginName}@${repo}`,
    cliAdd: `claude plugin marketplace add contentasoftware/${repo}`, cliInstall: `claude plugin install ${pluginName}@${repo}` };
}

/**
 * CAD only: the plugin's three job commands (written to commands/ by build-plugins.mjs). Each names only tools
 * the CAD MCP server has had since 1.2.5 and says the free count and the price once, in plain words.
 * `price` is priceLine('cad'); `freeCount` is the full-quality free conversions per PC (see trial.cad).
 */
export function cadJobCommands({ price, freeCount }) {
  const offer = `Your first ${freeCount} conversions on this PC are free at full quality; after that a licence is ${String(price).replace(/\.$/, '')}.`;
  const cmd = (file, description, hint, lines) => ({
    file,
    markdown: `---\ndescription: ${description}\nargument-hint: ${hint}\n---\n\n${lines.join('\n')}\n`,
  });
  return [
    cmd('printable-stl.md', 'Make this STEP printable (STL)', '<STEP/IGES file or folder>', [
      'Make $ARGUMENTS ready for a 3D printer.',
      '',
      '1. For one file, call `convert_cad` with `input_path` set to the file, format `stl`, quality `fine`, up_axis `z` and units `mm`. Write the STL next to the source with `output_dir` unless the user named another place.',
      '2. For a folder, call `batch_convert_cad` with `input_dir` set to the folder and the same format, quality, up_axis and units.',
      '3. Tell the user where each STL was written, its triangle count and its file size. If a file failed, say which one and why, in one line.',
      '',
      `Then tell the user, once and plainly: ${offer}`,
    ]),
    cmd('web-ready-glb.md', 'Make this model web-ready (GLB under 1 MB)', '<3D file>', [
      'Make $ARGUMENTS small enough to show on a web page.',
      '',
      '1. Call `convert_cad` with `input_path` set to the file, format `glb`, compress `true`, max_size_mb `1` and up_axis `y`. Write the GLB next to the source with `output_dir` unless the user named another place.',
      '2. From the result, report withinBudget, outputBytes (as a size in KB or MB), and trianglesBefore and trianglesAfter.',
      '3. If withinBudget is false, say plainly that the file is still over 1 MB and give its size. Do not call it a success.',
      '4. Tell the user the compressed GLB opens in three.js, Babylon.js and Blender 3.0 or later.',
      '',
      `Then tell the user, once and plainly: ${offer}`,
    ]),
    cmd('whats-in-this-file.md', 'Show me what is in this file', '<3D file>', [
      'Show the user what is in $ARGUMENTS without converting it.',
      '',
      '1. Call `get_file_info` with `input_path` set to the file.',
      '2. Call `render_model` with `input_path` set to the file, views `["iso"]` and an `output_path` PNG next to the source, for one picture of the model.',
      '3. Answer in a few lines: the parts it contains, its overall size in mm (width x depth x height), its triangle count, and where the picture is.',
      '',
      'This does not convert anything, so it does not use up any free conversions.',
      `If the user then wants a converted copy, tell them, once and plainly: ${offer}`,
    ]),
  ];
}

/**
 * AIVE only: the plugin's three job commands (written to commands/ by build-plugins.mjs). Each names only
 * enhance_video, get_file_info, list_presets and get_license_status, and says the free-export count and the price
 * once. The first result is a free 10-second clip with a before/after video (a clip uses no free export; see
 * trial.aive). `price` is priceLine('aive'); `freeExports` is the clean full exports per PC.
 */
export function aiveJobCommands({ price, freeExports }) {
  const p = String(price).replace(/\.$/, '');
  const offer = `Your first ${freeExports} full exports on this PC are free, clean and full resolution, and 10-second clips stay free; after that a licence is ${p}${/https?:\/\/\S+$/.test(p) ? '' : '.'}`;
  const cmd = (file, description, hint, lines) => ({
    file,
    markdown: `---\ndescription: ${description}\nargument-hint: ${hint}\n---\n\n${lines.join('\n')}\n`,
  });
  const clipStart = 'with `clip` set to about a third of the duration in seconds (0 for a video shorter than 30 seconds)';
  return [
    cmd('rescue-old-tape.md', 'Rescue an old tape (free 10-second before/after first)', '<captured VHS, Video8, Hi8 or MiniDV video>', [
      'Restore $ARGUMENTS, a video captured from an old tape. Show a free sample before touching the whole tape.',
      '',
      '1. Call `get_file_info` with `input_path` set to the file, for its duration, resolution and isInterlaced.',
      `2. Call \`enhance_video\` with \`input_path\` set to the file, preset \`tape_restoration\`, ${clipStart}, and compare \`true\`. Write next to the source unless the user named another place.`,
      '3. Tell the user where the restored clip is (clipPath) and where the before/after video is (comparePaths), and ask them to watch the before/after.',
      '4. Say plainly that this 10-second clip is free: it does not use a free export. Clips from one video can cover up to 30 seconds a day.',
      '5. Offer the whole tape as a second step: the same `enhance_video` call without `clip`, which uses one full export. Run it only when the user says yes. `get_license_status` shows how many full exports are left.',
      '',
      `Then tell the user, once and plainly: ${offer}`,
    ]),
    cmd('steady-shaky-video.md', 'Steady a shaky video (free 10-second before/after first)', '<video file>', [
      'Steady $ARGUMENTS. Show a free sample before touching the whole video.',
      '',
      '1. Call `get_file_info` with `input_path` set to the file, for its duration and resolution.',
      `2. Call \`enhance_video\` with \`input_path\` set to the file, stabilize \`medium\`, ${clipStart}, and compare \`true\`. Write next to the source unless the user named another place.`,
      '3. Tell the user where the steadied clip is (clipPath) and where the before/after video is (comparePaths). Mention that steadying zooms in a little to hide the moving edge of the picture.',
      '4. Say plainly that this 10-second clip is free: it does not use a free export.',
      '5. Offer the whole video as a second step: the same `enhance_video` call without `clip`, which uses one full export. If the clip still shakes, offer stabilize `strong` instead. Run it only when the user says yes.',
      '',
      `Then tell the user, once and plainly: ${offer}`,
    ]),
    cmd('whats-in-this-video.md', 'Show me what is in this video', '<video file>', [
      'Show the user what $ARGUMENTS is, without enhancing it.',
      '',
      '1. Call `get_file_info` with `input_path` set to the file.',
      '2. Answer in a few lines: its resolution, its duration, its frame rate, and whether it is interlaced (isInterlaced).',
      '3. Say which preset fits: `tape_restoration` when the height is 576 lines or fewer or isInterlaced is true (an old tape, DV or TV capture). Otherwise call `list_presets` and name the one that fits what the user wants to fix.',
      '',
      'This does not enhance or convert anything, so it does not use a free export.',
      `If the user then wants an enhanced copy, tell them, once and plainly: ${offer}`,
    ]),
  ];
}
