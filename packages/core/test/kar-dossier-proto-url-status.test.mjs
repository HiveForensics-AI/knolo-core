import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';
import {
  createKarDossier,
  karDossierStatusStatement,
  verifyKarDossier,
} from '../dist/experimental/kar/dossier.js';

function forgedFakeCtorObject(fields = {}) {
  const proto = Object.create(null);
  function FakeCtor() {}
  const fakeFnProto = Object.create(proto);
  Object.setPrototypeOf(FakeCtor, fakeFnProto);
  FakeCtor.prototype = proto;
  Object.defineProperty(proto, 'constructor', {
    value: FakeCtor,
    writable: true,
    enumerable: false,
    configurable: true,
  });
  Object.defineProperty(proto, 'toString', {
    value: Object.prototype.toString,
    writable: true,
    enumerable: false,
    configurable: true,
  });
  Object.defineProperty(proto, 'hasOwnProperty', {
    value: Object.prototype.hasOwnProperty,
    writable: true,
    enumerable: false,
    configurable: true,
  });
  return Object.assign(Object.create(proto), fields);
}

test('W11-BUG-14: karDossierStatusStatement handles Symbol, null-proto, revoked Proxy, and throwing toString safely', () => {
  assert.equal(
    karDossierStatusStatement('SATISFIED'),
    'Evidence requirements satisfied'
  );
  assert.equal(
    karDossierStatusStatement('UNSATISFIED_EVIDENCE_REQUIREMENTS'),
    'Evidence requirements not satisfied'
  );
  assert.equal(
    karDossierStatusStatement('PLAN_INVALID'),
    'Evaluation did not decide evidence requirements: PLAN_INVALID'
  );

  const symOut = karDossierStatusStatement(Symbol('forged'));
  assert.equal(typeof symOut, 'string');
  assert.equal(
    symOut,
    'Evaluation did not decide evidence requirements: Symbol(forged)'
  );

  const nullProtoOut = karDossierStatusStatement(Object.create(null));
  assert.equal(typeof nullProtoOut, 'string');

  const revoked = Proxy.revocable({}, {});
  revoked.revoke();
  assert.equal(typeof karDossierStatusStatement(revoked.proxy), 'string');

  const throwingObj = {
    toString() {
      throw new Error('toString-boom');
    },
  };
  assert.equal(typeof karDossierStatusStatement(throwingObj), 'string');
});

test('W11-BUG-14: createKarDossier and verifyKarDossier reject same-realm forged prototypes and stripped exotic built-ins', () => {
  const unhandled = [];
  const onUnhandled = (reason) => unhandled.push(reason);
  process.on('unhandledRejection', onUnhandled);
  try {
    // Same-realm forged FakeCtor prototype
    const forgedFake = forgedFakeCtorObject({
      image: new Uint8Array(0),
      graph: {},
      plan: {},
      proposition: 'p',
    });
    assert.throws(
      () => createKarDossier(forgedFake),
      (err) =>
        err?.name === 'KarError' &&
        err?.code === 'KAR_RESULT_INVALID' &&
        /plain object/i.test(err?.message ?? '')
    );
    const vForged = verifyKarDossier(forgedFake);
    assert.equal(vForged.ok, false);
    assert.equal(vForged.code, 'KAR_RESULT_INVALID');

    // Same-realm function named Object forged prototype
    const protoNamedObj = Object.create(null);
    function ObjectCtor() {}
    Object.defineProperty(ObjectCtor, 'name', { value: 'Object' });
    Object.defineProperty(ObjectCtor, 'prototype', {
      value: protoNamedObj,
      writable: false,
      enumerable: false,
      configurable: false,
    });
    const fakeFnProto2 = Object.create(protoNamedObj);
    Object.setPrototypeOf(ObjectCtor, fakeFnProto2);
    Object.defineProperty(protoNamedObj, 'constructor', {
      value: ObjectCtor,
      enumerable: false,
    });
    Object.defineProperty(protoNamedObj, 'toString', {
      value: Object.prototype.toString,
      enumerable: false,
    });
    Object.defineProperty(protoNamedObj, 'hasOwnProperty', {
      value: Object.prototype.hasOwnProperty,
      enumerable: false,
    });
    const forgedNamed = Object.create(protoNamedObj);
    assert.throws(
      () => createKarDossier(forgedNamed),
      (err) =>
        err?.name === 'KarError' &&
        err?.code === 'KAR_RESULT_INVALID' &&
        /plain object/i.test(err?.message ?? '')
    );

    // Stripped URL, URLSearchParams, WeakRef, FinalizationRegistry, iterators, Web APIs, rejected Promise
    const strippedRejected = (() => {
      const p = Promise.reject(new Error('probe'));
      p.catch(() => {});
      return Object.setPrototypeOf(p, null);
    })();
    const strippedExotics = [
      Object.setPrototypeOf(new URL('https://example.com'), null),
      Object.setPrototypeOf(new URL('https://example.com'), Object.prototype),
      Object.setPrototypeOf(new URLSearchParams('a=1'), null),
      Object.setPrototypeOf(new URLSearchParams('a=1'), Object.prototype),
      Object.setPrototypeOf(new WeakRef({}), null),
      Object.setPrototypeOf(new WeakRef({}), Object.prototype),
      Object.setPrototypeOf(new FinalizationRegistry(() => {}), null),
      Object.setPrototypeOf(
        new FinalizationRegistry(() => {}),
        Object.prototype
      ),
      Object.setPrototypeOf(new Map().entries(), null),
      Object.setPrototypeOf(new Set().values(), null),
      Object.setPrototypeOf(new Blob([]), null),
      Object.setPrototypeOf(new AbortController().signal, null),
      Object.setPrototypeOf(new TextEncoder(), null),
      Object.setPrototypeOf(new TextDecoder(), null),
      Object.setPrototypeOf(new DOMException('bad'), null),
      Object.setPrototypeOf(new DOMException('bad'), Object.prototype),
      strippedRejected,
      vm.runInNewContext(
        'Object.setPrototypeOf(new WeakRef({}), Object.prototype)'
      ),
      vm.runInNewContext(
        'Object.setPrototypeOf(new FinalizationRegistry(() => {}), Object.prototype)'
      ),
    ];

    for (const exotic of strippedExotics) {
      assert.throws(
        () => createKarDossier(exotic),
        (err) =>
          err?.name === 'KarError' &&
          err?.code === 'KAR_RESULT_INVALID' &&
          /plain object/i.test(err?.message ?? '')
      );
      const verdict = verifyKarDossier(exotic);
      assert.equal(verdict.ok, false);
      assert.equal(verdict.code, 'KAR_RESULT_INVALID');
    }

    // Source hygiene: no Node-24 Error.isError or ERROR_IS_ERROR in dossier.ts
    const src = readFileSync(
      new URL('../src/experimental/kar/dossier.ts', import.meta.url),
      'utf8'
    );
    assert.equal(src.includes('Error.isError'), false);
    assert.equal(src.includes('ERROR_IS_ERROR'), false);
    assert.equal(unhandled.length, 0);
  } finally {
    process.off('unhandledRejection', onUnhandled);
  }
});
