import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import vm from 'node:vm';
import { DurableKnowledgeRunStoreV5 } from '../dist/node.js';

test('DurableKnowledgeRunStoreV5.open rejects reparented WeakRef and FinalizationRegistry initial runs', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'knolo-runstore-wr-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const file = join(dir, 'run.v5');
  const cases = [
    Object.setPrototypeOf(new WeakRef({}), Object.prototype),
    Object.setPrototypeOf(new FinalizationRegistry(() => {}), null),
    Object.setPrototypeOf(vm.runInNewContext('new WeakRef({})'), Object.prototype),
    Object.setPrototypeOf(vm.runInNewContext('new FinalizationRegistry(() => {})'), null),
  ];
  for (const bad of cases) {
    assert.throws(() => DurableKnowledgeRunStoreV5.open(file, bad), /Malformed V5 durable run/i);
  }
});
