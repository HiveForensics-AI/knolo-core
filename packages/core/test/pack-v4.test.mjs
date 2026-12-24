import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import {
  buildPack,
  inspectPackV4,
  mountPackFromBuffer,
  parsePackV4,
} from '../dist/index.js';

const encoder = new TextEncoder();
const FIXED_HEADER = 192;
const DIGEST_FIELD = 80;

function sha256(bytes) {
  return `sha256-${createHash('sha256').update(bytes).digest('hex')}`;
}

function toArrayBuffer(bytes) {
  return bytes.buffer.slice(
    bytes.byteOffset,
    bytes.byteOffset + bytes.byteLength
  );
}

/**
 * Rebuilds a V4 pack buffer with custom header manifest, section directory
 * entries, and section bodies so individual invariants can be mutated cleanly.
 */
function rebuildV4Pack(
  baseBytes,
  {
    headerManifestBytes,
    sectionOverrides = new Map(),
    extraSections = [],
    mutateDirectory,
    trailingBytes = new Uint8Array(0),
    packDigestOverride,
  } = {}
) {
  const baseBuf = toArrayBuffer(baseBytes);
  const dv = new DataView(baseBuf);
  const baseManifestLen = dv.getUint32(20, true);
  const baseDirLen = dv.getUint32(24, true);
  const manifestBytes =
    headerManifestBytes ??
    baseBytes.slice(FIXED_HEADER, FIXED_HEADER + baseManifestLen);
  const baseDirectory = JSON.parse(
    new TextDecoder().decode(
      baseBytes.slice(
        FIXED_HEADER + baseManifestLen,
        FIXED_HEADER + baseManifestLen + baseDirLen
      )
    )
  );

  const entries = [
    ...baseDirectory.map((entry) => {
      const override = sectionOverrides.get(entry.name);
      const body =
        override ?? baseBytes.slice(entry.offset, entry.offset + entry.length);
      return {
        meta: { ...entry },
        body,
      };
    }),
    ...extraSections.map((section) => ({
      meta: {
        name: section.name,
        schema: section.schema ?? 1,
        encoding: section.encoding ?? 'raw',
        required: section.required ?? false,
        capabilities: section.capabilities ?? [],
        offset: 0,
        length: section.body.length,
        digest: section.digest ?? sha256(section.body),
      },
      body: section.body,
    })),
  ];

  let headerLength = FIXED_HEADER;
  let directory = [];
  for (let attempt = 0; attempt < 6; attempt += 1) {
    let offset = headerLength;
    directory = entries.map((item) => {
      const next = {
        ...item.meta,
        offset,
        length: item.body.length,
        digest: sha256(item.body),
      };
      offset += item.body.length;
      return next;
    });
    if (mutateDirectory) {
      mutateDirectory(directory, { headerLength, baseBytes });
    }
    const dirBytes = encoder.encode(JSON.stringify(directory));
    const nextHeaderLength =
      FIXED_HEADER + manifestBytes.length + dirBytes.length;
    if (nextHeaderLength === headerLength) break;
    headerLength = nextHeaderLength;
  }

  const dirBytes = encoder.encode(JSON.stringify(directory));
  const bodyLength = entries.reduce((sum, item) => sum + item.body.length, 0);
  const out = new Uint8Array(headerLength + bodyLength + trailingBytes.length);
  out.set(baseBytes.slice(0, FIXED_HEADER), 0);
  const outView = new DataView(out.buffer);
  outView.setUint32(12, headerLength, true);
  outView.setUint32(16, directory.length, true);
  outView.setUint32(20, manifestBytes.length, true);
  outView.setUint32(24, dirBytes.length, true);

  out.set(manifestBytes, FIXED_HEADER);
  out.set(dirBytes, FIXED_HEADER + manifestBytes.length);
  let at = headerLength;
  for (const item of entries) {
    out.set(item.body, at);
    at += item.body.length;
  }
  if (trailingBytes.length > 0) {
    out.set(trailingBytes, at);
  }

  const manifestDigest = sha256(manifestBytes);
  const packDigest = packDigestOverride ?? sha256(out.slice(headerLength, at));
  out.fill(0, 32, 32 + DIGEST_FIELD * 2);
  out.set(encoder.encode(manifestDigest), 32);
  out.set(encoder.encode(packDigest), 32 + DIGEST_FIELD);
  return out;
}

