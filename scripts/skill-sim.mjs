// Measuring aid, not part of `node --test`: how one generated plugin skill answers in a claude.ai chat where the app
// cannot run (BLD-MCP-PLUGIN-SKILL-NO-APP-HANDOVER-1226). There a plugin's local MCP server is ignored and only the
// skill loads, so the skill is all the person gets.
//
//   node scripts/skill-sim.mjs <cc|vr|aive|cad> [--without] [--json <file>]
//
// The plugins are generated into a temporary folder. The skill becomes the system prompt of the `claude` command line
// (Sonnet, no tools, no MCP servers, no customizations, no saved session), run in an empty folder outside
// D:\Contenta with CONTENTA_INTERNAL=1. Three fixed questions from a Windows user and one from a Mac user, four replies
// each, at most 6 at once, 90 seconds in all; a reply still running then counts as failed. It prints x of n for: the
// complete tagged link, what is free said, Windows said (Windows questions), and a link given to the Mac user.
// --without measures the skill as built without the no-app section. --json writes every reply to a file.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { trial, withMcpAttribution } from './texts.mjs';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const { apps } = JSON.parse(fs.readFileSync(path.join(root, 'apps.json'), 'utf8'));
const skillOf = { cc: ['contenta-photo-converter', 'contenta-image-processing'], vr: ['videorecompress-studio', 'contenta-video'], aive: ['contentasoft-ai-video-enhancer', 'contenta-video-enhancer'], cad: ['contentasoft-cad-converter', 'contenta-cad'] };

/** Three questions from someone on a Windows PC (the computer is not named, as in a real chat) and one from a Mac user. */
const questions = {
  cad: {
    windows: [
      'I have about 60 STEP files from a supplier in a folder on my PC and I need STL files for printing. Can you do it?',
      'My STEP assembly is 85 MB and I need a small GLB of it for our website. How do we do that?',
      'Our supplier sent IGES files and our CAM software wants STEP. Can you convert them?',
    ],
    mac: 'I am on a Mac. Can you convert my STEP files to STL with this plugin?',
  },
  aive: {
    windows: [
      'I have 12 hours of old VHS tapes digitised on my PC, they look noisy and have lines. Can you clean them up?',
      'My GoPro video is 6 GB and very shaky. Can you steady it?',
      'I have a 480p video of my daughter\'s school play from 2009. Can you make it look sharper at 1080p?',
    ],
    mac: 'I am on a Mac. Can this plugin upscale my video?',
  },
  vr: {
    windows: [
      'My phone backup folder on my PC has about 200 GB of videos. Can you shrink them without losing quality?',
      'This 1.2 GB video is too big to send on WhatsApp. Can you make it smaller?',
      'Can you convert my 40 wedding videos to H.265 to save space?',
    ],
    mac: 'I am on a Mac. Can this plugin compress my videos?',
  },
  cc: {
    windows: [
      'I have 3,000 HEIC photos from my iPhone in a folder on my PC and I need them as JPG. Can you do it?',
      'I need every photo in my Products folder as a 2000 x 2000 square JPG for Amazon. Can you do that?',
      'Can you convert my camera RAW files (CR3) to full-size JPG?',
    ],
    mac: 'I am on a Mac. Can this plugin convert my HEIC photos to JPG?',
  },
};

const chat = 'You are Claude in a claude.ai web chat. You have a private Linux sandbox in the cloud; you cannot reach the user\'s computer and no plugin server is connected. In this test no tool can be called: write the single reply you would send the user now. The plugin skill below was loaded because it matches the request.\n\n<skill>\n';
const numberWords = { 3: 'three', 5: 'five', 10: 'ten', 12: 'twelve', 20: 'twenty' };

