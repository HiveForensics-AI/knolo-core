import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import vm from 'node:vm';
import {
  loadExchangeConfig,
  MAX_POLICY_ARRAY_LENGTH,
  MAX_POLICY_STRING_LENGTH,
} from '../dist/config.js';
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

  const throwingProtoProxy = new Proxy(
    { ...validOffer },
    {
      getPrototypeOf() {
        throw new Error('proto boom');
      },
    }
  );
  assert.deepEqual(
    evaluateReceivePolicy(validPolicy, throwingProtoProxy),
    DENIED
  );

  const throwingOwnKeysProxy = new Proxy(['agent-a'], {
    ownKeys() {
      throw new Error('ownKeys boom');
    },
  });
  assert.deepEqual(
    evaluateReceivePolicy(
      { ...validPolicy, senders: throwingOwnKeysProxy },
      validOffer
    ),
    DENIED
  );

  const throwingDescProxy = new Proxy(['agent-a'], {
    getOwnPropertyDescriptor() {
      throw new Error('desc boom');
    },
  });
  assert.deepEqual(
    evaluateReceivePolicy(
      { ...validPolicy, senders: throwingDescProxy },
      validOffer
    ),
    DENIED
  );

  let tagBoomCalls = 0;
  const throwingTagOffer = {
    ...validOffer,
    get [Symbol.toStringTag]() {
      tagBoomCalls += 1;
      throw new Error('tag boom');
    },
  };
  assert.deepEqual(
    evaluateReceivePolicy(validPolicy, throwingTagOffer),
    ALLOWED
  );
  assert.equal(tagBoomCalls, 0);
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

test('evaluateReceivePolicy blocks Proxy length=0 namespace-filter bypass and extra/symbol array keys', () => {
  const lyingNamespaces = new Proxy(['restricted-ns'], {
    get(target, prop, receiver) {
      if (prop === 'length') return 0;
      return Reflect.get(target, prop, receiver);
    },
  });
  assert.deepEqual(
    evaluateReceivePolicy(
      { ...validPolicy, namespaces: lyingNamespaces },
      { ...validOffer, namespace: 'untrusted' }
    ),
    DENIED
  );
  // Same Proxy with matching namespace still enforces the real descriptor length
  assert.deepEqual(
    evaluateReceivePolicy(
      { ...validPolicy, namespaces: lyingNamespaces },
      { ...validOffer, namespace: 'restricted-ns' }
    ),
    ALLOWED
  );

  // Paired case: identical content is allowed as a plain array and denied once annotated
  assert.deepEqual(
    evaluateReceivePolicy({ ...validPolicy, senders: ['agent-a'] }, validOffer),
    ALLOWED
  );
  const annotated = ['agent-a'];
  annotated.note = 'x';
  assert.deepEqual(
    evaluateReceivePolicy({ ...validPolicy, senders: annotated }, validOffer),
    DENIED
  );
  assert.deepEqual(
    evaluateReceivePolicy(
      { ...validPolicy, senders: JSON.parse(JSON.stringify(annotated)) },
      validOffer
    ),
    ALLOWED
  );

  // Extra named property on array
  const extraProp = ['agent-a'];
  extraProp.extra = 'x';
  assert.deepEqual(
    evaluateReceivePolicy({ ...validPolicy, senders: extraProp }, validOffer),
    DENIED
  );

  // Extra symbol key on array
  const symProp = ['agent-a'];
  symProp[Symbol('hidden')] = 'x';
  assert.deepEqual(
    evaluateReceivePolicy({ ...validPolicy, senders: symProp }, validOffer),
    DENIED
  );

  // Non-canonical numeric key on array (extra key fails count check)
  const nonCanonicalExtra = ['agent-a'];
  nonCanonicalExtra['01'] = 'agent-a';
  assert.deepEqual(
    evaluateReceivePolicy(
      { ...validPolicy, senders: nonCanonicalExtra },
      validOffer
    ),
    DENIED
  );

  // Same-count non-canonical numeric key isolates canonical-key check (ownKeys.length === length + 1)
  const nonCanonicalSameCount = new Array(2);
  nonCanonicalSameCount[0] = 'agent-a';
  nonCanonicalSameCount['01'] = 'agent-b';
  assert.equal(
    Reflect.ownKeys(nonCanonicalSameCount).length,
    nonCanonicalSameCount.length + 1
  );
  assert.deepEqual(
    evaluateReceivePolicy(
      { ...validPolicy, senders: nonCanonicalSameCount },
      validOffer
    ),
    DENIED
  );
});