async function sampleV4Bytes() {
  return buildPack(
    [
      {
        id: 'refund-policy',
        namespace: 'support',
        text: 'Refund requests are honored within 30 days of purchase.',
      },
    ],
    { format: 4, graph: { enabled: false } }
  );
}

test('V4 pack parser and inspector reject omitted or non-integer section offset and length', async () => {
  const base = await sampleV4Bytes();
  const emptyDigest = sha256(new Uint8Array(0));
  const headerMagicDigest = sha256(base.slice(0, 8));

  // Omitting offset previously coerced undefined -> 0 in Uint8Array, read header
  // bytes, turned sectionEnd into NaN, and collapsed packDigest to sha256("").
  const omittedOffset = rebuildV4Pack(base, {
    extraSections: [{ name: 'crafted', body: new Uint8Array(0) }],
    mutateDirectory(directory) {
      const target = directory.find((entry) => entry.name === 'crafted');
      delete target.offset;
      target.length = 8;
      target.digest = headerMagicDigest;
    },
    packDigestOverride: emptyDigest,
  });
  assert.throws(
    () => parsePackV4(toArrayBuffer(omittedOffset)),
    /invalid v4 section/i
  );
  assert.throws(
    () => inspectPackV4(toArrayBuffer(omittedOffset)),
    /invalid v4 section/i
  );

  // Omitting length previously read through EOF, bypassed overlap detection,
  // and collapsed packDigest to sha256("").
  const omittedLength = rebuildV4Pack(base, {
    extraSections: [{ name: 'crafted', body: new Uint8Array(0) }],
    mutateDirectory(directory, { headerLength }) {
      const target = directory.find((entry) => entry.name === 'crafted');
      target.offset = headerLength;
      delete target.length;
    },
    packDigestOverride: emptyDigest,
  });
  assert.throws(
    () => parsePackV4(toArrayBuffer(omittedLength)),
    /invalid v4 section/i
  );
  assert.throws(
    () => inspectPackV4(toArrayBuffer(omittedLength)),
    /invalid v4 section/i
  );

  // Non-integer float and string offsets/lengths must fail closed.
  const floatOffset = rebuildV4Pack(base, {
    mutateDirectory(directory) {
      directory[0].offset = directory[0].offset + 0.5;
    },
  });
  assert.throws(
    () => parsePackV4(toArrayBuffer(floatOffset)),
    /invalid v4 section/i
  );

  const stringLength = rebuildV4Pack(base, {
    mutateDirectory(directory) {
      directory[0].length = String(directory[0].length);
    },
  });
  assert.throws(
    () => parsePackV4(toArrayBuffer(stringLength)),
    /invalid v4 section/i
  );
});

test('V4 pack parser and inspector verify packDigest across all section bytes while tolerating unknown trailing bytes', async () => {
  const base = await sampleV4Bytes();

  // Modifying a byte in the pack digest header must fail in both parser and inspector.
  const badPackDigest = rebuildV4Pack(base, {
    packDigestOverride: sha256(encoder.encode('wrong-pack-digest')),
  });
  assert.throws(
    () => parsePackV4(toArrayBuffer(badPackDigest)),
    /v4 pack digest mismatch/i
  );
  assert.throws(
    () => inspectPackV4(toArrayBuffer(badPackDigest)),
    /v4 pack digest mismatch/i
  );

  // Unknown trailing bytes after sectionEnd remain tolerated for forward compatibility.
  const suffix = encoder.encode('future-tail');
  const withTail = new Uint8Array(base.length + suffix.length);
  withTail.set(base, 0);
  withTail.set(suffix, base.length);
  const mounted = mountPackFromBuffer(toArrayBuffer(withTail));
  assert.equal(mounted.blocks.length, 1);
  const inspected = inspectPackV4(toArrayBuffer(withTail));
  assert.equal(inspected.packDigest, mounted.meta.packDigest);
});

