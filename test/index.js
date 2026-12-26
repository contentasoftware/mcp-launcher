// Node 24 resolves "node --test <directory>" as a module. Load the same files
// as the package test script, keeping each file's setup and cleanup local.
const { readdirSync } = require('node:fs');
const { describe } = require('node:test');

for (const file of readdirSync(__dirname).filter(name => name.endsWith('.test.mjs')).sort()) {
  describe(file, async () => { await import('./' + file); });
}
