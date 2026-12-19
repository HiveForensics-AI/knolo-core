import test from 'node:test';
import assert from 'node:assert/strict';
import { validateCegSource } from '../dist/kar/authoring/index.js';

function validSource() {
  return {
    format: 'ceg-source-1',
    concepts: { contract: { label: 'Contract' } },
    evidence: {},
    relations: [],
    bindings: [],
    requirements: [],
  };
}

function withPollutedAccessors(fn) {
  const hadGet = Object.prototype.hasOwnProperty.call(Object.prototype, 'get');
  const prevGet = Object.getOwnPropertyDescriptor(Object.prototype, 'get');
  const hadSet = Object.prototype.hasOwnProperty.call(Object.prototype, 'set');
  const prevSet = Object.getOwnPropertyDescriptor(Object.prototype, 'set');
  const getDesc = Object.create(null);
  getDesc.value = () => 'polluted';
  getDesc.configurable = true;
  getDesc.writable = true;
  const setDesc = Object.create(null);
  setDesc.value = () => {};
  setDesc.configurable = true;
  setDesc.writable = true;
  Object.defineProperty(Object.prototype, 'get', getDesc);
  Object.defineProperty(Object.prototype, 'set', setDesc);
  const cleanup = () => {
    if (hadGet && prevGet) {
      Object.defineProperty(
        Object.prototype,
        'get',
        Object.assign(Object.create(null), prevGet)
      );
    } else {
      delete Object.prototype.get;
    }
    if (hadSet && prevSet) {
      Object.defineProperty(
        Object.prototype,
        'set',
        Object.assign(Object.create(null), prevSet)
      );
    } else {
      delete Object.prototype.set;
    }
  };
  try {
    const out = fn();
    if (out && typeof out.finally === 'function') {
      return out.finally(cleanup);
    }
    cleanup();
    return out;
  } catch (err) {
    cleanup();
    throw err;
  }
}

test('validateCegSource rejects top-level, nested object, and nested function revoked Proxies with CEG_SOURCE_INVALID', () => {
  const top = Proxy.revocable(validSource(), {});
  top.revoke();
  const topRes = validateCegSource(top.proxy);
  assert.equal(topRes.ok, false);
  assert.equal(topRes.diagnostics[0].code, 'CEG_SOURCE_INVALID');

  const nested = Proxy.revocable({}, {});
  nested.revoke();
  const nestedRes = validateCegSource({
    ...validSource(),
    concepts: nested.proxy,
  });
  assert.equal(nestedRes.ok, false);
  assert.equal(nestedRes.diagnostics[0].code, 'CEG_SOURCE_INVALID');
  assert.equal(nestedRes.diagnostics[0].path, 'concepts');

  const revokedFn = Proxy.revocable(() => {}, {});
  revokedFn.revoke();
  const fnRes = validateCegSource({
    ...validSource(),
    concepts: { contract: { label: revokedFn.proxy } },
  });
  assert.equal(fnRes.ok, false);
  assert.equal(fnRes.diagnostics[0].code, 'CEG_SOURCE_INVALID');
  assert.equal(fnRes.diagnostics[0].path, 'concepts.contract.label');

  // Ordinary non-revoked functions still flow to normal schema diagnostics.
  const normalFnRes = validateCegSource({
    ...validSource(),
    concepts: { contract: { label: () => 'x' } },
  });
  assert.equal(normalFnRes.ok, false);
  assert.equal(normalFnRes.diagnostics.length > 0, true);
});

test('validateCegSource rejects Proxies with throwing getPrototypeOf or ownKeys traps with CEG_SOURCE_INVALID', () => {
  const badProto = new Proxy(validSource(), {
    getPrototypeOf() {
      throw new Error('boom proto');
    },
  });
  const protoRes = validateCegSource(badProto);
  assert.equal(protoRes.ok, false);
  assert.equal(protoRes.diagnostics[0].code, 'CEG_SOURCE_INVALID');

  const badKeys = new Proxy(validSource(), {
    ownKeys() {
      throw new Error('boom keys');
    },
  });
  const keysRes = validateCegSource(badKeys);
  assert.equal(keysRes.ok, false);
  assert.equal(keysRes.diagnostics[0].code, 'CEG_SOURCE_INVALID');
});

test('validateCegSource rejects adversarial array Proxies with invalid, throwing, or mutating length and throwing descriptors', () => {
  const invalidLengths = [-1, -0, Number.NaN, 1.5, 0x100000000];
  for (const badLen of invalidLengths) {
    const proxy = new Proxy([], {
      get(target, prop, receiver) {
        if (prop === 'length') return badLen;
        return Reflect.get(target, prop, receiver);
      },
    });
    const res = validateCegSource({
      ...validSource(),
      requirements: proxy,
    });
    assert.equal(res.ok, false);
    assert.equal(res.diagnostics[0].code, 'CEG_SOURCE_INVALID');
    assert.equal(res.diagnostics[0].path, 'requirements');
  }

  const throwingLenProxy = new Proxy([], {
    get(target, prop, receiver) {
      if (prop === 'length') throw new Error('boom length');
      return Reflect.get(target, prop, receiver);
    },
  });
  const throwingLenRes = validateCegSource({
    ...validSource(),
    requirements: throwingLenProxy,
  });
  assert.equal(throwingLenRes.ok, false);
  assert.equal(throwingLenRes.diagnostics[0].code, 'CEG_SOURCE_INVALID');
  assert.equal(throwingLenRes.diagnostics[0].path, 'requirements');

  let lenReads = 0;
  const mutatingLenProxy = new Proxy(['req'], {
    get(target, prop, receiver) {
      if (prop === 'length') {
        lenReads += 1;
        return lenReads <= 2 ? 1 : 2;
      }
      return Reflect.get(target, prop, receiver);
    },
  });
  const mutatingRes = validateCegSource({
    ...validSource(),
    requirements: mutatingLenProxy,
  });
  assert.equal(mutatingRes.ok, false);
  assert.equal(mutatingRes.diagnostics[0].code, 'CEG_SOURCE_INVALID');
  assert.equal(mutatingRes.diagnostics[0].path, 'requirements');

  const throwingDescProxy = new Proxy(['req'], {
    getOwnPropertyDescriptor(target, prop) {
      if (prop === '0') throw new Error('boom desc');
      return Reflect.getOwnPropertyDescriptor(target, prop);
    },
  });
  const descRes = validateCegSource({
    ...validSource(),
    requirements: throwingDescProxy,
  });
  assert.equal(descRes.ok, false);
  assert.equal(descRes.diagnostics[0].code, 'CEG_SOURCE_INVALID');
  assert.equal(descRes.diagnostics[0].path, 'requirements[0]');
});

