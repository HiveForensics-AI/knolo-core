import assert from 'node:assert/strict';
import test from 'node:test';
import { createKnowledgeImageV5 } from '../../../../packages/core/dist/index.js';
import {
  createPilotImage,
  projectKnowledgeImage,
  runKar,
} from '../adapter.mjs';

test('adapter enforces fatal UTF-8 decoding and rejects malformed or sparse createPilotImage documents', () => {
  const invalidUtf8Image = createKnowledgeImageV5({
    actor: 'test',
    sequence: 1,
    objects: [
      {
        kind: 'chunk',
        bytes: new Uint8Array([0x61, 0xff]),
        meta: { source: 'bad.txt' },
      },
    ],
  });
  assert.throws(() => projectKnowledgeImage(invalidUtf8Image), TypeError);

  const rejected = runKar(invalidUtf8Image.bytes, null, 'q', null);
  assert.equal(rejected.status, 'IMAGE_REJECTED');

  assert.throws(() => createPilotImage(null), TypeError);
  const sparseProto = Object.create(Array.prototype);
  sparseProto[0] = { text: 'a', source: 's', label: 'l' };
  const sparseDocs = Object.setPrototypeOf([,], sparseProto);
  assert.throws(() => createPilotImage(sparseDocs), TypeError);
  assert.throws(
    () =>
      createPilotImage([Object.create({ text: 'a', source: 's', label: 'l' })]),
    TypeError
  );
});

test('runKar rejects inherited sidecar fields, exotic sidecars, and reads sidecar.graph once', () => {
  const image = createPilotImage([
    { text: 'alpha evidence', source: 'a.txt', label: 'a' },
  ]);
  const projection = projectKnowledgeImage(image);
  const validGraph = {
    version: 1,
    knowledgeRoot: projection.knowledgeRoot,
    provenance: { producer: 'test' },
    nodes: [{ id: 'n1' }],
    relations: [],
    bindings: [],
  };
  const plan = {
    version: 1,
    anchor: { mode: 'supplied', witness: [{ nodeId: 'n1' }] },
    frontierMap: {},
    depth: 1,
    cardinalityBound: 1,
    coverageMode: 'nonempty',
    requirements: { F_S: [], F_O: [], F_Q: [], F_T: [], F_A: [] },
    floors: { F_S: '0', F_O: '0', F_Q: '0', F_T: '0', F_A: '0' },
    profile: 'minimum-cover',
    asOf: '2026-06-01',
    minAuthority: null,
    bounds: {
      maxAnchorNodes: 4,
      maxClosureNodes: 4,
      maxClosureEdges: 4,
      maxFrontierEvidence: 4,
      maxRequirementsPerFrontier: 4,
      maxEvidenceBindings: 4,
      maxCoverVisits: 16,
    },
    lexical: null,
  };

  const inheritedSidecar = Object.create({
    stateRoot: image.stateRoot,
    knowledgeRoot: projection.knowledgeRoot,
    graph: validGraph,
  });
  const resInherited = runKar(image.bytes, inheritedSidecar, 'q', plan);
  assert.equal(resInherited.status, 'GRAPH_INVALID');

  const strippedSidecar = Object.assign(
    Object.setPrototypeOf(new Error('x'), null),
    {
      stateRoot: image.stateRoot,
      knowledgeRoot: projection.knowledgeRoot,
      graph: validGraph,
    }
  );
  const resStripped = runKar(image.bytes, strippedSidecar, 'q', plan);
  assert.equal(resStripped.status, 'GRAPH_INVALID');

  let graphReads = 0;
  const toctouSidecar = {
    stateRoot: image.stateRoot,
    knowledgeRoot: projection.knowledgeRoot,
  };
  Object.defineProperty(toctouSidecar, 'graph', {
    enumerable: true,
    get() {
      graphReads += 1;
      return graphReads === 1 ? validGraph : null;
    },
  });
  const resOnce = runKar(image.bytes, toctouSidecar, 'q', plan);
  assert.equal(graphReads, 1);
  assert.equal(resOnce.status, 'SATISFIED');

  const validSidecarFields = {
    stateRoot: image.stateRoot,
    knowledgeRoot: projection.knowledgeRoot,
    graph: validGraph,
  };
  const rejected = Promise.reject(new Error('probe'));
  rejected.catch(() => {});
  const strippedExotics = [
    Object.assign(
      Object.setPrototypeOf(new WeakRef({}), null),
      validSidecarFields
    ),
    Object.assign(
      Object.setPrototypeOf(new FinalizationRegistry(() => {}), null),
      validSidecarFields
    ),
    Object.assign(
      Object.setPrototypeOf(Promise.resolve(), null),
      validSidecarFields
    ),
    Object.assign(Object.setPrototypeOf(rejected, null), validSidecarFields),
  ];
  for (const exotic of strippedExotics) {
    assert.equal(
      runKar(image.bytes, exotic, 'q', plan).status,
      'GRAPH_INVALID'
    );
  }

  const validDocFields = { text: 'a', source: 's', label: 'l' };
  const strippedDoc = Object.assign(
    Object.setPrototypeOf(new WeakRef({}), null),
    validDocFields
  );
  assert.throws(() => createPilotImage([strippedDoc]), TypeError);

  const revoked = Proxy.revocable({}, {});
  revoked.revoke();
  assert.equal(
    runKar(image.bytes, revoked.proxy, 'q', plan).status,
    'GRAPH_INVALID'
  );
  assert.throws(() => createPilotImage([revoked.proxy]), TypeError);
});