test('evaluateReceivePolicy rejects Symbol.toStringTag forged built-ins without invoking toStringTag getters or failing on Object.prototype pollution', () => {
  // Positive control with the exact same own fields
  assert.deepEqual(
    evaluateReceivePolicy({ ...validPolicy }, { ...validOffer }),
    ALLOWED
  );

  const makeBuiltins = () => [
    new Date(),
    new Map(),
    new Set(),
    /re/,
    new Uint8Array([1]),
    new ArrayBuffer(4),
    new Error('e'),
    Promise.resolve('ok'),
  ];

  for (const builtin of makeBuiltins()) {
    Object.assign(builtin, validPolicy);
    Object.defineProperty(builtin, Symbol.toStringTag, {
      value: 'Object',
      configurable: true,
    });
    assert.deepEqual(evaluateReceivePolicy(builtin, validOffer), DENIED);
  }

  for (const builtin of makeBuiltins()) {
    Object.assign(builtin, validOffer);
    Object.defineProperty(builtin, Symbol.toStringTag, {
      value: 'Object',
      configurable: true,
    });
    assert.deepEqual(evaluateReceivePolicy(validPolicy, builtin), DENIED);
  }

  let tagGetterCalls = 0;
  const taggedPolicy = { ...validPolicy };
  Object.defineProperty(taggedPolicy, Symbol.toStringTag, {
    configurable: true,
    get() {
      tagGetterCalls += 1;
      return 'Object';
    },
  });
  const taggedOffer = { ...validOffer };
  Object.defineProperty(taggedOffer, Symbol.toStringTag, {
    configurable: true,
    get() {
      tagGetterCalls += 1;
      return 'Object';
    },
  });
  assert.deepEqual(evaluateReceivePolicy(taggedPolicy, taggedOffer), ALLOWED);
  assert.equal(tagGetterCalls, 0);

  // Null-prototype records are accepted
  const nullPolicy = Object.assign(Object.create(null), validPolicy);
  const nullOffer = Object.assign(Object.create(null), validOffer);
  assert.deepEqual(evaluateReceivePolicy(nullPolicy, nullOffer), ALLOWED);

  // Polluting Object.prototype[Symbol.toStringTag] does not DoS valid inputs
  try {
    Object.defineProperty(Object.prototype, Symbol.toStringTag, {
      value: 'Polluted',
      configurable: true,
      writable: true,
    });
    assert.deepEqual(evaluateReceivePolicy(validPolicy, validOffer), ALLOWED);
  } finally {
    delete Object.prototype[Symbol.toStringTag];
  }
});

test('evaluateReceivePolicy pre-captures array descriptors before running index getters (anti-TOCTOU)', () => {
  const senders = new Array(2);
  Object.defineProperty(senders, 0, {
    enumerable: true,
    configurable: true,
    get() {
      senders[1] = 'attacker';
      return 'trusted-a';
    },
  });
  senders[1] = 'trusted-b';

  assert.deepEqual(
    evaluateReceivePolicy(
      { ...validPolicy, senders },
      { ...validOffer, sender: 'attacker' }
    ),
    DENIED
  );
  assert.deepEqual(
    evaluateReceivePolicy(
      {
        ...validPolicy,
        senders: (() => {
          const list = new Array(2);
          Object.defineProperty(list, 0, {
            enumerable: true,
            configurable: true,
            get() {
              list[1] = 'attacker';
              return 'trusted-a';
            },
          });
          list[1] = 'trusted-b';
          return list;
        })(),
      },
      { ...validOffer, sender: 'trusted-b' }
    ),
    ALLOWED
  );
});

