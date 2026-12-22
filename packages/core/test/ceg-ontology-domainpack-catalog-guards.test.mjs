import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createOntologyCegProducer,
  runOntologyProducer,
} from '../dist/experimental/kar/authoring/ontology.js';

const validOntology = {
  docs: [{ alias: 'e1', source: 'doc.md' }],
  links: [{ concept: 'a', evidence: 'e1' }],
};

const validMapping = {
  format: 'ceg-ontology-map-1',
  evidence: { path: 'docs', alias: 'alias', source: 'source' },
  bindings: { path: 'links', concept: 'concept', evidence: 'evidence' },
};

function makeValidDomainPack() {
  return {
    format: 'ceg-domain-1',
    id: 'test-pack',
    version: '1.0.0',
    conceptKinds: [],
    concepts: [{ name: 'a', label: 'Alpha' }],
    relations: ['supports'],
    rules: [],
    planTemplates: {},
  };
}

function makeValidCatalog(overrides = {}) {
  return {
    objects: [
      {
        id: 'sha256-' + 'a'.repeat(64),
        kind: 'chunk',
        source: 'doc.md',
        meta: { tag: 'policy' },
        text: 'Evidence text',
      },
    ],
    stateRoot: 'sha256-' + '1'.repeat(64),
    objectRoot: 'sha256-' + '2'.repeat(64),
    commitDigest: 'sha256-' + '3'.repeat(64),
    knowledgeRoot: 'sha256-' + '4'.repeat(64),
    ...overrides,
  };
}

test('runOntologyProducer validates domainPack whenever provided, rejecting falsy, malformed, and throwing packs', () => {
  for (const badPack of [
    null,
    false,
    0,
    '',
    {},
    new Date(),
    {
      format: 'ceg-domain-1',
      get id() {
        throw new Error('domainPack getter boom');
      },
    },
  ]) {
    const res = runOntologyProducer({
      ontology: validOntology,
      mapping: validMapping,
      domainPack: badPack,
    });
    assert.equal(
      res.ok,
      false,
      `expected bad domainPack ${String(badPack)} to fail`
    );
    assert.ok(res.diagnostics.length > 0);
  }

  // Valid domainPack succeeds and attaches provenance from the validated pack.
  let idReads = 0;
  const packWithGetter = {
    ...makeValidDomainPack(),
    get id() {
      idReads += 1;
      return idReads === 1 ? 'test-pack' : 'tampered-pack';
    },
  };
  const okRes = runOntologyProducer({
    ontology: validOntology,
    mapping: validMapping,
    domainPack: packWithGetter,
  });
  assert.equal(okRes.ok, true, JSON.stringify(okRes.diagnostics));
  assert.equal(okRes.run.provenance.domainPackId, 'test-pack');
  assert.equal(okRes.run.provenance.domainPackVersion, '1.0.0');
  assert.equal(typeof okRes.run.provenance.domainPackRoot, 'string');
});

