// Runs the Swift verifier and `mountKnowledgeImageV5` from @knolo/core on the same
// images and fails when they disagree on validity, state root or commit digest.
//
//   npm run build --workspace @knolo/core
//   swift build -c release --package-path examples/swift-verify
//   node examples/swift-verify/compare.mjs
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  canonicalCbor,
  decodeCbor,
  digestBytes,
  digestDomain,
} from '../../packages/core/dist/cbor.js';
import {
  compressKnowledgeImageV5,
  mountKnowledgeImageV5,
} from '../../packages/core/dist/knowledge_image_v5.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(here, '../..');
const binary =
  process.argv[2] ?? path.join(here, '.build/release/knolo-swift-verify');
const DATA_START = 16 + 2 * 128;

function segment(kind, payload, { flags = 0, schema = 1 } = {}) {
  const header = Buffer.alloc(48);
  header.write('KSEG');
  header[4] = kind;
  header[5] = schema;
  header.writeUInt16LE(flags, 6);
  header.writeBigUInt64LE(BigInt(payload.length), 8);
  header.set(digestBytes(digestDomain('segment', payload)), 16);
  return Buffer.concat([header, payload]);
}

function superblock(generation, offset, length, payload) {
  const commit = digestBytes(digestDomain('commit', payload));
  const block = Buffer.alloc(128);
  block.write('KNLOSB1\0');
  block.writeBigUInt64LE(BigInt(generation), 8);
  block.writeBigUInt64LE(BigInt(offset), 16);
  block.writeBigUInt64LE(BigInt(length), 24);
  block.set(commit, 32);
  block.set(digestBytes(digestDomain('state', commit)), 64);
  block.set(digestBytes(digestDomain('superblock', block.subarray(0, 96))), 96);
  return block;
}

/** Splits an image, applies `edit` to its decoded segments, and recomputes every digest. */
function rebuild(image, edit) {
  const payloads = {};
  for (let at = DATA_START; at < image.length;) {
    const length = Number(image.readBigUInt64LE(at + 8));
    payloads[image[at + 4]] = image.subarray(at + 48, at + 48 + length);
    at += 48 + length;
  }
  const parts = {
    objects: decodeCbor(payloads[1]),
    events: decodeCbor(payloads[2]),
    commit: decodeCbor(payloads[3]),
  };
  edit(parts);
  for (const object of parts.objects) {
    const { kind, bytes, meta } = object;
    object.id = digestDomain('object', canonicalCbor({ kind, bytes, meta }));
  }
  for (const event of parts.events) {
    const { version, transactionId, parents, actor, actorCounter } = event;
    const { kind, target, payload, provenance } = event;
    event.id = digestDomain(
      'event',
      canonicalCbor({
        version,
        transactionId,
        parents,
        actor,
        actorCounter,
        kind,
        target,
        payload,
        provenance,
      })
    );
  }
  const objects = canonicalCbor(parts.objects);
  const events = canonicalCbor(parts.events);
  const ids = (list) => canonicalCbor(list.map((item) => item.id));
  const commit = canonicalCbor({
    ...parts.commit,
    objectSegmentDigest: digestDomain('segment', objects),
    eventSegmentDigest: digestDomain('segment', events),
    objectRoot: digestDomain('object-root', ids(parts.objects)),
    eventRoot: digestDomain('event-root', ids(parts.events)),
  });
  const before = Buffer.concat([segment(1, objects), segment(2, events)]);
  const last = segment(3, commit);
  return Buffer.concat([
    image.subarray(0, 16),
    superblock(1, DATA_START + before.length, last.length, commit),
    Buffer.alloc(128),
    before,
    last,
  ]);
}