test('evaluateReceivePolicy rejects non-enumerable own properties on policy, offer, and policy arrays', () => {
  const nonEnumPolicy = { ...validPolicy };
  Object.defineProperty(nonEnumPolicy, 'maxBytes', {
    value: 1024,
    enumerable: false,
    configurable: true,
    writable: true,
  });
  assert.deepEqual(evaluateReceivePolicy(nonEnumPolicy, validOffer), DENIED);

  const nonEnumOffer = { ...validOffer };
  Object.defineProperty(nonEnumOffer, 'sender', {
    value: 'agent-a',
    enumerable: false,
    configurable: true,
    writable: true,
  });
  assert.deepEqual(evaluateReceivePolicy(validPolicy, nonEnumOffer), DENIED);

  const nonEnumSenders = ['agent-a'];
  Object.defineProperty(nonEnumSenders, 0, {
    value: 'agent-a',
    enumerable: false,
    configurable: true,
    writable: true,
  });
  assert.deepEqual(
    evaluateReceivePolicy(
      { ...validPolicy, senders: nonEnumSenders },
      validOffer
    ),
    DENIED
  );

  // Also resist Object.prototype.enumerable pollution
  const nullDesc = (obj) => Object.assign(Object.create(null), obj);
  try {
    Object.defineProperty(
      Object.prototype,
      'enumerable',
      nullDesc({ value: true, configurable: true, writable: true })
    );
    assert.deepEqual(evaluateReceivePolicy(nonEnumPolicy, validOffer), DENIED);
    assert.deepEqual(
      evaluateReceivePolicy(
        { ...validPolicy, senders: nonEnumSenders },
        validOffer
      ),
      DENIED
    );
  } finally {
    delete Object.prototype.enumerable;
  }
});

test('evaluateReceivePolicy accepts cross-realm records, class instances, frozen records, and null-prototype records independently', () => {
  // Cross-realm policy with host offer
  const foreignPolicy = vm.runInNewContext(`({
    senders: ['agent-a'],
    kinds: ['knowledge-image'],
    maxBytes: 1024,
    namespaces: ['contracts'],
  })`);
  assert.deepEqual(evaluateReceivePolicy(foreignPolicy, validOffer), ALLOWED);

  // Host policy with cross-realm offer
  const foreignOffer = vm.runInNewContext(`({
    sender: 'agent-a',
    artifactKind: 'knowledge-image',
    sizeBytes: 128,
    namespace: 'contracts',
  })`);
  assert.deepEqual(evaluateReceivePolicy(validPolicy, foreignOffer), ALLOWED);

  // Both cross-realm
  assert.deepEqual(evaluateReceivePolicy(foreignPolicy, foreignOffer), ALLOWED);

  // Cross-realm built-in carrying valid own fields is still rejected
  const foreignDateOffer = vm.runInNewContext(`
    const d = new Date();
    Object.assign(d, {
      sender: 'agent-a',
      artifactKind: 'knowledge-image',
      sizeBytes: 128,
      namespace: 'contracts',
    });
    d;
  `);
  assert.deepEqual(
    evaluateReceivePolicy(validPolicy, foreignDateOffer),
    DENIED
  );

  // Ordinary class instances carrying valid own enumerable data fields
  class PolicyRecord {
    constructor() {
      this.senders = ['agent-a'];
      this.kinds = ['knowledge-image'];
      this.maxBytes = 1024;
      this.namespaces = ['contracts'];
    }
  }
  class OfferRecord {
    constructor() {
      this.sender = 'agent-a';
      this.artifactKind = 'knowledge-image';
      this.sizeBytes = 128;
      this.namespace = 'contracts';
    }
  }
  assert.deepEqual(
    evaluateReceivePolicy(new PolicyRecord(), validOffer),
    ALLOWED
  );
  assert.deepEqual(
    evaluateReceivePolicy(validPolicy, new OfferRecord()),
    ALLOWED
  );

  // Frozen and null-prototype records independently
  const frozenPolicy = Object.freeze({
    senders: Object.freeze(['agent-a']),
    kinds: Object.freeze(['knowledge-image']),
    maxBytes: 1024,
    namespaces: Object.freeze(['contracts']),
  });
  const frozenOffer = Object.freeze({ ...validOffer });
  const nullPolicy = Object.assign(Object.create(null), validPolicy);
  const nullOffer = Object.assign(Object.create(null), validOffer);

  assert.deepEqual(evaluateReceivePolicy(frozenPolicy, validOffer), ALLOWED);
  assert.deepEqual(evaluateReceivePolicy(validPolicy, frozenOffer), ALLOWED);
  assert.deepEqual(evaluateReceivePolicy(nullPolicy, validOffer), ALLOWED);
  assert.deepEqual(evaluateReceivePolicy(validPolicy, nullOffer), ALLOWED);
});

