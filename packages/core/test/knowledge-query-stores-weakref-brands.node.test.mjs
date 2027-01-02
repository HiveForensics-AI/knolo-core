import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import vm from 'node:vm';
import { createKnowledgeImageV5 } from '../dist/index.js';
import { DurableKnowledgeQueryIndexStoreV5 } from '../dist/node.js';

test('DurableKnowledgeQueryIndexStoreV5.open rejects reparented WeakRef and FinalizationRegistry image wrappers', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'knolo-qstore-wr-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const image = createKnowledgeImageV5({ objects: [] });
  const file = join(dir, 'idx.v5');
  const cases = [
    Object.assign(Object.setPrototypeOf(new WeakRef({}), Object.prototype), { bytes: image.bytes }),
    Object.assign(Object.setPrototypeOf(new FinalizationRegistry(() => {}), null), { bytes: image.bytes }),
    Object.assign(Object.setPrototypeOf(vm.runInNewContext('new WeakRef({})'), Object.prototype), { bytes: image.bytes }),
    Object.assign(Object.setPrototypeOf(vm.runInNewContext('new FinalizationRegistry(() => {})'), null), { bytes: image.bytes }),
  ];
  for (const bad of cases) {
    assert.throws(() => DurableKnowledgeQueryIndexStoreV5.open(file, bad), /image bytes|Uint8Array|ArrayBuffer/i);
  }
});
