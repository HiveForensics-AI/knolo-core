import assert from 'node:assert/strict';
import test from 'node:test';
import { createHash } from 'node:crypto';
import {
  buildPack,
  mountPackFromBuffer,
  parsePackV4,
  query,
} from '../dist/index.js';

const enc = new TextEncoder();
const sha = (bytes) =>
  `sha256-${createHash('sha256').update(bytes).digest('hex')}`;

// Rebuilds a v4 container with a patched chunks section, re-sealing the
// directory digests, offsets and header roots so the parser reaches the
// chunk schema check instead of failing on container integrity.
function reseal(bytes, patchChunks) {
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const manifestLen = dv.getUint32(20, true);
  const dirLen = dv.getUint32(24, true);
  const headerLength = dv.getUint32(12, true);
  const manifest = bytes.slice(192, 192 + manifestLen);
  const directory = JSON.parse(
    new TextDecoder().decode(
      bytes.slice(192 + manifestLen, 192 + manifestLen + dirLen)
    )
  );
  const items = directory.map((entry) => {
    const body = bytes.slice(entry.offset, entry.offset + entry.length);
    return {
      meta: entry,
      body:
        entry.name === 'chunks'
          ? enc.encode(
              JSON.stringify(
                patchChunks(JSON.parse(new TextDecoder().decode(body)))
              )
            )
          : body,
    };
  });

  let header = headerLength;
  let offsets = [];
  for (let attempt = 0; attempt < 8; attempt += 1) {
    let offset = header;
    offsets = items.map((item) => {
      const entry = { ...item.meta, offset, length: item.body.length };
      offset += item.body.length;
      return entry;
    });
    const next =
      192 + manifest.length + enc.encode(JSON.stringify(offsets)).length;
    if (next === header) break;
    header = next;
  }

  const entries = offsets.map((entry, i) => ({
    ...entry,
    digest: sha(items[i].body),
  }));
  const dirBytes = enc.encode(JSON.stringify(entries));
  const bodyLength = items.reduce((sum, item) => sum + item.body.length, 0);
  const out = new Uint8Array(header + bodyLength);
  out.set(bytes.slice(0, 192));
  const outDv = new DataView(out.buffer);
  outDv.setUint32(12, header, true);
  outDv.setUint32(24, dirBytes.length, true);
  out.set(manifest, 192);
  out.set(dirBytes, 192 + manifest.length);
  let at = header;
  for (const item of items) {
    out.set(item.body, at);
    at += item.body.length;
  }
  out.fill(0, 32, 192);
  out.set(enc.encode(sha(manifest)), 32);
  out.set(enc.encode(sha(out.slice(header, at))), 112);
  return out;
}

const toArrayBuffer = (bytes) =>
  bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);

const source = await buildPack(
  [
    {
      id: 'd',
      namespace: 'docs',
      heading: 'Intro',
      text: 'alpha beta gamma alpha',
    },
  ],
  { format: 4, graph: { enabled: false } }
);

test('a rebuilt v4 pack with untouched chunks still mounts and answers a query', () => {
  const pack = mountPackFromBuffer(
    toArrayBuffer(reseal(source, (chunks) => chunks))
  );
  assert.equal(pack.chunks.length, 1);
  assert.deepEqual(
    query(pack, 'alpha').map((hit) => [hit.blockId, hit.text]),
    [[0, 'alpha beta gamma alpha']]
  );
});

test('parsePackV4 rejects chunk ids that are not non-negative safe integers', () => {
  for (const id of ['x', '0', null, 1.5, -1, 2 ** 53]) {
    assert.throws(
      () =>
        parsePackV4(
          toArrayBuffer(
            reseal(source, (chunks) =>
              chunks.map((chunk) => ({ ...chunk, id }))
            )
          )
        ),
      /Invalid v4 chunk or lexicon schema\./,
      `chunk id ${String(id)} must be rejected`
    );
  }
});

test('a v4 pack with a bad chunk id is rejected at mount instead of returning phantom hits', () => {
  for (const id of [-1, 2 ** 53, 'x']) {
    assert.throws(
      () =>
        mountPackFromBuffer(
          toArrayBuffer(
            reseal(source, (chunks) => chunks.map((c) => ({ ...c, id })))
          )
        ),
      /Invalid v4 chunk or lexicon schema\./
    );
  }
});

test('parsePackV4 rejects a fieldedText that is not a string', () => {
  for (const fieldedText of [5, {}, true]) {
    assert.throws(
      () =>
        parsePackV4(
          toArrayBuffer(
            reseal(source, (chunks) =>
              chunks.map((chunk) => ({ ...chunk, fieldedText }))
            )
          )
        ),
      /Invalid v4 chunk or lexicon schema\./,
      `fieldedText ${JSON.stringify(fieldedText)} must be rejected`
    );
  }
  // A missing or null fieldedText falls back to the chunk text, as before.
  for (const fieldedText of [undefined, null, 'Intro alpha beta gamma alpha']) {
    const pack = mountPackFromBuffer(
      toArrayBuffer(
        reseal(source, (chunks) =>
          chunks.map((chunk) => ({ ...chunk, fieldedText }))
        )
      )
    );
    assert.equal(query(pack, 'alpha').length, 1);
  }
});
