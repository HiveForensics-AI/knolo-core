// Case generators. Each one returns `{ operation, fields, runtimes, note }`.
// `note` names the mutation so a report explains itself.
import {
  Pairs,
  Raw,
  digest,
  encode,
  head,
  rawDigest,
  sealImage,
  segment,
} from './image-builder.mjs';

const ALL = ['typescript', 'rust', 'python'];
const MAX_SAFE = 2n ** 53n - 1n;
const zero = `sha256-${'00'.repeat(32)}`;
const other = `sha256-${'ab'.repeat(32)}`;

const WORDS = [
  'refund',
  'Policy',
  'ENTERPRISE',
  'annual',
  'Straße',
  'STRASSE',
  'İstanbul',
  'ΑΣ',
  'ΟΔΟΣ',
  'ΟΔΟΣ.',
  'Ⅷ',
  'ǅ',
  'ﬁ',
  'é',
  'e\u0301',
  '日本語',
  '𐐀𐐨',
  '\u{1F600}',
  'a-b',
  'v1.2',
  '007',
  '-0',
  'true',
  'null',
  'a\u200bb',
  'ẞ',
];
const SPACES = [
  ' ',
  '  ',
  '\t',
  '\n',
  '\r\n',
  '\u00a0',
  '\u3000',
  '\u2028',
  '\u0085',
  '\ufeff',
  '\u001c',
  '\u001f',
  '\u180e',
  '\u200b',
  '\u1680',
  '\u000b',
  '\u000c',
];
const KEYS = [
  'source',
  'path',
  'title',
  'level',
  'n',
  'flag',
  'team-id',
  'a_b',
  '0',
  '10',
  '2',
  '__proto__',
  'constructor',
  'toString',
  'hasOwnProperty',
  'Source',
  'length',
];
const KINDS = [
  'chunk',
  'claim',
  'source',
  'note',
  'agent',
  'Chunk',
  '',
  'ünï',
  'x',
];
const INTEGERS = [
  0,
  1,
  -1,
  2,
  7,
  23,
  24,
  255,
  256,
  65535,
  65536,
  4294967295,
  4294967296,
  Number(MAX_SAFE),
  -Number(MAX_SAFE),
  MAX_SAFE + 1n,
  -MAX_SAFE - 1n,
  2n ** 63n - 1n,
  2n ** 63n,
  2n ** 64n - 1n,
  -(2n ** 63n),
  -(2n ** 63n) - 1n,
  -(2n ** 64n),
];

function text(random) {
  return random
    .many(1, 5, () => random.pick(WORDS) + random.pick(SPACES))
    .join('')
    .slice(0, random.chance(0.5) ? undefined : -1)
    .toWellFormed();
}
function scalar(random) {
  const roll = random.int(0, 9);
  if (roll <= 3) return text(random);
  if (roll <= 6) return random.pick(INTEGERS);
  if (roll === 7) return random.chance(0.5);
  if (roll === 8) return null;
  return random.pick(WORDS);
}
function nested(random, depth) {
  let value = random.chance(0.5) ? [] : {};
  for (let i = 1; i < depth; i += 1)
    value = random.chance(0.5) ? [value] : { k: value };
  return value;
}
function meta(random) {
  const out = Object.create(null);
  for (let i = random.int(0, 4); i > 0; i -= 1)
    out[random.pick(KEYS)] = scalar(random);
  if (random.chance(0.1))
    out.deep = random.pick([[1, [2]], { a: { b: null } }, Buffer.from([1, 2])]);
  return out;
}
function bodyBytes(random) {
  const bytes = Buffer.from(text(random));
  const roll = random.int(0, 9);
  if (roll === 0)
    return Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), bytes]);
  if (roll === 1)
    return Buffer.concat([
      bytes,
      Buffer.from(
        random.pick([
          [0xff],
          [0xc3],
          [0xe2, 0x82],
          [0xf0, 0x9f, 0x98],
          [0xed, 0xa0, 0x80],
          [0xc0, 0xaf],
          [0xf4, 0x90, 0x80, 0x80],
          [0xe2, 0x82, 0x41],
          [0x00],
        ])
      ),
      Buffer.from('tail'),
    ]);
  if (roll === 2) return Buffer.alloc(0);
  return bytes;
}
function objects(random, max = 6) {
  return random.many(0, max, () => ({
    kind: random.chance(0.6) ? 'chunk' : random.pick(KINDS),
    bytes: bodyBytes(random),
    meta: meta(random),
  }));
}
function event(random, index) {
  return {
    version: 1,
    transactionId: digest('transaction', encode([index])),
    parents: random.chance(0.2) ? [zero, other] : [],
    actor: random.pick(['fuzz', 'ünï', 'a b']),
    actorCounter: random.pick([1, 2, 1000, Number(MAX_SAFE)]),
    kind: random.pick(['assert', 'retract', '']),
    target: other,
    payload: zero,
    provenance: random.chance(0.3) ? meta(random) : {},
  };
}
function spec(random) {
  return {
    objects: objects(random),
    events: random.many(0, 3, (i) => event(random, i)),
  };
}