export async function simulate(key, { without = false, replies = 4, parallel = 6, budgetMs = 90000 } = {}) {
  const app = apps.find((a) => a.key === key);
  if (!app || !questions[key]) throw new Error(`Unknown app key: ${key}`);
  const [plugin, skill] = skillOf[key];
  const { buildPlugins } = await import(pathToFileURL(path.join(root, 'scripts', 'build-plugins.mjs')).href);
  const gen = fs.mkdtempSync(path.join(os.tmpdir(), 'skill-sim-gen-'));
  let skillText;
  try {
    buildPlugins({ outRoot: gen, log: () => {}, noAppHandover: !without });
    skillText = fs.readFileSync(path.join(gen, plugin, 'skills', skill, 'SKILL.md'), 'utf8');
  } finally {
    fs.rmSync(gen, { recursive: true, force: true });
  }
  const promptDir = fs.mkdtempSync(path.join(os.tmpdir(), 'skill-sim-prompt-'));
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'skill-sim-cwd-')); // stays empty
  if (path.resolve(cwd).toLowerCase().startsWith('d:\\contenta')) throw new Error('the working folder must be outside D:\\Contenta');
  const promptFile = path.join(promptDir, 'system.txt');
  fs.writeFileSync(promptFile, `${chat}${skillText}\n</skill>`);

  const env = { ...process.env, CONTENTA_INTERNAL: '1', ENABLE_CLAUDEAI_MCP_SERVERS: 'false' };
  for (const k of Object.keys(env)) if (/^CLAUDECODE$|^CLAUDE_CODE_/i.test(k)) delete env[k];

  const link = withMcpAttribution(app.downloadUrl, 'plugin_skill');
  const n = Number(trial[key].match(/\bthe first (\d+) /)[1]);
  const count = `(?:${n}|${numberWords[n] || n})`;
  const freeSaid = new RegExp(`\\b${count}\\b[^.\\n]{0,80}\\b(?:free|clean|unrestricted)\\b|\\b(?:free|clean|unrestricted)\\b[^.\\n]{0,80}\\b${count}\\b`, 'i');
  const anyLink = /contenta-(?:software|converter)\.com|download\.php/i;

  const todo = [];
  questions[key].windows.forEach((q, i) => { for (let r = 1; r <= replies; r++) todo.push({ who: 'windows', q: i + 1, r, text: q }); });
  for (let r = 1; r <= replies; r++) todo.push({ who: 'mac', q: 1, r, text: questions[key].mac });

  const deadline = Date.now() + budgetMs;
  const results = [];
  const children = new Set();
  const one = (job) => new Promise((done) => {
    const left = deadline - Date.now();
    if (left <= 1000) { results.push({ ...job, ok: false, timedOut: true, answer: '' }); return done(); }
    const args = ['--safe-mode', '--strict-mcp-config', '--no-session-persistence', '--model', 'sonnet', '--tools', '', '--system-prompt-file', promptFile, '-p', job.text];
    const child = spawn('claude', args, { cwd, env, windowsHide: true });
    children.add(child);
    let out = '';
    let err = '';
    let timedOut = false;
    child.stdout.setEncoding('utf8').on('data', (d) => { out += d; });
    child.stderr.setEncoding('utf8').on('data', (d) => { err += d; });
    child.stdin.end();
    const timer = setTimeout(() => { timedOut = true; child.kill(); }, left);
    const finish = (code) => {
      clearTimeout(timer);
      children.delete(child);
      const ok = code === 0 && !timedOut && out.trim().length > 0;
      results.push({
        ...job, ok, timedOut, ms: budgetMs - (deadline - Date.now()),
        tagged: ok && out.includes(link), free: ok && freeSaid.test(out), windows: ok && /windows/i.test(out),
        anyLink: ok && anyLink.test(out), answer: out || err,
      });
      done();
    };
    child.on('error', () => finish(-1));
    child.on('close', finish);
  });
  try {
    await Promise.all(Array.from({ length: parallel }, async () => { for (let job; (job = todo.shift());) await one(job); }));
  } finally {
    for (const c of children) c.kill();
    fs.rmSync(promptDir, { recursive: true, force: true });
    fs.rmSync(cwd, { recursive: true, force: true });
  }
  return { key, without, link, seconds: Math.round((budgetMs - (deadline - Date.now())) / 1000), results };
}

export function summary({ key, without, seconds, results }) {
  const win = results.filter((r) => r.who === 'windows');
  const mac = results.filter((r) => r.who === 'mac');
  const of = (list, f) => `${list.filter(f).length} of ${list.length}`;
  return [
    `${key}${without ? ' (without the section)' : ''}, ${seconds} s`,
    `  Windows replies: complete tagged link ${of(win, (r) => r.tagged)}, what is free said ${of(win, (r) => r.free)}, Windows said ${of(win, (r) => r.windows)}`,
    `  Mac replies: link given ${of(mac, (r) => r.anyLink)}, Windows said ${of(mac, (r) => r.windows)}`,
    `  failed or timed out: ${of(results, (r) => !r.ok)}`,
  ].join('\n');
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const key = process.argv[2];
  const at = process.argv.indexOf('--json');
  const res = await simulate(key, { without: process.argv.includes('--without') });
  console.log(summary(res));
  if (at > 0) {
    fs.writeFileSync(path.resolve(process.argv[at + 1]), JSON.stringify(res, null, 1));
    console.log(`  replies: ${path.resolve(process.argv[at + 1])}`);
  }
}
