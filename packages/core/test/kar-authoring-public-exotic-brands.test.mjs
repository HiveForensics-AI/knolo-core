import assert from 'node:assert/strict';
import test from 'node:test';
import { validateCegSource } from '../dist/kar/authoring/index.js';

test('validateCegSource rejects reparented exotic built-in source objects', () => {
  const valid = {
    format: 'ceg-source-1',
    concepts: { a: { label: 'A' } },
    evidence: { e1: { source: 'doc.txt' } },
    relations: [],
    bindings: [{ concept: 'a', evidence: 'e1', requirements: ['r1'] }],
  };
  assert.equal(validateCegSource(valid).ok, true);

  for (const ctor of [() => new Date(), () => new Map(), () => new Set()]) {
    const exotic = ctor();
    Object.setPrototypeOf(exotic, Object.prototype);
    Object.assign(exotic, valid);
    assert.equal(validateCegSource(exotic).ok, false);
  }
});
