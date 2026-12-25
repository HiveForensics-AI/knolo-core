import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createCortex,
  matchesMemoryLabels,
  normalizeMemoryInput,
  remember,
  validateMemoryLabels,
} from '../dist/index.js';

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
const byCodeUnits = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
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

// '\u00f8' sorts next to 'o' in en-US collation and after 'z' in sv-SE.
const SKIP_OSLASH = needsTwoCollations('\u00f8', 'z');
// cs-CZ collation sorts 'ch' as one letter after 'h'.
const SKIP_CH = needsTwoCollations('architecture', 'area', 'cs-CZ');
// da-DK collation sorts 'aa' as '\u00e5', after 'z'.
const SKIP_AA = needsTwoCollations('aa', 'ab', 'da-DK');

test(
  'memory labels are ordered the same way under every host collation',
  SKIP_OSLASH,
  () => {
    for (const locale of HOST_LOCALES) {
      const labels = withHostCollation(locale, () =>
        validateMemoryLabels(['\u00f8', 'z', 'a'])
      );
      // 'z' < '\u00f8' in UTF-16 code units (U+007A < U+00F8).
      assert.deepEqual(labels, ['a', 'z', '\u00f8'], locale);
    }
  }
);

test(
  'plain ASCII memory labels are ordered the same way on a Czech host',
  SKIP_CH,
  () => {
    for (const locale of ['en-US', 'cs-CZ']) {
      assert.deepEqual(
        withHostCollation(locale, () =>
          validateMemoryLabels(['area', 'architecture'])
        ),
        ['architecture', 'area'],
        locale
      );
    }
  }
);

test(
  'plain ASCII memory labels are ordered the same way on a Danish host',
  SKIP_AA,
  () => {
    for (const locale of ['en-US', 'da-DK']) {
      assert.deepEqual(
        withHostCollation(locale, () => validateMemoryLabels(['ab', 'aa'])),
        ['aa', 'ab'],
        locale
      );
    }
  }
);

test(
  'a normalized memory keeps its labels in code unit order under every host collation',
  SKIP_OSLASH,
  () => {
    const memories = HOST_LOCALES.map((locale) =>
      withHostCollation(locale, () =>
        normalizeMemoryInput({
          kind: 'note',
          text: 'text',
          labels: ['\u00f8', 'z'],
          ts: 1,
        })
      )
    );
    assert.deepEqual(memories[0].labels, ['z', '\u00f8']);
    assert.deepEqual(memories[1].labels, ['z', '\u00f8']);
    assert.deepEqual(memories[0], memories[1]);
  }
);

test('memory labels order ASCII punctuation by UTF-16 code units', () => {
  // '-' < '.' < digits < '_' in code units; en-US collation sorts '_' first.
  const labels = withHostCollation('en-US', () =>
    validateMemoryLabels(['a_b', 'a1', 'a.b', 'a-b'])
  );
  assert.deepEqual(labels, ['a-b', 'a.b', 'a1', 'a_b']);
});

test(
  'non-ASCII digits in memory labels are ordered by UTF-16 code units under en-US collation',
  new Intl.Collator('en-US').compare('a\u0661', 'a2') < 0
    ? {}
    : {
        skip: 'en-US collation does not order these strings differently from code units on this Node build, so the divergence cannot be reproduced',
      },
  () => {
    // Normalization keeps '\u0661' (Arabic-Indic digit one), and en-US
    // collation sorts 'a\u0661' before 'a2' although '2' (U+0032) < '\u0661' (U+0661).
    for (const input of [
      ['a2', 'a\u0661'],
      ['a\u0661', 'a2'],
    ]) {
      assert.deepEqual(
        withHostCollation('en-US', () => validateMemoryLabels(input)),
        ['a2', 'a\u0661']
      );
    }
  }
);

test('memory label order does not depend on input order and drops duplicates', () => {
  const input = ['b', 'a_b', 'a-b', '\u00f8', 'a.b', 'a1', 'b', 'a1'];
  const expected = ['a-b', 'a.b', 'a1', 'a_b', 'b', '\u00f8'];
  assert.deepEqual(validateMemoryLabels(input), expected);
  assert.deepEqual(validateMemoryLabels([...input].reverse()), expected);
});

test('memory label matching still accepts a prefix label under every host collation', () => {
  for (const locale of HOST_LOCALES) {
    withHostCollation(locale, () => {
      assert.equal(matchesMemoryLabels(['\u00f8.sub', 'z'], '\u00f8'), true);
      assert.equal(matchesMemoryLabels(['z'], '\u00f8'), false);
    });
  }
});

test('the id of a memory does not depend on its labels', () => {
  // Normalization sorts the labels, so reordering them proves nothing: use
  // different label sets with kind, text, ts and actor held constant.
  const make = (labels) =>
    normalizeMemoryInput({ kind: 'note', text: 'text', labels, ts: 1 });
  const base = make(['a_b', 'b']);
  assert.ok(base.id);
  assert.notDeepEqual(make([]).labels, base.labels);
  assert.equal(make([]).id, base.id);
  assert.equal(make(['x']).id, base.id);
});

test('remember() returns the memory the cortex stores, labels included, under every host collation', () => {
  // label.ts orders labels by code units and memory/log.ts replays them in the
  // same order, so the memory remember() returns is the one in cortex.memories.
  for (const locale of ['en-US', 'sv-SE', 'cs-CZ']) {
    for (const labels of [
      ['a_b', 'a1', 'z', '\u00f8'],
      ['area', 'architecture'],
    ]) {
      const result = withHostCollation(locale, () =>
        remember(createCortex({ now: () => 1 }), {
          kind: 'note',
          text: 'same text',
          labels,
        })
      );
      const label = locale + ' ' + JSON.stringify(labels);
      assert.deepEqual(result.cortex.memories, [result.memory], label);
      assert.deepEqual(
        result.memory.labels,
        [...labels].sort(byCodeUnits),
        label
      );
    }
  }
});

test('two remembers that share an id keep the same one under every host collation', () => {
  // Labels are not part of the memory id, so these two remembers share one.
  // memory/log.ts replays them in code unit order of their label keys
  // ('a-c' before 'a1,a_b': U+002D < U+0031) and keeps the last one replayed,
  // whatever the host collation and whatever order they were remembered in.
  for (const locale of ['en-US', 'sv-SE', 'cs-CZ']) {
    for (const reversed of [false, true]) {
      const inputs = [
        { kind: 'fact', text: 'same', labels: ['a_b', 'a1'], confidence: 0.9 },
        { kind: 'fact', text: 'same', labels: ['a-c'], confidence: 0.1 },
      ];
      if (reversed) inputs.reverse();
      const cortex = withHostCollation(locale, () =>
        inputs.reduce(
          (c, input) => remember(c, input).cortex,
          createCortex({ actor: 'sam', now: () => 5 })
        )
      );
      const label = locale + (reversed ? ' reversed' : '');
      assert.equal(cortex.memories.length, 1, label);
      assert.deepEqual(cortex.memories[0].labels, ['a1', 'a_b'], label);
      assert.equal(cortex.memories[0].confidence, 0.9, label);
    }
  }
});
