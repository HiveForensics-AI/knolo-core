import assert from 'node:assert/strict';
import test from 'node:test';
import {
  CompositionError,
  createCompositionRecord,
  openComposedSession,
  queryComposedSession,
} from '../dist/composition/index.js';
import { buildPack, createKnowledgeImageV5 } from '../dist/index.js';

const encoder = new TextEncoder();

test('queryComposedSession fails closed with COMPOSITION_POLICY_DENIED when requirePolicy is true on a queried v4-pack', async () => {
  const policy = { version: 1, default: 'allow' };
  const pack = await buildPack([{ id: 'secret', text: 'confidential billing notes' }]);
  const image = createKnowledgeImageV5({
    actor: 'v4-policy-test',
    sequence: 1,
    policy,
    objects: [
      {
        kind: 'chunk',
        bytes: encoder.encode('authorized billing summary'),
        meta: { source: 'billing.txt' },
      },
    ],
  });

  // Case 1a: v4-pack-only session with question + requirePolicy: true
  const packOnly = createCompositionRecord({
    availability: 'material',
    members: [{ alias: 'pack', kind: 'v4-pack', bytes: pack }],
  });
  const packOnlySession = openComposedSession(packOnly.record, {
    members: { pack: { bytes: pack } },
  });

  assert.throws(
    () =>
      queryComposedSession(packOnlySession, {
        question: 'confidential',
        requirePolicy: true,
        policy,
        principal: 'local',
      }),
    (err) =>
      err instanceof CompositionError &&
      err.code === 'COMPOSITION_POLICY_DENIED' &&
      err.path === 'pack'
  );

  // Case 1b: mixed v5-image + v4-pack session with both eql and question + requirePolicy: true
  const mixed = createCompositionRecord({
    availability: 'material',
    members: [
      { alias: 'image', kind: 'v5-image', bytes: image.bytes },
      { alias: 'pack', kind: 'v4-pack', bytes: pack },
    ],
  });
  const mixedSession = openComposedSession(mixed.record, {
    members: {
      image: { bytes: image.bytes },
      pack: { bytes: pack },
    },
  });

  assert.throws(
    () =>
      queryComposedSession(mixedSession, {
        eql: 'FROM chunk SEARCH "billing" LIMIT 5',
        question: 'confidential',
        requirePolicy: true,
        policy,
        principal: 'local',
      }),
    (err) =>
      err instanceof CompositionError &&
      err.code === 'COMPOSITION_POLICY_DENIED' &&
      err.path === 'pack'
  );
});

test('queryComposedSession fails closed with COMPOSITION_POLICY_INVALID when requirePolicy is true and policy or principal is missing/malformed on a v4-pack-only session', async () => {
  const policy = { version: 1, default: 'allow' };
  const pack = await buildPack([{ id: 'notes', text: 'billing appears in the pack' }]);
  const packOnly = createCompositionRecord({
    availability: 'material',
    members: [{ alias: 'pack', kind: 'v4-pack', bytes: pack }],
  });
  const session = openComposedSession(packOnly.record, {
    members: { pack: { bytes: pack } },
  });

  const invalidInputs = [
    { question: 'billing', requirePolicy: true },
    { question: 'billing', requirePolicy: true, principal: 'local' },
    { question: 'billing', requirePolicy: true, policy },
    { question: 'billing', requirePolicy: true, policy: [], principal: 'local' },
    { question: 'billing', requirePolicy: true, policy: 'not-an-object', principal: 'local' },
    { question: 'billing', requirePolicy: true, policy: new Date(), principal: 'local' },
    { question: 'billing', requirePolicy: true, policy, principal: '   ' },
    { eql: 'FROM chunk LIMIT 5', requirePolicy: true },
    { eql: 'FROM chunk LIMIT 5', requirePolicy: true, principal: 'local' },
    { eql: 'FROM chunk LIMIT 5', requirePolicy: true, policy },
    { eql: 'FROM chunk LIMIT 5', requirePolicy: true, policy: [], principal: 'local' },
  ];

  for (const input of invalidInputs) {
    assert.throws(
      () => queryComposedSession(session, input),
      (err) => err instanceof CompositionError && err.code === 'COMPOSITION_POLICY_INVALID'
    );
  }
});

test('queryComposedSession keeps eql-only requirePolicy queries working when v4-pack is not-queryable', async () => {
  const policy = { version: 1, default: 'allow' };
  const pack = await buildPack([{ id: 'notes', text: 'billing appears in the pack' }]);
  const image = createKnowledgeImageV5({
    actor: 'v4-eql-only-policy-test',
    sequence: 1,
    policy,
    objects: [
      {
        kind: 'chunk',
        bytes: encoder.encode('billing demo sentence'),
        meta: { source: 'billing.txt' },
      },
    ],
  });

  const created = createCompositionRecord({
    availability: 'material',
    members: [
      { alias: 'image', kind: 'v5-image', bytes: image.bytes },
      { alias: 'pack', kind: 'v4-pack', bytes: pack },
    ],
  });
  const session = openComposedSession(created.record, {
    members: {
      image: { bytes: image.bytes },
      pack: { bytes: pack },
    },
  });

  const authorized = queryComposedSession(session, {
    eql: 'FROM chunk SEARCH "billing" LIMIT 5',
    requirePolicy: true,
    policy,
    principal: 'local',
  });
  assert.equal(authorized.results.length, 2);
  assert.equal(authorized.results[0].alias, 'image');
  assert.equal(authorized.results[0].status, 'queried');
  assert.equal(typeof authorized.results[0].authorizationRoot, 'string');
  assert.equal(authorized.results[1].alias, 'pack');
  assert.equal(authorized.results[1].status, 'not-queryable');
});

test('queryComposedSession still queries v4-pack normally when requirePolicy is false or omitted', async () => {
  const pack = await buildPack([{ id: 'notes', text: 'billing appears in the pack' }]);
  const created = createCompositionRecord({
    availability: 'material',
    members: [{ alias: 'pack', kind: 'v4-pack', bytes: pack }],
  });
  const session = openComposedSession(created.record, {
    members: { pack: { bytes: pack } },
  });

  const omitted = queryComposedSession(session, { question: 'billing' });
  assert.equal(omitted.results[0].status, 'queried');
  assert.ok(Array.isArray(omitted.results[0].hits));
  assert.ok(omitted.results[0].hits.length > 0);

  const explicitFalse = queryComposedSession(session, {
    question: 'billing',
    requirePolicy: false,
  });
  assert.equal(explicitFalse.results[0].status, 'queried');
  assert.ok(Array.isArray(explicitFalse.results[0].hits));
  assert.ok(explicitFalse.results[0].hits.length > 0);
});
