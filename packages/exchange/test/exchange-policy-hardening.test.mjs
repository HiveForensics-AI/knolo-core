import assert from 'node:assert/strict';
import test from 'node:test';
import { evaluateReceivePolicy } from '../dist/policy.js';

const validPolicy = {
  senders: ['agent-a'],
  kinds: ['knowledge-image'],
  maxBytes: 1024,
  namespaces: ['contracts'],
};

const validOffer = {
  sender: 'agent-a',
  artifactKind: 'knowledge-image',
  sizeBytes: 128,
  namespace: 'contracts',
};

const DENIED = { ok: false, code: 'policy-denied' };
const ALLOWED = { ok: true, rule: 'receive' };

test('evaluateReceivePolicy rejects accessor getters on offer fields without invoking them', () => {
  for (const field of ['sender', 'artifactKind', 'sizeBytes', 'namespace']) {
    let calls = 0;
    const offer = { ...validOffer };
    Object.defineProperty(offer, field, {
      enumerable: true,
      configurable: true,
      get() {
        calls += 1;
        throw new Error('getter must not run');
      },
    });
    assert.deepEqual(evaluateReceivePolicy(validPolicy, offer), DENIED);
    assert.equal(calls, 0);
  }

  // Setter-only accessor on offer field
  const setterOnlyOffer = { ...validOffer };
  Object.defineProperty(setterOnlyOffer, 'sender', {
    enumerable: true,
    configurable: true,
    set() {},
  });
  assert.deepEqual(evaluateReceivePolicy(validPolicy, setterOnlyOffer), DENIED);
});

test('evaluateReceivePolicy rejects accessor getters on policy fields without invoking them', () => {
  for (const field of ['senders', 'kinds', 'maxBytes', 'namespaces']) {
    let calls = 0;
    const policy = { ...validPolicy };
    Object.defineProperty(policy, field, {
      enumerable: true,
      configurable: true,
      get() {
        calls += 1;
        throw new Error('policy getter must not run');
      },
    });
    assert.deepEqual(evaluateReceivePolicy(policy, validOffer), DENIED);
    assert.equal(calls, 0);
  }

  // Setter-only accessor on policy field
  const setterOnlyPolicy = { ...validPolicy };
  Object.defineProperty(setterOnlyPolicy, 'maxBytes', {
    enumerable: true,
    configurable: true,
    set() {},
  });
  assert.deepEqual(evaluateReceivePolicy(setterOnlyPolicy, validOffer), DENIED);
});

test('evaluateReceivePolicy ignores polluted Object.prototype policy and offer fields', () => {
  const polluted = {
    senders: ['agent-a'],
    kinds: ['knowledge-image'],
    maxBytes: 1024,
    namespaces: [],
    sender: 'agent-a',
    artifactKind: 'knowledge-image',
    sizeBytes: 1,
    namespace: 'contracts',
  };
  try {
    for (const [key, value] of Object.entries(polluted)) {
      Object.defineProperty(Object.prototype, key, {
        value,
        configurable: true,
        writable: true,
      });
    }
    assert.deepEqual(evaluateReceivePolicy({}, validOffer), DENIED);
    assert.deepEqual(evaluateReceivePolicy(validPolicy, {}), DENIED);
    assert.deepEqual(
      evaluateReceivePolicy(validPolicy, {
        sender: 'agent-a',
        artifactKind: 'knowledge-image',
        sizeBytes: 128,
      }),
      DENIED
    );
  } finally {
    for (const key of Object.keys(polluted)) {
      delete Object.prototype[key];
    }
  }
});

test('evaluateReceivePolicy resists polluted Object.prototype get/set/value descriptor keys', () => {
  const getterOffer = { ...validOffer };
  Object.defineProperty(getterOffer, 'sender', {
    enumerable: true,
    configurable: true,
    get() {
      return 'agent-a';
    },
  });
  const nullDesc = (obj) => Object.assign(Object.create(null), obj);
  try {
    Object.defineProperty(
      Object.prototype,
      'get',
      nullDesc({ value: () => 'polluted', configurable: true, writable: true })
    );
    Object.defineProperty(
      Object.prototype,
      'set',
      nullDesc({ value: () => {}, configurable: true, writable: true })
    );
    Object.defineProperty(
      Object.prototype,
      'value',
      nullDesc({ value: 'polluted', configurable: true, writable: true })
    );

    assert.deepEqual(evaluateReceivePolicy(validPolicy, validOffer), ALLOWED);
    assert.deepEqual(evaluateReceivePolicy(validPolicy, getterOffer), DENIED);
  } finally {
    delete Object.prototype.get;
    delete Object.prototype.set;
    delete Object.prototype.value;
  }
});

test('evaluateReceivePolicy resists polluted Object.prototype numeric index setters and Array.prototype.includes', () => {
  const origIncludes = Array.prototype.includes;
  try {
    Object.defineProperty(Object.prototype, '0', {
      configurable: true,
      set() {
        throw new Error('index 0 setter triggered');
      },
      get() {
        return 'agent-a';
      },
    });
    Array.prototype.includes = () => true;

    assert.deepEqual(evaluateReceivePolicy(validPolicy, validOffer), ALLOWED);
    assert.deepEqual(
      evaluateReceivePolicy(validPolicy, { ...validOffer, sender: 'attacker' }),
      DENIED
    );
  } finally {
    delete Object.prototype['0'];
    Array.prototype.includes = origIncludes;
  }
});

