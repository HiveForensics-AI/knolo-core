import assert from 'node:assert/strict';
import test from 'node:test';
import { recall } from '../dist/index.js';

test('recall ignores null/primitive/exotic memory entries and handles missing text/kind safely', () => {
  const valid = {
    version: 1,
    id: 'mem_ok',
    kind: 'note',
    text: 'Alpha deployment checklist',
    labels: ['ops'],
    namespace: 'team.alpha',
    source: 'runbook',
    importance: 0.8,
    confidence: 0.8,
    ts: 100,
    actor: 'alice',
    links: [],
  };
  const reparentedDate = Object.assign(new Date(), valid, { id: 'mem_date' });
  Object.setPrototypeOf(reparentedDate, Object.prototype);
  const partial = {
    version: 1,
    id: 'mem_partial',
    kind: undefined,
    text: undefined,
    labels: [],
    ts: 50,
    actor: 'alice',
    links: [],
  };

  const hits = recall([null, undefined, 42, 'bad', reparentedDate, partial, valid], 'alpha', {
    topK: 5,
  });
  assert.deepEqual(
    hits.map((h) => h.id),
    ['mem_ok']
  );
});
