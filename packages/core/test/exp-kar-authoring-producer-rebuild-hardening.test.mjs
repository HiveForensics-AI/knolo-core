import test from 'node:test';
import assert from 'node:assert/strict';
import {
  produceCegSource,
  rebuildCegSource,
} from '../dist/experimental/kar/authoring/index.js';

function validFragment() {
  return {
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

test('produceCegSource rejects revoked Proxy producer with documented TypeError message', async () => {
  const revoked = Proxy.revocable(
    {
      id: 'p',
      version: '1',
      async produce() {
        return validFragment();
      },
    },
    {}
  );
  revoked.revoke();
  await assert.rejects(
    () => produceCegSource(revoked.proxy),
    (err) =>
      err instanceof TypeError &&
      err.message === 'CEG producer must be an object with a produce function.'
  );
});

test('produceCegSource returns CEG_SOURCE_INVALID when produced value has top-level or nested revoked Proxies or throwing traps/getters', async () => {
  let revokeAfterThen;
  const revocable = Proxy.revocable(validFragment(), {
    get(target, prop, receiver) {
      if (prop === 'then') {
        if (revokeAfterThen) revokeAfterThen();
        return undefined;
      }
      return Reflect.get(target, prop, receiver);
    },
  });
  revokeAfterThen = revocable.revoke;
  const res1 = await produceCegSource({
    id: 'p1',
    version: '1',
    async produce() {
      return revocable.proxy;
    },
  });
  assert.equal(res1.diagnostics.length > 0, true);
  assert.equal(res1.diagnostics[0].code, 'CEG_SOURCE_INVALID');

  const badKeys = new Proxy(validFragment(), {
    ownKeys() {
      throw new Error('boom ownKeys');
    },
  });
  const res2 = await produceCegSource({
    id: 'p2',
    version: '1',
    async produce() {
      return badKeys;
    },
  });
  assert.equal(res2.diagnostics.length > 0, true);
  assert.equal(res2.diagnostics[0].code, 'CEG_SOURCE_INVALID');

  const throwingGetter = {
    get concepts() {
      throw new Error('boom getter');
    },
  };
  const res3 = await produceCegSource({
    id: 'p3',
    version: '1',
    async produce() {
      return throwingGetter;
    },
  });
  assert.equal(res3.diagnostics.length > 0, true);
  assert.equal(res3.diagnostics[0].code, 'CEG_SOURCE_INVALID');

  const nestedRevoked = Proxy.revocable({}, {});
  nestedRevoked.revoke();
  const res4 = await produceCegSource({
    id: 'p4-nested',
    version: '1',
    async produce() {
      return { ...validFragment(), concepts: nestedRevoked.proxy };
    },
  });
  assert.equal(res4.diagnostics.length > 0, true);
  assert.equal(res4.diagnostics[0].code, 'CEG_SOURCE_INVALID');
  assert.equal(res4.diagnostics[0].path, 'source.concepts');

  const nestedFnRevoked = Proxy.revocable(() => {}, {});
  nestedFnRevoked.revoke();
  const res5 = await produceCegSource({
    id: 'p5-nested-fn',
    version: '1',
    async produce() {
      return {
        ...validFragment(),
        concepts: { contract: { label: nestedFnRevoked.proxy } },
      };
    },
  });
  assert.equal(res5.diagnostics.length > 0, true);
  assert.equal(res5.diagnostics[0].code, 'CEG_SOURCE_INVALID');
  assert.equal(res5.diagnostics[0].path, 'source.concepts.contract.label');

  const res6 = await produceCegSource({
    id: 'p6-nested-getter',
    version: '1',
    async produce() {
      return {
        ...validFragment(),
        concepts: {
          contract: {
            get label() {
              throw new Error('boom nested getter');
            },
          },
        },
      };
    },
  });
  assert.equal(res6.diagnostics.length > 0, true);
  assert.equal(res6.diagnostics[0].code, 'CEG_SOURCE_INVALID');
  assert.equal(res6.diagnostics[0].path, 'source.concepts.contract.label');
});

test('produceCegSource survives Object.prototype pollution and prevents TOCTOU prototype fallback on key deletion', async () => {
  await withPollutedAccessors(async () => {
    const res = await produceCegSource({
      id: 'p4',
      version: '1',
      async produce() {
        return validFragment();
      },
    });
    assert.deepEqual(res.diagnostics, []);
    assert.equal(res.source.format, 'ceg-source-1');
  });

  Object.defineProperty(Object.prototype, 'requirements', {
    configurable: true,
    writable: true,
    value: ['leaked-from-prototype'],
  });
  try {
    const res = await produceCegSource({
      id: 'p-toctou',
      version: '1',
      async produce() {
        return {
          get concepts() {
            delete this.requirements;
            return { contract: { label: 'Contract' } };
          },
          evidence: {},
          relations: [],
          bindings: [],
          requirements: ['req'],
        };
      },
    });
    assert.deepEqual(res.diagnostics, []);
    assert.deepEqual(res.source.requirements, []);
  } finally {
    delete Object.prototype.requirements;
  }
});

test('rebuildCegSource rejects revoked Proxy input and throwing getters/traps, respects legitimate Proxy get traps, and ignores inherited keys', () => {
  const revoked = Proxy.revocable({}, {});
  revoked.revoke();
  const res1 = rebuildCegSource(revoked.proxy);
  assert.equal(res1.compilation.ok, false);
  assert.equal(res1.compilation.diagnostics[0].code, 'CEG_SOURCE_INVALID');
  assert.equal(res1.diff, null);

  let sourceReads = 0;
  const throwingInput = {
    get source() {
      sourceReads += 1;
      throw new Error('boom source');
    },
    image: new Uint8Array(),
  };
  const res2 = rebuildCegSource(throwingInput);
  assert.equal(res2.compilation.ok, false);
  assert.equal(res2.compilation.diagnostics[0].code, 'CEG_SOURCE_INVALID');
  assert.equal(res2.diff, null);
  assert.equal(sourceReads, 1);

  let singlePassReads = 0;
  const singlePassInput = {
    get source() {
      singlePassReads += 1;
      return { format: 'nope' };
    },
    image: new Uint8Array(),
  };
  const res3 = rebuildCegSource(singlePassInput);
  assert.equal(res3.compilation.ok, false);
  assert.equal(singlePassReads, 1);

  // Real Proxy with legitimate get trap: must invoke get trap (not bypass via descriptor.value).
  const getCounts = { source: 0, image: 0 };
  const proxyInput = new Proxy(
    { source: { format: 'stale-target' }, image: new Uint8Array() },
    {
      get(target, prop, receiver) {
        if (prop === 'source') {
          getCounts.source += 1;
          return { format: 'custom-from-trap' };
        }
        if (prop === 'image') {
          getCounts.image += 1;
          return Reflect.get(target, prop, receiver);
        }
        return Reflect.get(target, prop, receiver);
      },
    }
  );
  const res4 = rebuildCegSource(proxyInput);
  assert.equal(res4.compilation.ok, false);
  assert.equal(getCounts.source, 1);
  assert.equal(getCounts.image, 1);

  // Real Proxy with throwing get trap: caught and converted to CEG_SOURCE_INVALID.
  let throwingTrapCalls = 0;
  const throwingProxy = new Proxy(
    { source: { format: 'ceg-source-1' }, image: new Uint8Array() },
    {
      get(target, prop, receiver) {
        if (prop === 'source') {
          throwingTrapCalls += 1;
          throw new Error('boom proxy get');
        }
        return Reflect.get(target, prop, receiver);
      },
    }
  );
  const res5 = rebuildCegSource(throwingProxy);
  assert.equal(res5.compilation.ok, false);
  assert.equal(res5.compilation.diagnostics[0].code, 'CEG_SOURCE_INVALID');
  assert.equal(res5.compilation.diagnostics[0].path, 'input.source');
  assert.equal(throwingTrapCalls, 1);

  // Inherited Object.prototype.previous / plan must not be read.
  let protoGetterCalled = false;
  Object.defineProperty(Object.prototype, 'previous', {
    configurable: true,
    get() {
      protoGetterCalled = true;
      return {};
    },
  });
  try {
    const res6 = rebuildCegSource({
      source: { format: 'nope' },
      image: new Uint8Array(),
    });
    assert.equal(res6.compilation.ok, false);
    assert.equal(protoGetterCalled, false);
  } finally {
    delete Object.prototype.previous;
  }
});

test('produceCegSource hardens produced arrays against invalid/throwing/mutating length, sparse holes, and Array.prototype[0] pollution', async () => {
  // Invalid array length (negative, NaN, > uint32 max)
  for (const badLen of [-1, Number.NaN, 0x100000000]) {
    const badLenArr = new Proxy([], {
      get(target, prop, receiver) {
        if (prop === 'length') return badLen;
        return Reflect.get(target, prop, receiver);
      },
    });
    const res = await produceCegSource({
      id: 'p-bad-len',
      version: '1',
      async produce() {
        return { ...validFragment(), requirements: badLenArr };
      },
    });
    assert.equal(res.diagnostics.length > 0, true);
    assert.equal(res.diagnostics[0].code, 'CEG_SOURCE_INVALID');
    assert.equal(res.diagnostics[0].path, 'source.requirements');
  }

  // Throwing array length
  const throwingLenArr = new Proxy([], {
    get(target, prop, receiver) {
      if (prop === 'length') throw new Error('boom length');
      return Reflect.get(target, prop, receiver);
    },
  });
  const throwLenRes = await produceCegSource({
    id: 'p-throw-len',
    version: '1',
    async produce() {
      return { ...validFragment(), requirements: throwingLenArr };
    },
  });
  assert.equal(throwLenRes.diagnostics.length > 0, true);
  assert.equal(throwLenRes.diagnostics[0].code, 'CEG_SOURCE_INVALID');
  assert.equal(throwLenRes.diagnostics[0].path, 'source.requirements');

  // Mutating array length during iteration
  const mutatingArr = ['a', 'b'];
  Object.defineProperty(mutatingArr, 0, {
    enumerable: true,
    configurable: true,
    get() {
      mutatingArr.push('c');
      return 'a';
    },
  });
  const mutRes = await produceCegSource({
    id: 'p-mut-len',
    version: '1',
    async produce() {
      return { ...validFragment(), requirements: mutatingArr };
    },
  });
  assert.equal(mutRes.diagnostics.length > 0, true);
  assert.equal(mutRes.diagnostics[0].code, 'CEG_SOURCE_INVALID');
  assert.equal(mutRes.diagnostics[0].path, 'source.requirements');

  // Sparse hole
  const sparseArr = new Array(2);
  sparseArr[1] = 'second';
  const sparseRes = await produceCegSource({
    id: 'p-sparse',
    version: '1',
    async produce() {
      return { ...validFragment(), requirements: sparseArr };
    },
  });
  assert.equal(sparseRes.diagnostics.length > 0, true);
  assert.equal(sparseRes.diagnostics[0].code, 'CEG_SOURCE_INVALID');
  assert.equal(sparseRes.diagnostics[0].path, 'source.requirements[0]');

  // Array.prototype[0] setter pollution must not be invoked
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
    const arr = ['req-0'];
    Object.defineProperty(arr, 1, {
      enumerable: true,
      configurable: true,
      get() {
        throw new Error('stop after index 0');
      },
    });
    const pollRes = await produceCegSource({
      id: 'p-proto-arr',
      version: '1',
      async produce() {
        return { ...validFragment(), requirements: arr };
      },
    });
    assert.equal(pollRes.diagnostics.length > 0, true);
    assert.equal(pollRes.diagnostics[0].code, 'CEG_SOURCE_INVALID');
    assert.equal(protoSetterCalled, false);
  } finally {
    delete Array.prototype[0];
  }
});

test('produceCegSource honors legitimate Proxy get traps and catches throwing Proxy get traps on produced objects and arrays', async () => {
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
      ...validFragment(),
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
  const okRes = await produceCegSource({
    id: 'p-proxy-ok',
    version: '1',
    async produce() {
      return trappedObj;
    },
  });
  assert.deepEqual(okRes.diagnostics, []);
  assert.equal(objTrapCalls, 1);
  assert.equal(arrTrapCalls, 1);
  assert.equal(okRes.source.concepts.trapped.label, 'Trapped Concept');
  assert.deepEqual(okRes.source.requirements, ['trapped-req']);

  const throwingObj = new Proxy(validFragment(), {
    get(target, prop, receiver) {
      if (prop === 'evidence') {
        throw new Error('boom object proxy get');
      }
      return Reflect.get(target, prop, receiver);
    },
  });
  const throwObjRes = await produceCegSource({
    id: 'p-proxy-throw-obj',
    version: '1',
    async produce() {
      return throwingObj;
    },
  });
  assert.equal(throwObjRes.diagnostics.length > 0, true);
  assert.equal(throwObjRes.diagnostics[0].code, 'CEG_SOURCE_INVALID');
  assert.equal(throwObjRes.diagnostics[0].path, 'source.evidence');

  const throwingArr = new Proxy(['req'], {
    get(target, prop, receiver) {
      if (prop === '0') {
        throw new Error('boom array proxy get');
      }
      return Reflect.get(target, prop, receiver);
    },
  });
  const throwArrRes = await produceCegSource({
    id: 'p-proxy-throw-arr',
    version: '1',
    async produce() {
      return { ...validFragment(), requirements: throwingArr };
    },
  });
  assert.equal(throwArrRes.diagnostics.length > 0, true);
  assert.equal(throwArrRes.diagnostics[0].code, 'CEG_SOURCE_INVALID');
  assert.equal(throwArrRes.diagnostics[0].path, 'source.requirements[0]');
});

test('produceCegSource isolates sibling-getter revocation of a nested function Proxy', async () => {
  const rf = Proxy.revocable(() => {}, {});
  const res = await produceCegSource({
    id: 'p-sibling-fn-revoke',
    version: '1',
    async produce() {
      return {
        concepts: {},
        evidence: {},
        relations: rf.proxy,
        get bindings() {
          rf.revoke();
          return [];
        },
        requirements: [],
      };
    },
  });
  assert.equal(res.diagnostics.length > 0, true);
  assert.equal(res.diagnostics[0].path, 'relations');
});