const uvar = (value, padding = 0) => {
  const out = [];
  let rest = BigInt(value);
  do {
    out.push(Number(rest & 0x7fn) | 0x80);
    rest >>= 7n;
  } while (rest > 0n);
  for (let i = 0; i < padding; i += 1) out.push(0x80);
  out[out.length - 1] &= 0x7f;
  return Buffer.from(out);
};
const field = (bytes, padding = 0) =>
  Buffer.concat([uvar(bytes.length, padding), bytes]);
const byBytes = (a, b) => Buffer.compare(Buffer.from(a), Buffer.from(b));

/** KIP-0027 string table: only strings whose entry shrinks the whole body. */
function profitableStrings(values) {
  const size = (value) => uvar(value).length;
  const table = [];
  for (const value of [...new Set(values)].sort(byBytes)) {
    const uses = values.filter((item) => item === value).length;
    const length = Buffer.byteLength(value);
    const entry = size(length) + length;
    const growth = size(table.length + 1) - size(table.length);
    if (uses * (entry - size(table.length)) - entry - growth > 0)
      table.push(value);
  }
  return table;
}

/** Write a VQF-1 object envelope by hand. Each twist breaks one rule. */
function vqfObjects(base, twist) {
  const rows = base.objects.map(({ kind, bytes, meta: map }) => ({
    id: digest('object', encode({ kind, bytes, meta: map })),
    kind,
    bytes,
    meta: map,
  }));
  const logical = encode(rows);
  const blobOf = (row) => row.bytes.toString('hex');
  const digests = [...new Set(rows.map((row) => row.id))].sort();
  const strings = profitableStrings(rows.map((row) => row.kind));
  const blobs = [...new Set(rows.map(blobOf))].sort();
  const extend = (table, entry) => table.includes(entry) || table.push(entry);
  if (twist === 'unused digest') extend(digests, other) && digests.sort();
  if (twist === 'unused string')
    extend(strings, 'zzz') && strings.sort(byBytes);
  if (twist === 'unprofitable string')
    extend(strings, rows[0].kind) && strings.sort(byBytes);
  if (twist === 'unused blob') extend(blobs, 'ffffff') && blobs.sort();
  if (twist === 'unsorted digests') digests.reverse();
  if (twist === 'unsorted strings') strings.reverse();
  if (twist === 'unsorted blobs') blobs.reverse();
  if (twist === 'duplicate string' && strings.length)
    strings.push(strings.at(-1));
  if (twist === 'duplicate blob') blobs.push(blobs.at(-1));
  const pad = (name) => (twist === `padded ${name}` ? 1 : 0);
  const usesSpans = ['source spans', 'span flag', 'span overflow'].includes(
    twist
  );
  const version = twist === 'codec version' ? 2 : 1;
  const flags = twist === 'codec flags' ? 2 : usesSpans ? 1 : 0;
  const parts = [
    Buffer.from([version, flags]),
    field(
      Buffer.concat([
        uvar(digests.length, pad('digest count')),
        ...digests.map((id) => Buffer.from(id.slice(7), 'hex')),
      ])
    ),
    field(
      Buffer.concat([
        uvar(strings.length),
        ...strings.map((item) => field(Buffer.from(item))),
      ])
    ),
    uvar(blobs.length, pad('blob count')),
    ...blobs.map((item) => field(Buffer.from(item, 'hex'))),
    uvar(rows.length, pad('object count')),
  ];
  for (const row of rows) {
    parts.push(uvar(digests.indexOf(row.id), pad('ordinal')));
    const ordinal = strings.indexOf(row.kind);
    // An empty string is as short inline as it is by reference.
    if (ordinal >= 0 && row.kind && twist !== 'inline string')
      parts.push(Buffer.from([1]), uvar(ordinal));
    else parts.push(Buffer.from([0]), field(Buffer.from(row.kind)));
    const blob = uvar(blobs.indexOf(blobOf(row)));
    if (twist === 'source spans')
      parts.push(Buffer.from([1]), blob, uvar(0), uvar(row.bytes.length));
    else if (twist === 'span overflow')
      parts.push(Buffer.from([1]), blob, uvar(2n ** 64n - 1n), uvar(1));
    else parts.push(Buffer.from([0]), blob);
    parts.push(field(encode(row.meta), pad('meta length')), field(encode({})));
  }
  if (twist === 'trailing byte') parts.push(Buffer.from([0]));
  const body = Buffer.concat(parts);
  const envelope = Buffer.alloc(56);
  envelope.write('VQF1', 0, 'latin1');
  envelope[4] = twist === 'envelope version' ? 2 : 1;
  envelope[5] = twist === 'codec kind' ? 2 : 1;
  envelope[6] = twist === 'envelope flags' ? 1 : 0;
  const logicalLength = logical.length + (twist === 'logical length' ? 1 : 0);
  envelope.writeBigUInt64LE(BigInt(logicalLength), 8);
  envelope.writeBigUInt64LE(BigInt(body.length), 16);
  rawDigest('vqf-physical', body).copy(envelope, 24);
  return {
    ...base,
    objectSegment: {
      payload: Buffer.concat([envelope, body]),
      flags: 1,
      digest: rawDigest('segment', logical),
    },
  };
}
const TWISTS = [
  'none',
  'unused digest',
  'unused string',
  'unprofitable string',
  'unused blob',
  'unsorted digests',
  'unsorted strings',
  'unsorted blobs',
  'duplicate string',
  'duplicate blob',
  'padded digest count',
  'padded blob count',
  'padded object count',
  'padded ordinal',
  'padded meta length',
  'source spans',
  'span flag',
  'span overflow',
  'inline string',
  'codec version',
  'codec flags',
  'envelope version',
  'codec kind',
  'envelope flags',
  'logical length',
  'trailing byte',
];

