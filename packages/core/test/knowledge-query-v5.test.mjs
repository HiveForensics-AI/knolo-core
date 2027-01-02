import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import {
  createKnowledgeImageV5,
  createKnowledgeQueryIndexV5,
  parseKnowledgeQueryV5,
  queryKnowledgeImageV5,
  verifyKnowledgeQueryResultV5,
} from '../dist/index.js';

function fixtureImage() {
  return Uint8Array.from(
    Buffer.from(
      readFileSync(
        '../../conformance/v5/knowledge-image-v5.fixture.base64',
        'utf8'
      ).trim(),
      'base64'
    )
  );
}

test('V5 EQL query roots are deterministic and verifiable', () => {
  const image = fixtureImage();
  const first = queryKnowledgeImageV5(
    image,
    'FROM metadata SEARCH "hello" LIMIT 10'
  );
  const second = queryKnowledgeImageV5(
    image,
    'from metadata search "HELLO" limit 10'
  );
  assert.deepEqual(second, first);
  assert.equal(
    first.planRoot,
    'sha256-832b843bb24c188ec60f54689a2e6c3af7c4c8c1121c3c8fa782a89b06db5d11'
  );
  assert.equal(
    first.resultRoot,
    'sha256-577f70602232871a16191a9648ddac3a8788f9508898ddad2f6a287efb489f9b'
  );
  assert.equal(first.hits.length, 1);
  verifyKnowledgeQueryResultV5(image, first);
});

test('V5 query verification is independent of hit object property order', () => {
  const image = fixtureImage();
  const result = queryKnowledgeImageV5(
    image,
    'FROM metadata SEARCH "hello" LIMIT 10'
  );
  const reordered = {
    ...result,
    hits: result.hits.map((hit) =>
      Object.fromEntries(Object.entries(hit).reverse())
    ),
  };

  assert.notEqual(JSON.stringify(reordered.hits), JSON.stringify(result.hits));
  assert.doesNotThrow(() => verifyKnowledgeQueryResultV5(image, reordered));
});

test('V5 query verification treats undefined optional hit fields as omitted', () => {
  const image = fixtureImage();
  const result = queryKnowledgeImageV5(
    image,
    'FROM metadata SEARCH "hello" LIMIT 10'
  );
  const withUndefinedOptional = {
    ...result,
    hits: result.hits.map((hit) => ({
      ...hit,
      joinedObjectIds: undefined,
    })),
  };

  assert.ok(
    withUndefinedOptional.hits.every((hit) =>
      Object.hasOwn(hit, 'joinedObjectIds')
    )
  );
  assert.doesNotThrow(() =>
    verifyKnowledgeQueryResultV5(image, withUndefinedOptional)
  );
});

test('V5 query verification rejects an extra hit field', () => {
  const image = fixtureImage();
  const result = queryKnowledgeImageV5(
    image,
    'FROM metadata SEARCH "hello" LIMIT 10'
  );
  const extra = {
    ...result,
    hits: result.hits.map((hit) => ({ ...hit, note: 'tampered' })),
  };

  assert.throws(
    () => verifyKnowledgeQueryResultV5(image, extra),
    /V5 query result root mismatch/
  );
});

test('V5 query verification preserves own __proto__ fields from JSON when comparing hits', () => {
  const image = fixtureImage();
  const result = queryKnowledgeImageV5(
    image,
    'FROM metadata SEARCH "hello" LIMIT 10'
  );
  for (const value of [null, 'extra', { joinedObjectIds: ['unexpected'] }]) {
    const hit = JSON.parse(
      JSON.stringify({ ...result.hits[0], ['__proto__']: value })
    );
    assert.ok(Object.hasOwn(hit, '__proto__'));
    assert.throws(
      () => verifyKnowledgeQueryResultV5(image, { ...result, hits: [hit] }),
      /V5 query result root mismatch/
    );
  }
});

