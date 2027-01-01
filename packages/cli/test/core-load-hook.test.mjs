import assert from 'node:assert/strict';
import test from 'node:test';
import { resolve } from '../bin/core-load-hook.mjs';

test('core-load-hook preserves importAttributes, enforces file parent/host match, and handles Windows drive case', async () => {
  const withAttrs = await resolve(
    './data.json',
    { parentURL: 'file:///repo/packages/core/dist/index.js?knolo-epoch=7' },
    async () => ({
      url: 'file:///repo/packages/core/dist/data.json',
      format: 'json',
      importAttributes: { type: 'json' },
    })
  );
  assert.equal(
    withAttrs.url,
    'file:///repo/packages/core/dist/data.json?knolo-epoch=7'
  );
  assert.deepEqual(withAttrs.importAttributes, { type: 'json' });
  assert.equal(withAttrs.shortCircuit, true);

  const httpParent = await resolve(
    './x.js',
    { parentURL: 'https://example.test/repo/dist/index.js?knolo-epoch=7' },
    async () => ({ url: 'file:///repo/dist/x.js', format: 'module' })
  );
  assert.equal(httpParent.url, 'file:///repo/dist/x.js');

  const diffHost = await resolve(
    './x.js',
    { parentURL: 'file://host-a/repo/dist/index.js?knolo-epoch=7' },
    async () => ({ url: 'file://host-b/repo/dist/x.js', format: 'module' })
  );
  assert.equal(diffHost.url, 'file://host-b/repo/dist/x.js');

  const winDrive = await resolve(
    './chunk.js',
    { parentURL: 'file:///C:/repo/packages/core/dist/index.js?knolo-epoch=3' },
    async () => ({
      url: 'file:///c:/repo/packages/core/dist/chunk.js',
      format: 'module',
    })
  );
  assert.equal(
    winDrive.url,
    'file:///c:/repo/packages/core/dist/chunk.js?knolo-epoch=3'
  );

  const noCtx = await resolve('./x.js', undefined, async () => ({
    url: 'file:///repo/dist/x.js',
    format: 'module',
  }));
  assert.equal(noCtx.url, 'file:///repo/dist/x.js');
});