test('V4 pack parser and inspector reject a manifest section that diverges from the header manifest', async () => {
  const base = await sampleV4Bytes();
  const fakeManifest = encoder.encode(
    JSON.stringify({
      version: 4,
      sources: [
        {
          id: 'tampered-source',
          digest: sha256(encoder.encode('forged')),
          mediaType: 'text/plain',
          parserVersion: 'knolo-raw-v1',
          analyzerVersion: 'default@0',
          chunking: { strategy: 'document', version: '1' },
        },
      ],
    })
  );

  const splitBrain = rebuildV4Pack(base, {
    sectionOverrides: new Map([['manifest', fakeManifest]]),
  });

  assert.throws(
    () => parsePackV4(toArrayBuffer(splitBrain)),
    /manifest section mismatch/i
  );
  assert.throws(
    () => inspectPackV4(toArrayBuffer(splitBrain)),
    /manifest section mismatch/i
  );
});

test('V4 pack parser rejects unknown required sections but allows unknown optional sections', async () => {
  const base = await sampleV4Bytes();

  const unknownRequired = rebuildV4Pack(base, {
    extraSections: [
      {
        name: 'future-policy-gate',
        required: true,
        body: encoder.encode('{"strict":true}'),
      },
    ],
  });
  assert.throws(
    () => parsePackV4(toArrayBuffer(unknownRequired)),
    /unsupported required v4 section/i
  );
  assert.throws(
    () => inspectPackV4(toArrayBuffer(unknownRequired)),
    /unsupported required v4 section/i
  );

  const unknownOptional = rebuildV4Pack(base, {
    extraSections: [
      {
        name: 'vendor-note',
        required: false,
        body: encoder.encode('{"note":"ok"}'),
      },
    ],
  });
  const mounted = parsePackV4(toArrayBuffer(unknownOptional));
  assert.equal(mounted.blocks.length, 1);
  const inspected = inspectPackV4(toArrayBuffer(unknownOptional));
  assert.ok(
    inspected.sections.some((section) => section.name === 'vendor-note')
  );

  // Non-boolean `required` flags (e.g. truthy string "true") must fail closed.
  const nonBooleanRequired = rebuildV4Pack(base, {
    extraSections: [
      {
        name: 'future-gate',
        required: false,
        body: encoder.encode('{}'),
      },
    ],
    mutateDirectory(directory) {
      const target = directory.find((entry) => entry.name === 'future-gate');
      target.required = 'true';
    },
  });
  assert.throws(
    () => parsePackV4(toArrayBuffer(nonBooleanRequired)),
    /invalid v4 section/i
  );
  assert.throws(
    () => inspectPackV4(toArrayBuffer(nonBooleanRequired)),
    /invalid v4 section/i
  );
});

test('V4 pack parser and inspector reject a section schema or encoding they do not know', async () => {
  const base = await sampleV4Bytes();
  const rejects = (bytes, pattern, message) => {
    for (const read of [parsePackV4, inspectPackV4]) {
      assert.throws(() => read(toArrayBuffer(bytes)), pattern, message);
    }
  };

  const names = ['metadata', 'lexicon', 'postings', 'chunks', 'manifest'];
  for (const name of names) {
    for (const change of [
      { schema: 2 },
      { schema: undefined },
      { encoding: 'gzip' },
      { encoding: name === 'postings' ? 'json' : 'raw' },
    ]) {
      const changed = rebuildV4Pack(base, {
        mutateDirectory(directory) {
          Object.assign(
            directory.find((entry) => entry.name === name),
            change
          );
        },
      });
      rejects(
        changed,
        new RegExp(`Unsupported v4 section schema or encoding: ${name}`),
        `${name} ${JSON.stringify(change)}`
      );
    }
  }

  for (const offset of [10, 28]) {
    const changed = base.slice();
    changed[offset] = 1;
    rejects(changed, /invalid v4 pack header/i, `header byte ${offset}`);
  }

  // A reader may still skip an optional section that it does not know.
  const future = rebuildV4Pack(base, {
    extraSections: [
      {
        name: 'vendor-note',
        schema: 7,
        encoding: 'zstd',
        body: encoder.encode('x'),
      },
    ],
  });
  assert.equal(parsePackV4(toArrayBuffer(future)).blocks.length, 1);
});

