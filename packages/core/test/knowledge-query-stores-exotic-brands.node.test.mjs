import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import * as path from 'node:path';
import test from 'node:test';
import { createKnowledgeImageV5 } from '../dist/index.js';
import { DurableKnowledgeQueryIndexStoreV5 } from '../dist/knowledge_query_v5.node.js';

test('DurableKnowledgeQueryIndexStoreV5 rejects reparented exotic built-in image wrapper', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'knolo-qstore-exotic-'));
  try {
    const file = path.join(dir, 'index.cbor');
    const created = createKnowledgeImageV5({
      actor: 'qstore-test',
      sequence: 1,
      objects: [{ kind: 'chunk', bytes: Buffer.from('hello'), meta: { source: 'a.txt' } }],
    });
    const reparented = new Date();
    Object.setPrototypeOf(reparented, Object.prototype);
    reparented.bytes = created.bytes;
    assert.throws(() => DurableKnowledgeQueryIndexStoreV5.open(file, reparented));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
