import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import {
  mergePhrasePositions,
  resolveVqfPhraseOptions,
} from '../dist/compression/vqf1/phrase_factor.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

test('resolveVqfPhraseOptions rejects inherited Object.prototype profile names and exotic options', () => {
  for (const badProfile of [
    'toString',
    'constructor',
    'valueOf',
    '__proto__',
  ]) {
    assert.throws(
      () => resolveVqfPhraseOptions({ profile: badProfile }),
      /Unsupported VQF compression profile/
    );
  }

  assert.throws(
    () => resolveVqfPhraseOptions(Object.setPrototypeOf(new Map(), null)),
    /plain object/
  );

  assert.throws(
    () => resolveVqfPhraseOptions({ phraseFactoring: ['bad'] }),
    /boolean or plain object/
  );

  const inheritedOpts = Object.create({ profile: 'balanced' });
  assert.throws(() => resolveVqfPhraseOptions(inheritedOpts), /plain object/);

  const nullProtoOpts = Object.create(null);
  nullProtoOpts.profile = 'balanced';
  nullProtoOpts.phraseFactoring = Object.assign(Object.create(null), {
    minPhraseLength: 3,
  });
  const resolvedNull = resolveVqfPhraseOptions(nullProtoOpts);
  assert.equal(resolvedNull.profile, 'balanced');
  assert.equal(resolvedNull.parameters.minPhraseLength, 3);
});

test('phrase_factor does not rely on host-dependent localeCompare', () => {
  const src = readFileSync(
    path.resolve(__dirname, '../src/compression/vqf1/phrase_factor.ts'),
    'utf8'
  );
  assert.equal(src.includes('localeCompare'), false);
});

test('mergePhrasePositions rejects non-integer or NaN offsets cleanly', () => {
  assert.throws(
    () =>
      mergePhrasePositions(
        [],
        [{ termIds: [1, 2], termOrdinals: [0, 1], documents: [] }],
        [{ phraseIndex: 0, offsets: [Number.NaN] }]
      ),
    /out of range/
  );
});