test('runOntologyProducer snapshots catalog once, validates objects, and prevents root TOCTOU forgery', () => {
  const catalog = makeValidCatalog();

  for (const badCatalog of [
    Object.assign(new Date(), catalog),
    Object.assign(new Map(), catalog),
    Object.assign(new Set(), catalog),
    Object.assign(/re/, catalog),
    Object.assign(new Error('e'), catalog),
    Object.assign(new ArrayBuffer(8), catalog),
    Object.assign(new Uint8Array(4), catalog),
    { ...catalog, objects: new Array(1) },
    { ...catalog, objects: [null] },
    { ...catalog, objects: [Object.assign(new Date(), catalog.objects[0])] },
    { ...catalog, objects: [{ ...catalog.objects[0], text: 123 }] },
    { ...catalog, objects: [{ ...catalog.objects[0], meta: { k: 42 } }] },
    { ...catalog, objects: [{ ...catalog.objects[0], meta: new Map() }] },
    {
      ...catalog,
      get objects() {
        throw new Error('catalog objects boom');
      },
    },
  ]) {
    const res = runOntologyProducer({
      ontology: validOntology,
      mapping: validMapping,
      catalog: badCatalog,
    });
    assert.equal(res.ok, false);
    assert.equal(res.diagnostics[0]?.code, 'CEG_PRODUCER_OUTPUT_INVALID');
    assert.equal(res.diagnostics[0]?.path, 'catalog');
  }

  // Single-read TOCTOU catalog: roots and objects read once and reused for both resolution and provenance.image.
  const reads = {
    objects: 0,
    stateRoot: 0,
    objectRoot: 0,
    commitDigest: 0,
    knowledgeRoot: 0,
  };
  const toctouCatalog = {
    get objects() {
      reads.objects += 1;
      return reads.objects === 1 ? catalog.objects : [];
    },
    get stateRoot() {
      reads.stateRoot += 1;
      return reads.stateRoot === 1 ? catalog.stateRoot : 'forged-state';
    },
    get objectRoot() {
      reads.objectRoot += 1;
      return reads.objectRoot === 1 ? catalog.objectRoot : 'forged-object';
    },
    get commitDigest() {
      reads.commitDigest += 1;
      return reads.commitDigest === 1 ? catalog.commitDigest : 'forged-commit';
    },
    get knowledgeRoot() {
      reads.knowledgeRoot += 1;
      return reads.knowledgeRoot === 1
        ? catalog.knowledgeRoot
        : 'forged-knowledge';
    },
  };
  const okRes = runOntologyProducer({
    ontology: validOntology,
    mapping: validMapping,
    catalog: toctouCatalog,
  });
  assert.equal(okRes.ok, true, JSON.stringify(okRes.diagnostics));
  assert.deepEqual(reads, {
    objects: 1,
    stateRoot: 1,
    objectRoot: 1,
    commitDigest: 1,
    knowledgeRoot: 1,
  });
  assert.deepEqual(okRes.run.provenance.image, {
    stateRoot: catalog.stateRoot,
    objectRoot: catalog.objectRoot,
    commitDigest: catalog.commitDigest,
    knowledgeRoot: catalog.knowledgeRoot,
  });

  // Custom-prototype catalog meta is rejected without invoking prototype setters; null-prototype meta works.
  let setterFired = false;
  const customProto = {};
  Object.defineProperty(customProto, 'catalogMetaTrap', {
    configurable: true,
    set() {
      setterFired = true;
    },
  });
  const protoMeta = Object.create(customProto);
  Object.defineProperty(protoMeta, 'catalogMetaTrap', {
    value: 'safe',
    enumerable: true,
    writable: true,
    configurable: true,
  });
  const protoMetaRes = runOntologyProducer({
    ontology: validOntology,
    mapping: validMapping,
    catalog: makeValidCatalog({
      objects: [{ ...catalog.objects[0], meta: protoMeta }],
    }),
  });
  assert.equal(protoMetaRes.ok, false);
  assert.equal(
    protoMetaRes.diagnostics[0]?.code,
    'CEG_PRODUCER_OUTPUT_INVALID'
  );
  assert.equal(protoMetaRes.diagnostics[0]?.path, 'catalog');
  assert.equal(setterFired, false);

  const nullMeta = Object.assign(Object.create(null), {
    catalogMetaTrap: 'safe',
  });
  const nullMetaRes = runOntologyProducer({
    ontology: validOntology,
    mapping: validMapping,
    catalog: makeValidCatalog({
      objects: [{ ...catalog.objects[0], meta: nullMeta }],
    }),
  });
  assert.equal(nullMetaRes.ok, true);
  assert.equal(setterFired, false);
});