test('V5 EQL filters scalar metadata and normalize AND order', () => {
  const image = createKnowledgeImageV5({
    objects: [
      {
        kind: 'chunk',
        bytes: new TextEncoder().encode('Alpha evidence'),
        meta: { namespace: 'Docs', rank: 1 },
      },
      {
        kind: 'chunk',
        bytes: new TextEncoder().encode('Beta evidence'),
        meta: { namespace: 'other', rank: 1 },
      },
    ],
  });
  const first = queryKnowledgeImageV5(
    image,
    'FROM chunk WHERE meta.rank = 1 AND meta.namespace = "DOCS" SEARCH "alpha" LIMIT 10'
  );
  const second = queryKnowledgeImageV5(
    image,
    'FROM chunk WHERE meta.namespace = "docs" AND meta.rank = 1 SEARCH "ALPHA" LIMIT 10'
  );
  assert.deepEqual(first, second);
  assert.equal(first.hits.length, 1);
  assert.equal(first.hits[0].kind, 'chunk');
});

test('V5 EQL boolean and null literals are case-insensitive', () => {
  const image = createKnowledgeImageV5({
    objects: [
      { kind: 'chunk', bytes: new TextEncoder().encode('enabled'), meta: { flag: true } },
      { kind: 'chunk', bytes: new TextEncoder().encode('disabled'), meta: { flag: false } },
      { kind: 'chunk', bytes: new TextEncoder().encode('unset'), meta: { flag: null } },
    ],
  });
  for (const [upper, lower, expected] of [
    ['TRUE', 'true', 'enabled'],
    ['FALSE', 'false', 'disabled'],
    ['NULL', 'null', 'unset'],
  ]) {
    const upperResult = queryKnowledgeImageV5(image, `FROM chunk WHERE meta.flag = ${upper}`);
    const lowerResult = queryKnowledgeImageV5(image, `FROM chunk WHERE meta.flag = ${lower}`);
    assert.deepEqual(upperResult, lowerResult);
    assert.equal(
      new TextDecoder().decode(image.objects.find((object) => object.id === upperResult.hits[0].objectId).bytes),
      expected
    );
  }
});

test('V5 EQL normalizes negative-zero metadata literals to zero', () => {
  const plan = parseKnowledgeQueryV5('FROM chunk WHERE meta.rank = -0');
  assert.equal(plan.filters[0]?.value, 0);
  assert.equal(Object.is(plan.filters[0]?.value, -0), false);

  const image = createKnowledgeImageV5({
    objects: [{ kind: 'chunk', bytes: new TextEncoder().encode('ranked'), meta: { rank: 0 } }],
  });
  const zeroResult = queryKnowledgeImageV5(image, 'FROM chunk WHERE meta.rank = 0');
  const negativeZeroResult = queryKnowledgeImageV5(image, 'FROM chunk WHERE meta.rank = -0');
  assert.deepEqual(negativeZeroResult, zeroResult);
});

test('an executable plan object is validated before it runs', () => {
  const image = createKnowledgeImageV5({
    objects: [
      { kind: 'chunk', bytes: new TextEncoder().encode('Alpha'), meta: { rank: 1 } },
    ],
  });
  const base = {
    version: 1,
    source: 'knowledge-image-v5',
    kind: null,
    filters: [],
    search: null,
    limit: 10,
  };
  assert.throws(() => queryKnowledgeImageV5(image, { ...base, limit: 0 }), /limit/i);
  assert.throws(() => queryKnowledgeImageV5(image, { ...base, limit: 1001 }), /limit/i);
  assert.throws(() => queryKnowledgeImageV5(image, { ...base, limit: -1 }), /limit/i);
  assert.throws(
    () => queryKnowledgeImageV5(image, { ...base, orderBy: { field: 'rank', direction: 'DESC' } }),
    /ordering/i
  );
  assert.equal(queryKnowledgeImageV5(image, base).hits.length, 1);
});

