import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import { validatePackManifest } from '../bin/registry/manifest.mjs';

const VALID_MANIFEST = {
  name: 'demo-pack',
  version: '1.0.0',
  sha256: 'a'.repeat(64),
  downloadUrl: 'https://registry.example/packs/demo-pack-1.0.0.knolo',
};

test('validatePackManifest rejects prototype-stripped and cross-realm exotic built-ins for manifest and options', () => {
  const strippedDate = new Date();
  Object.setPrototypeOf(strippedDate, Object.prototype);
  Object.assign(strippedDate, VALID_MANIFEST);
  assert.throws(
    () => validatePackManifest(strippedDate),
    /invalid pack manifest/i
  );

  const crossRealmMap = vm.runInNewContext('new Map()');
  Object.setPrototypeOf(crossRealmMap, Object.prototype);
  assert.throws(
    () => validatePackManifest(VALID_MANIFEST, crossRealmMap),
    /options must be a plain object/i
  );
});
