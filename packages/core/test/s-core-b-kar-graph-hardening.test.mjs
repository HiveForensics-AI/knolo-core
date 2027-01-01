import assert from 'node:assert/strict';
import test from 'node:test';
import { prepareGraph, prepareImage } from '../dist/experimental/kar/graph.js';

function makeValidGraph(bindingOverrides = {}) {
  const image = prepareImage({
    version: 1,
    evidence: [{ id: 'ev-1', text: 'Sample evidence text.' }],
  });
  assert.ok(image);
  return {
    version: 1,
    knowledgeRoot: image.knowledgeRoot,
    provenance: { producer: 'test' },
    nodes: [{ id: 'n1' }],
    relations: [],
    bindings: [
      {
        id: 'b1',
        nodeId: 'n1',
        evidenceId: 'ev-1',
        requirements: ['req-1'],
        ...bindingOverrides,
      },
    ],
  };
}

test('prepareImage and prepareGraph read own fields once (no TOCTOU) and reject -0 authority', () => {
  const base = makeValidGraph();

  let authorityReads = 0;
  let knowledgeRootReads = 0;
  const binding = {
    id: 'b1',
    nodeId: 'n1',
    evidenceId: 'ev-1',
    requirements: ['req-1'],
  };
  Object.defineProperty(binding, 'authority', {
    enumerable: true,
    get() {
      authorityReads += 1;
      return authorityReads === 1 ? 5 : 999;
    },
  });
  const tracked = { ...base, bindings: [binding] };
  Object.defineProperty(tracked, 'knowledgeRoot', {
    enumerable: true,
    get() {
      knowledgeRootReads += 1;
      return knowledgeRootReads === 1 ? base.knowledgeRoot : 'bad';
    },
  });

  const prepared = prepareGraph(tracked);
  assert.ok(prepared);
  assert.equal(authorityReads, 1);
  assert.equal(knowledgeRootReads, 1);
  assert.equal(prepared.bindings[0].authority, 5);

  // Reject -0 authority.
  assert.equal(prepareGraph(makeValidGraph({ authority: -0 })), null);
});

test('prepareImage and prepareGraph reject exotic built-ins, prototype-stripped Errors, sparse arrays, and revoked Proxies', () => {
  const base = makeValidGraph();
  const strippedError = Object.setPrototypeOf(new Error('x'), null);
  Object.defineProperty(strippedError, Symbol.toStringTag, { value: 'Object' });
  Object.assign(strippedError, base);

  const argsObj = (function () {
    return arguments;
  })();
  Object.assign(argsObj, base);

  const { proxy: revoked, revoke } = Proxy.revocable({}, {});
  revoke();

  for (const exotic of [strippedError, argsObj, new Date(), new Map(), new Set(), revoked]) {
    assert.equal(prepareImage(exotic), null);
    assert.equal(prepareGraph(exotic), null);
  }

  // Inherited fields rejected.
  assert.equal(prepareGraph(Object.create(base)), null);

  // Huge sparse arrays and local-proto sparse holes fail closed immediately.
  assert.equal(prepareImage({ version: 1, evidence: new Array(10_000_000) }), null);
  const sparseProto = Object.create(Array.prototype);
  sparseProto[1] = { id: 'n2' };
  // eslint-disable-next-line no-sparse-arrays
  const sparseNodes = Object.setPrototypeOf([{ id: 'n1' }, ,], sparseProto);
  assert.equal(prepareGraph({ ...base, nodes: sparseNodes }), null);
});