test('projectKnowledgeImage, createPilotImage, and runKar fail closed on revoked Proxies, -0 length, custom prototypes, and throwing getters', () => {
  const { proxy: revokedObj, revoke: revokeObj } = Proxy.revocable({}, {});
  revokeObj();
  const { proxy: revokedArr, revoke: revokeArr } = Proxy.revocable([], {});
  revokeArr();

  assert.throws(
    () => projectKnowledgeImage(revokedObj),
    /KAR projection requires a mounted V5 image/
  );
  assert.throws(
    () => projectKnowledgeImage({ objects: revokedArr }),
    /KAR projection requires a mounted V5 image/
  );
  assert.throws(
    () => createPilotImage(revokedArr),
    /createPilotImage requires an array of documents/
  );

  const negZeroDocs = new Proxy([{ text: 'a', source: 's', label: 'l' }], {
    get(target, prop, receiver) {
      if (prop === 'length') return -0;
      return Reflect.get(target, prop, receiver);
    },
  });
  assert.throws(
    () => createPilotImage(negZeroDocs),
    /createPilotImage requires an array of documents/
  );

  const image = createPilotImage([
    { text: 'alpha', source: 'a.txt', label: 'a' },
  ]);
  const projection = projectKnowledgeImage(image);
  const validGraph = {
    version: 1,
    knowledgeRoot: projection.knowledgeRoot,
    provenance: { producer: 'test' },
    nodes: [{ id: 'n1' }],
    relations: [],
    bindings: [],
  };
  class CustomSidecar {
    constructor() {
      this.stateRoot = image.stateRoot;
      this.knowledgeRoot = projection.knowledgeRoot;
      this.graph = validGraph;
    }
  }
  const strippedMapSidecar = Object.assign(
    Object.setPrototypeOf(new Map(), null),
    {
      stateRoot: image.stateRoot,
      knowledgeRoot: projection.knowledgeRoot,
      graph: validGraph,
    }
  );
  const throwingSidecar = {
    get stateRoot() {
      throw new TypeError('stateRoot-boom');
    },
    knowledgeRoot: projection.knowledgeRoot,
    graph: validGraph,
  };
  for (const badSidecar of [
    new CustomSidecar(),
    strippedMapSidecar,
    throwingSidecar,
  ]) {
    assert.equal(
      runKar(image.bytes, badSidecar, 'q', null).status,
      'PLAN_INVALID'
    );
  }
});