test('runOntologyProducer and createOntologyCegProducer reject built-in non-plain objects and catch throwing getters', async () => {
  const builtIns = [
    new Date(),
    new Map(),
    new Set(),
    /abc/,
    new Error('err'),
    new ArrayBuffer(8),
    new Uint8Array(4),
  ];

  for (const builtIn of builtIns) {
    const badInput = Object.assign(builtIn, {
      ontology: validOntology,
      mapping: validMapping,
    });
    const inputRes = runOntologyProducer(badInput);
    assert.equal(inputRes.ok, false);
    assert.equal(inputRes.diagnostics[0]?.code, 'CEG_PRODUCER_OUTPUT_INVALID');

    assert.throws(
      () => createOntologyCegProducer(badInput),
      /options must be an object/i
    );
  }

  for (const builtIn of [
    new Date(),
    new Map(),
    new Set(),
    /abc/,
    new Error('err'),
    new ArrayBuffer(8),
    new Uint8Array(4),
  ]) {
    const badMapping = Object.assign(builtIn, validMapping);
    const mapRes = runOntologyProducer({
      ontology: validOntology,
      mapping: badMapping,
    });
    assert.equal(mapRes.ok, false);
    assert.equal(mapRes.diagnostics[0]?.code, 'CEG_PRODUCER_OUTPUT_INVALID');
    assert.equal(mapRes.diagnostics[0]?.path, 'mapping');
  }

  // Throwing top-level and mapping getters fail closed without throwing.
  const throwingInput = {
    ontology: validOntology,
    get mapping() {
      throw new Error('input mapping getter boom');
    },
  };
  const throwInputRes = runOntologyProducer(throwingInput);
  assert.equal(throwInputRes.ok, false);
  assert.equal(
    throwInputRes.diagnostics[0]?.code,
    'CEG_PRODUCER_OUTPUT_INVALID'
  );

  const throwingMapping = {
    format: 'ceg-ontology-map-1',
    get bindings() {
      throw new Error('mapping bindings getter boom');
    },
  };
  const throwMapRes = runOntologyProducer({
    ontology: validOntology,
    mapping: throwingMapping,
  });
  assert.equal(throwMapRes.ok, false);
  assert.equal(throwMapRes.diagnostics[0]?.code, 'CEG_PRODUCER_OUTPUT_INVALID');
  assert.equal(throwMapRes.diagnostics[0]?.path, 'mapping.bindings');

  const producer = createOntologyCegProducer({
    ontology: validOntology,
    mapping: validMapping,
  });
  await assert.rejects(
    () => producer.produce(new Date()),
    /CEG_PRODUCER_OUTPUT_INVALID/
  );
  await assert.rejects(
    () =>
      producer.produce({
        get image() {
          throw new Error('image getter boom');
        },
      }),
    /CEG_PRODUCER_OUTPUT_INVALID/
  );
});

function makeStrippedBuiltIns() {
  const rejected = Promise.reject(new Error('rejected probe'));
  rejected.catch(() => {});
  const items = [
    ['stripped Error', Object.setPrototypeOf(new Error('e'), null)],
    ['stripped Map', Object.setPrototypeOf(new Map(), null)],
    ['stripped Set', Object.setPrototypeOf(new Set(), null)],
    ['stripped WeakMap', Object.setPrototypeOf(new WeakMap(), null)],
    ['stripped WeakSet', Object.setPrototypeOf(new WeakSet(), null)],
    [
      'stripped Promise (resolved)',
      Object.setPrototypeOf(Promise.resolve(1), null),
    ],
    ['stripped Promise (rejected)', Object.setPrototypeOf(rejected, null)],
    ['stripped Date', Object.setPrototypeOf(new Date(), null)],
    ['stripped RegExp', Object.setPrototypeOf(/re/, null)],
    ['stripped ArrayBuffer', Object.setPrototypeOf(new ArrayBuffer(8), null)],
    ['stripped Uint8Array', Object.setPrototypeOf(new Uint8Array(4), null)],
    [
      'stripped DataView',
      Object.setPrototypeOf(new DataView(new ArrayBuffer(8)), null),
    ],
    ['stripped Boolean', Object.setPrototypeOf(Object(true), null)],
    ['stripped Number', Object.setPrototypeOf(Object(1), null)],
    ['stripped String', Object.setPrototypeOf(Object('s'), null)],
    ['stripped BigInt', Object.setPrototypeOf(Object(1n), null)],
    ['stripped Symbol', Object.setPrototypeOf(Object(Symbol('s')), null)],
    ['Object.create(Error.prototype)', Object.create(Error.prototype)],
  ];
  if (typeof SharedArrayBuffer === 'function') {
    items.push([
      'stripped SharedArrayBuffer',
      Object.setPrototypeOf(new SharedArrayBuffer(8), null),
    ]);
  }
  return items;
}

function attachCountingGetters(target, fields, counter) {
  for (const [key, value] of Object.entries(fields)) {
    Object.defineProperty(target, key, {
      enumerable: true,
      configurable: true,
      get() {
        counter.reads += 1;
        return value;
      },
    });
  }
  return target;
}

