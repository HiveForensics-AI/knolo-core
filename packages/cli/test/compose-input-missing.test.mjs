import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { runComposeCli } from '../bin/compose.mjs';

test('knolo compose names the missing members, policy, host, image, or composition file', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'knolo-compose-input-'));
  const missing = (name) => path.join(dir, name);
  const outDir = path.join(dir, 'composition-out');

  // members file is missing.
  await assert.rejects(
    () =>
      runComposeCli('compose', ['create',
        '--members',
        missing('members.json'),
        '--out',
        outDir,
      ]),
    (error) =>
      error.message ===
      `KAR_INPUT_NOT_FOUND: ${missing('members.json')} is missing.`
  );

  // A valid members file with a missing --policy.
  const membersFile = path.join(dir, 'members.json');
  writeFileSync(
    membersFile,
    JSON.stringify({ format: 'composition-members-1', version: 1, members: [] })
  );
  await assert.rejects(
    () =>
      runComposeCli('compose', ['create',
        '--members',
        membersFile,
        '--policy',
        missing('policy.json'),
        '--out',
        outDir,
      ]),
    (error) =>
      error.message ===
      `KAR_INPUT_NOT_FOUND: ${missing('policy.json')} is missing.`
  );

  // A composition directory without composition.json.
  const emptyComposition = path.join(dir, 'composition');
  await assert.rejects(
    () => runComposeCli('compose', ['verify', emptyComposition]),
    (error) =>
      error.message ===
      `KAR_INPUT_NOT_FOUND: ${path.join(emptyComposition, 'composition.json')} is missing.`
  );

  // excerpt with a missing --image.
  await assert.rejects(
    () =>
      runComposeCli('compose', ['excerpt',
        '--image',
        missing('image.knolo'),
        '--object',
        'obj-1',
        '--out',
        path.join(dir, 'excerpt.json'),
      ]),
    (error) =>
      error.message ===
      `KAR_INPUT_NOT_FOUND: ${missing('image.knolo')} is missing.`
  );
});
