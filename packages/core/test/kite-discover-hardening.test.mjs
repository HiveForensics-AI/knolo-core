import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import { createKnowledgeImageV5 } from '../dist/index.js';
import { KiteError, namedRetrieval } from '../dist/kite/index.js';
import { discoverObligation, mountKiteImage } from '../dist/kite/discover.js';

const IMAGE = createKnowledgeImageV5({
  actor: 'kite-discover-hardening-test',
  sequence: 1,
  objects: [
    {
      kind: 'chunk',
      bytes: new TextEncoder().encode(
        'Security policy requires explicit approval for releases.\n'
      ),
      meta: { source: 'policy.md' },
    },
  ],
});

test('namedRetrieval reads each hitIds element once so getter TOCTOU cannot bypass validation', () => {
  let reads = 0;
  const hitIds = new Array(1);
  Object.defineProperty(hitIds, 0, {
    enumerable: true,
    configurable: true,
    get() {
      reads += 1;
      return reads === 1 ? 'hit-1' : '';
    },
  });
  const result = namedRetrieval('policy', 'security policy', 'security policy', hitIds);
  assert.equal(reads, 1);
  assert.deepEqual(result.hitIds, ['hit-1']);
});

test('discoverObligation validates mounted/obligation, snapshots term/id once, and wraps CortexError', async () => {
  const mounted = mountKiteImage(IMAGE.bytes);

  // Invalid mounted values fail closed with KITE_IMAGE_INVALID.
  const inheritedMounted = Object.create(mounted);
  for (const badMounted of [null, undefined, [], inheritedMounted]) {
    await assert.rejects(
      () =>
        discoverObligation(badMounted, {
          id: 'policy',
          kind: 'authority',
          term: 'security policy',
        }),
      (err) => err instanceof KiteError && err.code === 'KITE_IMAGE_INVALID'
    );
  }

  // Invalid or inherited obligation fields fail closed with KITE_OBLIGATION_UNBOUND.
  const inheritedObl = Object.create({
    id: 'policy',
    kind: 'authority',
    term: 'security policy',
  });
  for (const badObl of [
    null,
    [],
    inheritedObl,
    { id: '   ', kind: 'authority', term: 'security policy' },
    { id: 'policy', kind: 'authority', term: '   ' },
  ]) {
    await assert.rejects(
      () => discoverObligation(mounted, badObl),
      (err) => err instanceof KiteError && err.code === 'KITE_OBLIGATION_UNBOUND'
    );
  }

  // Single-read snapshot closes TOCTOU between retrieveHits and retrieval audit record.
  let idReads = 0;
  let termReads = 0;
  const toctouObl = { kind: 'authority' };
  Object.defineProperty(toctouObl, 'id', {
    enumerable: true,
    get() {
      idReads += 1;
      return idReads === 1 ? 'policy' : 'forged';
    },
  });
  Object.defineProperty(toctouObl, 'term', {
    enumerable: true,
    get() {
      termReads += 1;
      return termReads === 1 ? 'security policy' : 'unrelated decoy term';
    },
  });
  const found = await discoverObligation(mounted, toctouObl);
  assert.equal(idReads, 1);
  assert.equal(termReads, 1);
  assert.equal(found.retrieval.obligationId, 'policy');
  assert.equal(found.retrieval.query, 'security policy');
  assert.ok(found.hitIds.length > 0);

  // Punctuation-only term causes retrieveHits CortexError, wrapped into KiteError('KITE_OBLIGATION_UNBOUND').
  await assert.rejects(
    () =>
      discoverObligation(mounted, {
        id: 'policy',
        kind: 'authority',
        term: '!!!',
      }),
    (err) => err instanceof KiteError && err.code === 'KITE_OBLIGATION_UNBOUND'
  );
});

test('mountKiteImage handles cross-realm, SharedArrayBuffer view, Buffer, and rejects spoofed or detached buffers', () => {
  // Cross-realm Uint8Array (with byteOffset > 0).
  const crossU8 = vm.runInNewContext(
    '(src) => { const b = new ArrayBuffer(src.length + 6); const v = new Uint8Array(b, 3, src.length); v.set(src); return v; }'
  )(IMAGE.bytes);
  assert.equal(crossU8 instanceof Uint8Array, false);
  assert.ok(mountKiteImage(crossU8).v5);

  // Cross-realm ArrayBuffer.
  const crossAb = vm.runInNewContext(
    '(src) => { const b = new ArrayBuffer(src.length); new Uint8Array(b).set(src); return b; }'
  )(IMAGE.bytes);
  assert.equal(crossAb instanceof ArrayBuffer, false);
  assert.ok(mountKiteImage(crossAb).v5);

  // SharedArrayBuffer-backed Uint8Array is snapshotted cleanly; mutating SAB afterward cannot alter mounted image.
  const sab = new SharedArrayBuffer(IMAGE.bytes.length + 4);
  const sharedView = new Uint8Array(sab, 2, IMAGE.bytes.length);
  sharedView.set(IMAGE.bytes);
  const mountedFromSab = mountKiteImage(sharedView);
  assert.ok(mountedFromSab.v5);

  // Node Buffer still accepted.
  assert.ok(mountKiteImage(Buffer.from(IMAGE.bytes)).v5);

  // Bare SharedArrayBuffer, spoofed Symbol.toStringTag, and Int8Array with spoofed tag must be rejected.
  const spoofedPlain = { [Symbol.toStringTag]: 'Uint8Array', byteLength: 10 };
  const spoofedInt8 = new Int8Array(IMAGE.bytes.length);
  Object.defineProperty(spoofedInt8, Symbol.toStringTag, { value: 'Uint8Array' });

  // Detached ArrayBuffer and detached Uint8Array must be rejected with KITE_IMAGE_INVALID.
  const detachedU8 = new Uint8Array(IMAGE.bytes);
  structuredClone(detachedU8.buffer, { transfer: [detachedU8.buffer] });
  const detachedAb = new ArrayBuffer(IMAGE.bytes.length);
  new Uint8Array(detachedAb).set(IMAGE.bytes);
  structuredClone(detachedAb, { transfer: [detachedAb] });

  for (const bad of [sab, spoofedPlain, spoofedInt8, detachedU8, detachedAb]) {
    assert.throws(
      () => mountKiteImage(bad),
      (err) => err instanceof KiteError && err.code === 'KITE_IMAGE_INVALID'
    );
  }
});