const IMAGE_MUTATIONS = {
  none: () => {},
  'header reserved': (r, s) => (s.header = { reserved: r.int(1, 65535) }),
  'header flags': (r, s) => (s.header = { flags: r.int(1, 65535) }),
  'header version': (r, s) => (s.header = { version: r.pick([0, 4, 6]) }),
  'generation tie': (r, s) => (
    (s.a = { generation: 5 }),
    (s.b = { generation: 5 })
  ),
  'generation max': (r, s) => (
    (s.a = { generation: 2n ** 64n - 1n }),
    (s.b = { generation: 2n ** 63n })
  ),
  'generation zero': (r, s) => (
    (s.a = { generation: 0 }),
    (s.b = { broken: true })
  ),
  'one superblock': (r, s) => (s[r.pick(['a', 'b'])] = { broken: true }),
  'no superblock': (r, s) => (
    (s.a = { broken: true }),
    (s.b = { broken: true })
  ),
  'newest points elsewhere': (r, s) => (s.b = { generation: 9, offset: 272 }),
  'superblock offset overflow': (r, s) =>
    (s[r.pick(['a', 'b'])] = {
      offset: r.pick([2n ** 64n - 1n, 2n ** 64n - 48n, 2n ** 53n, 2n ** 63n]),
    }),
  'superblock length overflow': (r, s) =>
    (s[r.pick(['a', 'b'])] = {
      length: r.pick([2n ** 64n - 1n, 0n, 47n, 2n ** 63n]),
    }),
  'segment order': (r, s) =>
    (s.order = r.shuffle(['object', 'event', 'commit'])),
  'optional segment': (r, s) =>
    (s.order = r.shuffle([
      'object',
      'event',
      'commit',
      {
        kind: r.pick([128, 129, 200, 255]),
        schema: r.pick([0, 1, 2, 255]),
        payload: Buffer.from('x'),
      },
    ])),
  'optional segment twice': (r, s) => {
    const extra = { kind: 128, payload: Buffer.from('x') };
    s.order = ['object', extra, 'event', 'commit', extra];
  },
  'optional segment flags': (r, s) =>
    (s.order = [
      'object',
      'event',
      'commit',
      { kind: 200, flags: r.pick([1, 2, 32768]), payload: Buffer.from('x') },
    ]),
  'optional segment digest': (r, s) =>
    (s.order = [
      'object',
      'event',
      'commit',
      { kind: 200, digest: Buffer.alloc(32), payload: Buffer.from('x') },
    ]),
  'unknown segment': (r, s) =>
    (s.order = [
      'object',
      'event',
      'commit',
      { kind: r.pick([0, 4, 127]), payload: Buffer.from('x') },
    ]),
  'duplicate segment': (r, s) =>
    (s.order = [
      'object',
      'event',
      'commit',
      r.pick(['object', 'event', 'commit']),
    ]),
  'missing segment': (r, s) =>
    (s.order = r.shuffle(['object', 'event', 'commit']).slice(0, 2)),
  'segment schema': (r, s) =>
    (s[r.pick(['objectSegment', 'eventSegment', 'commitSegment'])] = {
      schema: r.pick([0, 2]),
    }),
  'required flags': (r, s) =>
    (s[r.pick(['objectSegment', 'eventSegment', 'commitSegment'])] = {
      flags: r.pick([1, 2, 256]),
    }),
  'trailing bytes': (r, s) => (s.trailing = Buffer.alloc(r.int(1, 60))),
  'commit extra field': (r, s) =>
    (s.commit = { [r.pick(['zz', '__proto__x', 'actors'])]: scalar(r) }),
  'commit missing field': (r, s) =>
    (s.dropCommit = [
      r.pick([
        'version',
        'parents',
        'transactionRoot',
        'objectRoot',
        'eventRoot',
        'views',
        'schemaRoot',
        'policyRoot',
        'runtimeContract',
        'sequence',
        'actor',
        'objectSegmentDigest',
        'eventSegmentDigest',
      ]),
    ]),
  'commit sequence': (r, s) =>
    (s.commit = { sequence: r.pick([...INTEGERS, true, null, '1']) }),
  'commit version': (r, s) =>
    (s.commit = { version: r.pick([0, 2, true, '1', 1n]) }),
  'commit actor': (r, s) =>
    (s.commit = { actor: r.pick(['', ' ', 'ünï', null, 1, '\u0000']) }),
  'commit parents': (r, s) =>
    (s.commit = {
      parents: r.pick([
        [zero],
        [zero, zero],
        [zero, other],
        ['x'],
        [1],
        null,
        {},
        zero,
      ]),
    }),
  'commit views': (r, s) =>
    (s.commit = {
      views: r.pick([
        { main: zero },
        { main: 'x' },
        { main: null },
        [],
        null,
        { '': zero },
        { __proto__x: zero },
      ]),
    }),
  'commit digest text': (r, s) =>
    (s.commit = {
      [r.pick([
        'transactionRoot',
        'schemaRoot',
        'policyRoot',
        'runtimeContract',
      ])]: r.pick([
        zero.toUpperCase(),
        `sha256-${'AB'.repeat(32)}`,
        `sha256-${'ab'.repeat(31)}`,
        `sha256-${'ab'.repeat(32)}\n`,
        `sha256-${'ab'.repeat(31)} a`,
        `sha256-${'ab '.repeat(21)}a`,
        `sha256-${'٣'.repeat(64)}`,
        `sha512-${'ab'.repeat(32)}`,
        null,
        7,
      ]),
    }),
  'object identity': (r, s) =>
    s.objects.push({
      kind: 'chunk',
      bytes: Buffer.from('x'),
      meta: {},
      id: r.pick([zero, 'x', other]),
    }),
  'object extra field': (r, s) =>
    s.objects.push({
      kind: 'chunk',
      bytes: Buffer.from('x'),
      meta: {},
      extra: { [r.pick(['zz', 'a', 'version'])]: scalar(r) },
    }),
  'object field type': (r, s) =>
    s.objects.push({
      kind: 'chunk',
      bytes: Buffer.from('x'),
      meta: {},
      ...r.pick([
        { kind: 1 },
        { kind: null },
        { bytes: 'x' },
        { bytes: [1] },
        { meta: [] },
        { meta: null },
        { meta: Buffer.from('x') },
        { meta: 'x' },
      ]),
    }),
  'duplicate object': (r, s) => {
    const item = { kind: 'chunk', bytes: Buffer.from('same'), meta: {} };
    s.objects.push(item, item);
  },
  'object depth': (r, s) =>
    s.objects.push({
      kind: 'chunk',
      bytes: Buffer.from('x'),
      meta: { deep: nested(r, r.int(26, 33)) },
    }),
  'event version': (r, s) =>
    s.events.push({ ...event(r, 9), version: r.pick([0, 2, true]) }),
  'event counter': (r, s) =>
    s.events.push({
      ...event(r, 9),
      actorCounter: r.pick([...INTEGERS, null]),
    }),
  'event actor': (r, s) =>
    s.events.push({ ...event(r, 9), actor: r.pick(['', null, 1]) }),
  'event parents': (r, s) =>
    s.events.push({
      ...event(r, 9),
      parents: r.pick([['x'], [zero, zero], null, {}]),
    }),
  'event provenance': (r, s) =>
    s.events.push({
      ...event(r, 9),
      provenance: r.pick([
        [],
        null,
        1,
        { n: 2n ** 64n - 1n },
        { deep: nested(r, r.int(26, 33)) },
      ]),
    }),
  'event extra field': (r, s) =>
    s.events.push({
      ...event(r, 9),
      extra: { [r.pick(['zz', 'a', 'note'])]: scalar(r) },
    }),
  'event target': (r, s) =>
    s.events.push({
      ...event(r, 9),
      [r.pick(['target', 'payload', 'transactionId'])]: r.pick([
        'x',
        zero.toUpperCase(),
        null,
      ]),
    }),
  'event identity': (r, s) => s.events.push({ ...event(r, 9), id: zero }),
  'CBOR wide integer': (r, s) =>
    (s.commit = { sequence: new Raw(head(0, 1, r.pick([1, 2, 4, 8]))) }),
  'CBOR key order': (r, s) =>
    (s.commit = {
      views: new Pairs([
        ['b', zero],
        ['a', zero],
      ]),
    }),
  'CBOR key length order': (r, s) =>
    s.objects.push({
      kind: 'chunk',
      bytes: Buffer.from('x'),
      meta: new Pairs([
        ['b', 1],
        ['aa', 2],
      ]),
    }),
  'CBOR duplicate key': (r, s) =>
    s.objects.push({
      kind: 'chunk',
      bytes: Buffer.from('x'),
      meta: new Pairs([
        ['a', 1],
        ['a', 1],
      ]),
    }),
  'CBOR integer key': (r, s) =>
    s.objects.push({
      kind: 'chunk',
      bytes: Buffer.from('x'),
      meta: new Pairs([[1, 1]]),
    }),
  'CBOR astral key order': (r, s) =>
    s.objects.push({
      kind: 'chunk',
      bytes: Buffer.from('x'),
      meta: { '\uffee': 1, '\u{10000}': 2 },
    }),
  'CBOR unsupported value': (r, s) =>
    s.objects.push({
      kind: 'chunk',
      bytes: Buffer.from('x'),
      meta: {
        v: new Raw(
          r.pick([
            [0xf7],
            [0xf9, 0x3c, 0x00],
            [0xfb, 0, 0, 0, 0, 0, 0, 0, 0],
            [0xc0, 0x60],
            [0xe0],
            [0xf8, 0x14],
            [0x9f, 0xff],
            [0x7f, 0xff],
            [0xff],
            [0x1c],
            [0x61, 0xff],
            [0x63, 0xed, 0xa0, 0x80],
          ])
        ),
      },
    }),
  'CBOR huge length': (r, s) =>
    (s.objectPayload = Buffer.concat([
      head(
        r.pick([2, 3, 4, 5]),
        r.pick([2n ** 32n - 1n, 2n ** 53n, 2n ** 64n - 1n])
      ),
      Buffer.from('xx'),
    ])),
  'CBOR trailing': (r, s) =>
    (s.eventPayload = Buffer.concat([encode([]), Buffer.from([0])])),
  'segment payload type': (r, s) =>
    (s[r.pick(['objectPayload', 'eventPayload'])] = encode(
      r.pick([null, {}, 0, 'x'])
    )),
};

