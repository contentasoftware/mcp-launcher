import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { askExamples } from '../scripts/texts.mjs';

const packages = {
  aive: 'ai-video-enhancer-mcp',
  cad: 'cad-converter-mcp',
  cc: 'contenta-photo-converter-mcp',
  vr: 'videorecompress-mcp',
};

for (const [key, dir] of Object.entries(packages)) {
  const readme = readFileSync(new URL(`../packages/${dir}/README.md`, import.meta.url), 'utf8');
  const sections = readme.split(/^#{2,3} /m);
  const examples = sections.find(s => s.startsWith('What to ask your agent\n'));

  test(`${dir} shows all three job prompts after Key tools`, () => {
    assert.ok(examples, 'missing ## What to ask your agent');
    assert.match(readme, /^## What to ask your agent$/m);
    assert.match(sections[sections.indexOf(examples) - 1], /^Key tools\n/);
    assert.equal(askExamples[key].length, 3);
    assert.deepEqual(examples.match(/^- .+$/gm), askExamples[key].map(prompt => `- ${prompt}`));
    assert.doesNotMatch(examples, /print_ready_stl/);
  });

  test(`${dir} avoids unpublished starters and hardcoded prices`, () => {
    assert.doesNotMatch(readme, /@contentasoft\/(?:step-to-web-glb|qrp-to-pdf|rescue-old-tape)|\$\s*\d/i);
  });

  if (key === 'aive' || key === 'cad') {
    test(`${dir} highlights one-call tools in the table and examples`, () => {
      const tools = sections.find(s => s.startsWith('Key tools\n'));
      const names = key === 'cad' ? ['web_ready_glb'] : ['rescue_old_tape', 'try_video_fix'];
      for (const name of names) {
        assert.ok(tools.split('\n').some(line => line.startsWith(`| \`${name}\` |`)), `missing row for ${name}`);
      }
      if (key === 'aive') {
        assert.match(tools, /^\| `try_video_fix` \| .*free 10-second.*preview/im);
        assert.match(tools, /NVIDIA RTX.*required.*AI upscaling/i);
      }
      for (const name of names) assert.ok(examples?.includes(`\`${name}\``), `missing hint for ${name}`);
    });
  }
}
