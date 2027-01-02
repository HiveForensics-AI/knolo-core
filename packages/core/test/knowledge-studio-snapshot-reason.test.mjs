import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createKnowledgeImageV5,
  inspectKnowledgeStudioManagementV5,
  verifyKnowledgeStudioManagementV5,
} from '../dist/index.js';

function fixture(label = 'studio') {
  return {
    image: createKnowledgeImageV5({
      objects: [
        {
          kind: 'source',
          bytes: new TextEncoder().encode(label),
          meta: { owner: 'ops' },
        },
      ],
    }),
  };
}

test('inspectKnowledgeStudioManagementV5 explains non-plain input', () => {
  assert.throws(
    () => inspectKnowledgeStudioManagementV5(null),
    /Malformed V5 Studio management input\. Input must be a plain object\./
  );
  assert.throws(
    () => inspectKnowledgeStudioManagementV5([]),
    /Malformed V5 Studio management input\. Input must be a plain object\./
  );
});

test('verifyKnowledgeStudioManagementV5 names the offending top-level or nested field', () => {
  const input = fixture();
  const snapshot = inspectKnowledgeStudioManagementV5(input);

  assert.throws(
    () => verifyKnowledgeStudioManagementV5(input, null),
    /Malformed V5 Studio management snapshot\. Snapshot must be a plain object\./
  );
  assert.throws(
    () => verifyKnowledgeStudioManagementV5(input, { ...snapshot, version: 2 }),
    /Malformed V5 Studio management snapshot\. version must be 1\./
  );
  assert.throws(
    () =>
      verifyKnowledgeStudioManagementV5(input, {
        ...snapshot,
        surface: 'wrong',
      }),
    /Malformed V5 Studio management snapshot\. surface must be "studio-management"\./
  );
  assert.throws(
    () =>
      verifyKnowledgeStudioManagementV5(input, { ...snapshot, valid: false }),
    /Malformed V5 Studio management snapshot\. valid must be true\./
  );
  assert.throws(
    () =>
      verifyKnowledgeStudioManagementV5(input, {
        ...snapshot,
        readOnly: false,
      }),
    /Malformed V5 Studio management snapshot\. readOnly must be true\./
  );
  assert.throws(
    () =>
      verifyKnowledgeStudioManagementV5(input, {
        ...snapshot,
        managementRoot: 123,
      }),
    /Malformed V5 Studio management snapshot\. managementRoot must be a string\./
  );

  // Nested undefined, non-plain, sparse array, and circular reference paths
  assert.throws(
    () =>
      verifyKnowledgeStudioManagementV5(input, {
        ...snapshot,
        capabilities: { ...snapshot.capabilities, inspectRun: undefined },
      }),
    /Malformed V5 Studio management snapshot\. snapshot\.capabilities\.inspectRun must not be undefined\./
  );
  assert.throws(
    () =>
      verifyKnowledgeStudioManagementV5(input, {
        ...snapshot,
        extra: { createdAt: new Date() },
      }),
    /Malformed V5 Studio management snapshot\. snapshot\.extra\.createdAt must be a plain object\./
  );
  const sparse = new Array(2);
  sparse[0] = 'ok';
  assert.throws(
    () =>
      verifyKnowledgeStudioManagementV5(input, {
        ...snapshot,
        extra: { list: sparse },
      }),
    /Malformed V5 Studio management snapshot\. snapshot\.extra\.list\[1\] must not be a sparse hole\./
  );
  const circular = { ...snapshot, extra: {} };
  circular.extra.self = circular.extra;
  assert.throws(
    () => verifyKnowledgeStudioManagementV5(input, circular),
    /Malformed V5 Studio management snapshot\. snapshot\.extra\.self contains a circular reference\./
  );

  // Root mismatch distinguishes tampered managementRoot vs stale input
  assert.throws(
    () =>
      verifyKnowledgeStudioManagementV5(input, {
        ...snapshot,
        managementRoot: 'sha256-' + '0'.repeat(64),
      }),
    /V5 Studio management root mismatch\. managementRoot does not match the snapshot body\./
  );
  assert.throws(
    () => verifyKnowledgeStudioManagementV5(fixture('other'), snapshot),
    /V5 Studio management root mismatch\. Snapshot does not match the supplied input\./
  );
});
