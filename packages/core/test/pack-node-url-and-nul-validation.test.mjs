import test from 'node:test';
import assert from 'node:assert/strict';
import { mountPack } from '../dist/pack.node.js';

test('mountPack rejects NUL bytes in local paths and file URLs', async () => {
  await assert.rejects(
    () => mountPack({ src: './pack\0.knolo' }),
    /without NUL bytes/
  );
  await assert.rejects(
    () => mountPack({ src: 'file:///tmp/pack\0.knolo' }),
    /without NUL bytes/
  );
});

test('mountPack rejects data:, javascript:, credentialed, and malformed URLs before fetch', async () => {
  const originalFetch = globalThis.fetch;
  let called = false;
  globalThis.fetch = async () => {
    called = true;
    throw new Error('fetch should not be called');
  };
  try {
    await assert.rejects(
      () => mountPack({ src: 'data:application/octet-stream;base64,AAAA' }),
      /Unsupported mountPack URL protocol/
    );
    await assert.rejects(
      () => mountPack({ src: 'javascript:alert(1)' }),
      /Unsupported mountPack URL protocol/
    );
    await assert.rejects(
      () => mountPack({ src: 'https://user:pass@example.com/pack.knolo' }),
      /embedded credentials/
    );
    await assert.rejects(
      () => mountPack({ src: 'https://[::1' }),
      /Invalid mountPack URL/
    );
    assert.equal(called, false);
  } finally {
    globalThis.fetch = originalFetch;
  }
});
