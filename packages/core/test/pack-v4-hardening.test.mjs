import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import test from 'node:test';
import vm from 'node:vm';
import {
  buildPack,
  inspectPackV4,
  isPackV4,
  mountPack,
  parsePackV4,
  serializePackV4,
} from '../dist/index.js';

function sha256(bytes) {
  return `sha256-${createHash('sha256').update(bytes).digest('hex')}`;
}

function toArrayBuffer(bytes) {
  return bytes.buffer.slice(
    bytes.byteOffset,
    bytes.byteOffset + bytes.byteLength
  );
}

test('isPackV4, inspectPackV4, and parsePackV4 support cross-realm ArrayBuffer and SharedArrayBuffer', async () => {
  const bytes = await buildPack(
    [{ id: 'doc-1', text: 'Pack V4 cross-realm buffer verification.' }],
    { format: 4, graph: { enabled: false } }
  );

  const crossBuf = vm.runInNewContext(
    'const u = Uint8Array.from(src); u.buffer',
    { src: Array.from(bytes) }
  );
  assert.equal(isPackV4(crossBuf), true);
  assert.equal(inspectPackV4(crossBuf).format, 4);
  const crossPack = parsePackV4(crossBuf);
  assert.equal(crossPack.blocks.length, 1);

  const sab = new SharedArrayBuffer(bytes.byteLength);
  new Uint8Array(sab).set(bytes);
  assert.equal(isPackV4(sab), true);
  assert.equal(inspectPackV4(sab).format, 4);
  const sabPack = parsePackV4(sab);
  assert.equal(sabPack.blocks[0], 'Pack V4 cross-realm buffer verification.');
});

test('isPackV4, inspectPackV4, and parsePackV4 reject detached, forged, and non-ArrayBuffer inputs cleanly', async () => {
  const bytes = await buildPack([{ id: 'doc-1', text: 'hello' }], {
    format: 4,
    graph: { enabled: false },
  });
  const buf = toArrayBuffer(bytes);
  structuredClone(buf, { transfer: [buf] });

  assert.equal(isPackV4(buf), false);
  assert.throws(() => inspectPackV4(buf), /Not a v4 pack/);
  assert.throws(() => parsePackV4(buf), /Not a v4 pack/);

  const forged = { byteLength: 256, 0: 75, 1: 78 };
  assert.equal(isPackV4(forged), false);
  assert.throws(() => inspectPackV4(forged), /Not a v4 pack/);
  assert.throws(() => parsePackV4(forged), /Not a v4 pack/);

  assert.equal(isPackV4(null), false);
  assert.equal(isPackV4(bytes), false);
  assert.throws(() => parsePackV4(bytes), /Not a v4 pack/);
});

test('parsePackV4 and inspectPackV4 reject __proto__ keys inside signed V4 JSON payloads', async () => {
  const base = await buildPack([{ id: 'doc-1', text: 'proto check' }], {
    format: 4,
    graph: { enabled: false },
  });
  const dv = new DataView(toArrayBuffer(base));
  const manifestLen = dv.getUint32(20, true);
  const dirLen = dv.getUint32(24, true);
  const FIXED_HEADER = 192;
  const DIGEST_FIELD = 80;
  const enc = new TextEncoder();
  const dec = new TextDecoder();

  const rawManifest = enc.encode(
    '{"version":4,"sources":[],"__proto__":{"polluted":true}}'
  );
  const dir = JSON.parse(
    dec.decode(
      base.slice(
        FIXED_HEADER + manifestLen,
        FIXED_HEADER + manifestLen + dirLen
      )
    )
  );
  const bodies = dir.map((entry) =>
    entry.name === 'manifest'
      ? rawManifest
      : base.slice(entry.offset, entry.offset + entry.length)
  );

  let headerLength = FIXED_HEADER;
  let nextDir = [];
  for (let i = 0; i < 6; i++) {
    let off = headerLength;
    nextDir = dir.map((entry, idx) => {
      const body = bodies[idx];
      const item = {
        ...entry,
        offset: off,
        length: body.length,
        digest: sha256(body),
      };
      off += body.length;
      return item;
    });
    const nextLen =
      FIXED_HEADER +
      rawManifest.length +
      enc.encode(JSON.stringify(nextDir)).length;
    if (nextLen === headerLength) break;
    headerLength = nextLen;
  }

  const dirBytes = enc.encode(JSON.stringify(nextDir));
  const totalBody = bodies.reduce((s, b) => s + b.length, 0);
  const out = new Uint8Array(headerLength + totalBody);
  out.set(base.slice(0, FIXED_HEADER), 0);
  const outDv = new DataView(out.buffer);
  outDv.setUint32(12, headerLength, true);
  outDv.setUint32(20, rawManifest.length, true);
  outDv.setUint32(24, dirBytes.length, true);
  out.set(rawManifest, FIXED_HEADER);
  out.set(dirBytes, FIXED_HEADER + rawManifest.length);
  let at = headerLength;
  for (const body of bodies) {
    out.set(body, at);
    at += body.length;
  }
  out.fill(0, 32, 32 + DIGEST_FIELD * 2);
  out.set(enc.encode(sha256(rawManifest)), 32);
  out.set(enc.encode(sha256(out.slice(headerLength))), 32 + DIGEST_FIELD);

  assert.throws(
    () => inspectPackV4(toArrayBuffer(out)),
    /Invalid v4 pack manifest/
  );
  assert.throws(
    () => parsePackV4(toArrayBuffer(out)),
    /Invalid v4 pack manifest/
  );
});

