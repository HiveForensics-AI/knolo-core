import assert from 'node:assert/strict';
import test from 'node:test';
import { validateCegSource } from '../dist/kar/authoring/index.js';
import { CEG_LIMITS } from '../dist/experimental/kar/authoring/index.js';

test('validateCegSource snapshots input once to block validation-to-interpret TOCTOU', () => {
  let conceptReads = 0;
  const doc = {
    format: 'ceg-source-1',
    get concepts() {
      conceptReads += 1;
      return conceptReads === 1
        ? { customer: { label: 'Customer' } }
        : Object.create({ injected: { label: 'Injected' } });
    },
    evidence: {},
    relations: [],
    bindings: [],
    requirements: [],
  };
  const result = validateCegSource(doc);
  assert.equal(result.ok, true);
  assert.equal(conceptReads, 1);
  assert.deepEqual(Object.keys(result.source.concepts), ['customer']);
});

test('validateCegSource rejects deeply nested structures with CEG_LIMIT_EXCEEDED without stack overflow', () => {
  let deep = { leaf: 'x' };
  for (let i = 0; i < 15_000; i += 1) {
    deep = { next: deep };
  }
  const result = validateCegSource({
    format: 'ceg-source-1',
    concepts: { a: deep },
    evidence: {},
    relations: [],
    bindings: [],
    requirements: [],
  });
  assert.equal(result.ok, false);
  assert.equal(result.diagnostics[0].code, 'CEG_LIMIT_EXCEEDED');
});

test('validateCegSource handles diamond DAGs in linear time and keeps valid shared refs', () => {
  let node = { leaf: 1 };
  for (let i = 0; i < 30; i += 1) {
    node = { a: node, b: node };
  }
  const start = Date.now();
  const dagResult = validateCegSource({
    format: 'ceg-source-1',
    concepts: { dag: node },
    evidence: {},
    relations: [],
    bindings: [],
    requirements: [],
  });
  const elapsedMs = Date.now() - start;
  assert.equal(dagResult.ok, false);
  assert.ok(elapsedMs < 1000, `Expected linear-time DAG check, took ${elapsedMs}ms`);

  // Shared non-cyclic reference inside a valid document remains accepted.
  const sharedConcept = { label: 'Shared' };
  const validShared = validateCegSource({
    format: 'ceg-source-1',
    concepts: { first: sharedConcept, second: sharedConcept },
    evidence: {},
    relations: [],
    bindings: [],
    requirements: [],
  });
  assert.equal(validShared.ok, true);
  assert.deepEqual(Object.keys(validShared.source.concepts).sort(), ['first', 'second']);
});

test('validateCegSource rejects huge sparse arrays, array length mutation, and own __proto__ keys', () => {
  const hugeSparse = validateCegSource({
    format: 'ceg-source-1',
    concepts: {},
    evidence: {},
    relations: new Array(1_000_000_000),
    bindings: [],
    requirements: [],
  });
  assert.equal(hugeSparse.ok, false);
  assert.equal(hugeSparse.diagnostics[0].code, 'CEG_SOURCE_INVALID');

  const mutatingRelations = [];
  Object.defineProperty(mutatingRelations, '0', {
    enumerable: true,
    configurable: true,
    get() {
      mutatingRelations.push({ from: 'a', relation: 'r', to: 'b' });
      return { from: 'a', relation: 'r', to: 'b' };
    },
  });
  const mutatingResult = validateCegSource({
    format: 'ceg-source-1',
    concepts: {},
    evidence: {},
    relations: mutatingRelations,
    bindings: [],
    requirements: [],
  });
  assert.equal(mutatingResult.ok, false);
  assert.equal(mutatingResult.diagnostics[0].code, 'CEG_SOURCE_INVALID');

  const ownProtoDoc = JSON.parse(
    '{"format":"ceg-source-1","__proto__":{"polluted":true},"concepts":{},"evidence":{},"relations":[],"bindings":[],"requirements":[]}'
  );
  const protoResult = validateCegSource(ownProtoDoc);
  assert.equal(protoResult.ok, false);
  assert.ok(protoResult.diagnostics.some((d) => d.code === 'CEG_UNKNOWN_FIELD'));
});

test('validateCegSource keeps default maxDepth enforced even when CEG_LIMITS is targeted', () => {
  assert.equal(Object.isFrozen(CEG_LIMITS), true);
  assert.throws(() => {
    CEG_LIMITS.maxDepth = 100_000;
  }, TypeError);
  let deep = { leaf: 'x' };
  for (let i = 0; i < 40; i += 1) {
    deep = { next: deep };
  }
  const result = validateCegSource({
    format: 'ceg-source-1',
    concepts: { a: deep },
    evidence: {},
    relations: [],
    bindings: [],
    requirements: [],
  });
  assert.equal(result.ok, false);
  assert.equal(result.diagnostics[0].code, 'CEG_LIMIT_EXCEEDED');
});
