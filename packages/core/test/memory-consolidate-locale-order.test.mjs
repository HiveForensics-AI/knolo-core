import assert from 'node:assert/strict';
import test from 'node:test';
import { buildPack, consolidateMemories } from '../dist/index.js';

// localeCompare() without arguments uses the host's default ICU locale. These
// tests reproduce a host locale in-process by routing argument-less
// localeCompare() calls through an explicit Intl.Collator, so they do not
// depend on LANG or LC_ALL (which ICU ignores on Windows).
function withHostCollation(locale, fn) {
  const original = String.prototype.localeCompare;
  const collator = new Intl.Collator(locale);
  String.prototype.localeCompare = function (that, locales, options) {
    if (locales !== undefined || options !== undefined) {
      return original.call(this, that, locales, options);
    }
    return collator.compare(String(this), String(that));
  };
  try {
    return fn();
  } finally {
    String.prototype.localeCompare = original;
  }
}

const HOST_LOCALES = ['en-US', 'sv-SE'];
// Skips unless this Node build orders (first, second) one way under en-US
// collation and the other way under `other`.
function needsTwoCollations(first, second, other = 'sv-SE') {
  return new Intl.Collator('en-US').compare(first, second) < 0 &&
    new Intl.Collator(other).compare(first, second) > 0
    ? {}
    : {
        skip: `en-US and ${other} collation order these strings the same way on this Node build, so the cross-collation case cannot be reproduced`,
      };
}

const SKIP_AE = needsTwoCollations('\u00e4', 'z');
// da-DK collation sorts 'aa' as '\u00e5', after 'z'.
const SKIP_AA = needsTwoCollations(
  'mem_aa02000000000000',
  'mem_ab01000000000000',
  'da-DK'
);
const memory = (id, extra = {}) => ({
  version: 1,
  id,
  kind: 'note',
  text: `text of ${id}`,
  labels: [],
  ts: 5,
  actor: 'agent',
  links: [],
  ...extra,
});
const ids = (docs) => docs.map((doc) => doc.id);
const consolidate = (memories) => consolidateMemories(memories, { now: 100 });

test(
  'consolidation orders memories with the same timestamp the same way under every host collation',
  SKIP_AE,
  () => {
    const memories = [memory('\u00e4'), memory('z')];
    const results = HOST_LOCALES.map((locale) =>
      withHostCollation(locale, () => consolidate(memories))
    );
    for (const docs of results) {
      // 'z' < '\u00e4' in UTF-16 code units (U+007A < U+00E4).
      assert.deepEqual(ids(docs), ['z', '\u00e4']);
    }
    assert.deepEqual(results[0], results[1]);
  }
);

test(
  'consolidation orders createMemoryId-style ids the same way on a Danish host',
  SKIP_AA,
  () => {
    const memories = [
      memory('mem_ab01000000000000'),
      memory('mem_aa02000000000000'),
    ];
    for (const locale of ['en-US', 'da-DK']) {
      const docs = withHostCollation(locale, () => consolidate(memories));
      assert.deepEqual(
        ids(docs),
        ['mem_aa02000000000000', 'mem_ab01000000000000'],
        locale
      );
    }
  }
);

test(
  'a pack built from consolidated createMemoryId-style ids has the same bytes on a Danish host',
  SKIP_AA,
  async () => {
    const memories = [
      memory('mem_ab01000000000000'),
      memory('mem_aa02000000000000'),
    ];
    const packs = [];
    for (const locale of ['en-US', 'da-DK']) {
      // Only the consolidation runs under the emulated host collation.
      const docs = withHostCollation(locale, () => consolidate(memories));
      packs.push(Buffer.from(await buildPack(docs)));
    }
    assert.ok(packs[0].length > 0);
    assert.ok(
      packs[0].equals(packs[1]),
      'pack bytes should match across en-US and da-DK'
    );
  }
);

test('consolidation breaks ties by UTF-16 code units (uppercase first), not by en-US collation', () => {
  // 'B' (U+0042) < 'a' (U+0061); en-US collation sorts 'a' before 'B'.
  const docs = withHostCollation('en-US', () =>
    consolidate([memory('a'), memory('B')])
  );
  assert.deepEqual(ids(docs), ['B', 'a']);
});

test('consolidation breaks ties by ASCII punctuation in UTF-16 code unit order', () => {
  // '1' (U+0031) < '_' (U+005F); en-US collation sorts '_' before digits.
  const docs = withHostCollation('en-US', () =>
    consolidate([memory('note_2'), memory('note1')])
  );
  assert.deepEqual(ids(docs), ['note1', 'note_2']);
});

test('consolidation still orders by timestamp before the id', () => {
  const docs = withHostCollation('sv-SE', () =>
    consolidate([memory('a', { ts: 9 }), memory('z', { ts: 2 })])
  );
  assert.deepEqual(ids(docs), ['z', 'a']);
});

test('consolidation resolves canonically equivalent ids independently of input order', () => {
  const memories = [memory('\u00e9'), memory('e\u0301')];
  for (const locale of HOST_LOCALES) {
    withHostCollation(locale, () => {
      const expected = ['e\u0301', '\u00e9'];
      assert.deepEqual(ids(consolidate(memories)), expected);
      assert.deepEqual(ids(consolidate([...memories].reverse())), expected);
    });
  }
});

test('consolidation order does not depend on input order', () => {
  const memories = [memory('\u00e4'), memory('z'), memory('B'), memory('a')];
  assert.deepEqual(consolidate(memories), consolidate([...memories].reverse()));
});

test('consolidation still applies multi-value kind and namespace filters under any collation', () => {
  const memories = [
    memory('a', { kind: 'Fact', namespace: 'Team.Docs' }),
    memory('b', { kind: 'Note', namespace: 'Other.Docs' }),
    memory('c', { kind: 'Fact', namespace: 'Excluded' }),
    memory('d', { kind: 'Decision', namespace: 'Team.Docs' }),
  ];
  for (const locale of HOST_LOCALES) {
    const docs = withHostCollation(locale, () =>
      consolidateMemories(memories, {
        now: 100,
        kind: ['note', 'fact', 'Fact'],
        namespace: ['other', 'team'],
      })
    );
    assert.deepEqual(ids(docs), ['a', 'b'], locale);
  }
});
