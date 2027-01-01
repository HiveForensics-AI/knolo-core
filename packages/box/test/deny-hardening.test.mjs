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

test('isDeniedPath refuses credential stores and binary key containers by name', () => {
  // Plain-text password/token stores the content secret scan can miss.
  for (const name of [
    '.envrc',
    '.netrc',
    '.npmrc',
    '.pypirc',
    'credentials.json',
  ]) {
    assert.equal(isDeniedPath(`repo/${name}`), true, name);
    assert.equal(isDeniedInitPath(`repo/${name}`), true, name);
  }
  // Every default SSH private-key type, not just rsa/ed25519.
  for (const name of ['id_dsa', 'id_ecdsa', 'id_ecdsa_sk', 'id_ed25519_sk']) {
    assert.equal(isDeniedPath(`home/.ssh/${name}`), true, name);
    assert.equal(isDeniedPath(`keys/${name}`), true, name);
  }
  // Binary key containers a text scan never sees inside.
  for (const name of [
    'cert.p12',
    'cert.pfx',
    'app.keystore',
    'app.jks',
    'vault.kdbx',
    'putty.ppk',
  ]) {
    assert.equal(isDeniedPath(`repo/${name}`), true, name);
    // Windows trailing dot/space and ADS spellings stay refused.
    assert.equal(isDeniedPath(`repo/${name}.`), true, `${name}.`);
    assert.equal(
      isDeniedPath(`repo/${name}:Zone.Identifier`),
      true,
      `${name}:Zone.Identifier`
    );
  }
  // Lookalike names that carry no credential stay allowed.
  assert.equal(isDeniedPath('docs/netrc-guide.md'), false);
  assert.equal(isDeniedPath('docs/credentials.md'), false);
  assert.equal(isDeniedPath('src/keystore.ts'), false);
  assert.equal(isDeniedPath('assets/logo.p12.png'), false);
});

test('isInsideRoot fails closed on non-strings, empty paths, and NUL bytes while allowing valid descendants', () => {
  assert.equal(isInsideRoot(null, '/a/b'), false);
  assert.equal(isInsideRoot('/a', null), false);
  assert.equal(isInsideRoot('', '/a'), false);
  assert.equal(isInsideRoot('/a', '/a/b\0c'), false);
  assert.equal(isInsideRoot('/srv/docs', '/srv/docs/a.md'), true);
  assert.equal(isInsideRoot('/srv/docs', '/srv/docs-other/a.md'), false);
});
