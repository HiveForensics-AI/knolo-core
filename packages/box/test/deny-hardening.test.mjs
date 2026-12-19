import assert from 'node:assert/strict';
import test from 'node:test';
import { isDeniedInitPath, isDeniedPath, isInsideRoot } from '../dist/deny.js';

test('isDeniedPath and isDeniedInitPath fail closed on non-strings, NUL bytes, and Windows trailing dots/spaces', () => {
  assert.equal(isDeniedPath(null), true);
  assert.equal(isDeniedPath(undefined), true);
  assert.equal(isDeniedPath('docs/readme.md\0.txt'), true);
  assert.equal(isDeniedPath('repo/auth.json.'), true);
  assert.equal(isDeniedPath('repo/id_rsa '), true);
  assert.equal(isDeniedPath('repo/.ssh./config'), true);
  assert.equal(isDeniedPath('repo/server.key.'), true);
  assert.equal(isDeniedPath('docs/notes.md'), false);

  assert.equal(isDeniedInitPath(null), true);
  assert.equal(isDeniedInitPath('repo/secrets./token.txt'), true);
  assert.equal(isDeniedInitPath('docs/notes.md'), false);
});

test('isInsideRoot fails closed on non-strings, empty paths, and NUL bytes while allowing valid descendants', () => {
  assert.equal(isInsideRoot(null, '/a/b'), false);
  assert.equal(isInsideRoot('/a', null), false);
  assert.equal(isInsideRoot('', '/a'), false);
  assert.equal(isInsideRoot('/a', '/a/b\0c'), false);
  assert.equal(isInsideRoot('/srv/docs', '/srv/docs/a.md'), true);
  assert.equal(isInsideRoot('/srv/docs', '/srv/docs-other/a.md'), false);
});
