import assert from 'node:assert/strict';
import test from 'node:test';
import { prepareImage } from '../dist/experimental/kar/graph.js';
import {
  createKarProjectionSession,
  createKarSession,
  evaluateKar,
  toEvaluation,
} from '../dist/experimental/kar/session.js';
import { KarError } from '../dist/experimental/kar/types.js';

function makeProjectionSession() {
  const image = {
    version: 1,
    evidence: [{ id: 'e1', text: 'Refund policy applies.' }],
  };
  const prepared = prepareImage(image);
  assert.ok(prepared);
  const graph = {
    version: 1,
    knowledgeRoot: prepared.knowledgeRoot,
    provenance: { producer: 'test' },
    nodes: [{ id: 'n1' }],
    relations: [],
    bindings: [
      { id: 'b1', nodeId: 'n1', evidenceId: 'e1', requirements: ['r1'] },
    ],
  };
  return createKarProjectionSession({ image, graph });
}

test('W12-BUG-09: createKarSession rejects null, primitives, revoked proxies, exotics, and inherited prototype fields with KarError', async () => {
  let unhandled = 0;
  const onUnhandled = () => {
    unhandled += 1;
  };
  process.on('unhandledRejection', onUnhandled);
  try {
    const rev = Proxy.revocable({}, {});
    rev.revoke();
    const NOOP = () => {};
    const strip = (obj) => Object.setPrototypeOf(obj, null);
    const rejPromise = Promise.reject(new Error('probe'));
    rejPromise.catch(NOOP);

    for (const bad of [
      null,
      undefined,
      42,
      'str',
      [],
      rev.proxy,
      strip(new Error('e')),
      strip(new Date()),
      strip(new Map()),
      strip(new Set()),
      strip([][Symbol.iterator]()),
      strip(''[Symbol.iterator]()),
      strip(''.matchAll(/a/g)),
      strip(new Map()[Symbol.iterator]()),
      strip(new Set()[Symbol.iterator]()),
      strip((function* () {})()),
      ...(typeof process.getBuiltinModule === 'function'
        ? [strip((async function* () {})())]
        : []),
      strip(new WeakRef({})),
      strip(new FinalizationRegistry(NOOP)),
      strip(rejPromise),
      strip(new URL('https://example.com')),
      strip(new URLSearchParams('a=1')),
      strip(new DOMException('boom')),
      strip(new AbortController()),
      strip(new AbortController().signal),
      strip(new EventTarget()),
      strip(new Event('x')),
      Object.setPrototypeOf(new Event('x'), Object.prototype),
      strip(new ReadableStream()),
      Object.setPrototypeOf(new ReadableStream(), Object.prototype),
      strip(new WritableStream()),
      strip(new TransformStream()),
      strip(new Intl.DateTimeFormat()),
      Object.setPrototypeOf(new Intl.DateTimeFormat(), Object.prototype),
      strip(new Intl.NumberFormat()),
      strip(new Intl.Locale('en')),
    ]) {
      assert.throws(
        () => createKarSession(bad),
        (err) => err instanceof KarError && err.code === 'KAR_GRAPH_INVALID'
      );
    }

    // Inherited prototype getters must never be invoked.
    let inheritedRead = false;
    const proto = {
      get image() {
        inheritedRead = true;
        return new Uint8Array(0);
      },
      get graph() {
        inheritedRead = true;
        return {};
      },
    };
    const inheritedInput = Object.create(proto);
    assert.throws(
      () => createKarSession(inheritedInput),
      (err) => err instanceof KarError && err.code === 'KAR_GRAPH_INVALID'
    );
    assert.equal(inheritedRead, false);

    await new Promise((resolve) => setTimeout(resolve, 20));
    assert.equal(unhandled, 0);
  } finally {
    process.off('unhandledRejection', onUnhandled);
  }
});

test('W12-BUG-09: evaluateKar validates malformed sessions with KarError and snapshots session fields strictly once (no TOCTOU)', () => {
  const session = makeProjectionSession();
  const plan = {
    version: 'kar-plan-v1',
    targets: [{ nodeId: 'n1', frontier: 'f1' }],
  };
  const baseline = evaluateKar(session, { proposition: 'Refund?', plan });

  // Malformed empty/partial/revoked sessions throw KarError('KAR_GRAPH_INVALID') rather than raw TypeError.
  const rev = Proxy.revocable({}, {});
  rev.revoke();
  for (const badSession of [
    null,
    {},
    { image: {}, projection: {}, graph: {}, indexes: {}, roots: {} },
    { ...session, texts: {} },
    { ...session, objects: {} },
    { ...session, roots: {} },
    rev.proxy,
  ]) {
    assert.throws(
      () => evaluateKar(badSession, { proposition: 'Refund?', plan }),
      (err) => err instanceof KarError && err.code === 'KAR_GRAPH_INVALID'
    );
  }

  // Single-read TOCTOU check on session.projection, session.graph, session.image, session.texts, session.objects, session.indexes, session.roots.
  let projReads = 0;
  let graphReads = 0;
  let imageReads = 0;
  let textsReads = 0;
  let objectsReads = 0;
  let indexesReads = 0;
  let rootsReads = 0;
  const toctouSession = {
    experimental: true,
    kind: session.kind,
    get projection() {
      projReads += 1;
      return projReads === 1 ? session.projection : {};
    },
    get graph() {
      graphReads += 1;
      return graphReads === 1 ? session.graph : {};
    },
    get image() {
      imageReads += 1;
      return imageReads === 1
        ? session.image
        : {
            stateRoot: null,
            knowledgeRoot: 'sha256-forged',
            objectRoot: null,
            commitDigest: null,
          };
    },
    get texts() {
      textsReads += 1;
      return textsReads === 1 ? session.texts : new Map();
    },
    get objects() {
      objectsReads += 1;
      return objectsReads === 1 ? session.objects : new Map();
    },
    get indexes() {
      indexesReads += 1;
      return indexesReads === 1 ? session.indexes : {};
    },
    get roots() {
      rootsReads += 1;
      return rootsReads === 1 ? session.roots : { semanticRoot: 'forged' };
    },
  };
  const evaluated = evaluateKar(toctouSession, {
    proposition: 'Refund?',
    plan,
  });
  assert.equal(projReads, 1);
  assert.equal(graphReads, 1);
  assert.equal(imageReads, 1);
  assert.equal(textsReads, 1);
  assert.equal(objectsReads, 1);
  assert.equal(indexesReads, 1);
  assert.equal(rootsReads, 1);
  assert.equal(evaluated.image.knowledgeRoot, baseline.image.knowledgeRoot);
  assert.equal(evaluated.status, baseline.status);
});

