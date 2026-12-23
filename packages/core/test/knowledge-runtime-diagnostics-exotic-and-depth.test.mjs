import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createKnowledgeImageV5,
  inspectKnowledgeRuntimeV5,
  verifyKnowledgeRuntimeDiagnosticsV5,
} from '../dist/index.js';

function makeImage() {
  return createKnowledgeImageV5({
    objects: [
      {
        kind: 'doc',
        bytes: new TextEncoder().encode('runtime diagnostics hardening fixture'),
        meta: { title: 'fixture' },
      },
    ],
  });
}

test('inspectKnowledgeRuntimeV5 and verifyKnowledgeRuntimeDiagnosticsV5 fail closed on prototype-stripped exotic built-ins and revoked Proxy', () => {
  const image = makeImage();
  const validDiagnostics = inspectKnowledgeRuntimeV5({ image });

  const stripped = [
    Object.setPrototypeOf(new Map(), null),
    Object.setPrototypeOf(new Set(), null),
    Object.setPrototypeOf(new WeakMap(), null),
    Object.setPrototypeOf(new WeakSet(), null),
    Object.setPrototypeOf(new Date(), null),
    Object.setPrototypeOf(/abc/, null),
    Object.setPrototypeOf(new WeakRef({}), null),
    Object.setPrototypeOf(new FinalizationRegistry(() => {}), null),
    Object.setPrototypeOf(Promise.resolve(), null),
    Object.setPrototypeOf(new Number(1), null),
    Object.setPrototypeOf(new String('x'), null),
    Object.setPrototypeOf(new Boolean(true), null),
    Object.setPrototypeOf(new ArrayBuffer(8), null),
    Object.setPrototypeOf(new DataView(new ArrayBuffer(8)), null),
  ];

  const revocable = Proxy.revocable({ image }, {});
  revocable.revoke();
  const exoticInputs = [...stripped, revocable.proxy];

  for (const exotic of exoticInputs) {
    assert.throws(
      () => inspectKnowledgeRuntimeV5(exotic),
      /Malformed V5 runtime diagnostics input./
    );
    assert.throws(
      () => inspectKnowledgeRuntimeV5({ image: exotic }),
      (() => { try { Object.getOwnPropertyDescriptor(ArrayBuffer.prototype, 'byteLength').get.call(exotic); return /Invalid V5 image/; } catch { return /Malformed V5 runtime diagnostics image\./; } })()
    );
    assert.throws(
      () => inspectKnowledgeRuntimeV5({ image, queryIndex: exotic }),
      /Malformed V5 runtime diagnostics input./
    );
    assert.throws(
      () => verifyKnowledgeRuntimeDiagnosticsV5({ image }, exotic),
      /Malformed V5 runtime diagnostics./
    );
  }

  // Genuine null-prototype plain records remain accepted.
  const nullProtoInput = Object.assign(Object.create(null), { image });
  const diagFromNullProto = inspectKnowledgeRuntimeV5(nullProtoInput);
  assert.equal(diagFromNullProto.diagnosticsRoot, validDiagnostics.diagnosticsRoot);
  verifyKnowledgeRuntimeDiagnosticsV5(nullProtoInput, validDiagnostics);
});

test('inspectKnowledgeRuntimeV5 fails closed on deeply nested artifacts instead of overflowing the call stack', () => {
  const image = makeImage();
  let nested = { leaf: true };
  for (let i = 0; i < 200; i += 1) {
    nested = { child: nested };
  }
  assert.throws(
    () => inspectKnowledgeRuntimeV5({ image, queryHistory: nested }),
    /Malformed V5 runtime diagnostics input./
  );

  let nestedArray = [1];
  for (let i = 0; i < 200; i += 1) {
    nestedArray = [nestedArray];
  }
  assert.throws(
    () => inspectKnowledgeRuntimeV5({ image, run: { nestedArray } }),
    /Malformed V5 runtime diagnostics input./
  );
});

test('verifyKnowledgeRuntimeDiagnosticsV5 fails closed when Proxy traps throw during inspection', () => {
  const image = makeImage();
  const throwingOwnKeysProxy = new Proxy(
    {},
    {
      ownKeys() {
        throw new Error('trap exploded');
      },
    }
  );
  assert.throws(
    () => verifyKnowledgeRuntimeDiagnosticsV5({ image }, throwingOwnKeysProxy),
    /Malformed V5 runtime diagnostics./
  );
});