test('V5 EQL remounts mutable KnowledgeImage inputs before querying', () => {
  const image = createKnowledgeImageV5({
    objects: [
      { kind: 'chunk', bytes: new TextEncoder().encode('original'), meta: {} },
    ],
  });
  const object = image.objects[0];
  object.bytes = new TextEncoder().encode('tampered');
  const result = queryKnowledgeImageV5(
    image,
    'FROM chunk SEARCH "original" LIMIT 10'
  );
  assert.equal(result.hits.length, 1);
  verifyKnowledgeQueryResultV5(image, result);
});

test('V5 executable plans reject empty searches', () => {
  const plan = parseKnowledgeQueryV5('FROM metadata');
  assert.throws(
    () => queryKnowledgeImageV5(fixtureImage(), { ...plan, search: '' }),
    /malformed.*plan/i
  );
});

test('V5 EQL rejects unsupported or unbounded expressions', () => {
  assert.throws(
    () => parseKnowledgeQueryV5('SELECT * FROM chunk'),
    /start with FROM/i
  );
  assert.throws(
    () => parseKnowledgeQueryV5('FROM chunk WHERE bytes = "x"'),
    /unsupported.*field/i
  );
  assert.throws(
    () => parseKnowledgeQueryV5('FROM chunk LIMIT 1001'),
    /between 1 and 1000/i
  );
  assert.throws(
    () => parseKnowledgeQueryV5('FROM chunk SEARCH ""'),
    /cannot be empty/i
  );
  assert.throws(
    () => parseKnowledgeQueryV5('FROM chunk ORDER BY bytes'),
    /unsupported.*order field/i
  );
  assert.throws(
    () => parseKnowledgeQueryV5('FROM chunk JOIN metadata ON bytes = meta.key'),
    /unsupported.*join field/i
  );
});

test('V5 query results keep their plan when the caller reuses the plan object', () => {
  const image = createKnowledgeImageV5({
    objects: ['refund policy', 'shipping policy'].map((text, page) => ({
      kind: 'chunk',
      bytes: new TextEncoder().encode(text),
      meta: { page },
    })),
  });
  const plan = parseKnowledgeQueryV5(
    'FROM chunk WHERE meta.page = 0 SEARCH "refund"'
  );
  const expected = queryKnowledgeImageV5(image, structuredClone(plan));
  const first = queryKnowledgeImageV5(image, plan);

  plan.search = 'shipping';
  plan.filters[0].value = 1;
  const second = queryKnowledgeImageV5(image, plan);
  assert.deepEqual(first, expected);
  assert.equal(second.plan.search, 'shipping');
  assert.equal(second.hits.length, 1);
  verifyKnowledgeQueryResultV5(image, first);
  verifyKnowledgeQueryResultV5(image, second);
});

