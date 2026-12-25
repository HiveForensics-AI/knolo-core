import assert from 'node:assert/strict';
import test from 'node:test';
import {
  applyMemoryLog,
  createCortex,
  deserializeMemoryLog,
  labelMemory,
  mergeMemoryLogs,
  normalizeMemoryInput,
  remember as rememberMemory,
  serializeMemoryLog,
} from '../dist/memory/index.js';

// localeCompare() without arguments uses the host's default ICU locale. These
// tests reproduce a host locale in-process by routing argument-less
// localeCompare() calls through an explicit Intl.Collator, so they do not
// depend on LANG or LC_ALL (which ICU ignores on Windows). The helper patches
// String.prototype, so the tests in this file must stay sequential (the
// node:test default).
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
const EN_US = new Intl.Collator('en-US');
const SV_SE = new Intl.Collator('sv-SE');
// en-US sorts '\u00e4' before 'z' and '\u00fe' after it; sv-SE does the
// opposite for both ('\u00fe' as "th"). A Node build without that data cannot
// tell the two collations apart, so the cross-locale tests skip there.
const NEEDS_TWO_COLLATIONS =
  EN_US.compare('\u00e4', 'z') < 0 &&
  SV_SE.compare('\u00e4', 'z') > 0 &&
  EN_US.compare('\u00fe', 'z') > 0 &&
  SV_SE.compare('\u00fe', 'z') < 0
    ? {}
    : { skip: 'this Node build cannot tell en-US and sv-SE collation apart' };

// Danish collation reads "aa" as "\u00e5", sorted after "z", so even ids made
// of "mem_" and lowercase hex digits can collate differently from code units.
const DA_DK = new Intl.Collator('da-DK');
const NEEDS_DANISH =
  DA_DK.compare('aa', 'b') > 0
    ? {}
    : { skip: 'this Node build lacks Danish collation data' };
const byCodeUnits = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

// Built like remember() in src/memory/cortex.ts: the op carries the stored
// memory, id included, as MemoryOpV1 requires.
const remember = (actor, text = 'remembered text', extra = {}) => {
  const ts = extra.ts ?? 3;
  return {
    op: 'remember',
    ts,
    actor,
    memory: normalizeMemoryInput(
      { kind: 'fact', text, labels: extra.labels },
      { actor, ts }
    ),
  };
};
const forget = (actor, id, ts = 3) => ({ op: 'forget', id, ts, actor });
// The id applyMemoryLog() stores a remembered memory under (a content hash);
// the op already carries it, which keeps forget() tombstones effective.
const storedId = (op) => {
  const [memory] = applyMemoryLog({ version: 1, ops: [op] });
  assert.equal(memory.id, op.memory.id);
  return memory.id;
};
// Returns two items whose keys start with "mem_aa" and "mem_b": in code units
// "mem_aa" sorts first, under Danish collation "mem_b" does.
function danishReorderedPair(count, makeItem, keyOf) {
  let aa;
  let b;
  for (let i = 0; i < count && !(aa && b); i += 1) {
    const item = makeItem(i);
    const key = keyOf(item);
    if (!aa && key.startsWith('mem_aa')) aa = item;
    if (!b && key.startsWith('mem_b')) b = item;
  }
  return aa && b ? [aa, b] : undefined;
}

test(
  'memory log replay orders and forgets a memory the same way under every host collation',
  NEEDS_TWO_COLLATIONS,
  async () => {
    const rememberOp = remember('zane');
    const forgetOp = forget('\u00e4dia', storedId(rememberOp));
    const results = [];
    for (const locale of HOST_LOCALES) {
      results.push(
        await withHostCollation(locale, () => {
          const log = mergeMemoryLogs(
            { version: 1, ops: [forgetOp] },
            { version: 1, ops: [rememberOp] }
          );
          const bytes = serializeMemoryLog(log);
          const roundTrip = deserializeMemoryLog(bytes);
          return {
            locale,
            order: log.ops.map((op) => op.op),
            remembered: applyMemoryLog(log).map((m) => m.text),
            bytes: Array.from(bytes),
            roundTrip: roundTrip.ops.map((op) => [op.op, op.actor, op.ts]),
            reserialized: Array.from(serializeMemoryLog(roundTrip)),
            replayed: applyMemoryLog(roundTrip),
          };
        })
      );
    }
    for (const result of results) {
      // 'zane' < '\u00e4dia' in UTF-16 code units, so the remember is applied
      // first on every host (en-US collation put the forget first). Replay ends
      // without the memory either way, because forget() tombstones its id.
      assert.deepEqual(result.order, ['remember', 'forget'], result.locale);
      assert.deepEqual(result.remembered, [], result.locale);
      assert.deepEqual(
        result.roundTrip,
        [
          ['remember', 'zane', 3],
          ['forget', '\u00e4dia', 3],
        ],
        result.locale
      );
      assert.deepEqual(result.reserialized, result.bytes, result.locale);
      assert.deepEqual(result.replayed, [], result.locale);
    }
    assert.deepEqual(results[0].bytes, results[1].bytes);
  }
);

