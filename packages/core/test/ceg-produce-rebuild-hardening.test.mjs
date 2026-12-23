import assert from 'node:assert/strict';
import test from 'node:test';
import {
  CEG_LIMITS,
  produceCegSource,
  rebuildCegSource,
} from '../dist/experimental/kar/authoring/index.js';
import { createKnowledgeImageV5 } from '../dist/knowledge_image_v5.js';

function makeImage() {
  return createKnowledgeImageV5({
    actor: 'ceg-produce-rebuild-hardening',
    sequence: 1,
    objects: [
      {
        kind: 'chunk',
        bytes: new TextEncoder().encode('alpha evidence text'),
        meta: { source: 'doc-a.txt' },
      },
    ],
  }).bytes;
}

test('produceCegSource rejects Date, Map, Set, RegExp, Error, and custom-prototype outputs with CEG_SOURCE_INVALID', async () => {
  const nonPlainOutputs = [
    new Date(),
    new Map([['a', 1]]),
    new Set(['a']),
    /abc/,
    new Error('boom'),
    Object.create({ concepts: { alpha: {} } }),
  ];

  for (const output of nonPlainOutputs) {
    const res = await produceCegSource({
      id: 'non-plain-producer',
      version: '1.0.0',
      async produce() {
        return output;
      },
    });
    assert.equal(
      res.diagnostics.some(
        (d) => d.severity === 'error' && d.code === 'CEG_SOURCE_INVALID'
      ),
      true,
      `expected CEG_SOURCE_INVALID for ${Object.prototype.toString.call(output)}`
    );
  }

  // Null-prototype plain object remains accepted.
  const nullProtoRes = await produceCegSource({
    id: 'null-proto-producer',
    version: '1.0.0',
    async produce() {
      return Object.assign(Object.create(null), { concepts: { alpha: {} } });
    },
  });
  assert.equal(nullProtoRes.diagnostics.length, 0);
  assert.deepEqual(Object.keys(nullProtoRes.source.concepts), ['alpha']);
});

test('produceCegSource captures producer.produce once, supports class instances, and freezes default CEG_LIMITS', async () => {
  let produceReads = 0;
  const toctouProducer = {
    id: 'toctou-producer',
    version: '1.0.0',
    get produce() {
      produceReads += 1;
      if (produceReads === 1) {
        return async () => ({ concepts: { beta: {} } });
      }
      return 'not-a-function';
    },
  };
  const toctouRes = await produceCegSource(toctouProducer);
  assert.equal(produceReads, 1);
  assert.equal(toctouRes.diagnostics.length, 0);
  assert.deepEqual(Object.keys(toctouRes.source.concepts), ['beta']);

  class ClassProducer {
    constructor() {
      this.id = 'class-producer';
      this.version = '1.0.0';
      this.tag = 'gamma';
    }
    async produce() {
      return { concepts: { [this.tag]: {} } };
    }
  }
  const classRes = await produceCegSource(new ClassProducer());
  assert.equal(classRes.diagnostics.length, 0);
  assert.deepEqual(Object.keys(classRes.source.concepts), ['gamma']);

  // Exported CEG_LIMITS stays frozen and produceCegSource keeps default limits intact.
  assert.equal(Object.isFrozen(CEG_LIMITS), true);
  assert.throws(() => {
    CEG_LIMITS.maxConcepts = 0;
  }, TypeError);
  const res = await produceCegSource({
    id: 'limits-producer',
    version: '1.0.0',
    async produce() {
      return { concepts: { delta: {} } };
    },
  });
  assert.equal(res.diagnostics.length, 0);
  assert.deepEqual(Object.keys(res.source.concepts), ['delta']);
});

test('rebuildCegSource rejects non-plain input objects', () => {
  const image = makeImage();
  const validSource = {
    format: 'ceg-source-1',
    concepts: { alpha: {} },
    evidence: {},
    relations: [],
    bindings: [],
    requirements: [],
  };
  for (const badInput of [
    new Date(),
    new Map(),
    Object.assign(Object.create({ inherited: true }), { source: validSource, image }),
  ]) {
    const res = rebuildCegSource(badInput);
    assert.equal(res.compilation.ok, false);
    assert.equal(res.diff, null);
    assert.equal(res.compilation.diagnostics[0].code, 'CEG_SOURCE_INVALID');
  }
});