test('rejects prototype-stripped built-in brands and Object.create(Error.prototype) before reading catalog/mapping/input fields', async () => {
  const catalogFields = makeValidCatalog();

  for (const [label, brandObj] of makeStrippedBuiltIns()) {
    const catalogCounter = { reads: 0 };
    attachCountingGetters(brandObj, catalogFields, catalogCounter);
    const catalogRes = runOntologyProducer({
      ontology: validOntology,
      mapping: validMapping,
      catalog: brandObj,
    });
    assert.equal(catalogRes.ok, false, `catalog ${label} should fail`);
    assert.equal(
      catalogRes.diagnostics[0]?.code,
      'CEG_PRODUCER_OUTPUT_INVALID'
    );
    assert.equal(catalogRes.diagnostics[0]?.path, 'catalog');
    assert.equal(
      catalogCounter.reads,
      0,
      `catalog ${label} must not read fields`
    );
  }

  for (const [label, brandObj] of makeStrippedBuiltIns()) {
    const objCounter = { reads: 0 };
    attachCountingGetters(brandObj, catalogFields.objects[0], objCounter);
    const res = runOntologyProducer({
      ontology: validOntology,
      mapping: validMapping,
      catalog: makeValidCatalog({ objects: [brandObj] }),
    });
    assert.equal(res.ok, false, `catalog.objects[0] ${label} should fail`);
    assert.equal(res.diagnostics[0]?.path, 'catalog');
    assert.equal(
      objCounter.reads,
      0,
      `catalog.objects[0] ${label} must not read fields`
    );
  }

  for (const [label, brandObj] of makeStrippedBuiltIns()) {
    const metaCounter = { reads: 0 };
    attachCountingGetters(brandObj, { tag: 'policy' }, metaCounter);
    const res = runOntologyProducer({
      ontology: validOntology,
      mapping: validMapping,
      catalog: makeValidCatalog({
        objects: [{ ...catalogFields.objects[0], meta: brandObj }],
      }),
    });
    assert.equal(res.ok, false, `catalog.objects[0].meta ${label} should fail`);
    assert.equal(res.diagnostics[0]?.path, 'catalog');
    assert.equal(
      metaCounter.reads,
      0,
      `catalog.objects[0].meta ${label} must not read fields`
    );
  }

  for (const [label, brandObj] of makeStrippedBuiltIns()) {
    const inputCounter = { reads: 0 };
    attachCountingGetters(
      brandObj,
      {
        ontology: validOntology,
        mapping: validMapping,
        catalog: catalogFields,
      },
      inputCounter
    );
    const res = runOntologyProducer(brandObj);
    assert.equal(res.ok, false, `input ${label} should fail`);
    assert.equal(res.diagnostics[0]?.code, 'CEG_PRODUCER_OUTPUT_INVALID');
    assert.equal(inputCounter.reads, 0, `input ${label} must not read fields`);
    assert.throws(
      () => createOntologyCegProducer(brandObj),
      /options must be an object/i,
      `options ${label} should throw`
    );
    assert.equal(
      inputCounter.reads,
      0,
      `options ${label} must not read fields`
    );
  }

  for (const [label, brandObj] of makeStrippedBuiltIns()) {
    const mapCounter = { reads: 0 };
    attachCountingGetters(brandObj, validMapping, mapCounter);
    const res = runOntologyProducer({
      ontology: validOntology,
      mapping: brandObj,
    });
    assert.equal(res.ok, false, `mapping ${label} should fail`);
    assert.equal(res.diagnostics[0]?.path, 'mapping');
    assert.equal(mapCounter.reads, 0, `mapping ${label} must not read fields`);
  }

  const producer = createOntologyCegProducer({
    ontology: validOntology,
    mapping: validMapping,
  });
  for (const [label, brandObj] of makeStrippedBuiltIns()) {
    const produceCounter = { reads: 0 };
    attachCountingGetters(brandObj, { image: undefined }, produceCounter);
    await assert.rejects(
      () => producer.produce(brandObj),
      /CEG_PRODUCER_OUTPUT_INVALID/,
      `produce(${label}) should reject`
    );
    assert.equal(
      produceCounter.reads,
      0,
      `produce(${label}) must not read image`
    );
  }
});

