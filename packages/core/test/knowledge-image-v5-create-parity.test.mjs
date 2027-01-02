import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createKnowledgeImageV5,
  mountKnowledgeImageV5,
} from '../dist/knowledge_image_v5.js';

const encoder = new TextEncoder();

test('createKnowledgeImageV5 matches mountKnowledgeImageV5(created.bytes) across initial, incremental, and override builds', () => {
  const rawBody = encoder.encode('{"title":"Parity Check","count":1}');
  const rawMetaBytes = new Uint8Array([1, 2, 3, 4]);
  const meta = {
    source: 'unit-test',
    version: 3,
    tags: ['alpha', 42, -7],
    nested: { bytes: rawMetaBytes, flag: true, empty: null },
  };
  const provenance = {
    tool: 'ingestor',
    attempt: 2,
    trace: [10, 20],
  };

  const initial = createKnowledgeImageV5({
    actor: 'agent:alpha',
    objects: [
      {
        kind: 'document',
        contentType: 'application/json',
        body: rawBody,
        meta,
        provenance,
      },
      {
        kind: 'fact',
        contentType: 'text/plain',
        body: 'fact-one',
        meta: { weight: 100 },
      },
    ],
  });

  const remountedInitial = mountKnowledgeImageV5(initial.bytes);
  assert.deepEqual(initial, remountedInitial);

  // Mutating caller inputs must not leak into the returned image.
  rawBody[0] = 0;
  rawMetaBytes[0] = 99;
  meta.source = 'mutated';
  meta.tags.push('mutated');
  provenance.tool = 'mutated';

  assert.deepEqual(initial, remountedInitial);

  const child = createKnowledgeImageV5({
    baseImage: initial,
    actor: 'agent:beta',
    objects: [
      {
        kind: 'document',
        contentType: 'text/plain',
        body: 'child-doc',
        meta: { seq: 2 },
      },
    ],
    preservedEvents: initial.events,
    views: {
      lexical: initial.commit.views.lexical,
      custom: initial.commit.objectRoot,
    },
  });

  const remountedChild = mountKnowledgeImageV5(child.bytes);
  assert.deepEqual(child, remountedChild);

  const overridden = createKnowledgeImageV5({
    baseImage: child,
    actor: 'agent:gamma',
    objects: [],
    commitOverrides: {
      schemaRoot: child.commit.schemaRoot,
      policyRoot: child.commit.policyRoot,
      runtimeContract: child.commit.runtimeContract,
      views: { lexical: child.commit.views.lexical },
    },
  });

  assert.deepEqual(overridden, mountKnowledgeImageV5(overridden.bytes));
});

test('createKnowledgeImageV5 preserves validation errors without remounting', () => {
  assert.throws(
    () =>
      createKnowledgeImageV5({
        actor: '',
        objects: [],
      }),
    /Invalid V5 commit payload\./
  );

  assert.throws(
    () =>
      createKnowledgeImageV5({
        actor: '',
        objects: [
          { kind: 'fact', contentType: 'text/plain', body: 'x', meta: {} },
        ],
      }),
    /V5 event identity mismatch\./
  );

  assert.throws(
    () =>
      createKnowledgeImageV5({
        actor: 'agent:a',
        sequence: 0,
        objects: [
          { kind: 'fact', contentType: 'text/plain', body: 'x', meta: {} },
        ],
      }),
    /Invalid V5 commit payload\./
  );

  assert.throws(
    () =>
      createKnowledgeImageV5({
        actor: 'agent:a',
        parents: ['not-a-digest'],
        objects: [
          { kind: 'fact', contentType: 'text/plain', body: 'x', meta: {} },
        ],
      }),
    /Invalid digest:/
  );

  assert.throws(
    () =>
      createKnowledgeImageV5({
        actor: 'agent:a',
        objects: [
          {
            kind: 'fact',
            contentType: 'text/plain',
            body: 'x',
            meta: { badFloat: 1.5 },
          },
        ],
      }),
    /V5 CBOR numbers must be safe integers\./
  );

  const circular = {};
  circular.self = circular;
  assert.throws(
    () =>
      createKnowledgeImageV5({
        actor: 'agent:a',
        objects: [
          {
            kind: 'fact',
            contentType: 'text/plain',
            body: 'x',
            meta: circular,
          },
        ],
      }),
    /Circular reference in V5 CBOR value\./
  );
});