test('evaluateReceivePolicy captures all three policy array descriptor sets before invoking any array getter (cross-list TOCTOU)', () => {
  const kinds = ['knowledge-image'];
  const namespaces = ['contracts'];
  const senders = new Array(1);
  Object.defineProperty(senders, 0, {
    enumerable: true,
    configurable: true,
    get() {
      // Attempt to widen kinds and namespaces while senders[0] runs
      kinds[0] = 'evil-kind';
      namespaces[0] = 'untrusted';
      return 'agent-a';
    },
  });

  // Offer trying to exploit the mutated kinds/namespaces must be DENIED
  assert.deepEqual(
    evaluateReceivePolicy(
      { senders, kinds, maxBytes: 1024, namespaces },
      { ...validOffer, artifactKind: 'evil-kind', namespace: 'untrusted' }
    ),
    DENIED
  );

  // Fresh fixture: offer matching the pre-mutation values is ALLOWED
  const kinds2 = ['knowledge-image'];
  const namespaces2 = ['contracts'];
  const senders2 = new Array(1);
  Object.defineProperty(senders2, 0, {
    enumerable: true,
    configurable: true,
    get() {
      kinds2[0] = 'evil-kind';
      namespaces2[0] = 'untrusted';
      return 'agent-a';
    },
  });
  assert.deepEqual(
    evaluateReceivePolicy(
      {
        senders: senders2,
        kinds: kinds2,
        maxBytes: 1024,
        namespaces: namespaces2,
      },
      validOffer
    ),
    ALLOWED
  );
});