export function imageCase(random) {
  const base = spec(random);
  if (random.chance(0.35)) {
    const twist = random.pick(TWISTS);
    if (!base.objects.length)
      base.objects.push({ kind: 'chunk', bytes: Buffer.from('x'), meta: {} });
    return {
      operation: 'image',
      note: `vqf: ${twist}`,
      fields: [sealImage(vqfObjects(base, twist))],
      runtimes: ALL,
    };
  }
  const names = Object.keys(IMAGE_MUTATIONS);
  const chosen = [random.pick(names)];
  if (random.chance(0.15)) chosen.push(random.pick(names));
  for (const name of chosen) IMAGE_MUTATIONS[name](random, base);
  return {
    operation: 'image',
    note: chosen.join(' + '),
    fields: [sealImage(base)],
    runtimes: ALL,
  };
}

const quote = (value) => `"${value.replace(/[\\"]/g, '\\$&')}"`;
const flipCase = (random, word) =>
  random.pick([
    word,
    word.toLowerCase(),
    word[0] + word.slice(1).toLowerCase(),
  ]);

function literal(random, items) {
  const values = items
    .flatMap((item) => Object.values(item.meta))
    .filter(
      (v) =>
        ['string', 'number', 'boolean', 'bigint'].includes(typeof v) ||
        v === null
    );
  const value =
    values.length && random.chance(0.7) ? random.pick(values) : scalar(random);
  if (typeof value === 'string') return quote(value);
  if (random.chance(0.05))
    return random.pick([
      '-0',
      '007',
      '+1',
      '1.5',
      '-',
      'TRUE',
      'x',
      '٣',
      '9007199254740992',
      '1e3',
    ]);
  return String(value);
}
function fieldName(random) {
  return random.pick([
    'id',
    'kind',
    'ID',
    'Kind',
    ...KEYS.map((key) => `meta.${key}`),
    'META.source',
    'Meta.Level',
    'meta.',
    'meta',
    'meta.a.b',
    'title',
  ]);
}
export function queryCase(random) {
  const base = { objects: objects(random, 8) };
  const advanced = random.chance(0.4);
  const space = () => (random.chance(0.12) ? random.pick(SPACES) : ' ');
  const w = (word) => flipCase(random, word);
  let out = `${w('FROM')}${space()}${random.pick(['*', '*', 'chunk', 'claim', 'CHUNK', 'x', 'ünï', 'a.b', 'a*'])}`;
  if (advanced && random.chance(0.5))
    for (let i = random.int(1, 2); i > 0; i -= 1)
      out += `${space()}${w('JOIN')} ${random.pick(['*', 'chunk', 'claim'])} ${w('ON')} ${fieldName(random)}${space()}=${space()}${fieldName(random)}`;
  if (random.chance(0.6)) {
    out += `${space()}${w('WHERE')} `;
    out += random
      .many(
        1,
        3,
        () =>
          `${fieldName(random)}${random.pick(['', ' '])}=${random.pick(['', ' '])}${literal(random, base.objects)}`
      )
      .join(` ${w('AND')} `);
  }
  if (random.chance(0.5)) {
    const words =
      base.objects.length && random.chance(0.7)
        ? new TextDecoder()
            .decode(random.pick(base.objects).bytes)
            .slice(0, random.int(1, 12))
            .toWellFormed()
        : text(random);
    out += `${space()}${w('SEARCH')} ${quote(words)}`;
  }
  if (advanced && random.chance(0.6))
    out += ` ${w('ORDER')} ${w('BY')} ${fieldName(random)}${random.pick(['', ' ASC', ' desc'])}`;
  if (random.chance(0.4))
    out += `${space()}${w('LIMIT')} ${random.pick(['1', '2', '5', '1000', '1001', '0', '-1', '01', '٣', '1.0', '9999999999999999999999'])}`;
  if (random.chance(0.05))
    out += random.pick([' ', '\n', ' extra', ' "x"', ' =', ' \\', ' AND']);
  return {
    operation: 'query',
    note: out,
    fields: [sealImage(base), Buffer.from(out)],
    // JOIN and ORDER BY are not part of the Rust V5 query profile.
    runtimes: /\b(join|order)\b/i.test(out) ? ['typescript', 'python'] : ALL,
  };
}