test('V5 queries read a plan object once and fail closed when it cannot be read', () => {
  const image = createKnowledgeImageV5({
    objects: ['refund policy', 'shipping policy'].map((text) => ({
      kind: 'chunk',
      bytes: new TextEncoder().encode(text),
      meta: {},
    })),
  });
  const base = parseKnowledgeQueryV5('FROM chunk SEARCH "refund"');
  const expected = queryKnowledgeImageV5(image, base);

  let reads = 0;
  const changing = Object.defineProperty({ ...base }, 'search', {
    enumerable: true,
    get: () => (reads++ === 0 ? 'refund' : 'shipping'),
  });
  const result = queryKnowledgeImageV5(image, changing);
  assert.equal(reads, 1);
  assert.deepEqual(result, expected);
  verifyKnowledgeQueryResultV5(image, result);

  const revoked = (target) => {
    const { proxy, revoke } = Proxy.revocable(target, {});
    revoke();
    return proxy;
  };
  const looped = { ...base };
  looped.extra = looped;
  for (const [name, plan] of [
    ['plan', revoked({ ...base })],
    ['filters', { ...base, filters: revoked([]) }],
    ['filter', { ...base, filters: [revoked({})] }],
    ['extra field', { ...base, extra: revoked({}) }],
    ['sparse array', { ...base, extra: new Array(2 ** 32 - 1) }],
    ['loop', looped],
  ]) {
    assert.throws(
      () => queryKnowledgeImageV5(image, plan),
      { name: 'Error', message: 'Malformed V5 query plan.' },
      name
    );
  }

  // The copy of a built-in must not pass as a plain object.
  const index = createKnowledgeQueryIndexV5(image);
  for (const builtIn of [
    () => new Map(),
    () => new Error('x'),
    () => Promise.resolve(),
    () => new WeakRef({}),
    () => new FinalizationRegistry(() => {}),
  ]) {
    for (const prototype of [null, Object.prototype]) {
      const strip = (fields) =>
        Object.setPrototypeOf(Object.assign(builtIn(), fields), prototype);
      const filter = { field: 'kind', op: '=', value: 'chunk' };
      for (const plan of [strip(base), { ...base, filters: [strip(filter)] }]) {
        for (const given of [undefined, index]) {
          assert.throws(() => queryKnowledgeImageV5(image, plan, given), {
            message: 'Malformed V5 query plan.',
          });
        }
      }
    }
  }

  // Bytes are found by their internal slot: a prototype alone is not enough.
  const extra = new Uint8Array([1, 2]);
  const withBytes = queryKnowledgeImageV5(image, { ...base, extra });
  extra[0] = 9;
  assert.deepEqual(withBytes.plan.extra, new Uint8Array([1, 2]));
  verifyKnowledgeQueryResultV5(image, withBytes);
  assert.throws(
    () =>
      queryKnowledgeImageV5(image, {
        ...base,
        extra: Object.create(Uint8Array.prototype),
      }),
    /Unsupported V5 CBOR value/
  );
});

test('V5 EQL ordering is deterministic with an object-id tie break', () => {
  const image = createKnowledgeImageV5({
    objects: [
      {
        kind: 'chunk',
        bytes: new TextEncoder().encode('one'),
        meta: { rank: 1 },
      },
      {
        kind: 'chunk',
        bytes: new TextEncoder().encode('two'),
        meta: { rank: 2 },
      },
      {
        kind: 'chunk',
        bytes: new TextEncoder().encode('three'),
        meta: { rank: 1 },
      },
    ],
  });
  const descending = queryKnowledgeImageV5(
    image,
    'FROM chunk ORDER BY meta.rank DESC LIMIT 10'
  );
  const normalized = queryKnowledgeImageV5(
    image,
    'from chunk order by meta.rank desc limit 10'
  );
  assert.deepEqual(normalized, descending);
  assert.equal(descending.plan.orderBy.direction, 'desc');
  assert.equal(descending.hits.length, 3);
  assert.equal(
    descending.hits[0].objectId,
    image.objects.find((object) => Number(object.meta.rank) === 2).id
  );
  const ascending = queryKnowledgeImageV5(
    image,
    'FROM chunk ORDER BY meta.rank ASC LIMIT 10'
  );
  assert.equal(
    ascending.hits[0].objectId,
    image.objects
      .filter((object) => Number(object.meta.rank) === 1)
      .sort((left, right) => left.id.localeCompare(right.id))[0].id
  );
  assert.notEqual(descending.resultRoot, ascending.resultRoot);
});

