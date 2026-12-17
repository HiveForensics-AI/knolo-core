import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createKnowledgeImageV5,
  createKnowledgeQueryIndexV5,
  inspectKnowledgeStudioManagementV5,
  verifyKnowledgeStudioManagementV5,
} from '../dist/index.js';

function fixture() {
  return {
    image: createKnowledgeImageV5({
      objects: [
        {
          kind: 'source',
          bytes: new TextEncoder().encode('studio'),
          meta: { owner: 'ops' },
        },
      ],
    }),
  };
}

test('V5 Studio management snapshot is deterministic and read-only', () => {
  const input = fixture();
  const first = inspectKnowledgeStudioManagementV5(input);
  const second = inspectKnowledgeStudioManagementV5({
    ...input,
    image: input.image.bytes,
  });

  assert.deepEqual(second, first);
  assert.equal(first.surface, 'studio-management');
  assert.equal(first.readOnly, true);
  assert.equal(first.capabilities.inspectImage, true);
  assert.equal(first.capabilities.verifyImage, true);
  assert.equal(first.capabilities.mutateImage, false);
  assert.equal(first.capabilities.inspectQueryIndex, false);
  verifyKnowledgeStudioManagementV5(input, first);
});

test('V5 Studio management snapshot exposes supplied artifact panels', () => {
  const input = fixture();
  const snapshot = inspectKnowledgeStudioManagementV5({
    ...input,
    queryIndex: createKnowledgeQueryIndexV5(input.image),
  });

  assert.equal(snapshot.capabilities.inspectQueryIndex, true);
});

test('V5 Studio management verification rejects tampering and stale inputs', () => {
  const input = fixture();
  const snapshot = inspectKnowledgeStudioManagementV5(input);
  assert.throws(
    () =>
      verifyKnowledgeStudioManagementV5(input, {
        ...snapshot,
        readOnly: false,
      }),
    /malformed|root mismatch/i
  );
  const other = {
    image: createKnowledgeImageV5({
      objects: [
        {
          kind: 'source',
          bytes: new TextEncoder().encode('different'),
          meta: { owner: 'ops' },
        },
      ],
    }),
  };
  assert.throws(
    () => verifyKnowledgeStudioManagementV5(other, snapshot),
    /root mismatch|identity|state root/i
  );
});

test('V5 Studio management rejects non-plain inputs and malformed/extra-field snapshots', () => {
  const input = fixture();
  const queryIndex = createKnowledgeQueryIndexV5(input.image);

  // Non-plain prototype inputs carrying inherited optional fields must fail closed.
  const inheritedInput = Object.assign(Object.create({ queryIndex }), {
    image: input.image,
  });
  assert.throws(
    () => inspectKnowledgeStudioManagementV5(inheritedInput),
    /malformed v5 runtime diagnostics input/i
  );

  // Null-prototype and explicit-undefined plain inputs succeed without falsely enabling panels.
  const nullProtoInput = Object.assign(Object.create(null), {
    image: input.image,
    queryIndex: undefined,
  });
  const inspected = inspectKnowledgeStudioManagementV5(nullProtoInput);
  assert.equal(inspected.capabilities.inspectQueryIndex, false);
  verifyKnowledgeStudioManagementV5(nullProtoInput, inspected);

  // Prototype-inherited snapshot fields, extra keys, invalid managementRoot, and non-CBOR nested values fail closed cleanly.
  const inheritedSnapshot = Object.create(inspected);
  assert.throws(
    () => verifyKnowledgeStudioManagementV5(input, inheritedSnapshot),
    /malformed v5 studio management snapshot/i
  );
  assert.throws(
    () =>
      verifyKnowledgeStudioManagementV5(input, {
        ...inspected,
        extra: 'injected',
      }),
    /malformed v5 studio management snapshot/i
  );
  assert.throws(
    () =>
      verifyKnowledgeStudioManagementV5(input, {
        ...inspected,
        managementRoot: 'not-a-digest',
      }),
    /malformed v5 studio management snapshot/i
  );
  assert.throws(
    () =>
      verifyKnowledgeStudioManagementV5(input, {
        ...inspected,
        capabilities: { ...inspected.capabilities, inspectImage: Number.NaN },
      }),
    /malformed v5 studio management snapshot/i
  );
});
