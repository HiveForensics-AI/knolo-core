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