test('V5 EQL ORDER BY keeps objects missing the field last in both directions', () => {
  const image = createKnowledgeImageV5({
    objects: [
      {
        kind: 'chunk',
        bytes: new TextEncoder().encode('ranked-one'),
        meta: { rank: 1 },
      },
      {
        kind: 'chunk',
        bytes: new TextEncoder().encode('ranked-two'),
        meta: { rank: 2 },
      },
      {
        kind: 'chunk',
        bytes: new TextEncoder().encode('unranked'),
        meta: { owner: 'a' },
      },
    ],
  });
  const text = (result) =>
    result.hits.map((hit) =>
      new TextDecoder().decode(
        image.objects.find((object) => object.id === hit.objectId).bytes
      )
    );
  assert.deepEqual(
    text(queryKnowledgeImageV5(image, 'FROM chunk ORDER BY meta.rank ASC')),
    ['ranked-one', 'ranked-two', 'unranked']
  );
  const descending = queryKnowledgeImageV5(
    image,
    'FROM chunk ORDER BY meta.rank DESC'
  );
  assert.deepEqual(text(descending), ['ranked-two', 'ranked-one', 'unranked']);
  assert.deepEqual(
    text(
      queryKnowledgeImageV5(image, 'FROM chunk ORDER BY meta.rank DESC LIMIT 1')
    ),
    ['ranked-two']
  );
  assert.doesNotThrow(() => verifyKnowledgeQueryResultV5(image, descending));
});

test('V5 EQL equality joins return stable joined identities', () => {
  const image = createKnowledgeImageV5({
    objects: [
      {
        kind: 'source',
        bytes: new TextEncoder().encode('source-a'),
        meta: { ref: 'alpha' },
      },
      {
        kind: 'source',
        bytes: new TextEncoder().encode('source-b'),
        meta: { ref: 'missing' },
      },
      {
        kind: 'metadata',
        bytes: new TextEncoder().encode('metadata-a'),
        meta: { key: 'alpha' },
      },
    ],
  });
  const joined = queryKnowledgeImageV5(
    image,
    'FROM source JOIN metadata ON meta.ref = meta.key ORDER BY id ASC LIMIT 10'
  );
  const repeated = queryKnowledgeImageV5(
    image,
    'from source join metadata on meta.ref = meta.key order by id asc limit 10'
  );
  assert.deepEqual(repeated, joined);
  assert.deepEqual(joined.plan.joins, [
    { kind: 'metadata', leftField: 'meta.ref', rightField: 'meta.key' },
  ]);
  assert.equal(joined.hits.length, 1);
  assert.equal(joined.hits[0].kind, 'source');
  assert.deepEqual(joined.hits[0].joinedObjectIds, [
    image.objects.find((object) => object.kind === 'metadata').id,
  ]);
  assert.match(joined.resultRoot, /^sha256-[0-9a-f]{64}$/);
});

test('V5 EQL joins match identical string values that contain capitals', () => {
  const encode = (text) => new TextEncoder().encode(text);
  const image = createKnowledgeImageV5({
    objects: [
      { kind: 'source', bytes: encode('readme source'), meta: { path: 'README.md' } },
      { kind: 'chunk', bytes: encode('readme chunk'), meta: { path: 'README.md' } },
      { kind: 'source', bytes: encode('guide source'), meta: { path: 'docs/Guide.md' } },
      { kind: 'chunk', bytes: encode('guide chunk'), meta: { path: 'docs/Guide.md' } },
      { kind: 'source', bytes: encode('notes source'), meta: { path: 'notes.md' } },
      { kind: 'chunk', bytes: encode('notes chunk'), meta: { path: 'notes.md' } },
    ],
  });
  const result = queryKnowledgeImageV5(
    image,
    'FROM chunk JOIN source ON meta.path = meta.path'
  );
  const sourceFor = (path) =>
    image.objects.find(
      (object) => object.kind === 'source' && object.meta.path === path
    ).id;
  const joined = Object.fromEntries(
    result.hits.map((hit) => [
      image.objects.find((object) => object.id === hit.objectId).meta.path,
      hit.joinedObjectIds,
    ])
  );
  assert.deepEqual(Object.keys(joined).sort(), [
    'README.md',
    'docs/Guide.md',
    'notes.md',
  ]);
  assert.deepEqual(joined['README.md'], [sourceFor('README.md')]);
  assert.deepEqual(joined['docs/Guide.md'], [sourceFor('docs/Guide.md')]);
  assert.deepEqual(joined['notes.md'], [sourceFor('notes.md')]);
  verifyKnowledgeQueryResultV5(image, result);
});

