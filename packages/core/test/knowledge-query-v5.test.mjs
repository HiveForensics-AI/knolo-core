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

test('an id-ordered SEARCH stops at LIMIT after skipping unmatched joins', (t) => {
  const chunks = Array.from({ length: 6 }, (_, i) => ({
    kind: 'chunk',
    bytes: new TextEncoder().encode(`limit probe ${i}`),
    meta: { ref: `doc-${i}` },
  }));
  // Make the first chunk in id order miss its join, and the next two match.
  const [, first, second] = createKnowledgeImageV5({ objects: chunks }).objects;
  const sources = [first, second].map((chunk) => ({
    kind: 'source',
    bytes: new TextEncoder().encode(chunk.meta.ref),
    meta: { ref: chunk.meta.ref },
  }));
  const image = createKnowledgeImageV5({ objects: [...chunks, ...sources] });
  const query = 'FROM chunk JOIN source ON meta.ref = meta.ref SEARCH "probe"';
  const full = queryKnowledgeImageV5(image, query);
  assert.deepEqual(
    full.hits.map((hit) => hit.objectId),
    [first.id, second.id]
  );

  const decode = t.mock.method(TextDecoder.prototype, 'decode');
  const limited = queryKnowledgeImageV5(image, `${query} LIMIT 1`);
  assert.deepEqual(limited.hits, full.hits.slice(0, 1));
  const decodedChunks = decode.mock.calls.filter((call) =>
    call.result?.startsWith('limit probe ')
  );
  assert.equal(decodedChunks.length, 2);
  verifyKnowledgeQueryResultV5(image, limited);
});

test('ORDER BY id DESC skips later bodies even with relevance enabled', (t) => {
  const image = createKnowledgeImageV5({
    objects: Array.from({ length: 6 }, (_, n) => ({
      kind: 'chunk',
      bytes: new TextEncoder().encode(`reverse probe ${n}`),
      meta: {},
    })),
  });
  const decode = t.mock.method(TextDecoder.prototype, 'decode');
  const result = queryKnowledgeImageV5(image, {
    ...textPlan(['probe']),
    orderBy: { field: 'id', direction: 'desc' },
    limit: 1,
  });
  assert.equal(result.hits[0].objectId, image.objects.at(-1).id);
  assert.equal(
    decode.mock.calls.filter((call) => call.result?.startsWith('reverse probe'))
      .length,
    1
  );
});

test('LIMIT ranks the entire tied group, skips a failed join and leaves lower groups unread', (t) => {
  const chunk = (label, text, ref) => ({
    kind: 'chunk',
    bytes: new TextEncoder().encode(text),
    meta: { label, ref, team: 'blue' },
  });
  const image = createKnowledgeImageV5({
    objects: [
      chunk(' A  B ', 'note probe probe probe', 'unknown'),
      chunk('a b', 'note probe', 'guide'),
      chunk('a\tb', 'note probe probe', 'guide'),
      chunk('z', 'note probe probe probe probe', 'guide'),
      {
        kind: 'source',
        bytes: new Uint8Array(),
        meta: { team: 'Blue', ref: 'GUIDE' },
      },
    ],
  });
  const plan = {
    ...parseKnowledgeQueryV5(
      'FROM chunk JOIN source ON meta.team = meta.team JOIN source ON meta.ref = meta.ref ORDER BY meta.label LIMIT 1'
    ),
    textQuery: textPlan(['probe']).textQuery,
  };
  const index = createKnowledgeQueryIndexV5(image);
  const source = image.objects.find((o) => o.kind === 'source');
  const winner = image.objects.find((o) => o.meta.label === 'a\tb');
  const decode = t.mock.method(TextDecoder.prototype, 'decode');
  const result = queryKnowledgeImageV5(image, plan, index);
  assert.deepEqual(result.hits, [
    { objectId: winner.id, kind: 'chunk', joinedObjectIds: [source.id] },
  ]);
  const reads = decode.mock.calls
    .map((call) => call.result)
    .filter((s) => s?.startsWith('note '));
  assert.deepEqual(reads.sort(), [
    'note probe',
    'note probe probe',
    'note probe probe probe',
  ]);
  verifyKnowledgeQueryResultV5(image, result);
});

