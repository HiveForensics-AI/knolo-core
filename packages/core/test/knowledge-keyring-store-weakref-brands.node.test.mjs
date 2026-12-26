import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import vm from 'node:vm';
import { DurableAuthorityKeyringStoreV5 } from '../dist/node.js';

test('DurableAuthorityKeyringStoreV5.open rejects reparented WeakRef and FinalizationRegistry initial keyrings', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'knolo-keyring-wr-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const file = join(dir, 'keyring.v5');
  const cases = [
    Object.setPrototypeOf(new WeakRef({}), Object.prototype),
    Object.setPrototypeOf(new FinalizationRegistry(() => {}), null),
    Object.setPrototypeOf(vm.runInNewContext('new WeakRef({})'), Object.prototype),
    Object.setPrototypeOf(vm.runInNewContext('new FinalizationRegistry(() => {})'), null),
  ];
  for (const bad of cases) {
    assert.throws(() => DurableAuthorityKeyringStoreV5.open(file, bad), /Malformed V5 authority keyring/i);
  }
});