test('W12-BUG-09: toEvaluation validates session and certificate inputs with KarError and rejects sparse/mutating arrays', () => {
  const session = makeProjectionSession();
  const rev = Proxy.revocable({}, {});
  rev.revoke();

  assert.throws(
    () => toEvaluation(null, 'p', null, null),
    (err) => err instanceof KarError && err.code === 'KAR_GRAPH_INVALID'
  );
  assert.throws(
    () => toEvaluation(rev.proxy, 'p', null, {}),
    (err) => err instanceof KarError && err.code === 'KAR_GRAPH_INVALID'
  );
  assert.throws(
    () => toEvaluation(session, 'p', null, null),
    (err) => err instanceof KarError && err.code === 'KAR_GRAPH_INVALID'
  );
  assert.throws(
    () => toEvaluation(session, 'p', null, rev.proxy),
    (err) => err instanceof KarError && err.code === 'KAR_GRAPH_INVALID'
  );

  // Sparse [10_000_000] choices/evidenceIds rejected in O(1).
  const sparseBig = new Array(10_000_000);
  const t0 = performance.now();
  assert.throws(
    () =>
      toEvaluation(session, 'p', null, {
        status: 'SUPPORTED',
        choices: sparseBig,
        evidenceIds: [],
        frontiers: {},
        witnesses: [],
      }),
    (err) => err instanceof KarError && err.code === 'KAR_GRAPH_INVALID'
  );
  assert.throws(
    () =>
      toEvaluation(session, 'p', null, {
        status: 'SUPPORTED',
        choices: [],
        evidenceIds: sparseBig,
        frontiers: {},
        witnesses: [],
      }),
    (err) => err instanceof KarError && err.code === 'KAR_GRAPH_INVALID'
  );
  assert.ok(performance.now() - t0 < 200);

  // Mutating 0 -> -0 length proxy in choices rejected via Object.is.
  let lenReads = 0;
  const mutChoices = new Proxy([], {
    get(target, prop, receiver) {
      if (prop === 'length') {
        lenReads += 1;
        return lenReads === 1 ? 0 : -0;
      }
      return Reflect.get(target, prop, receiver);
    },
  });
  assert.throws(
    () =>
      toEvaluation(session, 'p', null, {
        status: 'SUPPORTED',
        choices: mutChoices,
        evidenceIds: [],
        frontiers: {},
        witnesses: [],
      }),
    (err) => err instanceof KarError && err.code === 'KAR_GRAPH_INVALID'
  );

  // Revoked Proxy in session.objects fails closed with KarError('KAR_GRAPH_INVALID').
  const minimalCert = {
    status: 'SUPPORTED',
    choices: [{ evidenceId: 'e1', frontiers: [] }],
    evidenceIds: ['e1'],
    frontiers: {},
    witnesses: [],
  };
  assert.throws(
    () =>
      toEvaluation(
        {
          image: session.image,
          objects: new Map([['e1', rev.proxy]]),
          texts: new Map(),
        },
        'p',
        null,
        minimalCert
      ),
    (err) => err instanceof KarError && err.code === 'KAR_GRAPH_INVALID'
  );

  // Non-plain inherited prototype entry in session.objects rejected cleanly.
  const inheritedEntry = Object.assign(
    Object.create({ source: 'inherited-src' }),
    { id: 'e1', text: 't' }
  );
  assert.throws(
    () =>
      toEvaluation(
        {
          image: session.image,
          objects: new Map([['e1', inheritedEntry]]),
          texts: new Map(),
        },
        'p',
        null,
        minimalCert
      ),
    (err) => err instanceof KarError && err.code === 'KAR_GRAPH_INVALID'
  );

  // Single-read TOCTOU check on object.source and object.metadata getters (read === 1).
  let srcReads = 0;
  let metaReads = 0;
  const toctouEntry = {
    id: 'e1',
    text: 't',
    get source() {
      srcReads += 1;
      return srcReads === 1 ? 's1' : 's2';
    },
    get metadata() {
      metaReads += 1;
      return metaReads === 1 ? { k: 1 } : { k: 2 };
    },
  };
  const evSingle = toEvaluation(
    {
      image: session.image,
      objects: new Map([['e1', toctouEntry]]),
      texts: new Map(),
    },
    'p',
    null,
    minimalCert
  );
  assert.equal(srcReads, 1);
  assert.equal(metaReads, 1);
  assert.equal(evSingle.selectedEvidence[0].source, 's1');
  assert.deepEqual(evSingle.selectedEvidence[0].metadata, { k: 1 });
});