test('inspectPackV4 and parsePackV4 fail closed on truncated, non-V4, and corrupted conformance packs', async () => {
  const verified = readFileSync('../../conformance/packs/verified-v4.knolo');
  const verifiedInfo = inspectPackV4(toArrayBuffer(verified));
  assert.equal(verifiedInfo.format, 4);
  const verifiedPack = parsePackV4(toArrayBuffer(verified));
  assert.equal(verifiedPack.meta.packDigest, verifiedInfo.packDigest);
  assert.equal(verifiedPack.meta.manifestDigest, verifiedInfo.manifestDigest);

  // Corrupted conformance packs must fail in both parsePackV4 and inspectPackV4.
  for (const corruptedPath of [
    '../../conformance/packs/corrupted/truncated.knolo',
    '../../conformance/packs/corrupted/section-digest.knolo',
  ]) {
    const corrupted = readFileSync(corruptedPath);
    assert.throws(() => parsePackV4(toArrayBuffer(corrupted)));
    assert.throws(() => inspectPackV4(toArrayBuffer(corrupted)));
  }

  // Direct parsePackV4 call on non-V4 magic or truncated header must throw a clean error.
  const nonV4 = new Uint8Array(256);
  new DataView(nonV4.buffer).setUint16(8, 4, true);
  assert.throws(() => parsePackV4(toArrayBuffer(nonV4)), /not a v4 pack/i);

  const truncatedHeader = new Uint8Array(32);
  truncatedHeader.set(encoder.encode('KNLOV4\0\0'), 0);
  assert.throws(
    () => parsePackV4(toArrayBuffer(truncatedHeader)),
    /invalid v4 pack header/i
  );
  assert.throws(
    () => inspectPackV4(toArrayBuffer(truncatedHeader)),
    /invalid v4 pack header/i
  );
});

test('parsePackV4 fails closed on malformed claims or semantic section schemas', async () => {
  const base = await sampleV4Bytes();

  const badClaims = rebuildV4Pack(base, {
    extraSections: [
      {
        name: 'claims',
        encoding: 'json',
        required: false,
        body: encoder.encode(JSON.stringify({ version: 99, nodes: 'bad' })),
      },
    ],
  });
  assert.throws(
    () => parsePackV4(toArrayBuffer(badClaims)),
    /invalid v4 claims section schema/i
  );

  const badSemantic = rebuildV4Pack(base, {
    extraSections: [
      {
        name: 'semantic',
        encoding: 'json',
        required: false,
        body: encoder.encode(
          JSON.stringify({
            version: 1,
            modelId: 'test',
            dims: 4,
            encoding: 'int8_l2norm',
            perVectorScale: true,
            vecs: [1, 2],
          })
        ),
      },
    ],
  });
  assert.throws(
    () => parsePackV4(toArrayBuffer(badSemantic)),
    /invalid v4 semantic section schema/i
  );

  // Header manifest JSON equal to null must fail with a structured V4 error, not a TypeError.
  const nullManifestBytes = encoder.encode('null');
  const nullManifestPack = rebuildV4Pack(base, {
    headerManifestBytes: nullManifestBytes,
    sectionOverrides: new Map([['manifest', nullManifestBytes]]),
  });
  assert.throws(
    () => parsePackV4(toArrayBuffer(nullManifestPack)),
    /invalid v4 pack manifest or section directory/i
  );

  // Corrupt JSON inside a digest-valid section must fail with a structured V4 error.
  const corruptMetaPack = rebuildV4Pack(base, {
    sectionOverrides: new Map([['metadata', encoder.encode('{not-json')]]),
  });
  assert.throws(
    () => parsePackV4(toArrayBuffer(corruptMetaPack)),
    /invalid v4 metadata section json/i
  );
});

