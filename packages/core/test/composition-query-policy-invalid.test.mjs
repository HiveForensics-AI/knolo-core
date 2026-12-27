import assert from 'node:assert/strict';
import test from 'node:test';
import {
  CompositionError,
  createCompositionRecord,
  openComposedSession,
  queryComposedSession,
} from '../dist/composition/index.js';
import { createKnowledgeImageV5 } from '../dist/index.js';

const encoder = new TextEncoder();

test('queryComposedSession classifies malformed V5 policies as COMPOSITION_POLICY_INVALID when requirePolicy is true', () => {
  const allowPolicy = { version: 1, default: 'allow' };
  const denyPolicy = { version: 1, default: 'deny' };
  const allowImage = createKnowledgeImageV5({
    actor: 'policy-error-test-allow',
    sequence: 1,
    policy: allowPolicy,
    objects: [
      {
        kind: 'chunk',
        bytes: encoder.encode('policy error test chunk'),
        meta: { source: 'a.txt' },
      },
    ],
  });
  const denyImage = createKnowledgeImageV5({
    actor: 'policy-error-test-deny',
    sequence: 1,
    policy: denyPolicy,
    objects: [
      {
        kind: 'chunk',
        bytes: encoder.encode('policy deny test chunk'),
        meta: { source: 'b.txt' },
      },
    ],
  });

  const { record } = createCompositionRecord({
    availability: 'material',
    members: [{ alias: 'image', kind: 'v5-image', bytes: allowImage.bytes }],
  });
  const session = openComposedSession(record, {
    members: { image: { bytes: allowImage.bytes } },
  });

  const malformedPolicies = [
    {},
    { version: 2, default: 'allow' },
    { version: 1, default: 'maybe' },
    {
      version: 1,
      default: 'allow',
      rules: [{ effect: 'bogus', action: 'query' }],
    },
    { version: 1, default: 'allow', rules: 'not-an-array' },
    [],
    'not-an-object',
  ];

  for (const badPolicy of malformedPolicies) {
    assert.throws(
      () =>
        queryComposedSession(session, {
          eql: 'FROM chunk LIMIT 5',
          requirePolicy: true,
          policy: badPolicy,
          principal: 'local',
        }),
      (err) =>
        err instanceof CompositionError &&
        err.code === 'COMPOSITION_POLICY_INVALID' &&
        err.path === 'image'
    );
  }

  // Valid policy that does not match the image's committed policyRoot also yields COMPOSITION_POLICY_INVALID.
  assert.throws(
    () =>
      queryComposedSession(session, {
        eql: 'FROM chunk LIMIT 5',
        requirePolicy: true,
        policy: denyPolicy,
        principal: 'local',
      }),
    (err) =>
      err instanceof CompositionError &&
      err.code === 'COMPOSITION_POLICY_INVALID' &&
      err.path === 'image'
  );

  // Valid matching policy that denies access yields COMPOSITION_POLICY_DENIED.
  const { record: denyRecord } = createCompositionRecord({
    availability: 'material',
    members: [{ alias: 'image', kind: 'v5-image', bytes: denyImage.bytes }],
  });
  const denySession = openComposedSession(denyRecord, {
    members: { image: { bytes: denyImage.bytes } },
  });
  assert.throws(
    () =>
      queryComposedSession(denySession, {
        eql: 'FROM chunk LIMIT 5',
        requirePolicy: true,
        policy: denyPolicy,
        principal: 'local',
      }),
    (err) =>
      err instanceof CompositionError &&
      err.code === 'COMPOSITION_POLICY_DENIED' &&
      err.path === 'image'
  );

  // Invalid EQL syntax still yields COMPOSITION_INVALID.
  assert.throws(
    () =>
      queryComposedSession(session, {
        eql: 'NOT VALID EQL',
        requirePolicy: true,
        policy: allowPolicy,
        principal: 'local',
      }),
    (err) =>
      err instanceof CompositionError &&
      err.code === 'COMPOSITION_INVALID' &&
      err.path === 'image'
  );

  // Valid matching policy succeeds with authorizationRoot.
  const allowed = queryComposedSession(session, {
    eql: 'FROM chunk LIMIT 5',
    requirePolicy: true,
    policy: allowPolicy,
    principal: 'local',
  });
  assert.equal(allowed.results[0].status, 'queried');
  assert.equal(typeof allowed.results[0].authorizationRoot, 'string');
});
