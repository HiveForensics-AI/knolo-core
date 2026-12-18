import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { createKnowledgeImageV5 } from '@knolo/core';
import { runEvidenceGate } from '../bin/evidence-gate.mjs';

test('evidence-gate rejects flags without a command, stray help arguments, and non-object request JSON', () => {
  // Flags without a subcommand must not silently succeed with help.
  assert.throws(
    () =>
      runEvidenceGate([
        '--image',
        'knowledge.v5',
        '--request',
        'request.json',
        '--out',
        'result.json',
      ]),
    /Missing command/
  );

  // help must reject stray positionals and options.
  assert.throws(() => runEvidenceGate(['help', 'typo']), /Unexpected argument: typo\./);
  assert.throws(
    () => runEvidenceGate(['help', '--image', 'knowledge.v5']),
    /help does not accept options\./
  );

  // check/explain --help must still reject stray extra positional arguments.
  assert.throws(
    () => runEvidenceGate(['check', '--help', 'stray']),
    /Unexpected argument: stray\./
  );
  assert.throws(
    () => runEvidenceGate(['--help', 'explain', 'stray']),
    /Unexpected argument: stray\./
  );

  // Non-object request JSON (null, array, string) must fail closed instead of spreading.
  const dir = mkdtempSync(path.join(tmpdir(), 'evidence-gate-req-'));
  try {
    const image = createKnowledgeImageV5({
      objects: [
        { kind: 'chunk', bytes: new TextEncoder().encode('fact'), meta: {} },
      ],
    });
    const imagePath = path.join(dir, 'knowledge.v5');
    writeFileSync(imagePath, image.bytes);

    for (const raw of ['null', '[]', '"text"', '42']) {
      const reqPath = path.join(dir, 'request.json');
      writeFileSync(reqPath, raw);
      assert.throws(
        () => runEvidenceGate(['check', '--image', imagePath, '--request', reqPath]),
        /request JSON must be an object/i
      );
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
