import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import { createKnowledgeImageV5 } from '../dist/index.js';
import {
  createCompositionRecord,
  karCompositionBinder,
  openComposedSession,
  queryComposedSession,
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

test('openComposedSession reads Uint8Array internal slots once, ignoring spoofed buffer/byteOffset/byteLength/iterator and rejecting forged or detached bytes', () => {
  const hostBytes = makeImageBytes('session-host', 'host session payload');
  const docBytes = makeImageBytes('session-doc', 'member session payload');
  const created = createCompositionRecord({
    availability: 'material',
    host: { kind: 'v5-image', bytes: hostBytes },
    members: [{ alias: 'doc', kind: 'v5-image', bytes: docBytes }],
  });

  // Spoofed getters & poisoned Symbol.iterator on real Uint8Array must be bypassed via intrinsic slots.
  let getterOrIterCalls = 0;
  const spoofedHost = new Uint8Array(hostBytes);
  const spoofedDoc = new Uint8Array(docBytes);
  for (const view of [spoofedHost, spoofedDoc]) {
    Object.defineProperties(view, {
      buffer: {
        configurable: true,
        get() {
          getterOrIterCalls += 1;
          return new ArrayBuffer(0);
        },
      },
      byteOffset: {
        configurable: true,
        get() {
          getterOrIterCalls += 1;
          return 9999;
        },
      },
      byteLength: {
        configurable: true,
        get() {
          getterOrIterCalls += 1;
          return 0;
        },
      },
      [Symbol.iterator]: {
        configurable: true,
        value() {
          getterOrIterCalls += 1;
          return [0, 0, 0][Symbol.iterator]();
        },
      },
    });
  }

  const session = openComposedSession(created.record, {
    hostBytes: spoofedHost,
    members: { doc: { bytes: spoofedDoc } },
  });
  assert.equal(session.compositionRoot, created.compositionRoot);
  assert.equal(getterOrIterCalls, 0);

  // Cross-realm Uint8Array must be accepted cleanly.
  const crossHost = vm.runInNewContext(
    `new Uint8Array([${Array.from(hostBytes).join(',')}])`
  );
  const crossDoc = vm.runInNewContext(
    `new Uint8Array([${Array.from(docBytes).join(',')}])`
  );
  const crossSession = openComposedSession(created.record, {
    hostBytes: crossHost,
    members: { doc: { bytes: crossDoc } },
  });
  assert.equal(crossSession.compositionRoot, created.compositionRoot);

  // Forged Object.create(Uint8Array.prototype) has no TypedArray slot and must fail closed.
  const forged = Object.create(Uint8Array.prototype);
  assert.throws(
    () =>
      openComposedSession(created.record, {
        hostBytes: forged,
        members: { doc: { bytes: docBytes } },
      }),
    /non-detached Uint8Array/
  );
  assert.throws(
    () => karCompositionBinder(forged, new Uint8Array([1])),
    /non-detached Uint8Array/
  );

  // Detached Uint8Array with spoofed live .buffer getter must still fail closed.
  const backing = docBytes.slice().buffer;
  const detached = new Uint8Array(backing);
  structuredClone(backing, { transfer: [backing] });
  const decoy = docBytes.slice().buffer;
  Object.defineProperties(detached, {
    buffer: { value: decoy, configurable: true },
    byteOffset: { value: 0, configurable: true },
    byteLength: { value: docBytes.byteLength, configurable: true },
  });
  assert.throws(
    () =>
      openComposedSession(created.record, {
        hostBytes,
        members: { doc: { bytes: detached } },
      }),
    /non-detached Uint8Array/
  );
  assert.throws(
    () => karCompositionBinder(detached, docBytes),
    /non-detached Uint8Array/
  );
});

test('openComposedSession and queryComposedSession read file entries once and reject exotic/prototype-stripped objects', () => {
  const hostBytes = makeImageBytes(
    'session-exotic-host',
    'exotic host payload'
  );
  const docBytes = makeImageBytes('session-exotic-doc', 'exotic doc payload');
  const created = createCompositionRecord({
    availability: 'material',
    host: { kind: 'v5-image', bytes: hostBytes },
    members: [{ alias: 'doc', kind: 'v5-image', bytes: docBytes }],
  });

  // Single-read check on files[0] getter inside snapshotMemberEntry.
  let fileSlotReads = 0;
  const files = [];
  Object.defineProperty(files, 0, {
    enumerable: true,
    get() {
      fileSlotReads += 1;
      return fileSlotReads === 1
        ? { path: 'a.txt', bytes: encoder.encode('ok') }
        : null;
    },
  });
  // Verification fails on member shape mismatch after snapshotting, but files[0] must only be read once.
  assert.throws(() =>
    openComposedSession(created.record, {
      hostBytes,
      members: { doc: { files } },
    })
  );
  assert.equal(fileSlotReads, 1);

  // Exotic built-ins, prototype-stripped Map, arguments, and own Symbol.toStringTag spoofing must be rejected.
  const validSession = openComposedSession(created.record, {
    hostBytes,
    members: { doc: { bytes: docBytes } },
  });
  const strippedMap = Object.setPrototypeOf(new Map(), null);
  Object.assign(strippedMap, { question: 'exotic' });
  const strippedError = Object.setPrototypeOf(new Error('x'), null);
  Object.assign(strippedError, { question: 'exotic' });
  const crossRealmError = vm.runInNewContext('new Error("x")');
  Object.assign(crossRealmError, { question: 'exotic' });
  const argsObj = (function () {
    return arguments;
  })();
  Object.assign(argsObj, { question: 'exotic' });
  const taggedObj = { question: 'exotic', [Symbol.toStringTag]: 'Object' };

  for (const badInput of [
    new Date(),
    new Map(),
    strippedMap,
    strippedError,
    crossRealmError,
    argsObj,
    taggedObj,
  ]) {
    assert.throws(
      () => queryComposedSession(validSession, badInput),
      /composed query input must be an object/i
    );
    assert.throws(
      () => openComposedSession(created.record, badInput),
      /material options must be an object/i
    );
  }
});
