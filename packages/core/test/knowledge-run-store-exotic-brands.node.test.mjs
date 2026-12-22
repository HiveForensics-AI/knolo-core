import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import * as path from 'node:path';
import test from 'node:test';
import { DurableKnowledgeRunStoreV5 } from '../dist/knowledge_run_v5.node.js';

test('DurableKnowledgeRunStoreV5.open rejects reparented exotic built-in initial run', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'knolo-runstore-exotic-'));
  try {
    const file = path.join(dir, 'run.cbor');
    const reparented = new Map();
    Object.setPrototypeOf(reparented, Object.prototype);
    assert.throws(
      () => DurableKnowledgeRunStoreV5.open(file, reparented),
      /Malformed V5 durable run/
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