function textPlan(terms, mode = 'all', rank = 'relevance') {
  return {
    version: 1,
    source: 'knowledge-image-v5',
    kind: 'chunk',
    filters: [],
    search: null,
    limit: 10,
    textQuery: {
      mode,
      rank,
      terms: terms.map((term) =>
        typeof term === 'string' ? { text: term, phrase: false } : term
      ),
    },
  };
}

test('textQuery matches whole words and leaves EQL substring search in id order', () => {
  const image = createKnowledgeImageV5({
    objects: [
      {
        kind: 'chunk',
        bytes: new TextEncoder().encode('quote and quota'),
        meta: {},
      },
      {
        kind: 'chunk',
        bytes: new TextEncoder().encode('a quo mark'),
        meta: {},
      },
    ],
  });
  const substring = queryKnowledgeImageV5(
    image,
    'FROM chunk SEARCH "quo" LIMIT 10'
  );
  assert.equal(substring.plan.textQuery, undefined);
  assert.equal(substring.plan.search, 'quo');
  assert.equal(substring.hits.length, 2);
  assert.deepEqual(
    substring.hits.map((hit) => hit.objectId),
    image.objects.map((object) => object.id)
  );
  verifyKnowledgeQueryResultV5(image, substring);

  const whole = queryKnowledgeImageV5(image, textPlan(['quo']));
  assert.equal(whole.plan.search, null);
  assert.equal(whole.hits.length, 1);
  assert.equal(
    whole.hits[0].objectId,
    image.objects.find((object) =>
      new TextDecoder().decode(object.bytes).includes('quo mark')
    ).id
  );
  verifyKnowledgeQueryResultV5(image, whole);
  const replay = queryKnowledgeImageV5(image, whole.plan);
  assert.deepEqual(replay.hits, whole.hits);
  assert.equal(replay.resultRoot, whole.resultRoot);
});

function matchingTexts(texts, plan) {
  const image = createKnowledgeImageV5({
    objects: texts.map((text) => ({
      kind: 'chunk',
      bytes: new TextEncoder().encode(text),
      meta: {},
    })),
  });
  const result = queryKnowledgeImageV5(image, plan);
  verifyKnowledgeQueryResultV5(image, result);
  return result.hits.map((hit) => {
    const object = image.objects.find((object) => object.id === hit.objectId);
    return new TextDecoder().decode(object.bytes);
  });
}

test('textQuery checks the full Unicode letter on either side of a word', () => {
  const texts = [
    '𠮷野家本店',
    '野家本店𠮷',
    '吉野家本店',
    '野家本店吉',
    '📍野家本店📍',
    'x.野家本店.y',
  ];
  const hits = matchingTexts(texts, textPlan(['野家本店']));
  assert.deepEqual(hits.sort(), ['x.野家本店.y', '📍野家本店📍']);
  const substring = matchingTexts(texts, 'FROM chunk SEARCH "野家本店"');
  assert.equal(substring.length, texts.length);
});

test('embedded phrases beside supplementary letters do not boost title rank', () => {
  const body = 'annual refund𝑠 and annual refund𝑠\nannual refund';
  const title = 'annual refund';
  const plan = { ...textPlan([{ text: title, phrase: true }]), limit: 1 };
  assert.deepEqual(matchingTexts([body, title], plan), [title]);
});

