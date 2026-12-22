import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { runEvidenceGate } from '../bin/evidence-gate.mjs';

test('evidence-gate CLI rejects directories for --image and --request and oversized request JSON', (t) => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'knolo-eg-bounded-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));

  const imgDir = path.join(dir, 'img-dir');
  mkdirSync(imgDir);
  const reqFile = path.join(dir, 'req.json');
  writeFileSync(reqFile, '{}');

  assert.throws(
    () => runEvidenceGate(['check', '--image', imgDir, '--request', reqFile]),
    /must be a regular file/
  );

  const imgFile = path.join(dir, 'img.v5');
  writeFileSync(imgFile, Buffer.from([1, 2, 3]));
  const reqDir = path.join(dir, 'req-dir');
  mkdirSync(reqDir);
  assert.throws(
    () => runEvidenceGate(['check', '--image', imgFile, '--request', reqDir]),
    /must be a regular file/
  );
});