test('memory log replay orders actors with tied timestamps by UTF-16 code units, before the op kind', async () => {
  // Each case is [remember actor, forget actor, the order of the ops]. The op
  // kind only breaks ties between equal actors, so a forget by the smaller
  // actor is ordered before the remember. Replay ends without the memory in
  // every case, because forget() tombstones the id; the order is what the
  // merged and serialized log must keep identical on every host.
  //  - 'B' (U+0042) < 'a' (U+0061), although en-US collation sorts 'a' first.
  //  - The decomposed 'e\u0301' (U+0065 U+0301) < the composed '\u00e9'
  //    (U+00E9); en-US collation treats them as equal, so the op kind (remember
  //    first) would decide. Only the case where the forget carries the
  //    decomposed actor tells these two strings apart.
  const cases = [
    ['B', 'a', ['remember', 'forget']],
    ['a', 'B', ['forget', 'remember']],
    ['e\u0301', '\u00e9', ['remember', 'forget']],
    ['\u00e9', 'e\u0301', ['forget', 'remember']],
  ];
  for (const [rememberActor, forgetActor, order] of cases) {
    const rememberOp = remember(rememberActor);
    const forgetOp = forget(forgetActor, storedId(rememberOp));
    for (const ops of [
      [forgetOp, rememberOp],
      [rememberOp, forgetOp],
    ]) {
      const label = rememberActor + '/' + forgetActor;
      const result = await withHostCollation('en-US', () => {
        const log = { version: 1, ops };
        return {
          order: mergeMemoryLogs(log, { version: 1, ops: [] }).ops.map(
            (op) => op.op
          ),
          remembered: applyMemoryLog(log).length,
        };
      });
      assert.deepEqual(result.order, order, label);
      assert.equal(result.remembered, 0, label);
    }
  }
});

test(
  'memory log orders ops with the same timestamp, actor and kind by content',
  NEEDS_TWO_COLLATIONS,
  async () => {
    // Same kind, text, timestamp and actor, so the same stored id: only the
    // labels differ, which the content tie-break compares.
    const left = {
      version: 1,
      ops: [remember('sam', 'same text', { labels: ['\u00fe'] })],
    };
    const right = {
      version: 1,
      ops: [remember('sam', 'same text', { labels: ['z'] })],
    };
    // The two ops must share a stored id, or the content comparison below
    // would never be reached.
    assert.equal(left.ops[0].memory.id, right.ops[0].memory.id);
    for (const locale of HOST_LOCALES) {
      const [merged, reversed] = await withHostCollation(locale, () => [
        mergeMemoryLogs(left, right),
        mergeMemoryLogs(right, left),
      ]);
      // Merging is commutative, and 'z' < '\u00fe' in UTF-16 code units
      // (U+007A < U+00FE).
      assert.deepEqual(merged, reversed, locale);
      assert.deepEqual(
        merged.ops.map((op) => op.memory.labels),
        [['z'], ['\u00fe']],
        locale
      );
    }
  }
);