test('rejects own Symbol.toStringTag without invoking getter and avoids structuredClone when Error.isError is absent', async () => {
  const catalogFields = makeValidCatalog();

  // Own throwing Symbol.toStringTag on plain, null-proto, and stripped Error objects.
  for (const [label, target] of [
    ['plain object', {}],
    ['null-proto object', Object.create(null)],
    ['stripped Error', Object.setPrototypeOf(new Error('boom'), null)],
  ]) {
    let tagReads = 0;
    const fieldCounter = { reads: 0 };
    Object.defineProperty(target, Symbol.toStringTag, {
      configurable: true,
      get() {
        tagReads += 1;
        throw new Error('toStringTag getter boom');
      },
    });
    attachCountingGetters(target, catalogFields, fieldCounter);
    const res = runOntologyProducer({
      ontology: validOntology,
      mapping: validMapping,
      catalog: target,
    });
    assert.equal(
      res.ok,
      false,
      `${label} with own Symbol.toStringTag should fail`
    );
    assert.equal(tagReads, 0, `${label} tag getter must not be invoked`);
    assert.equal(fieldCounter.reads, 0, `${label} fields must not be read`);
  }

  // Inherited Symbol.toStringTag spoofing [object Object] on a stripped Error must fail isRecord.
  const spoofProto = { [Symbol.toStringTag]: 'Object' };
  const spoofedErr = Object.setPrototypeOf(new Error('spoof'), spoofProto);
  const spoofCounter = { reads: 0 };
  attachCountingGetters(spoofedErr, validMapping, spoofCounter);
  const spoofRes = runOntologyProducer({
    ontology: validOntology,
    mapping: spoofedErr,
  });
  assert.equal(spoofRes.ok, false);
  assert.equal(spoofRes.diagnostics[0]?.path, 'mapping');
  assert.equal(spoofCounter.reads, 0);

  // Node 20/22 simulation: delete Error.isError before fresh module import and spy on structuredClone.
  const origIsErrorDesc = Object.getOwnPropertyDescriptor(Error, 'isError');
  const origCloneDesc = Object.getOwnPropertyDescriptor(
    globalThis,
    'structuredClone'
  );
  let cloneCalls = 0;
  try {
    delete Error.isError;
    Object.defineProperty(globalThis, 'structuredClone', {
      configurable: true,
      writable: true,
      value() {
        cloneCalls += 1;
        throw new Error('structuredClone must not be called');
      },
    });
    const mod = await import(
      '../dist/experimental/kar/authoring/ontology.js?node20sim=' + Date.now()
    );
    const strippedErrTagged = Object.setPrototypeOf(
      new Error('no-iserror'),
      null
    );
    Object.defineProperty(strippedErrTagged, Symbol.toStringTag, {
      configurable: true,
      value: 'Object',
    });
    const simCases = [
      ...makeStrippedBuiltIns(),
      ['stripped Error with spoofed tag', strippedErrTagged],
    ];
    for (const [label, candidate] of simCases) {
      const counter = { reads: 0 };
      attachCountingGetters(candidate, catalogFields, counter);
      const res = mod.runOntologyProducer({
        ontology: validOntology,
        mapping: validMapping,
        catalog: candidate,
      });
      assert.equal(res.ok, false, `node20sim catalog ${label} should fail`);
      assert.equal(
        counter.reads,
        0,
        `node20sim catalog ${label} must not read fields`
      );
    }
    assert.equal(cloneCalls, 0, 'structuredClone must never be called');
  } finally {
    if (origIsErrorDesc) {
      Object.defineProperty(Error, 'isError', origIsErrorDesc);
    } else {
      delete Error.isError;
    }
    if (origCloneDesc) {
      Object.defineProperty(globalThis, 'structuredClone', origCloneDesc);
    } else {
      delete globalThis.structuredClone;
    }
  }
});

test('accepts legitimate null-prototype plain records for input, mapping, catalog, objects, and meta', () => {
  const nullMeta = Object.assign(Object.create(null), { tag: 'policy' });
  const nullObject = Object.assign(Object.create(null), {
    id: 'sha256-' + 'a'.repeat(64),
    kind: 'chunk',
    source: 'doc.md',
    meta: nullMeta,
    text: 'Evidence text',
  });
  const nullCatalog = Object.assign(Object.create(null), {
    objects: [nullObject],
    stateRoot: 'sha256-' + '1'.repeat(64),
    objectRoot: 'sha256-' + '2'.repeat(64),
    commitDigest: 'sha256-' + '3'.repeat(64),
    knowledgeRoot: 'sha256-' + '4'.repeat(64),
  });
  const nullMapping = Object.assign(Object.create(null), validMapping);
  const nullInput = Object.assign(Object.create(null), {
    ontology: validOntology,
    mapping: nullMapping,
    catalog: nullCatalog,
  });
  const res = runOntologyProducer(nullInput);
  assert.equal(res.ok, true, JSON.stringify(res.diagnostics));
  assert.equal(res.run.provenance.image?.stateRoot, nullCatalog.stateRoot);
});