test('serializePackV4 snapshots inputs once, accepts cross-realm Map/Uint32Array, and rejects exotics/detached/sparse inputs', async () => {
  const docs = [{ id: 'doc-1', text: 'snapshot verification text' }];
  const pack = await mountPack({
    src: await buildPack(docs, { format: 4, graph: { enabled: false } }),
  });

  // Single-read TOCTOU protection on docs and pack.blocks
  let docReads = 0;
  const toctouDocs = [
    {
      id: 'doc-1',
      get text() {
        docReads += 1;
        return docReads === 1 ? 'snapshot verification text' : 'mutated';
      },
    },
  ];
  let blocksReads = 0;
  const toctouPack = {
    ...pack,
    get blocks() {
      blocksReads += 1;
      return blocksReads === 1 ? ['snapshot verification text'] : ['tampered'];
    },
  };
  const serialized = serializePackV4(toctouPack, toctouDocs);
  assert.equal(docReads, 1);
  assert.equal(blocksReads, 1);
  const parsed = parsePackV4(toArrayBuffer(serialized));
  assert.deepEqual(parsed.blocks, ['snapshot verification text']);

  // Cross-realm Map and Uint32Array
  const crossLexicon = vm.runInNewContext('new Map(entries)', {
    entries: [...pack.lexicon.entries()],
  });
  const crossPostings = vm.runInNewContext('Uint32Array.from(arr)', {
    arr: Array.from(pack.postings),
  });
  const crossOut = serializePackV4(
    { ...pack, lexicon: crossLexicon, postings: crossPostings },
    docs
  );
  assert.equal(isPackV4(toArrayBuffer(crossOut)), true);

  // Detached postings
  const detachedBuf = pack.postings.buffer.slice(0);
  const detachedPostings = new Uint32Array(detachedBuf);
  structuredClone(detachedBuf, { transfer: [detachedBuf] });
  assert.throws(
    () => serializePackV4({ ...pack, postings: detachedPostings }, docs),
    /Malformed v4 pack postings/
  );

  // Sparse docs and blocks
  const sparse = new Array(1);
  assert.throws(() => serializePackV4(pack, sparse), /Malformed v4 pack docs/);
  assert.throws(
    () => serializePackV4({ ...pack, blocks: sparse }, docs),
    /Malformed v4 pack blocks/
  );

  // Prototype-stripped exotic built-ins
  const reparent = (target, proto, source) => {
    Object.setPrototypeOf(target, proto);
    return Object.assign(target, source);
  };
  for (const exotic of [
    reparent(new WeakRef({}), null, pack),
    reparent(new FinalizationRegistry(() => {}), Object.prototype, pack),
    reparent(new Error('x'), null, pack),
    reparent(new Date(), null, pack),
  ]) {
    assert.throws(() => serializePackV4(exotic, docs), /Malformed v4 pack/);
  }
});
