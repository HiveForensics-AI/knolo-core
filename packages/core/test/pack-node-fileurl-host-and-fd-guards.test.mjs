import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { mountPack } from '../dist/node.js';

test('Node mountPack rejects remote or credentialed file URLs and non-regular local paths', async (t) => {
  await assert.rejects(
    () => mountPack({ src: 'file://attacker.example/share/pack.knolo' }),
    /Unsupported mountPack file URL host/
  );
  await assert.rejects(
    () => mountPack({ src: 'file://user:pass@localhost/tmp/pack.knolo' }),
    /Invalid mountPack URL|embedded credentials/
  );

  const dir = await mkdtemp(path.join(tmpdir(), 'knolo-node-dir-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  await assert.rejects(() => mountPack({ src: dir }), Error);
});

test('Node mountPack enforces http/https allowlist on request and final response URL', async () => {
  const originalFetch = globalThis.fetch;
  let called = false;
  globalThis.fetch = async () => {
    called = true;
    throw new Error('fetch should not be called');
  };
  try {
    for (const schemeUrl of [
      'ftp://example.com/pack.knolo',
      'ws://example.com/pack.knolo',
      'custom://example.com/pack.knolo',
    ]) {
      await assert.rejects(
        () => mountPack({ src: schemeUrl }),
        /Unsupported mountPack URL protocol/
      );
    }
    assert.equal(called, false);

    globalThis.fetch = async () => ({
      ok: true,
      status: 200,
      statusText: 'OK',
      url: 'ftp://example.com/redirected.knolo',
      async arrayBuffer() {
        return new ArrayBuffer(0);
      },
    });
    await assert.rejects(
      () => mountPack({ src: 'https://example.com/pack.knolo' }),
      /Unsupported mountPack URL protocol: ftp:/
    );

    globalThis.fetch = async () => ({
      ok: true,
      status: 200,
      statusText: 'OK',
      url: 'https://user:pass@example.com/redirected.knolo',
      async arrayBuffer() {
        return new ArrayBuffer(0);
      },
    });
    await assert.rejects(
      () => mountPack({ src: 'https://example.com/pack.knolo' }),
      /embedded credentials/
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});