const NAMES = [
  'a',
  'b',
  'B',
  'node:1',
  'x-y',
  '日本',
  '\uffee',
  '\u{10000}',
  'é',
  'q_1',
  '1',
  '10',
  '2',
  'n\u0000m',
];
const FRONTIERS = ['F_S', 'F_O', 'F_Q', 'F_T', 'F_A'];
const DATES = [
  '2026-01-01',
  '2026-06-01',
  '2026-06-02',
  '2024-02-29',
  '0001-01-01',
  '9999-12-31',
];
const REQUIREMENTS = ['r1', 'r2', 'r3', 'é', '\u{10000}', '\uffee'];

export function karCase(random, { knowledgeRoot }) {
  const docs = random.many(1, 5, () => ({
    kind: random.chance(0.8)
      ? 'chunk'
      : random.pick(['source', 'claim', 'note']),
    bytes: bodyBytes(random),
    meta: random.chance(0.8)
      ? { source: random.pick(['a.md', 'b.md', 'ü.md']), ...meta(random) }
      : meta(random),
  }));
  const image = sealImage({ objects: docs });
  const bound = knowledgeRoot(image);
  if (!bound) return karCase(random, { knowledgeRoot });
  const ids = bound.ids;
  const nodes = [...new Set(random.many(1, 6, () => random.pick(NAMES)))];
  const symbols = ['permits', 'prohibits', 'excepts', 'é', '\u{10000}'];
  const relations = random.many(0, 7, (i) => ({
    id: `${random.pick(['r', 'R', 'é', '\u{10000}', '\uffee'])}${i}`,
    from: random.pick(nodes),
    relation: random.pick(symbols),
    to: random.pick(nodes),
  }));
  const bindings = random.many(0, 7, (i) => ({
    id: `${random.pick(['b', 'B', '\uffee', '\u{10000}'])}${i}`,
    nodeId: random.pick(nodes),
    evidenceId: random.chance(0.97) ? random.pick(ids) : other,
    requirements: [
      ...new Set(random.many(0, 3, () => random.pick(REQUIREMENTS))),
    ],
    ...(random.chance(0.4)
      ? { authority: random.pick([0, 1, 50, 90, -5, Number(MAX_SAFE)]) }
      : {}),
    ...(random.chance(0.15) ? { unauthorized: random.chance(0.6) } : {}),
    ...(random.chance(0.3) ? { validFrom: random.pick(DATES) } : {}),
    ...(random.chance(0.3) ? { validUntil: random.pick(DATES) } : {}),
    ...(random.chance(0.2)
      ? { provenance: random.pick(['p', 'é', '\u2028']) }
      : {}),
  }));
  const small = () => random.pick([0, 1, 2, 3, 8, 32, 1000]);
  const query = random
    .many(0, 4, () => random.pick([...nodes, 'What', 'is', '?']))
    .join(random.pick([' ', ',', '']));
  const plan = {
    version: 1,
    anchor: random.chance(0.35)
      ? { mode: 'recompute', procedure: 'member-id-v1' }
      : {
          mode: 'supplied',
          witness: random.many(0, 3, () => ({
            nodeId: random.chance(0.95) ? random.pick(nodes) : 'missing',
            ...(random.chance(0.6)
              ? {
                  queryTerm: random.pick(['', 'é', 't', '\u{10000}', '\uffee']),
                }
              : {}),
          })),
        },
    frontierMap: Object.fromEntries(
      random
        .shuffle(symbols)
        .slice(0, random.int(1, 5))
        .map((s) => [s, random.pick(FRONTIERS)])
    ),
    depth: random.int(0, 4),
    cardinalityBound: random.pick([0, 1, 2, 3, 8]),
    coverageMode: random.pick(['requirements', 'requirements', 'nonempty']),
    requirements: Object.fromEntries(
      FRONTIERS.map((f) => [
        f,
        random.chance(0.4)
          ? [...new Set(random.many(1, 3, () => random.pick(REQUIREMENTS)))]
          : [],
      ])
    ),
    floors: Object.fromEntries(
      FRONTIERS.map((f) => [
        f,
        random.pick([
          '0',
          '0',
          '1',
          '0.5',
          '0.333333',
          '0.666667',
          '2',
          '00.50',
          '1.000001',
        ]),
      ])
    ),
    profile: random.pick([
      'minimum-cover',
      'minimum-cover-redundancy-v1',
      'exp1-lexicographic',
    ]),
    asOf: random.pick(DATES),
    minAuthority: random.pick([null, null, 0, 50, -5]),
    bounds: {
      maxAnchorNodes: random.chance(0.9) ? 32 : small(),
      maxClosureNodes: random.chance(0.8) ? 64 : small(),
      maxClosureEdges: random.chance(0.8) ? 64 : small(),
      maxFrontierEvidence: random.chance(0.8) ? 32 : small(),
      maxRequirementsPerFrontier: random.chance(0.9) ? 8 : small(),
      maxEvidenceBindings: random.chance(0.8) ? 32 : small(),
      maxCoverVisits: random.chance(0.8) ? 5000 : small(),
    },
    lexical: random.chance(0.2)
      ? {
          frontier: random.pick(FRONTIERS),
          evidenceIds: random.many(0, 2, () => random.pick(ids)),
        }
      : null,
  };
  const sidecar = {
    version: 1,
    ...bound.roots,
    graph: {
      version: 1,
      knowledgeRoot: bound.roots.knowledgeRoot,
      provenance: {
        producer: 'fuzz',
        ...(random.chance(0.3)
          ? { note: random.pick(['', 'é\n', '\u2028']) }
          : {}),
      },
      nodes: nodes.map((id) => ({ id })),
      relations,
      bindings,
    },
  };
  return {
    operation: 'kar',
    note: `${plan.profile} / ${plan.coverageMode}`,
    fields: [
      image,
      Buffer.from(JSON.stringify(sidecar)),
      Buffer.from(query),
      Buffer.from(JSON.stringify(plan)),
    ],
    runtimes: ALL,
  };
}

