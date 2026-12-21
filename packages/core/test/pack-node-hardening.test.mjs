import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { pathToFileURL } from 'node:url';
import vm from 'node:vm';
import { buildPack, query } from '../dist/index.js';
import { mountPack } from '../dist/node.js';

test('mountPack supports cross-realm and SharedArrayBuffer binary inputs and rejects detached buffers', async () => {
  const bytes = await buildPack([
    { id: 'doc-1', text: 'cross-realm binary mount verification' },
  ]);

  // Cross-realm Uint8Array (with non-zero byteOffset).
  const crossU8 = vm.runInNewContext(
    '(src) => { const b = new ArrayBuffer(src.length + 4); const v = new Uint8Array(b, 2, src.length); v.set(src); return v; }'
  )(bytes);
  assert.equal(crossU8 instanceof Uint8Array, false);
  const fromCrossU8 = await mountPack({ src: crossU8 });
  assert.equal(query(fromCrossU8, 'cross-realm', { topK: 1 }).length, 1);

  // Cross-realm ArrayBuffer.
  const crossAb = vm.runInNewContext(
    '(src) => { const b = new ArrayBuffer(src.length); new Uint8Array(b).set(src); return b; }'
  )(bytes);
  assert.equal(crossAb instanceof ArrayBuffer, false);
  const fromCrossAb = await mountPack({ src: crossAb });
  assert.equal(query(fromCrossAb, 'cross-realm', { topK: 1 }).length, 1);

  // SharedArrayBuffer and SharedArrayBuffer-backed Uint8Array.
  const sab = new SharedArrayBuffer(bytes.length);
  const sharedU8 = new Uint8Array(sab);
  sharedU8.set(bytes);
  assert.equal(query(await mountPack({ src: sab }), 'cross-realm', { topK: 1 }).length, 1);
  assert.equal(query(await mountPack({ src: sharedU8 }), 'cross-realm', { topK: 1 }).length, 1);

  // Detached ArrayBuffer and detached-backed Uint8Array throw TypeError (Node 20-safe transfer).
  const detachedU8 = new Uint8Array(bytes);
  structuredClone(detachedU8.buffer, { transfer: [detachedU8.buffer] });
  await assert.rejects(
    () => mountPack({ src: detachedU8 }),
    (err) => err instanceof TypeError && /detached/i.test(err.message)
  );

  const detachedAb = new ArrayBuffer(bytes.length);
  new Uint8Array(detachedAb).set(bytes);
  structuredClone(detachedAb, { transfer: [detachedAb] });
  await assert.rejects(
    () => mountPack({ src: detachedAb }),
    (err) => err instanceof TypeError && /detached/i.test(err.message)
  );

  // Cross-realm response.arrayBuffer() from fetch works cleanly.
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => ({
    ok: true,
    status: 200,
    statusText: 'OK',
    async arrayBuffer() {
      return vm.runInNewContext(
        '(src) => { const b = new ArrayBuffer(src.length); new Uint8Array(b).set(src); return b; }'
      )(bytes);
    },
  });
  try {
    const fromFetch = await mountPack({ src: 'https://example.com/pack.knolo' });
    assert.equal(query(fromFetch, 'cross-realm', { topK: 1 }).length, 1);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('mountPack rejects file:relative, blob/about/vbscript URLs, encoded NUL in file URLs, and URL control chars before fetch', async () => {
  const originalFetch = globalThis.fetch;
  let fetchCalled = false;
  globalThis.fetch = async () => {
    fetchCalled = true;
    throw new Error('fetch should not be called');
  };
  try {
    for (const blocked of [
      'file:relative.knolo',
      'blob:https://example.com/1234',
      'about:blank',
      'vbscript:msgbox(1)',
    ]) {
      await assert.rejects(
        () => mountPack({ src: blocked }),
        /Unsupported mountPack URL protocol/
      );
    }

    for (const fileUrlWithNul of [
      'file:///tmp/pack%00.knolo',
      'file:///C:/tmp/pack%00.knolo',
      'file://localhost/tmp/pack%00.knolo',
    ]) {
      await assert.rejects(
        () => mountPack({ src: fileUrlWithNul }),
        /without NUL bytes/
      );
    }

    const literalPercentZeroUrl = pathToFileURL(
      path.join(os.tmpdir(), 'missing-pack%00.knolo')
    ).href;
    await assert.rejects(() => mountPack({ src: literalPercentZeroUrl }), {
      code: 'ENOENT',
    });

    for (const ctrlUrl of [
      'https://example.com/pack\r\n.knolo',
      'https://example.com/pack\t.knolo',
      'https://example.com/pack\x1f.knolo',
    ]) {
      await assert.rejects(
        () => mountPack({ src: ctrlUrl }),
        /Invalid mountPack URL/
      );
    }

    assert.equal(fetchCalled, false);
  } finally {
    globalThis.fetch = originalFetch;
  }
});