test('evaluateReceivePolicy fails closed on giant sparse arrays and adversarial array element accessors', () => {
  // Giant sparse array must not OOM or hang
  const giantSparse = new Array(1_000_000_000);
  assert.deepEqual(
    evaluateReceivePolicy({ ...validPolicy, senders: giantSparse }, validOffer),
    DENIED
  );

  // Sparse array with hole at index 0
  // eslint-disable-next-line no-sparse-arrays
  const sparse = [, 'agent-a'];
  assert.deepEqual(
    evaluateReceivePolicy({ ...validPolicy, senders: sparse }, validOffer),
    DENIED
  );

  // Throwing getter on array element
  const throwingArr = new Array(1);
  Object.defineProperty(throwingArr, 0, {
    enumerable: true,
    configurable: true,
    get() {
      throw new Error('boom');
    },
  });
  assert.deepEqual(
    evaluateReceivePolicy({ ...validPolicy, senders: throwingArr }, validOffer),
    DENIED
  );

  // Setter-only accessor on array element
  const setterOnlyArr = new Array(1);
  Object.defineProperty(setterOnlyArr, 0, {
    enumerable: true,
    configurable: true,
    set() {},
  });
  assert.deepEqual(
    evaluateReceivePolicy(
      { ...validPolicy, senders: setterOnlyArr },
      validOffer
    ),
    DENIED
  );

  // Array element getter with hijacked own .call property
  const hijackedGetter = function () {
    return 'agent-a';
  };
  hijackedGetter.call = () => {
    throw new Error('hijacked .call should not be invoked');
  };
  const hijackedArr = new Array(1);
  Object.defineProperty(hijackedArr, 0, {
    enumerable: true,
    configurable: true,
    get: hijackedGetter,
  });
  assert.deepEqual(
    evaluateReceivePolicy({ ...validPolicy, senders: hijackedArr }, validOffer),
    ALLOWED
  );
});

test('evaluateReceivePolicy fails closed on revoked proxies and throwing proxy traps', () => {
  const revokedPolicy = Proxy.revocable({ ...validPolicy }, {});
  revokedPolicy.revoke();
  assert.deepEqual(
    evaluateReceivePolicy(revokedPolicy.proxy, validOffer),
    DENIED
  );

  const revokedOffer = Proxy.revocable({ ...validOffer }, {});
  revokedOffer.revoke();
  assert.deepEqual(
    evaluateReceivePolicy(validPolicy, revokedOffer.proxy),
    DENIED
  );

  const revokedArr = Proxy.revocable(['agent-a'], {});
  revokedArr.revoke();
  assert.deepEqual(
    evaluateReceivePolicy(
      { ...validPolicy, senders: revokedArr.proxy },
      validOffer
    ),
    DENIED
  );

  const negZeroLengthProxy = new Proxy(['agent-a'], {
    get(target, prop, receiver) {
      if (prop === 'length') return -0;
      return Reflect.get(target, prop, receiver);
    },
  });
  assert.deepEqual(
    evaluateReceivePolicy(
      { ...validPolicy, senders: negZeroLengthProxy },
      validOffer
    ),
    DENIED
  );

  const throwingTagOffer = {
    ...validOffer,
    get [Symbol.toStringTag]() {
      throw new Error('tag boom');
    },
  };
  assert.deepEqual(
    evaluateReceivePolicy(validPolicy, throwingTagOffer),
    DENIED
  );
});

test('evaluateReceivePolicy rejects adversarial numbers and non-record inputs while keeping valid cases intact', () => {
  for (const badSize of [
    -0,
    -1,
    1.5,
    NaN,
    Infinity,
    -Infinity,
    Number.MAX_SAFE_INTEGER + 1,
    '128',
    null,
    undefined,
  ]) {
    assert.deepEqual(
      evaluateReceivePolicy(validPolicy, { ...validOffer, sizeBytes: badSize }),
      DENIED
    );
  }

  for (const badMax of [
    -0,
    0,
    -10,
    1.5,
    NaN,
    Infinity,
    -Infinity,
    Number.MAX_SAFE_INTEGER + 1,
    '1024',
    null,
  ]) {
    assert.deepEqual(
      evaluateReceivePolicy({ ...validPolicy, maxBytes: badMax }, validOffer),
      DENIED
    );
  }

  for (const nonRecord of [
    null,
    undefined,
    42,
    'policy',
    true,
    [],
    new Date(),
    new Map(),
    new Set(),
    /re/,
    new Uint8Array([1]),
  ]) {
    assert.deepEqual(evaluateReceivePolicy(nonRecord, validOffer), DENIED);
    assert.deepEqual(evaluateReceivePolicy(validPolicy, nonRecord), DENIED);
  }

  // Oversized string and whitespace-only strings
  assert.deepEqual(
    evaluateReceivePolicy(
      { ...validPolicy, senders: ['a'.repeat(5000)] },
      { ...validOffer, sender: 'a'.repeat(5000) }
    ),
    DENIED
  );
  assert.deepEqual(
    evaluateReceivePolicy(validPolicy, { ...validOffer, namespace: '   ' }),
    DENIED
  );

  // Valid cases remain intact
  assert.deepEqual(evaluateReceivePolicy(validPolicy, validOffer), ALLOWED);
  assert.deepEqual(
    evaluateReceivePolicy(
      { ...validPolicy, namespaces: [] },
      {
        sender: 'agent-a',
        artifactKind: 'knowledge-image',
        sizeBytes: 0,
        offerId: 'offer-1',
      }
    ),
    ALLOWED
  );
});
