import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {
  PROMPT_DIGEST,
  S2_MODEL,
  compileWithModel,
  sentenceGated,
} from '../src/s2.mjs';
import { sha256Text } from '../src/canonicalize.mjs';

const tokenize = (text) =>
  text
    .toLowerCase()
    .split(/[^a-z0-9_]+/)
    .filter(Boolean)
    .map((term) => ({ term }));

test('compileWithModel skips corrupt cache lines, handles non-array fields, avoids __proto__/constructor collisions, and stays ban-clean', async (t) => {
  const source = readFileSync(
    path.join(import.meta.dirname, '../src/s2.mjs'),
    'utf8'
  );
  for (const ban of [
    'non-terminable',
    'irrevocable',
    'grandfathered',
    'cutoff',
    'minimum annual',
    'counterQuery',
    'qualifierQuery',
    'master subscription',
    'twelve-month',
    'kar-theory/fixtures',
  ]) {
    assert.equal(source.includes(ban), false, `banned token present: ${ban}`);
  }

  await assert.rejects(() => compileWithModel([], null), TypeError);
  assert.equal(sentenceGated(Symbol('s')), false);
  assert.equal(sentenceGated(Object.create(null)), false);

  const dir = mkdtempSync(path.join(os.tmpdir(), 'knolo-s2-guards-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const cacheFile = path.join(dir, 'cache.jsonl');

  const passage1 = '. The rule remains constructor.';
  const passage2 = '. The rule remains __proto__.';
  const payload = [
    { index: 0, passage: passage1 },
    { index: 1, passage: passage2 },
  ].sort((a, b) => (sha256Text(a.passage) < sha256Text(b.passage) ? -1 : 1));
  payload.forEach((entry, idx) => {
    entry.index = idx;
  });
  const cacheKey = sha256Text(
    `${PROMPT_DIGEST}\n${S2_MODEL}\n${JSON.stringify(payload)}`
  );

  const lines = [
    '{corrupt json line',
    JSON.stringify({ key: 'bad-val', value: 'not-array' }),
    JSON.stringify({
      key: cacheKey,
      value: [
        {
          index: 0,
          subject: 'rule',
          predicate: payload[0].passage.includes('__proto__')
            ? '__proto__'
            : 'constructor',
          object: 'active',
          modality: 'prohibit',
          aliases: 123,
          relations: 'not-array',
          conditions: 'not-array',
        },
        {
          index: 1,
          subject: 'rule',
          predicate: payload[1].passage.includes('__proto__')
            ? '__proto__'
            : 'constructor',
          object: 'active',
          modality: 'prohibit',
          aliases: ['__proto__', 'constructor'],
          relations: null,
          conditions: null,
        },
      ],
    }),
  ];
  writeFileSync(cacheFile, `${lines.join('\n')}\n`);

  const res = await compileWithModel(
    [
      { id: 'd1', heading: '', text: 'The rule remains constructor.' },
      { id: 'd2', heading: '', text: 'The rule remains __proto__.' },
    ],
    tokenize,
    { cacheFile }
  );
  assert.equal(res.cacheHits, 1);
  assert.equal(res.calls, 0);
  assert.equal(res.artifact.claims.length, 2);
  assert.ok(Array.isArray(res.artifact.aliases.constructor));
  assert.equal(
    Object.prototype.hasOwnProperty.call(res.artifact.aliases, '__proto__'),
    true
  );
  assert.equal(Object.getPrototypeOf(res.artifact.aliases), Object.prototype);
});

test('compileWithModel rejects exotic options, revoked Proxies, sparse 10M docs, and -0 lengths', async () => {
  let unhandled = 0;
  const onUnhandled = () => {
    unhandled += 1;
  };
  process.on('unhandledRejection', onUnhandled);
  try {
    const revObj = Proxy.revocable({}, {});
    revObj.revoke();
    const revArr = Proxy.revocable([], {});
    revArr.revoke();
    const rejected = Promise.reject(new Error('nope'));
    rejected.catch(() => {});
    const strippedRej = Object.setPrototypeOf(rejected, null);
    const strippedErr = Object.setPrototypeOf(new Error('x'), null);
    const strippedWr = Object.setPrototypeOf(new WeakRef({}), null);
    const strippedFr = Object.setPrototypeOf(
      new FinalizationRegistry(() => {}),
      null
    );

    for (const badOpts of [
      null,
      [],
      new Date(),
      new Map(),
      new Set(),
      strippedErr,
      strippedWr,
      strippedFr,
      strippedRej,
      Object.setPrototypeOf(new URL('https://example.com'), null),
      Object.setPrototypeOf(new URL('https://example.com'), Object.prototype),
      Object.setPrototypeOf(new URLSearchParams('a=1'), null),
      Object.setPrototypeOf(new URLSearchParams('a=1'), Object.prototype),
      revObj.proxy,
    ]) {
      await assert.rejects(
        () => compileWithModel([], tokenize, badOpts),
        TypeError
      );
    }

    const hugeSparse = new Array(10_000_000);
    await assert.rejects(
      () => compileWithModel(hugeSparse, tokenize),
      TypeError
    );
    await assert.rejects(
      () => compileWithModel(revArr.proxy, tokenize),
      TypeError
    );

    const negZeroLen = new Proxy([], {
      get(target, prop, receiver) {
        if (prop === 'length') return -0;
        return Reflect.get(target, prop, receiver);
      },
    });
    await assert.rejects(
      () => compileWithModel(negZeroLen, tokenize),
      TypeError
    );

    await new Promise((resolve) => setTimeout(resolve, 10));
    assert.equal(unhandled, 0);
  } finally {
    process.off('unhandledRejection', onUnhandled);
  }
});

test('compileWithModel single-reads doc.source.validFrom/validTo across multiple claims and rejects 0 -> -0 length mutation', async (t) => {
  let lenReads = 0;
  const mutNegZeroArr = new Proxy([], {
    get(target, prop, receiver) {
      if (prop === 'length') {
        lenReads += 1;
        return lenReads === 1 ? 0 : -0;
      }
      return Reflect.get(target, prop, receiver);
    },
  });
  await assert.rejects(
    () => compileWithModel(mutNegZeroArr, tokenize),
    TypeError
  );

  const dir = mkdtempSync(path.join(os.tmpdir(), 'knolo-s2-toctou-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const cacheFile = path.join(dir, 'cache.jsonl');
  const passage = '. The rule remains active.';
  const payload = [{ index: 0, passage }];
  const cacheKey = sha256Text(
    `${PROMPT_DIGEST}\n${S2_MODEL}\n${JSON.stringify(payload)}`
  );
  writeFileSync(
    cacheFile,
    `${JSON.stringify({
      key: cacheKey,
      value: [
        {
          index: 0,
          subject: 'rule',
          predicate: 'active',
          object: 'one',
          modality: 'permit',
          aliases: ['active'],
          relations: [],
        },
        {
          index: 0,
          subject: 'rule',
          predicate: 'active',
          object: 'two',
          modality: 'prohibit',
          aliases: ['active'],
          relations: [],
        },
      ],
    })}\n`
  );

  let validFromReads = 0;
  let validToReads = 0;
  const source = {};
  Object.defineProperty(source, 'validFrom', {
    enumerable: true,
    get() {
      validFromReads += 1;
      return validFromReads === 1 ? '2024-01-01' : '';
    },
  });
  Object.defineProperty(source, 'validTo', {
    enumerable: true,
    get() {
      validToReads += 1;
      return validToReads === 1 ? '2025-01-01' : '';
    },
  });

  const res = await compileWithModel(
    [{ id: 'd1', heading: '', text: 'The rule remains active.', source }],
    tokenize,
    { cacheFile }
  );
  assert.equal(validFromReads, 1);
  assert.equal(validToReads, 1);
  const validAfterEdges = res.artifact.edges.filter(
    (e) => e.relation === 'valid_after'
  );
  const validBeforeEdges = res.artifact.edges.filter(
    (e) => e.relation === 'valid_before'
  );
  assert.equal(validAfterEdges.length, 2);
  assert.equal(validBeforeEdges.length, 2);
});