test('parsePackV4 rejects duplicate lexicon terms/IDs, malformed chunk fields, non-string semantic modelId, and invalid UTF-8', async () => {
  const base = await sampleV4Bytes();

  // Duplicate lexicon term must fail closed.
  const dupTermPack = rebuildV4Pack(base, {
    sectionOverrides: new Map([
      ['lexicon', encoder.encode(JSON.stringify([['refund', 1], ['refund', 2]]))],
    ]),
  });
  assert.throws(
    () => parsePackV4(toArrayBuffer(dupTermPack)),
    /invalid v4 chunk or lexicon schema/i
  );

  // Duplicate lexicon term ID must fail closed.
  const dupIdPack = rebuildV4Pack(base, {
    sectionOverrides: new Map([
      ['lexicon', encoder.encode(JSON.stringify([['refund', 1], ['policy', 1]]))],
    ]),
  });
  assert.throws(
    () => parsePackV4(toArrayBuffer(dupIdPack)),
    /invalid v4 chunk or lexicon schema/i
  );

  // Invalid chunk.len (negative or non-integer string) and non-string heading must fail closed.
  for (const badChunk of [
    { id: 0, text: 'ok', len: -1 },
    { id: 0, text: 'ok', len: 'bad' },
    { id: 0, text: 'ok', len: 1, heading: 42 },
  ]) {
    const badChunkPack = rebuildV4Pack(base, {
      sectionOverrides: new Map([
        ['chunks', encoder.encode(JSON.stringify([badChunk]))],
      ]),
    });
    assert.throws(
      () => parsePackV4(toArrayBuffer(badChunkPack)),
      /invalid v4 chunk or lexicon schema/i
    );
  }

  // Non-string semantic modelId must fail closed instead of coercing to "[object Object]".
  const badModelIdPack = rebuildV4Pack(base, {
    extraSections: [
      {
        name: 'semantic',
        encoding: 'json',
        required: false,
        body: encoder.encode(
          JSON.stringify({
            version: 1,
            modelId: { bad: true },
            dims: 2,
            encoding: 'int8_l2norm',
            perVectorScale: false,
            vecs: [1, 2],
          })
        ),
      },
    ],
  });
  assert.throws(
    () => parsePackV4(toArrayBuffer(badModelIdPack)),
    /invalid v4 semantic section schema/i
  );

  // Invalid UTF-8 bytes inside a digest-valid JSON section must fail closed instead of decoding U+FFFD.
  const invalidUtf8Chunks = Uint8Array.from([
    ...encoder.encode('[{"id":0,"text":"'),
    0xff,
    0xfe,
    ...encoder.encode('","len":1}]'),
  ]);
  const badUtf8Pack = rebuildV4Pack(base, {
    sectionOverrides: new Map([['chunks', invalidUtf8Chunks]]),
  });
  assert.throws(
    () => parsePackV4(toArrayBuffer(badUtf8Pack)),
    /invalid v4 chunks section json/i
  );
});

test('buildPack output mounts when its source manifest is larger than 16 MiB', async () => {
  // The header holds one manifest entry per source. About 51,000 short ids
  // pass 16 MiB; long ids reach the same header size in a few seconds.
  const docs = Array.from({ length: 17 }, (_, i) => ({
    id: `doc-${i}-${'x'.repeat(1024 * 1024)}`,
    text: `clause ${i}`,
  }));
  const bytes = await buildPack(docs);
  const buffer = toArrayBuffer(bytes);
  assert.ok(new DataView(buffer).getUint32(12, true) > 16 * 1024 * 1024);
  const pack = mountPackFromBuffer(buffer);
  assert.equal(pack.blocks.length, 17);
  assert.equal(pack.docIds[16], docs[16].id);
});
