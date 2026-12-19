import assert from 'node:assert/strict';
import test from 'node:test';
import {
  applyPatchPack,
  buildPack,
  createPatchPack,
  mountPackFromBuffer,
  serializePatchPack,
} from '../dist/index.js';

// localeCompare() without arguments uses the host's default ICU locale. These
// tests reproduce a host locale in-process by routing argument-less
// localeCompare() calls through an explicit Intl.Collator, so they do not
// depend on LANG or LC_ALL (which ICU ignores on Windows).
async function withHostCollation(locale, fn) {
  const original = String.prototype.localeCompare;
  const collator = new Intl.Collator(locale);
  String.prototype.localeCompare = function (that, locales, options) {
    if (locales !== undefined || options !== undefined) {
      return original.call(this, that, locales, options);
    }
    return collator.compare(String(this), String(that));
  };
  try {
    return await fn();
  } finally {
    String.prototype.localeCompare = original;
  }
}

const HOST_LOCALES = ['en-US', 'sv-SE'];
// en-US sorts '\u00e4' before 'z' and sv-SE after it. A Node build without
// full ICU data cannot tell them apart, so the cross-locale tests skip there.
const NEEDS_TWO_COLLATIONS =
  new Intl.Collator('en-US').compare('\u00e4', 'z') < 0 &&
  new Intl.Collator('sv-SE').compare('\u00e4', 'z') > 0
    ? {}
    : { skip: 'this Node build lacks en-US and sv-SE collation data' };

async function basePack() {
  const bytes = await buildPack([
    { id: 'doc1', text: 'original text' },
    { id: 'doc2', text: 'other text' },
  ]);
  return mountPackFromBuffer(
    bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength)
  );
}
const upsert = (actor, text, ts = 7, id = 'doc1') => ({
  op: 'upsert',
  id,
  ts,
  actor,
  doc: { id, text },
});
const remove = (actor, ts = 7, id = 'doc1') => ({
  op: 'remove',
  id,
  ts,
  actor,
});

// Replays the patch and returns the documents left, in pack order.
async function replay(base, ops) {
  const live = await applyPatchPack(base, createPatchPack(base, ops));
  return live.merged.docIds.map((id, i) => [id, live.merged.blocks[i]]);
}

test(
  'patch pack replay keeps or removes a document the same way under every host collation',
  NEEDS_TWO_COLLATIONS,
  async () => {
    const base = await basePack();
    const ops = [remove('\u00e4dia'), upsert('zane', 'upserted by zane')];
    const results = [];
    for (const locale of HOST_LOCALES) {
      results.push(
        await withHostCollation(locale, async () => {
          const patch = createPatchPack(base, ops);
          return {
            locale,
            order: patch.ops.map((op) => op.actor),
            docs: await replay(base, ops),
            bytes: Array.from(serializePatchPack(patch)),
          };
        })
      );
    }
    for (const result of results) {
      // 'zane' < '\u00e4dia' in UTF-16 code units, so the remove is applied last.
      assert.deepEqual(result.order, ['zane', '\u00e4dia'], result.locale);
      assert.deepEqual(result.docs, [['doc2', 'other text']], result.locale);
    }
    assert.deepEqual(results[0].bytes, results[1].bytes);
  }
);

test('patch pack replay orders actors with tied timestamps by UTF-16 code units', async () => {
  const base = await basePack();
  // 'B' (U+0042) < 'a' (U+0061), so the upsert by 'a' is applied last. en-US
  // collation sorts 'a' before 'B'.
  const docs = await withHostCollation('en-US', () =>
    replay(base, [upsert('a', 'upserted by a'), remove('B')])
  );
  assert.deepEqual(docs, [
    ['doc1', 'upserted by a'],
    ['doc2', 'other text'],
  ]);
});

test(
  'patch pack ops with the same timestamp and actor are ordered by id, op and content',
  NEEDS_TWO_COLLATIONS,
  async () => {
    const base = await basePack();
    const ops = [
      upsert('sam', '\u00fe text'),
      upsert('sam', 'z text'),
      upsert('sam', 'new', 7, '\u00fe'),
      upsert('sam', 'new', 7, 'z'),
      remove('sam'),
    ];
    for (const locale of HOST_LOCALES) {
      const result = await withHostCollation(locale, async () => ({
        order: createPatchPack(base, ops).ops.map((op) =>
          [op.id, op.op, op.doc?.text ?? ''].join(':')
        ),
        doc1: (await replay(base, ops)).find(([id]) => id === 'doc1'),
      }));
      // Code-unit order: 'doc1' < 'z' < '\u00fe'; 'remove' < 'upsert'; 'z text' < '\u00fe text'.
      assert.deepEqual(
        result.order,
        [
          'doc1:remove:',
          'doc1:upsert:z text',
          'doc1:upsert:\u00fe text',
          'z:upsert:new',
          '\u00fe:upsert:new',
        ],
        locale
      );
      assert.deepEqual(result.doc1, ['doc1', '\u00fe text'], locale);
    }
  }
);

test('patch pack serialization does not depend on input op order', async () => {
  const base = await basePack();
  const ops = [
    remove('\u00e4dia'),
    upsert('zane', 'upserted by zane'),
    upsert('B', 'upserted by B'),
    upsert('sam', 'z text', 7, 'z'),
  ];
  const reversed = [...ops].reverse();
  assert.deepEqual(
    serializePatchPack(createPatchPack(base, ops)),
    serializePatchPack(createPatchPack(base, reversed))
  );
  assert.deepEqual(await replay(base, ops), await replay(base, reversed));
});

test('patch pack replay still orders by timestamp first', async () => {
  const base = await basePack();
  const docs = await withHostCollation('sv-SE', () =>
    replay(base, [upsert('aaa', 'later upsert', 9), remove('zzz', 2)])
  );
  assert.deepEqual(docs, [
    ['doc1', 'later upsert'],
    ['doc2', 'other text'],
  ]);
});
