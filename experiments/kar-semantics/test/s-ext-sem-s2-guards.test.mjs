import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { PROMPT_DIGEST, S2_MODEL, compileWithModel } from '../src/s2.mjs';
import { sha256Text } from '../src/canonicalize.mjs';

const tokenize = (text) =>
  text
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean)
    .map((term) => ({ term }));

test('compileWithModel skips corrupt cache lines, handles non-array model fields, and avoids Object.prototype collisions in aliases', async (t) => {
  await assert.rejects(() => compileWithModel([], null), TypeError);

  const dir = mkdtempSync(path.join(os.tmpdir(), 'knolo-s2-guards-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const cacheFile = path.join(dir, 'cache.jsonl');

  const passage = '. The rule remains constructor.';
  const payload = [{ index: 0, passage }];
  const cacheKey = sha256Text(`${PROMPT_DIGEST}\n${S2_MODEL}\n${JSON.stringify(payload)}`);

  const lines = [
    '{corrupt json line',
    JSON.stringify({ key: 'bad-val', value: 'not-array' }),
    JSON.stringify({
      key: cacheKey,
      value: [
        {
          index: 0,
          subject: 'rule',
          predicate: 'constructor',
          object: 'active',
          modality: 'prohibit',
          aliases: 123,
          relations: 'not-array',
          conditions: 'not-array',
        },
      ],
    }),
  ];
  writeFileSync(cacheFile, `${lines.join('\n')}\n`);

  const res = await compileWithModel(
    [{ id: 'd1', heading: '', text: 'The rule remains constructor.' }],
    tokenize,
    { cacheFile }
  );
  assert.equal(res.cacheHits, 1);
  assert.equal(res.calls, 0);
  assert.equal(res.artifact.claims.length, 1);
  assert.deepEqual(res.artifact.aliases.constructor, ['constructor']);
});
