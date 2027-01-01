import assert from 'node:assert/strict';
import test from 'node:test';
import { createKnowledgeImageV5 } from '../dist/index.js';
import {
  createCompositionRecord,
  verifyCompositionRecord,
} from '../dist/composition/index.js';

const encoder = new TextEncoder();

function makeImageBytes(actor, text) {
  return createKnowledgeImageV5({
    actor,
    sequence: 1,
    objects: [
      {
        kind: 'chunk',
        bytes: encoder.encode(text),
        meta: { source: `${actor}.txt` },
      },
    ],
  }).bytes;
}

test('createCompositionRecord and verifyCompositionRecord read Uint8Array internal slots once and ignore spoofed buffer/byteOffset/byteLength properties', () => {
  const hostBytes = makeImageBytes('slot-host', 'host image payload');
  const docBytes = makeImageBytes('slot-doc', 'member image payload');

  const baseline = createCompositionRecord({
    availability: 'material',
    host: { kind: 'v5-image', bytes: hostBytes },
    members: [{ alias: 'doc', kind: 'v5-image', bytes: docBytes }],
  });

  let getterCalls = 0;
  const spoofedDoc = new Uint8Array(docBytes);
  Object.defineProperties(spoofedDoc, {
    byteLength: {
      configurable: true,
      get() {
        getterCalls += 1;
        return getterCalls === 1 ? 4 : 1e20;
      },
    },
    byteOffset: {
      configurable: true,
      get() {
        getterCalls += 1;
        return 999_999;
      },
    },
    buffer: {
      configurable: true,
      get() {
        getterCalls += 1;
        return new ArrayBuffer(0);
      },
    },
  });

  const protoWithSpoofs = Object.create(Uint8Array.prototype, {
    byteLength: {
      get() {
        getterCalls += 1;
        return -1;
      },
    },
    byteOffset: {
      get() {
        getterCalls += 1;
        return 123_456;
      },
    },
    buffer: {
      get() {
        getterCalls += 1;
        return new ArrayBuffer(0);
      },
    },
  });
  const spoofedHost = new Uint8Array(hostBytes);
  Object.setPrototypeOf(spoofedHost, protoWithSpoofs);

  const created = createCompositionRecord({
    availability: 'material',
    host: { kind: 'v5-image', bytes: spoofedHost },
    members: [{ alias: 'doc', kind: 'v5-image', bytes: spoofedDoc }],
  });

  assert.equal(created.compositionRoot, baseline.compositionRoot);
  assert.equal(getterCalls, 0);

  const verified = verifyCompositionRecord(created.record, {
    hostBytes: spoofedHost,
    members: { doc: { bytes: spoofedDoc } },
  });
  assert.equal(verified.ok, true);
  assert.equal(getterCalls, 0);
});

test('detached Uint8Array cannot bypass validation via spoofed buffer, byteLength, or detached properties', () => {
  const docBytes = makeImageBytes('detached-doc', 'detached check');
  const created = createCompositionRecord({
    availability: 'material',
    members: [{ alias: 'doc', kind: 'v5-image', bytes: docBytes }],
  });

  const backing = docBytes.slice().buffer;
  const detached = new Uint8Array(backing);
  structuredClone(backing, { transfer: [backing] });

  const decoy = new ArrayBuffer(docBytes.byteLength);
  new Uint8Array(decoy).set(docBytes);
  Object.defineProperty(decoy, 'detached', {
    value: false,
    configurable: true,
  });
  Object.defineProperties(detached, {
    buffer: { value: decoy, configurable: true },
    byteOffset: { value: 0, configurable: true },
    byteLength: { value: docBytes.byteLength, configurable: true },
  });

  assert.throws(
    () =>
      createCompositionRecord({
        availability: 'material',
        members: [{ alias: 'doc', kind: 'v5-image', bytes: detached }],
      }),
    (err) => err.code === 'COMPOSITION_INVALID'
  );

  const verified = verifyCompositionRecord(created.record, {
    members: { doc: { bytes: detached } },
  });
  assert.deepEqual(verified, {
    ok: false,
    code: 'COMPOSITION_INVALID',
    path: 'doc',
    message: 'doc must be bytes.',
  });
});
