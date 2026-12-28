import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { runEvidenceGate } from '../bin/evidence-gate.mjs';

test('evidence-gate names the image file it cannot read', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'knolo-eg-image-'));

  // Missing image file.
  await assert.rejects(
    async () =>
      runEvidenceGate([
        'check',
        '--image',
        path.join(dir, 'missing.v5'),
        '--request',
        path.join(dir, 'request.json'),
      ]),
    (error) =>
      error.message ===
      `EVIDENCE_GATE_INPUT: ${path.join(dir, 'missing.v5')} is not a readable image file (ENOENT).`
  );

  // A directory given where the image file is expected.
  const imageDir = path.join(dir, 'image-dir');
  await import('node:fs/promises').then((fs) => fs.mkdir(imageDir));
  await assert.rejects(
    async () =>
      runEvidenceGate([
        'check',
        '--image',
        imageDir,
        '--request',
        path.join(dir, 'request.json'),
      ]),
    (error) =>
      error.message ===
      `EVIDENCE_GATE_INPUT: ${imageDir} is not a readable image file (EISDIR).`
  );

  // A plain file in the parent position of the image path.
  const fileParent = path.join(dir, 'file-parent');
  writeFileSync(fileParent, 'not a directory');
  await assert.rejects(
    async () =>
      runEvidenceGate([
        'explain',
        '--image',
        path.join(fileParent, 'image.v5'),
        '--request',
        path.join(dir, 'request.json'),
        '--result',
        path.join(dir, 'result.json'),
      ]),
    (error) =>
      error.message ===
      `EVIDENCE_GATE_INPUT: ${path.join(fileParent, 'image.v5')} is not a readable image file (ENOTDIR).`
  );
});