test('validateCegSource survives Object.prototype/Array.prototype pollution and avoids TOCTOU prototype fallback', () => {
  withPollutedAccessors(() => {
    const res = validateCegSource({
      ...validSource(),
      requirements: ['req'],
    });
    assert.equal(res.ok, true);
  });

  let protoSetterCalled = false;
  Object.defineProperty(Array.prototype, 0, {
    configurable: true,
    set() {
      protoSetterCalled = true;
    },
    get() {
      return 'polluted';
    },
  });
  try {
    // Element 1 throws so interpretCegSource is never reached; proves snapshotPlainStructure
    // itself writes element 0 via defineOwnDataProperty without invoking Array.prototype[0] setter.
    const arr = ['req'];
    Object.defineProperty(arr, 1, {
      enumerable: true,
      configurable: true,
      get() {
        throw new Error('stop after index 0');
      },
    });
    const res = validateCegSource({
      ...validSource(),
      requirements: arr,
    });
    assert.equal(res.ok, false);
    assert.equal(res.diagnostics[0].code, 'CEG_SOURCE_INVALID');
    assert.equal(protoSetterCalled, false);
  } finally {
    delete Array.prototype[0];
  }

  Object.defineProperty(Object.prototype, 'requirements', {
    configurable: true,
    writable: true,
    value: ['leaked-from-prototype'],
  });
  try {
    const toctou = {
      format: 'ceg-source-1',
      get concepts() {
        delete this.requirements;
        return { contract: { label: 'Contract' } };
      },
      evidence: {},
      relations: [],
      bindings: [],
      requirements: ['req'],
    };
    const res = validateCegSource(toctou);
    // Missing requirements must not silently inherit Object.prototype.requirements.
    assert.equal(res.ok, true);
    assert.deepEqual(res.source.requirements, []);
  } finally {
    delete Object.prototype.requirements;
  }
});

test('validateCegSource isolates sibling-getter revocation of a nested function Proxy', () => {
  const rf = Proxy.revocable(() => {}, {});
  const src = {
    format: 'ceg-source-1',
    concepts: { contract: { label: 'Contract' } },
    evidence: {},
    relations: rf.proxy,
    get bindings() {
      rf.revoke();
      return [];
    },
    requirements: [],
  };
  const res = validateCegSource(src);
  assert.equal(res.ok, false);
  assert.ok(res.diagnostics.length > 0);
  assert.equal(res.diagnostics[0].path, 'relations');
});

test('validateCegSource honors legitimate Proxy get traps and catches throwing Proxy get traps on objects and arrays', () => {
  let objTrapCalls = 0;
  let arrTrapCalls = 0;
  const trappedArray = new Proxy(['placeholder'], {
    get(target, prop, receiver) {
      if (prop === '0') {
        arrTrapCalls += 1;
        return 'trapped-req';
      }
      return Reflect.get(target, prop, receiver);
    },
  });
  const trappedObj = new Proxy(
    {
      ...validSource(),
      requirements: trappedArray,
    },
    {
      get(target, prop, receiver) {
        if (prop === 'concepts') {
          objTrapCalls += 1;
          return { trapped: { label: 'Trapped Concept' } };
        }
        return Reflect.get(target, prop, receiver);
      },
    }
  );
  const okRes = validateCegSource(trappedObj);
  assert.equal(okRes.ok, true);
  assert.equal(objTrapCalls, 1);
  assert.equal(arrTrapCalls, 1);
  assert.equal(okRes.source.concepts.trapped.label, 'Trapped Concept');
  assert.deepEqual(okRes.source.requirements, ['trapped-req']);

  const throwingObj = new Proxy(validSource(), {
    get(target, prop, receiver) {
      if (prop === 'evidence') {
        throw new Error('boom object proxy get');
      }
      return Reflect.get(target, prop, receiver);
    },
  });
  const throwObjRes = validateCegSource(throwingObj);
  assert.equal(throwObjRes.ok, false);
  assert.equal(throwObjRes.diagnostics[0].code, 'CEG_SOURCE_INVALID');
  assert.equal(throwObjRes.diagnostics[0].path, 'evidence');

  const throwingArr = new Proxy(['req'], {
    get(target, prop, receiver) {
      if (prop === '0') {
        throw new Error('boom array proxy get');
      }
      return Reflect.get(target, prop, receiver);
    },
  });
  const throwArrRes = validateCegSource({
    ...validSource(),
    requirements: throwingArr,
  });
  assert.equal(throwArrRes.ok, false);
  assert.equal(throwArrRes.diagnostics[0].code, 'CEG_SOURCE_INVALID');
  assert.equal(throwArrRes.diagnostics[0].path, 'requirements[0]');
});