async function cases() {
  const list = [];
  const add = (name, bytes) => list.push({ name, bytes: Buffer.from(bytes) });
  const fixture = async (name) =>
    Buffer.from(
      (
        await readFile(
          path.join(root, `conformance/v5/${name}.fixture.base64`),
          'utf8'
        )
      ).trim(),
      'base64'
    );
  const small = await fixture('knowledge-image-v5');
  add('fixture knowledge-image-v5', small);
  for (const name of [
    'migrated-legacy-v3',
    'migrated-v4-claims-agents',
    'transaction-snapshot',
  ])
    add(`fixture ${name}`, await fixture(name));
  for (const name of [
    'eu-ai-act-engineering-readiness-pack/verification/skills.v5',
    'glama/demo.v5',
    'solana-token-2022-security-pack/verification/skills.v5',
    'windows-node-ci-pack/verification/skills.v5',
  ])
    add(`pack ${name}`, await readFile(path.join(root, 'examples', name)));

  for (let offset = 0; offset < small.length; offset += 1) {
    const bytes = Buffer.from(small);
    bytes[offset] ^= 1;
    add(`flipped bit at byte ${offset}`, bytes);
  }

  // From here on every digest is recomputed, so only the format rules can reject.
  const digest = `sha256-${'a'.repeat(64)}`;
  let nested = [];
  for (let depth = 0; depth < 20; depth += 1) nested = [nested];
  const edits = {
    'unchanged rebuild': () => {},
    'largest safe sequence': (p) => (p.commit.sequence = 2n ** 53n - 1n),
    'unsafe sequence': (p) => (p.commit.sequence = 2n ** 53n),
    'zero sequence': (p) => (p.commit.sequence = 0),
    'negative sequence': (p) => (p.commit.sequence = -1),
    'commit version 2': (p) => (p.commit.version = 2),
    'empty commit actor': (p) => (p.commit.actor = ''),
    'one parent': (p) => (p.commit.parents = [digest]),
    'duplicate parents': (p) => (p.commit.parents = [digest, digest]),
    'uppercase digest': (p) =>
      (p.commit.policyRoot = `sha256-${'A'.repeat(64)}`),
    'missing commit field': (p) => delete p.commit.schemaRoot,
    'extra commit field': (p) => (p.commit.extension = 'x'),
    'view is not a digest': (p) => (p.commit.views = { lexical: 'x' }),
    'extra object field': (p) => (p.objects[0].extension = 'x'),
    'object bytes as text': (p) => (p.objects[0].bytes = 'x'),
    'object meta as array': (p) => (p.objects[0].meta = []),
    'object meta with NFC and NFD keys': (p) =>
      (p.objects[0].meta = { '\u00e9': 1, 'e\u0301': 2 }),
    'object meta with BOM text': (p) => (p.objects[0].meta = { a: '\ufeffx' }),
    'object meta with 64-bit integers': (p) =>
      (p.objects[0].meta = { a: 2n ** 64n - 1n, b: -(2n ** 64n) }),
    'nested meta within the limit': (p) => (p.objects[0].meta = { a: nested }),
    'no objects or events': (p) => {
      p.objects = [];
      p.events = [];
    },
    'repeated object': (p) => p.objects.push({ ...p.objects[0] }),
    'extra event field': (p) => (p.events[0].extension = 'x'),
    'event version 2': (p) => (p.events[0].version = 2),
    'empty event actor': (p) => (p.events[0].actor = ''),
    'zero actor counter': (p) => (p.events[0].actorCounter = 0),
    'unsafe actor counter': (p) => (p.events[0].actorCounter = 2n ** 53n),
    'event target is not a digest': (p) => (p.events[0].target = 'x'),
    'event provenance as text': (p) => (p.events[0].provenance = 'x'),
  };
  for (const [name, edit] of Object.entries(edits))
    add(`rebuilt: ${name}`, rebuild(small, edit));

  const payload = Buffer.from([1, 2]);
  const damaged = segment(200, payload);
  damaged[damaged.length - 1] ^= 1;
  const damagedAndFlagged = Buffer.from(damaged);
  damagedAndFlagged[6] = 1;
  for (const [name, extra] of Object.entries({
    'optional segment': segment(200, payload),
    'optional segment with another schema': segment(200, payload, {
      schema: 9,
    }),
    'two optional segments': Buffer.concat([
      segment(200, payload),
      segment(200, payload),
    ]),
    'damaged optional segment': damaged,
    'optional segment with flags': segment(200, payload, { flags: 1 }),
    'damaged optional segment with flags': damagedAndFlagged,
    'unknown required segment': segment(100, payload),
    'second commit segment': segment(3, payload),
    'segment limit': Buffer.concat(Array(1021).fill(segment(200, payload))),
    'over the segment limit': Buffer.concat(
      Array(1022).fill(segment(200, payload))
    ),
    'trailing bytes': payload,
  }))
    add(`appended: ${name}`, Buffer.concat([small, extra]));

  const commitOffset = Number(small.readBigUInt64LE(32));
  const commit = small.subarray(commitOffset + 48);
  const withSlots = (a, b) =>
    Buffer.concat([small.subarray(0, 16), a, b, small.subarray(DATA_START)]);
  const slot = (generation, offset = commitOffset) =>
    superblock(generation, offset, commit.length + 48, commit);
  add('slots: B is newer', withSlots(slot(1), slot(2)));
  add('slots: same generation', withSlots(slot(2), slot(2)));
  add('slots: A is torn', withSlots(Buffer.alloc(128), slot(1)));
  add('slots: newer slot is stale', withSlots(slot(1), slot(2, 272)));
  add('slots: both stale', withSlots(slot(1, 272), slot(2, 272)));
  return list;
}

function typescript(bytes) {
  try {
    const image = mountKnowledgeImageV5(new Uint8Array(bytes));
    return [
      `stateRoot ${image.stateRoot}`,
      `commitDigest ${image.commitDigest}`,
      `superblock ${image.activeSuperblock}`,
      `objects ${image.objects.length}`,
      `events ${image.events.length}`,
    ].join('\n');
  } catch {
    return 'invalid';
  }
}

function swift(file) {
  return new Promise((resolve, reject) => {
    execFile(binary, [file], (error, stdout, stderr) => {
      if (!error) resolve(stdout.trim().replace(/^valid\n/, ''));
      else if (error.code === 1 && stderr.startsWith('invalid: '))
        resolve('invalid');
      else reject(new Error(`${binary} failed: ${stderr || error.message}`));
    });
  });
}

const directory = await mkdtemp(path.join(tmpdir(), 'knolo-swift-'));
try {
  const file = path.join(directory, 'image.v5');
  const counts = { accepted: 0, rejected: 0 };
  const list = await cases();
  for (const { name, bytes } of list) {
    await writeFile(file, bytes);
    const expected = typescript(bytes);
    assert.equal(await swift(file), expected, name);
    counts[expected === 'invalid' ? 'rejected' : 'accepted'] += 1;
  }
  // The one intended difference: compressed images are valid but not supported in Swift.
  const pack = list.find(({ name }) => name.startsWith('pack windows')).bytes;
  const { bytes: compressed } = compressKnowledgeImageV5(new Uint8Array(pack));
  assert.notEqual(typescript(compressed), 'invalid');
  await writeFile(file, compressed);
  assert.equal(await swift(file), 'invalid', 'VQF-1 image');
  console.log(
    `${list.length} images: ${counts.accepted} accepted and ${counts.rejected} rejected by both verifiers`
  );
} finally {
  await rm(directory, { recursive: true, force: true });
}
