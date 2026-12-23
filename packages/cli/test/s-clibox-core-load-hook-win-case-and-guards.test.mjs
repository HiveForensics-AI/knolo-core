import assert from 'node:assert/strict';
import test from 'node:test';
import { resolve } from '../bin/core-load-hook.mjs';

test('core-load-hook matches Windows mixed-case drive/dist paths and rejects encoded traversal/invalid epochs', async () => {
  // Windows case-insensitive directory names and encoded drive colon (%3A).
  const winMixedCase = await resolve(
    './chunk.js',
    { parentURL: 'file:///C:/Repo/Packages/Core/DIST/index.js?knolo-epoch=9' },
    async () => ({
      url: 'file:///c%3A/repo/packages/core/dist/chunk.js',
      format: 'module',
    })
  );
  assert.equal(
    winMixedCase.url,
    'file:///c%3A/repo/packages/core/dist/chunk.js?knolo-epoch=9'
  );
  assert.equal(winMixedCase.shortCircuit, true);

  // Encoded traversal (%2e%2e / %2f / %5c) must not receive knolo-epoch.
  for (const badUrl of [
    'file:///repo/packages/core/dist/%2e%2e/outside.js',
    'file:///repo/packages/core/dist/sub%2f..%2foutside.js',
    'file:///repo/packages/core/dist/sub%5coutside.js',
    'file:///repo/packages/core/dist/file%00.js',
    'file:///repo/packages/core/dist/%E0%A4%A.js',
  ]) {
    const escaped = await resolve(
      './bad.js',
      { parentURL: 'file:///repo/packages/core/dist/index.js?knolo-epoch=4' },
      async () => ({ url: badUrl, format: 'module' })
    );
    assert.equal(escaped.url, badUrl);
  }

  // Duplicate or control-containing knolo-epoch values must be ignored.
  const dupEpoch = await resolve(
    './chunk.js',
    {
      parentURL:
        'file:///repo/packages/core/dist/index.js?knolo-epoch=1&knolo-epoch=2',
    },
    async () => ({
      url: 'file:///repo/packages/core/dist/chunk.js',
      format: 'module',
    })
  );
  assert.equal(dupEpoch.url, 'file:///repo/packages/core/dist/chunk.js');

  const badEpoch = await resolve(
    './chunk.js',
    {
      parentURL:
        'file:///repo/packages/core/dist/index.js?knolo-epoch=bad%20epoch',
    },
    async () => ({
      url: 'file:///repo/packages/core/dist/chunk.js',
      format: 'module',
    })
  );
  assert.equal(badEpoch.url, 'file:///repo/packages/core/dist/chunk.js');
});

test('core-load-hook guards non-function nextResolve, throwing getters, single-read url, and absent format', async () => {
  await assert.rejects(
    () => resolve('./x.js', {}, null),
    TypeError
  );

  // Throwing parentURL getter fails gracefully by returning next unchanged.
  const badCtx = {};
  Object.defineProperty(badCtx, 'parentURL', {
    get() {
      throw new Error('hostile parentURL');
    },
  });
  const baseNext = { url: 'file:///repo/dist/x.js' };
  const fromBadCtx = await resolve('./x.js', badCtx, async () => baseNext);
  assert.equal(fromBadCtx, baseNext);

  // Single-read of next.url prevents TOCTOU getter flipping.
  let urlReads = 0;
  const getterNext = {};
  Object.defineProperty(getterNext, 'url', {
    enumerable: true,
    get() {
      urlReads += 1;
      return urlReads === 1
        ? 'file:///repo/dist/chunk.js'
        : 'file:///outside/evil.js';
    },
  });
  const resolved = await resolve(
    './chunk.js',
    { parentURL: 'file:///repo/dist/index.js?knolo-epoch=5' },
    async () => getterNext
  );
  assert.equal(resolved.url, 'file:///repo/dist/chunk.js?knolo-epoch=5');
  assert.equal(Object.prototype.hasOwnProperty.call(resolved, 'format'), false);
});