test('textQuery treats digits and underscores as word boundaries', () => {
  const image = createKnowledgeImageV5({
    objects: [
      {
        kind: 'chunk',
        bytes: new TextEncoder().encode('foo2 and foo_bar and 1234'),
        meta: {},
      },
      {
        kind: 'chunk',
        bytes: new TextEncoder().encode('foo stays a word'),
        meta: {},
      },
    ],
  });
  const foo = queryKnowledgeImageV5(image, textPlan(['foo']));
  assert.equal(foo.hits.length, 2);
  const digits = queryKnowledgeImageV5(image, textPlan(['123']));
  assert.equal(digits.hits.length, 1);
  const bar = queryKnowledgeImageV5(image, textPlan(['bar']));
  assert.equal(bar.hits.length, 1);
  verifyKnowledgeQueryResultV5(image, digits);
});

test('textQuery phrases, partial mode, and empty terms do not match every chunk', () => {
  const image = createKnowledgeImageV5({
    objects: [
      {
        kind: 'chunk',
        bytes: new TextEncoder().encode('annual enterprise refunds are due'),
        meta: {},
      },
      {
        kind: 'chunk',
        bytes: new TextEncoder().encode('enterprise customer refunds'),
        meta: {},
      },
      {
        kind: 'chunk',
        bytes: new TextEncoder().encode('alpha only'),
        meta: {},
      },
    ],
  });
  const phrase = queryKnowledgeImageV5(
    image,
    textPlan([{ text: 'enterprise refunds', phrase: true }])
  );
  assert.equal(phrase.hits.length, 1);
  assert.match(
    new TextDecoder().decode(
      image.objects.find((object) => object.id === phrase.hits[0].objectId)
        .bytes
    ),
    /annual enterprise refunds/
  );

  const all = queryKnowledgeImageV5(image, textPlan(['alpha', 'zebra']));
  assert.equal(all.hits.length, 0);
  const partial = queryKnowledgeImageV5(
    image,
    textPlan(['alpha', 'zebra'], 'partial')
  );
  assert.equal(partial.hits.length, 1);
  verifyKnowledgeQueryResultV5(image, partial);

  const empty = queryKnowledgeImageV5(image, textPlan([]));
  assert.equal(empty.hits.length, 0);
  verifyKnowledgeQueryResultV5(image, empty);
});

test('relevance rank puts a path match ahead of an earlier object id', () => {
  let image;
  let named;
  let earlier;
  for (let pad = 0; pad < 40; pad += 1) {
    const filler = 'x'.repeat(pad);
    image = createKnowledgeImageV5({
      objects: [
        {
          kind: 'chunk',
          bytes: new TextEncoder().encode(
            `source: notes/other.md\n\n${filler} billing is mentioned once in the body.`
          ),
          meta: {
            path: 'notes/other.md',
            scope: 'files',
            locator: 'lines 1-3',
          },
        },
        {
          kind: 'chunk',
          bytes: new TextEncoder().encode(
            `source: skills/billing.md\n\n${filler} no extra terms here.`
          ),
          meta: {
            path: 'skills/billing.md',
            scope: 'skills',
            locator: 'lines 1-3',
          },
        },
      ],
    });
    named = image.objects.find(
      (object) => object.meta.path === 'skills/billing.md'
    );
    earlier = image.objects.find(
      (object) => object.meta.path === 'notes/other.md'
    );
    if (named.id > earlier.id) break;
  }
  assert.ok(named.id > earlier.id);
  const ranked = queryKnowledgeImageV5(image, textPlan(['billing']));
  assert.equal(ranked.hits[0].objectId, named.id);
  const byId = queryKnowledgeImageV5(image, textPlan(['billing'], 'all', 'id'));
  assert.equal(byId.hits[0].objectId, earlier.id);
  assert.notEqual(ranked.resultRoot, byId.resultRoot);
  verifyKnowledgeQueryResultV5(image, ranked);
  const eql = queryKnowledgeImageV5(
    image,
    'FROM chunk SEARCH "billing" LIMIT 10'
  );
  assert.equal(eql.hits[0].objectId, earlier.id);
  verifyKnowledgeQueryResultV5(image, eql);
});