test(
  'labelled memory ops serialize and apply the same way under every host collation',
  NEEDS_TWO_COLLATIONS,
  async () => {
    const rememberOp = remember('sam', 'labelled', { labels: ['\u00fe', 'z'] });
    const labelOp = {
      op: 'label',
      ts: 4,
      actor: 'sam',
      id: storedId(rememberOp),
      labels: ['\u00fe', 'y'],
    };
    const log = { version: 1, ops: [rememberOp, labelOp] };
    const runs = [];
    for (const locale of HOST_LOCALES) {
      runs.push(
        await withHostCollation(locale, () => {
          const bytes = serializeMemoryLog(log);
          const ops = deserializeMemoryLog(bytes).ops;
          return {
            bytes: Array.from(bytes),
            normalized: [ops[0].memory.labels, ops[1].labels],
            applied: applyMemoryLog(log),
          };
        })
      );
    }
    // Code-unit order: 'y' < 'z' < '\u00fe'.
    assert.deepEqual(runs[0].normalized, [
      ['z', '\u00fe'],
      ['y', '\u00fe'],
    ]);
    assert.deepEqual(runs[0].applied[0].labels, ['y', 'z', '\u00fe']);
    assert.deepEqual(runs[0].bytes, runs[1].bytes);
    assert.deepEqual(runs[0].normalized, runs[1].normalized);
    assert.deepEqual(runs[0].applied, runs[1].applied);
  }
);

test(
  'applied memories and links are ordered by UTF-16 code units under Danish collation',
  NEEDS_DANISH,
  async () => {
    const memories = danishReorderedPair(
      5000,
      (i) => remember('sam', 'memory ' + i),
      storedId
    );
    assert.ok(
      memories,
      'expected two stored ids that Danish collation reorders'
    );
    const from = storedId(memories[0]);
    const linkOp = (i) => ({
      op: 'link',
      ts: 3,
      actor: 'sam',
      from,
      to: 'target ' + i,
      relation: 'mentions',
    });
    const linkIdOf = (op) =>
      applyMemoryLog({ version: 1, ops: [memories[0], op] })[0].links[0].id;
    const links = danishReorderedPair(5000, linkOp, linkIdOf);
    assert.ok(links, 'expected two link ids that Danish collation reorders');

    const applied = await withHostCollation('da-DK', () =>
      applyMemoryLog({ version: 1, ops: [...memories, ...links] })
    );
    const memoryIds = applied.map((m) => m.id);
    const linkIds = applied.find((m) => m.id === from).links.map((l) => l.id);
    for (const ids of [memoryIds, linkIds]) {
      assert.equal(ids.length, 2);
      assert.deepEqual(ids, [...ids].sort(byCodeUnits));
      assert.notDeepEqual(ids, [...ids].sort(DA_DK.compare));
    }
  }
);

test('memory log merge orders every op kind by rank, not input order', () => {
  const rememberOp = remember('sam');
  const id = storedId(rememberOp);
  const ops = [
    forget('sam', id),
    { op: 'link', ts: 3, actor: 'sam', from: id, to: 'x', relation: 'r' },
    { op: 'label', ts: 3, actor: 'sam', id, labels: ['tag'] },
    rememberOp,
  ];
  const left = { version: 1, ops: ops.slice(0, 2) };
  const right = { version: 1, ops: ops.slice(2) };
  const merged = mergeMemoryLogs(left, right);
  assert.deepEqual(merged, mergeMemoryLogs(right, left));
  assert.deepEqual(
    merged.ops.map((op) => op.op),
    ['remember', 'label', 'link', 'forget']
  );
});

test('memory log replay still orders by timestamp before actor and op kind', async () => {
  // Actor order alone would apply the forget by 'aaa' first.
  const rememberOp = remember('zzz', 'remembered text', { ts: 2 });
  const forgetOp = forget('aaa', storedId(rememberOp), 9);
  const result = await withHostCollation('sv-SE', () => {
    const log = mergeMemoryLogs(
      { version: 1, ops: [forgetOp] },
      { version: 1, ops: [rememberOp] }
    );
    return {
      order: log.ops.map((op) => op.op),
      remembered: applyMemoryLog(log).map((m) => m.text),
    };
  });
  // The forget (ts 9) runs last and deletes the stored memory.
  assert.deepEqual(result.order, ['remember', 'forget']);
  assert.deepEqual(result.remembered, []);

  // The op kind alone would apply the remember (ts 9) first; the earlier
  // forget (ts 2) is applied first instead and still tombstones the id.
  const lateRemember = remember('sam', 'remembered text', { ts: 9 });
  const earlyForget = forget('sam', storedId(lateRemember), 2);
  for (const ops of [
    [earlyForget, lateRemember],
    [lateRemember, earlyForget],
  ]) {
    const log = { version: 1, ops };
    assert.deepEqual(
      mergeMemoryLogs(log, { version: 1, ops: [] }).ops.map((op) => op.op),
      ['forget', 'remember']
    );
    assert.equal(applyMemoryLog(log).length, 0);
  }
});