export function kiteCase(random) {
  // KITE ids are tokens: a lowercase letter, then letters, digits or hyphens.
  // A few cases break that rule.
  const strange = random.chance(0.05)
    ? ['\uffee', '\u{10000}', 'é', 'a b', 'B', '10']
    : [];
  const pool = random.shuffle([
    'a',
    'b',
    'bb',
    'z',
    'a-1',
    'a1',
    'c',
    ...strange,
  ]);
  const ids = pool.slice(0, random.int(1, 6));
  const some = (max) => random.shuffle(ids).slice(0, random.int(0, max));
  const collections = ['c1', 'c2', 'd', ...strange];
  const completeness = random.many(0, 4, (i) => ({
    id: random.chance(0.97) ? `k${i}` : 'k0',
    collection: random.pick(collections),
    obligationId: random.pick(ids),
  }));
  const conflicts = random.many(0, 3, () => {
    const [left, right] = random.shuffle(ids);
    return { left, right: right ?? left };
  });
  const world = {
    format: 'knolo-kite-world-1',
    question: text(random),
    asOf: random.pick([null, '2026-11-10']),
    stateRoot: other,
    semanticRoot: random.pick([null, zero]),
    obligations: ids.map((id) => {
      const met = random.chance(0.6);
      return {
        id,
        kind: random.pick([
          'evidence',
          'qualification',
          'authority',
          'contradiction',
          'date',
        ]),
        met,
        hitIds: met
          ? random.many(1, 3, () =>
              random.pick(['h1', 'h2', '\uffee', '\u{10000}'])
            )
          : [],
        sources: met
          ? random.many(0, 3, () =>
              random.pick(['s.md', 'S.md', '\uffee', '\u{10000}'])
            )
          : [],
      };
    }),
    rules: {
      format: 'knolo-kite-rules-1',
      proposition: random.pick(['p', 'é\u2028']),
      support: some(3),
      oppose: some(2),
      require: some(3),
      conflicts,
      completeness,
    },
    completeness: {
      format: 'knolo-kite-completeness-1',
      declarations: completeness
        .filter(() => random.chance(0.6))
        .map((rule) => ({
          id: rule.id,
          collection: random.chance(0.97)
            ? rule.collection
            : random.pick(collections),
          signed: random.chance(0.97),
        })),
    },
    changes: random.many(0, 5, (i) => ({
      id: `${random.pick(['x', 'y', ...strange])}${i}`,
      kind: random.pick(['retract', 'amend', 'conflict']),
      obligationId: random.pick(ids),
    })),
    bounds: {
      maxGraphNodes: random.chance(0.9) ? 5000 : random.int(1, 4),
      maxVariants: random.chance(0.8) ? 2048 : random.int(1, 8),
      maxCounterfactualChanges: random.chance(0.95)
        ? random.int(1, 2)
        : random.pick([0, 3]),
      maxRetrievals: 64,
    },
  };
  return {
    operation: 'kite',
    note: `${ids.length} obligations`,
    fields: [Buffer.from(JSON.stringify(world))],
    runtimes: ALL,
  };
}