test('join keys distinguish null, a missing field and adjacent large integers', () => {
  const keys = [null, 2n ** 53n, 2n ** 53n + 1n, '9007199254740992'];
  const image = createKnowledgeImageV5({
    objects: [...keys, undefined].flatMap((key) =>
      ['source', 'chunk'].map((kind) => ({
        kind,
        bytes: new Uint8Array(),
        meta: key === undefined ? {} : { key },
      }))
    ),
  });
  const result = queryKnowledgeImageV5(
    image,
    'FROM chunk JOIN source ON meta.key = meta.key'
  );
  assert.equal(result.hits.length, keys.length);
  for (const hit of result.hits) {
    const row = image.objects.find((o) => o.id === hit.objectId);
    const target = image.objects.find(
      (o) => o.kind === 'source' && o.meta.key === row.meta.key
    );
    assert.deepEqual(hit.joinedObjectIds, [target.id]);
  }
});

test('ORDER BY keeps UTF-8 order across the BMP boundary', () => {
  const labels = ['\uE000', '\u{10000}'];
  const image = createKnowledgeImageV5({
    objects: labels.map((label) => ({
      kind: 'chunk',
      bytes: new Uint8Array(),
      meta: { label },
    })),
  });
  const result = queryKnowledgeImageV5(
    image,
    'FROM chunk ORDER BY meta.label LIMIT 1'
  );
  assert.equal(
    result.hits[0].objectId,
    image.objects.find((o) => o.meta.label === labels[0]).id
  );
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
  const best = queryKnowledgeImageV5(image, {
    ...textPlan(['billing']),
    limit: 1,
  });
  assert.deepEqual(best.hits, ranked.hits.slice(0, 1));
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

test('limited grouped queries preserve mixed-scalar ordering and Unicode word boundaries', () => {
  const encoder = new TextEncoder();
  const rows = [
    [-2n, 'probe', 'missing'],
    [-1n, 'probe', 'guide'],
    [0n, 'probe\u0301', 'guide'],
    [1n, '\u{10400}probe', 'guide'],
    [2n, 'probe\u{10400}', 'guide'],
    [10n, 'probe', 'guide'],
    [false, 'probe', 'guide'],
    [true, 'probe', 'guide'],
    [null, 'probe', 'guide'],
    ['\uE000', 'probe', 'guide'],
    ['\u{10000}', 'probe', 'guide'],
    [undefined, 'probe', 'guide'],
  ];
  const image = createKnowledgeImageV5({
    objects: [
      ...rows.map(([rank, body, ref]) => ({
        kind: 'chunk',
        bytes: encoder.encode(body),
        meta: rank === undefined ? { ref } : { rank, ref },
      })),
      { kind: 'source', bytes: new Uint8Array(), meta: { ref: 'GUIDE' } },
    ],
  });
  const objects = new Map(image.objects.map((object) => [object.id, object]));
  const ascending = [-1n, 10n, false, true, null, '\uE000', '\u{10000}'];
  for (const direction of ['asc', 'desc']) {
    const present = direction === 'asc' ? ascending : [...ascending].reverse();
    const expected = [...present, undefined];
    for (const limit of [1, 3, expected.length]) {
      const plan = {
        ...parseKnowledgeQueryV5(
          `FROM chunk JOIN source ON meta.ref = meta.ref ORDER BY meta.rank ${direction} LIMIT ${limit}`
        ),
        textQuery: textPlan(['probe']).textQuery,
      };
      const result = queryKnowledgeImageV5(image, plan);
      assert.deepEqual(
        result.hits.map((hit) => objects.get(hit.objectId).meta.rank),
        expected.slice(0, limit)
      );
      verifyKnowledgeQueryResultV5(image, result);
    }
  }
});