test('forget() tombstones the stored id whichever op the log applies first', () => {
  // Pins the outcome the order tests above rely on: the remember op carries its
  // stored id, so a forget applied before it still removes the memory, also
  // after a serialize/deserialize round trip.
  for (const [rememberTs, forgetTs] of [
    [9, 2],
    [2, 9],
    [5, 5],
  ]) {
    const rememberOp = remember('sam', 'remembered text', { ts: rememberTs });
    const log = {
      version: 1,
      ops: [forget('sam', storedId(rememberOp), forgetTs), rememberOp],
    };
    const label = rememberTs + '/' + forgetTs;
    assert.equal(applyMemoryLog(log).length, 0, label);
    const merged = mergeMemoryLogs(log, { version: 1, ops: [] });
    assert.equal(applyMemoryLog(merged).length, 0, label);
    const roundTrip = deserializeMemoryLog(serializeMemoryLog(merged));
    assert.equal(applyMemoryLog(roundTrip).length, 0, label);
  }
});

test('unlabelled memory log merge, serialization and replay never call localeCompare', (t) => {
  // Remember and label ops with two or more labels still pass through
  // label.ts, which calls localeCompare() before log.ts sorts the result again
  // by code units; the ops below carry no labels.
  const rememberOp = remember('zane');
  const ops = [
    rememberOp,
    remember('\u00e4dia', 'other text'),
    forget('\u00e4dia', storedId(rememberOp)),
    {
      op: 'link',
      ts: 3,
      actor: 'sam',
      from: storedId(rememberOp),
      to: 'x',
      relation: 'mentions',
    },
    {
      op: 'link',
      ts: 3,
      actor: 'sam',
      from: storedId(rememberOp),
      to: 'y',
      relation: 'mentions',
    },
  ];
  const localeCompare = t.mock.method(String.prototype, 'localeCompare');
  const log = mergeMemoryLogs(
    { version: 1, ops: ops.slice(1) },
    { version: 1, ops: ops.slice(0, 1) }
  );
  deserializeMemoryLog(serializeMemoryLog(log));
  applyMemoryLog(log);
  assert.equal(localeCompare.mock.callCount(), 0);
});

test(
  'memory log ops built on each host with two or more labels serialize and replay the same way',
  NEEDS_TWO_COLLATIONS,
  async () => {
    // Unlike the tests above, the ops are created inside withHostCollation(),
    // through remember() and labelMemory(), so their labels arrive in the
    // order label.ts gives on that host. Both remembers share one id
    // (createMemoryId() leaves labels out), so the tie-break key decides
    // which one replay keeps; the two label ops tie the same way.
    const results = [];
    for (const locale of HOST_LOCALES) {
      results.push(
        await withHostCollation(locale, () => {
          let cortex = createCortex({ actor: 'sam', now: () => 3 });
          cortex = rememberMemory(cortex, {
            kind: 'fact',
            text: 'same text',
            labels: ['\u00fe', 'z'],
          }).cortex;
          cortex = rememberMemory(cortex, {
            kind: 'fact',
            text: 'same text',
            labels: ['zz'],
          }).cortex;
          const id = cortex.memories[0].id;
          cortex = labelMemory(cortex, id, ['\u00fe', 'x']).cortex;
          cortex = labelMemory(cortex, id, ['xx']).cortex;
          const bytes = serializeMemoryLog(cortex.log);
          return {
            locale,
            labels: cortex.memories.map((m) => m.labels),
            bytes: Array.from(bytes),
            reserialized: Array.from(
              serializeMemoryLog(deserializeMemoryLog(bytes))
            ),
          };
        })
      );
    }
    const [first, ...rest] = results;
    assert.deepEqual(first.reserialized, first.bytes, first.locale);
    for (const result of rest) {
      assert.deepEqual(result.reserialized, result.bytes, result.locale);
      assert.deepEqual(result.labels, first.labels, result.locale);
      assert.deepEqual(result.bytes, first.bytes, result.locale);
    }
    assert.deepEqual(first.labels, [['x', 'xx', 'zz', '\u00fe']]);
  }
);
