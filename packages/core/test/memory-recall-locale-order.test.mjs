import assert from 'node:assert/strict';
import test from 'node:test';
import { recall } from '../dist/index.js';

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
const SKIP_AA = needsTwoCollations('aa', 'ab', 'da-DK');
const memory = (id, extra = {}) => ({
  version: 1,
  id,
  kind: 'note',
  text: 'alpha',
  labels: [],
  ts: 5,
  actor: 'agent',
  links: [],
  ...extra,
});
const ids = (hits) => hits.map((hit) => hit.id);

test(
  'recall breaks score and timestamp ties the same way under every host collation',
  SKIP_AE,
  () => {
    const memories = [memory('\u00e4'), memory('z')];
    for (const locale of HOST_LOCALES) {
      const hits = withHostCollation(locale, () => recall(memories, 'alpha'));
      // 'z' < '\u00e4' in UTF-16 code units (U+007A < U+00E4).
      assert.deepEqual(ids(hits), ['z', '\u00e4'], locale);
    }
  }
);

test(
  'recall topK keeps the same memory under every host collation',
  SKIP_AE,
  () => {
    const memories = [memory('\u00e4'), memory('z')];
    for (const locale of HOST_LOCALES) {
      const hits = withHostCollation(locale, () =>
        recall(memories, 'alpha', { topK: 1 })
      );
      assert.deepEqual(ids(hits), ['z'], locale);
    }
  }
);

test(
  'recall topK keeps the same memory for createMemoryId-style ids on a Danish host',
  SKIP_AA,
  () => {
    const memories = [memory('mem_ab01'), memory('mem_aa02')];
    for (const locale of ['en-US', 'da-DK']) {
      const hits = withHostCollation(locale, () =>
        recall(memories, 'alpha', { topK: 1 })
      );
      assert.deepEqual(ids(hits), ['mem_aa02'], locale);
    }
  }
);

test('recall breaks ties by UTF-16 code units (uppercase first), not by en-US collation', () => {
  // 'B' (U+0042) < 'a' (U+0061); en-US collation sorts 'a' before 'B'.
  const hits = withHostCollation('en-US', () =>
    recall([memory('a'), memory('B')], 'alpha')
  );
  assert.deepEqual(ids(hits), ['B', 'a']);
});

test('recall breaks ties by ASCII punctuation in UTF-16 code unit order', () => {
  // '1' (U+0031) < '_' (U+005F); en-US collation sorts '_' before digits.
  const hits = withHostCollation('en-US', () =>
    recall([memory('note_2'), memory('note1')], 'alpha')
  );
  assert.deepEqual(ids(hits), ['note1', 'note_2']);
});

test('recall ranks score before timestamp and id', () => {
  const memories = [
    memory('a', { ts: 100 }),
    memory('z', { ts: 1, text: 'alpha beta' }),
  ];
  const hits = withHostCollation('sv-SE', () => recall(memories, 'alpha beta'));
  assert.deepEqual(ids(hits), ['z', 'a']);
});

test('recall ranks newer timestamps before the id when scores tie', () => {
  const memories = [memory('a', { ts: 1 }), memory('z', { ts: 100 })];
  const hits = withHostCollation('sv-SE', () => recall(memories, 'alpha'));
  assert.deepEqual(ids(hits), ['z', 'a']);
});

test('recall resolves canonically equivalent ids independently of input order', () => {
  // '\u00e9' and 'e\u0301' are different strings that collation treats as
  // equal, so a locale-aware sort would keep whichever came first.
  const memories = [memory('\u00e9'), memory('e\u0301')];
  for (const locale of HOST_LOCALES) {
    withHostCollation(locale, () => {
      const expected = ['e\u0301', '\u00e9'];
      assert.deepEqual(ids(recall(memories, 'alpha')), expected);
      assert.deepEqual(ids(recall([...memories].reverse(), 'alpha')), expected);
      assert.deepEqual(ids(recall(memories, 'alpha', { topK: 1 })), [
        'e\u0301',
      ]);
      assert.deepEqual(
        ids(recall([...memories].reverse(), 'alpha', { topK: 1 })),
        ['e\u0301']
      );
    });
  }
});

test('recall order does not depend on input order', () => {
  const memories = [memory('\u00e4'), memory('z'), memory('B'), memory('a')];
  assert.deepEqual(
    ids(recall(memories, 'alpha')),
    ids(recall([...memories].reverse(), 'alpha'))
  );
});
