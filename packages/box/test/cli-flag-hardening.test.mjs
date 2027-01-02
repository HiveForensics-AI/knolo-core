import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { main } from '../dist/cli.js';

test('knolo-box CLI rejects whitespace/NUL flag values and overflowing msFlag integers', async () => {
  const dir = fs.mkdtempSync(
    path.join(os.tmpdir(), 'knolo-box-cli-hardening-')
  );
  const cfgPath = path.join(dir, 'box.json');
  fs.writeFileSync(
    cfgPath,
    JSON.stringify({
      output: path.join(dir, 'out'),
      grokHome: dir,
      agents: ['box'],
      scopes: {
        files: { roots: [] },
        skills: { roots: [] },
        memory: { roots: [] },
        transcripts: { roots: [] },
      },
    })
  );
  const errors = [];
  const origError = console.error;
  console.error = (...args) => errors.push(args.join(' '));
  try {
    const code1 = await main(['init', '--config', '   '], {}, dir);
    assert.equal(code1, 1);
    assert.match(errors.at(-1), /--config needs a path/);

    const code2 = await main(['init', '--config', 'box\0.json'], {}, dir);
    assert.equal(code2, 1);
    assert.match(errors.at(-1), /--config needs a path/);

    const code3 = await main(
      ['watch', '--config', cfgPath, '--debounce', '999999999999999999999'],
      {},
      dir
    );
    assert.equal(code3, 1);
    assert.match(
      errors.at(-1),
      /--debounce needs a whole number of milliseconds/
    );
  } finally {
    console.error = origError;
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
