import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { verifyBox } from '../dist/build.js';

test('verifyBox ignores inherited strict flag and rejects non-object options', async () => {
  const dir = fs.mkdtempSync(
    path.join(os.tmpdir(), 'knolo-box-build-hardening-')
  );
  try {
    const config = {
      output: path.join(dir, 'out'),
      grokHome: dir,
      agents: ['box'],
      scopes: {
        files: { roots: [] },
        skills: { roots: [] },
        memory: { roots: [] },
        transcripts: { roots: [] },
      },
    };
    await assert.rejects(() => verifyBox(config, null), TypeError);
    await assert.rejects(() => verifyBox(config, []), TypeError);
    const inherited = Object.create({ strict: true });
    const report = await verifyBox(config, inherited);
    assert.equal(report.strict, false);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
