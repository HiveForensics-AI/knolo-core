import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import test from 'node:test';
import { buildPack, inspectPackV4, parsePackV4 } from '../dist/index.js';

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

function rebuildV4Pack(
  baseBytes,
  { sectionOverrides = new Map(), extraSections = [], mutateDirectory } = {}
) {
  const baseBuf = toArrayBuffer(baseBytes);
  const dv = new DataView(baseBuf);
  const baseManifestLen = dv.getUint32(20, true);
  const baseDirLen = dv.getUint32(24, true);
  const manifestBytes = baseBytes.slice(
    FIXED_HEADER,
    FIXED_HEADER + baseManifestLen
  );
  const baseDirectory = JSON.parse(
    new TextDecoder().decode(
      baseBytes.slice(
        FIXED_HEADER + baseManifestLen,
        FIXED_HEADER + baseManifestLen + baseDirLen
      )
    )
  );
  const entries = [
    ...baseDirectory.map((entry) => ({
      meta: { ...entry },
      body:
        sectionOverrides.get(entry.name) ??
        baseBytes.slice(entry.offset, entry.offset + entry.length),
    })),
    ...extraSections.map((section) => ({
      meta: {
        name: section.name,
        schema: section.schema ?? 1,
        encoding: section.encoding ?? 'json',
        required: section.required ?? false,
        capabilities: section.capabilities ?? [],
        offset: 0,
        length: section.body.length,
        digest: sha256(section.body),
      },
      body: section.body,
    })),
  ];

  let headerLength = FIXED_HEADER;
  let directory = [];
  for (let attempt = 0; attempt < 16; attempt += 1) {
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
    if (mutateDirectory) mutateDirectory(directory);
    const dirBytes = encoder.encode(JSON.stringify(directory));
    const nextHeaderLength =
      FIXED_HEADER + manifestBytes.length + dirBytes.length;
    if (nextHeaderLength === headerLength) break;
    headerLength = nextHeaderLength;
  }

  const dirBytes = encoder.encode(JSON.stringify(directory));
  const bodyLength = entries.reduce((sum, item) => sum + item.body.length, 0);
  const out = new Uint8Array(headerLength + bodyLength);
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
  out.fill(0, 32, 32 + DIGEST_FIELD * 2);
  out.set(encoder.encode(sha256(manifestBytes)), 32);
  out.set(
    encoder.encode(sha256(out.slice(headerLength, at))),
    32 + DIGEST_FIELD
  );
  return out;
}

async function sampleV4Bytes() {
  return buildPack(
    [{ id: 'doc-1', text: 'Refund requests are honored within 30 days.' }],
    { format: 4, graph: { enabled: false } }
  );
}

test('parsePackV4 rejects uint32-overflowing lexicon IDs, -0 numeric fields, and perVectorScale without scales', async () => {
  const base = await sampleV4Bytes();

  const overflowTermId = rebuildV4Pack(base, {
    sectionOverrides: new Map([
      ['lexicon', encoder.encode(JSON.stringify([['refund', 0x100000000]]))],
    ]),
  });
  assert.throws(
    () => parsePackV4(toArrayBuffer(overflowTermId)),
    /invalid v4 chunk or lexicon schema/i
  );

  const negZeroChunkLen = rebuildV4Pack(base, {
    sectionOverrides: new Map([
      ['chunks', encoder.encode('[{"id":0,"text":"ok","len":-0}]')],
    ]),
  });
  assert.throws(
    () => parsePackV4(toArrayBuffer(negZeroChunkLen)),
    /invalid v4 chunk or lexicon schema/i
  );

  const negZeroVec = rebuildV4Pack(base, {
    extraSections: [
      {
        name: 'semantic',
        encoding: 'json',
        required: false,
        body: encoder.encode(
          '{"version":1,"modelId":"test","dims":4,"encoding":"int8_l2norm","perVectorScale":false,"vecs":[-0,2,3,4]}'
        ),
      },
    ],
  });
  assert.throws(
    () => parsePackV4(toArrayBuffer(negZeroVec)),
    /invalid v4 semantic section schema/i
  );

  const negZeroScale = rebuildV4Pack(base, {
    extraSections: [
      {
        name: 'semantic',
        encoding: 'json',
        required: false,
        body: encoder.encode(
          '{"version":1,"modelId":"test","dims":4,"encoding":"int8_l2norm","perVectorScale":true,"vecs":[1,2,3,4],"scales":[-0]}'
        ),
      },
    ],
  });
  assert.throws(
    () => parsePackV4(toArrayBuffer(negZeroScale)),
    /invalid v4 semantic section schema/i
  );

  const missingScales = rebuildV4Pack(base, {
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
            vecs: [1, 2, 3, 4],
          })
        ),
      },
    ],
  });
  assert.throws(
    () => parsePackV4(toArrayBuffer(missingScales)),
    /invalid v4 semantic section schema/i
  );

  const withScales = rebuildV4Pack(base, {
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
            vecs: [1, 2, 3, 4],
            scales: [1000],
          })
        ),
      },
    ],
  });
  const mounted = parsePackV4(toArrayBuffer(withScales));
  assert.equal(mounted.semantic?.perVectorScale, true);
  assert.equal(mounted.semantic?.scales?.length, 1);
});

test('parsePackV4 and inspectPackV4 reject downgraded required flags and invalid directory metadata', async () => {
  const base = await sampleV4Bytes();

  const downgradedRequired = rebuildV4Pack(base, {
    mutateDirectory(directory) {
      directory.find((entry) => entry.name === 'metadata').required = false;
    },
  });
  assert.throws(
    () => parsePackV4(toArrayBuffer(downgradedRequired)),
    /invalid v4 section/i
  );
  assert.throws(
    () => inspectPackV4(toArrayBuffer(downgradedRequired)),
    /invalid v4 section/i
  );

  for (const mutate of [
    (dir) => {
      dir[0].schema = 0;
    },
    (dir) => {
      dir[0].encoding = 'binary';
    },
    (dir) => {
      dir[0].capabilities = 'claims';
    },
    (dir) => {
      dir[0].capabilities = [123];
    },
  ]) {
    const mutated = rebuildV4Pack(base, { mutateDirectory: mutate });
    assert.throws(
      () => parsePackV4(toArrayBuffer(mutated)),
      /invalid v4 section/i
    );
    assert.throws(
      () => inspectPackV4(toArrayBuffer(mutated)),
      /invalid v4 section/i
    );
  }
});
