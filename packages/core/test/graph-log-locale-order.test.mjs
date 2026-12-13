import assert from 'node:assert/strict';
import test from 'node:test';
import {
  applyClaimGraphLog,
  mergeClaimGraphLogs,
  serializeClaimGraphLog,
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

const emptyGraph = () => ({ version: 1, nodes: [], edges: [] });
const labelOf = (graph, id) => graph.nodes.find((n) => n.id === id)?.label;
const upsert = (actor, label, ts = 5) => ({
  op: 'upsert_node',
  id: 'n1',
  label,
  ts,
  actor,
});

test(
  'claim graph replay picks the same node label under every host collation',
  NEEDS_TWO_COLLATIONS,
  async () => {
    const log = {
      version: 1,
      ops: [
        upsert('\u00e4dia', 'written-by-adia'),
        upsert('zane', 'written-by-zane'),
      ],
    };
    const results = [];
    for (const locale of HOST_LOCALES) {
      results.push(
        await withHostCollation(locale, () => ({
          locale,
          label: labelOf(applyClaimGraphLog(emptyGraph(), log), 'n1'),
          order: mergeClaimGraphLogs(
            { version: 1, ops: [log.ops[1]] },
            { version: 1, ops: [log.ops[0]] }
          ).ops.map((op) => op.actor),
          bytes: Array.from(serializeClaimGraphLog(log)),
        }))
      );
    }
    for (const result of results) {
      // 'zane' < '\u00e4dia' in UTF-16 code units, so the op by '\u00e4dia' is applied last.
      assert.equal(result.label, 'written-by-adia', result.locale);
      assert.deepEqual(result.order, ['zane', '\u00e4dia'], result.locale);
    }
    assert.deepEqual(results[0].bytes, results[1].bytes);
  }
);

test('claim graph replay orders actors with tied timestamps by UTF-16 code units', async () => {
  const log = {
    version: 1,
    ops: [upsert('a', 'from-lower-a'), upsert('B', 'from-upper-B')],
  };
  // 'B' (U+0042) < 'a' (U+0061), so the op by 'a' is applied last. en-US
  // collation sorts 'a' before 'B'.
  const label = await withHostCollation('en-US', () =>
    labelOf(applyClaimGraphLog(emptyGraph(), log), 'n1')
  );
  assert.equal(label, 'from-lower-a');
});

test(
  'claim graph replay orders ops with the same timestamp and actor by content',
  NEEDS_TWO_COLLATIONS,
  async () => {
    const log = {
      version: 1,
      ops: [upsert('sam', '\u00fe text', 4), upsert('sam', 'z text', 4)],
    };
    for (const locale of HOST_LOCALES) {
      const result = await withHostCollation(locale, () => ({
        order: mergeClaimGraphLogs(
          { version: 1, ops: [log.ops[0]] },
          { version: 1, ops: [log.ops[1]] }
        ).ops.map((op) => op.label),
        label: labelOf(applyClaimGraphLog(emptyGraph(), log), 'n1'),
      }));
      // 'z text' < '\u00fe text' in UTF-16 code units (U+007A < U+00FE); en-US and
      // sv-SE collations order this pair differently from each other.
      assert.deepEqual(result.order, ['z text', '\u00fe text'], locale);
      assert.equal(result.label, '\u00fe text', locale);
    }
  }
);

test(
  'claim graph edge tombstones break timestamp ties by UTF-16 code units',
  NEEDS_TWO_COLLATIONS,
  async () => {
    const add = {
      op: 'add_edge',
      from: 'n1',
      p: 'cites',
      to: 'n2',
      ts: 5,
      actor: 'zane',
    };
    const [edge] = applyClaimGraphLog(emptyGraph(), {
      version: 1,
      ops: [add],
    }).edges;
    const log = {
      version: 1,
      ops: [
        add,
        { op: 'tombstone_edge', edgeId: edge.id, ts: 5, actor: '\u00e4dia' },
      ],
    };
    for (const locale of HOST_LOCALES) {
      const edges = await withHostCollation(
        locale,
        () => applyClaimGraphLog(emptyGraph(), log).edges
      );
      // The tombstone stamp (5, '\u00e4dia') is later than the add stamp (5, 'zane').
      assert.deepEqual(edges, [], locale);
    }
  }
);

test('claim graph replay and merge do not depend on input order', () => {
  const ops = [
    upsert('\u00e4dia', 'written-by-adia'),
    upsert('zane', 'written-by-zane'),
    upsert('B', 'from-upper-B'),
    upsert('sam', 'z text'),
  ];
  const reversed = [...ops].reverse();
  assert.deepEqual(
    applyClaimGraphLog(emptyGraph(), { version: 1, ops }),
    applyClaimGraphLog(emptyGraph(), { version: 1, ops: reversed })
  );
  const left = { version: 1, ops: ops.slice(0, 2) };
  const right = { version: 1, ops: ops.slice(2) };
  assert.deepEqual(
    mergeClaimGraphLogs(left, right),
    mergeClaimGraphLogs(right, left)
  );
});

test('claim graph replay still orders by timestamp first', async () => {
  const log = {
    version: 1,
    ops: [upsert('aaa', 'later', 9), upsert('zzz', 'earlier', 2)],
  };
  const label = await withHostCollation('sv-SE', () =>
    labelOf(applyClaimGraphLog(emptyGraph(), log), 'n1')
  );
  assert.equal(label, 'later');
});
