import assert from 'node:assert/strict';
import test from 'node:test';
import { validatePackManifest } from '../bin/registry/manifest.mjs';

const VALID_MANIFEST = {
  name: 'acme/guide',
  version: '1.0.0',
  sha256: 'a'.repeat(64),
  url: 'https://blob.example/pack.knolo',
  sizeBytes: 128,
  format: 'V5',
  stateRoot: `sha256-${'b'.repeat(64)}`,
};

test('validatePackManifest does not skip mismatch checks for empty expectedName or requestedVersion', () => {
  assert.throws(
    () => validatePackManifest(VALID_MANIFEST, { expectedName: '' }),
    /Registry manifest name mismatch/
  );
  assert.throws(
    () => validatePackManifest(VALID_MANIFEST, { requestedVersion: '' }),
    /Registry manifest version mismatch/
  );
  assert.deepEqual(
    validatePackManifest(VALID_MANIFEST, {
      expectedName: undefined,
      requestedVersion: undefined,
    }),
    {
      ...VALID_MANIFEST,
      yanked: false,
    }
  );
  assert.equal(
    validatePackManifest(VALID_MANIFEST, {
      expectedName: 'acme/guide',
      requestedVersion: 'latest',
    }).version,
    '1.0.0'
  );
});
