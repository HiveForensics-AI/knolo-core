import assert from 'node:assert/strict';
import test from 'node:test';
import { evaluateBound } from '../dist/experimental/kar/evaluate.js';

test('evaluateBound rejects forged Map prototypes and Proxy-trapped instanceof Map without throwing', () => {
  const forgedMap = Object.create(Map.prototype);
  assert.equal(forgedMap instanceof Map, true);

  const trappingProxy = new Proxy(
    {},
    {
      getPrototypeOf() {
        throw new Error('getPrototypeOf trap');
      },
    }
  );

  const resultForged = evaluateBound({
    prepared: { knowledgeRoot: 'sha256-' + 'a'.repeat(64), texts: forgedMap },
    graph: {
      knowledgeRoot: 'sha256-' + 'a'.repeat(64),
      nodes: [],
      relations: [],
      bindings: [],
    },
    indexes: { nodeById: forgedMap, relationsByFrom: forgedMap },
    planInput: {},
    query: 'test',
  });
  assert.notEqual(resultForged.status, 'VALID');
  assert.equal(typeof resultForged.status, 'string');

  const resultProxy = evaluateBound({
    prepared: {
      knowledgeRoot: 'sha256-' + 'a'.repeat(64),
      texts: trappingProxy,
    },
    indexes: { nodeById: trappingProxy, relationsByFrom: trappingProxy },
    planInput: {},
    query: 'test',
  });
  assert.notEqual(resultProxy.status, 'VALID');
  assert.equal(typeof resultProxy.status, 'string');
});