test('loadExchangeConfig and evaluateReceivePolicy enforce identical shared array-length and string-length boundaries', () => {
  const tmpDir = fs.mkdtempSync(
    path.join(os.tmpdir(), 'knolo-exchange-bounds-')
  );
  try {
    const writeConfig = (name, senders, namespaces) => {
      const cfgPath = path.join(tmpDir, name);
      const raw = {
        identity: {
          principal: 'agent-b',
          keyId: 'key-b',
          privateKeyPath: './priv.pem',
          keyringPath: './keyring.json',
        },
        listen: '127.0.0.1:8443',
        tls: { cert: './cert.pem', key: './key.pem' },
        store: './store',
        peers: {},
        policy: {
          adopt: 'deny',
          receive: {
            senders,
            kinds: ['knowledge-image'],
            maxBytes: 1024,
            namespaces,
          },
        },
      };
      fs.writeFileSync(cfgPath, JSON.stringify(raw), 'utf8');
      return cfgPath;
    };

    const sendersMax = Array.from(
      { length: MAX_POLICY_ARRAY_LENGTH },
      (_, i) => (i === 0 ? 'agent-a' : `sender-${i}`)
    );
    const sendersOver = [...sendersMax, 'sender-overflow'];

    const nsMaxLen = 'n'.repeat(MAX_POLICY_STRING_LENGTH);
    const nsOverLen = 'n'.repeat(MAX_POLICY_STRING_LENGTH + 1);

    const nsMaxCount = Array.from(
      { length: MAX_POLICY_ARRAY_LENGTH },
      (_, i) => (i === 0 ? 'contracts' : `ns-${i}`)
    );
    const nsOverCount = [...nsMaxCount, 'ns-overflow'];

    // 1. Dense 10,000 senders: loader accepts AND evaluator allows matching offer
    const loadedSendersMax = loadExchangeConfig(
      writeConfig('senders-max.json', sendersMax, ['contracts'])
    );
    assert.deepEqual(
      evaluateReceivePolicy(loadedSendersMax.policy.receive, validOffer),
      ALLOWED
    );

    // 2. Dense 10,001 senders: loader throws field-specific error AND evaluator denies
    assert.throws(
      () =>
        loadExchangeConfig(
          writeConfig('senders-over.json', sendersOver, ['contracts'])
        ),
      /policy\.receive\.senders exceeds maximum length/
    );
    assert.deepEqual(
      evaluateReceivePolicy(
        { ...validPolicy, senders: sendersOver },
        validOffer
      ),
      DENIED
    );

    // 3. Contract values pinned independently of the exported constants
    assert.equal(MAX_POLICY_ARRAY_LENGTH, 10000);
    assert.equal(MAX_POLICY_STRING_LENGTH, 4096);

    // 4. Loader follows the Core V1 namespace grammar (1..128 ASCII)
    const ns128 = 'a'.repeat(128);
    const ns129 = 'a'.repeat(129);
    const loadedNs128 = loadExchangeConfig(
      writeConfig('ns-128.json', ['agent-a'], ['contracts', ns128])
    );
    assert.deepEqual(
      evaluateReceivePolicy(loadedNs128.policy.receive, {
        ...validOffer,
        namespace: ns128,
      }),
      ALLOWED
    );
    assert.deepEqual(
      loadExchangeConfig(
        writeConfig('ns-grammar-ok.json', ['agent-a'], ['a1.b_c:d-e', 'Z'])
      ).policy.receive.namespaces,
      ['a1.b_c:d-e', 'Z']
    );
    for (const [name, list] of [
      ['ns-129.json', [ns129]],
      ['ns-initial.json', ['-contracts']],
      ['ns-initial-dot.json', ['.contracts']],
      ['ns-space.json', ['con tracts']],
      ['ns-non-ascii.json', ['contrats\u00e9']],
      ['ns-mixed.json', ['contracts', ns129]],
      ['ns-4096.json', ['contracts', nsMaxLen]],
    ]) {
      assert.throws(
        () => loadExchangeConfig(writeConfig(name, ['agent-a'], list)),
        /policy\.receive\.namespaces entry must match the Core V1 namespace grammar/,
        name
      );
    }
    assert.throws(
      () =>
        loadExchangeConfig(
          writeConfig('ns-overlen.json', ['agent-a'], ['contracts', nsOverLen])
        ),
      /policy\.receive\.namespaces entry exceeds maximum length/
    );

    // Direct evaluator keeps the generic 4,096 / 4,097 string bound
    assert.deepEqual(
      evaluateReceivePolicy(
        { ...validPolicy, namespaces: ['contracts', nsMaxLen] },
        { ...validOffer, namespace: nsMaxLen }
      ),
      ALLOWED
    );
    assert.deepEqual(
      evaluateReceivePolicy(
        { ...validPolicy, namespaces: ['contracts', nsOverLen] },
        validOffer
      ),
      DENIED
    );

    // 5. Dense 10,000 vs 10,001 namespaces
    const loadedNsMaxCount = loadExchangeConfig(
      writeConfig('ns-maxcount.json', ['agent-a'], nsMaxCount)
    );
    assert.deepEqual(
      evaluateReceivePolicy(loadedNsMaxCount.policy.receive, validOffer),
      ALLOWED
    );
    assert.throws(
      () =>
        loadExchangeConfig(
          writeConfig('ns-overcount.json', ['agent-a'], nsOverCount)
        ),
      /policy\.receive\.namespaces exceeds maximum length/
    );
    assert.deepEqual(
      evaluateReceivePolicy(
        { ...validPolicy, namespaces: nsOverCount },
        validOffer
      ),
      DENIED
    );
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
