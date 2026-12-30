import assert from 'node:assert/strict';
import test from 'node:test';
import { explainKarResult } from '../dist/experimental/kar/explain.js';

test('explainKarResult rejects forged Map prototypes and Proxy-trapped Map fields with TypeError', () => {
  const forgedMap = Object.create(Map.prototype);
  assert.equal(forgedMap instanceof Map, true);

  const fakeSessionForged = {
    image: { knowledgeRoot: 'sha256-' + 'a'.repeat(64) },
    roots: { semanticRoot: 'sha256-' + 'b'.repeat(64) },
    objects: forgedMap,
    texts: forgedMap,
    nodeById: forgedMap,
    graph: {},
    indexes: {},
    projection: {},
  };
  assert.throws(() => explainKarResult(fakeSessionForged, {}), TypeError);

  const trappingProxy = new Proxy(
    {},
    {
      getPrototypeOf() {
        throw new Error('getPrototypeOf trap');
      },
    }
  );
  const fakeSessionProxy = {
    ...fakeSessionForged,
    objects: trappingProxy,
    texts: trappingProxy,
    nodeById: trappingProxy,
  };
  assert.throws(() => explainKarResult(fakeSessionProxy, {}), TypeError);
});
