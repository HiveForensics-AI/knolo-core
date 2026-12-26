import assert from 'node:assert/strict';
import test from 'node:test';
import { mountPack } from '../dist/pack.node.js';

test('mountPack blocks unsafe standard non-HTTP protocols before calling fetch', async () => {
  const originalFetch = globalThis.fetch;
  let fetchCalls = 0;
  globalThis.fetch = async () => {
    fetchCalls += 1;
    throw new Error('fetch should not be called');
  };
  try {
    for (const url of [
      'ftp://example.com/pack.knolo',
      'ws://example.com/pack.knolo',
      'wss://example.com/pack.knolo',
      'gopher://example.com/pack.knolo',
      'mailto:user@example.com',
    ]) {
      await assert.rejects(
        () => mountPack({ src: url }),
        /Unsupported mountPack URL protocol/
      );
    }
    assert.equal(fetchCalls, 0);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('mountPack rejects whitespace-padded URLs and remote or credentialed file URLs', async () => {
  const originalFetch = globalThis.fetch;
  let fetchCalls = 0;
  globalThis.fetch = async () => {
    fetchCalls += 1;
    throw new Error('fetch should not be called');
  };
  try {
    for (const padded of [
      ' https://user:secret@example.com/pack.knolo',
      'https://example.com/pack.knolo ',
      ' javascript:alert(1)',
      ' file:///tmp/pack.knolo',
    ]) {
      await assert.rejects(
        () => mountPack({ src: padded }),
        /Invalid mountPack URL/
      );
    }

    await assert.rejects(
      () => mountPack({ src: 'file://169.254.169.254/share/pack.knolo' }),
      /local host/i
    );
    await assert.rejects(
      () => mountPack({ src: 'file://user:secret@localhost/tmp/pack.knolo' }),
      /Invalid mountPack URL|embedded credentials/i
    );
    await assert.rejects(
      () => mountPack({ src: 'file:///tmp/pack\n.knolo' }),
      /Invalid mountPack URL/
    );
    assert.equal(fetchCalls, 0);
  } finally {
    globalThis.fetch = originalFetch;
  }
});
