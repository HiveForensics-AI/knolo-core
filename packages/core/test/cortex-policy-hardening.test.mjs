import assert from 'node:assert/strict';
import test from 'node:test';
import v8 from 'node:v8';
import vm from 'node:vm';
import { CortexError } from '../dist/cortex/errors.js';
import {
  CORTEX_DEFAULT_POLICY,
  normalizeCortexQuestion,
  resolveCortexPolicy,
  validateCortexPolicy,
} from '../dist/cortex/policy.js';

const isPolicyInvalid = (err) =>
  err instanceof CortexError && err.code === 'CORTEX_POLICY_INVALID';

test('resolveCortexPolicy and validateCortexPolicy resist Object.prototype policy pollution', () => {
  const polluted = {
    maxRounds: 8,
    maxCandidatesPerRound: 200,
    maxEvidenceInAnswer: 32,
    requireCitations: false,
    allowSemanticRerank: true,
    allowAbstain: false,
  };
  try {
    for (const [key, value] of Object.entries(polluted)) {
      Object.defineProperty(Object.prototype, key, {
        value,
        configurable: true,
        writable: true,
      });
    }
    assert.deepEqual(resolveCortexPolicy({}), CORTEX_DEFAULT_POLICY);
    assert.deepEqual(resolveCortexPolicy(), CORTEX_DEFAULT_POLICY);
    assert.throws(() => validateCortexPolicy({}), isPolicyInvalid);
  } finally {
    for (const key of Object.keys(polluted)) {
      delete Object.prototype[key];
    }
  }
});

test('resolveCortexPolicy and validateCortexPolicy resist polluted Object.prototype get/set/value descriptor keys', () => {
  const withGetter = {};
  Object.defineProperty(withGetter, 'maxRounds', {
    enumerable: true,
    configurable: true,
    get() {
      return 2;
    },
  });
  const nullDesc = (obj) => Object.assign(Object.create(null), obj);
  try {
    Object.defineProperty(
      Object.prototype,
      'get',
      nullDesc({ value: () => 1, configurable: true, writable: true })
    );
    Object.defineProperty(
      Object.prototype,
      'set',
      nullDesc({ value: () => {}, configurable: true, writable: true })
    );
    Object.defineProperty(
      Object.prototype,
      'value',
      nullDesc({ value: 1, configurable: true, writable: true })
    );

    const resolved = resolveCortexPolicy({ maxRounds: 2, allowAbstain: false });
    assert.equal(resolved.maxRounds, 2);
    assert.equal(resolved.allowAbstain, false);
    assert.deepEqual(validateCortexPolicy(resolved), resolved);
    assert.throws(() => resolveCortexPolicy(withGetter), isPolicyInvalid);
  } finally {
    delete Object.prototype.get;
    delete Object.prototype.set;
    delete Object.prototype.value;
  }
});

test('resolveCortexPolicy and validateCortexPolicy reject getters and setter-only accessors without invoking them', () => {
  for (const field of [
    'maxRounds',
    'maxCandidatesPerRound',
    'maxEvidenceInAnswer',
    'requireCitations',
    'allowSemanticRerank',
    'allowAbstain',
  ]) {
    let calls = 0;
    const partial = {};
    Object.defineProperty(partial, field, {
      enumerable: true,
      configurable: true,
      get() {
        calls += 1;
        throw new Error('getter must not execute');
      },
    });
    assert.throws(
      () => resolveCortexPolicy(partial),
      (err) => isPolicyInvalid(err) && err.path === field
    );
    assert.equal(calls, 0);

    const full = { ...CORTEX_DEFAULT_POLICY };
    Object.defineProperty(full, field, {
      enumerable: true,
      configurable: true,
      get() {
        calls += 1;
        return CORTEX_DEFAULT_POLICY[field];
      },
    });
    assert.throws(
      () => validateCortexPolicy(full),
      (err) => isPolicyInvalid(err) && err.path === field
    );
    assert.equal(calls, 0);

    const setterOnly = {};
    Object.defineProperty(setterOnly, field, {
      enumerable: true,
      configurable: true,
      set() {},
    });
    assert.throws(
      () => resolveCortexPolicy(setterOnly),
      (err) => isPolicyInvalid(err) && err.path === field
    );
  }
});

test('resolveCortexPolicy and validateCortexPolicy reject non-enumerable unknown keys and symbol keys', () => {
  const hiddenExtra = {};
  Object.defineProperty(hiddenExtra, 'extra', {
    value: 1,
    enumerable: false,
    configurable: true,
  });
  assert.throws(
    () => resolveCortexPolicy(hiddenExtra),
    (err) => isPolicyInvalid(err) && err.path === 'extra'
  );

  const hiddenExtraFull = { ...CORTEX_DEFAULT_POLICY };
  Object.defineProperty(hiddenExtraFull, 'extra', {
    value: 1,
    enumerable: false,
    configurable: true,
  });
  assert.throws(
    () => validateCortexPolicy(hiddenExtraFull),
    (err) => isPolicyInvalid(err) && err.path === 'extra'
  );

  const withSymbol = { [Symbol('policy')]: true };
  assert.throws(() => resolveCortexPolicy(withSymbol), isPolicyInvalid);
  assert.throws(
    () => validateCortexPolicy({ ...CORTEX_DEFAULT_POLICY, [Symbol('k')]: 1 }),
    isPolicyInvalid
  );
});

test('resolveCortexPolicy and validateCortexPolicy fail closed with CortexError on revoked or throwing proxies', () => {
  const revoked = Proxy.revocable({ maxRounds: 2 }, {});
  revoked.revoke();
  assert.throws(() => resolveCortexPolicy(revoked.proxy), isPolicyInvalid);
  assert.throws(() => validateCortexPolicy(revoked.proxy), isPolicyInvalid);

  const throwingTag = {
    get [Symbol.toStringTag]() {
      throw new Error('tag boom');
    },
  };
  assert.throws(() => resolveCortexPolicy(throwingTag), isPolicyInvalid);
  assert.throws(() => validateCortexPolicy(throwingTag), isPolicyInvalid);

  const throwingOwnKeys = new Proxy(
    {},
    {
      ownKeys() {
        throw new Error('ownKeys boom');
      },
    }
  );
  assert.throws(() => resolveCortexPolicy(throwingOwnKeys), isPolicyInvalid);

  const throwingDesc = new Proxy(
    { maxRounds: 2 },
    {
      getOwnPropertyDescriptor() {
        throw new Error('descriptor boom');
      },
    }
  );
  assert.throws(() => resolveCortexPolicy(throwingDesc), isPolicyInvalid);
});

test('resolveCortexPolicy and validateCortexPolicy reject non-object inputs and adversarial numbers/booleans', () => {
  for (const bad of [
    null,
    0,
    42,
    'policy',
    true,
    false,
    Symbol('x'),
    10n,
    () => {},
    [],
    new Date(),
    new Map(),
    new Set(),
  ]) {
    assert.throws(() => resolveCortexPolicy(bad), isPolicyInvalid);
    assert.throws(() => validateCortexPolicy(bad), isPolicyInvalid);
  }

  // undefined still resolves to defaults
  assert.deepEqual(resolveCortexPolicy(undefined), CORTEX_DEFAULT_POLICY);

  for (const badNum of [
    -0,
    0,
    -1,
    1.5,
    NaN,
    Infinity,
    -Infinity,
    Number.MAX_SAFE_INTEGER + 1,
    '4',
    true,
  ]) {
    assert.throws(
      () => resolveCortexPolicy({ maxRounds: badNum }),
      (err) => isPolicyInvalid(err) && err.path === 'maxRounds'
    );
    assert.throws(
      () => resolveCortexPolicy({ maxCandidatesPerRound: badNum }),
      (err) => isPolicyInvalid(err) && err.path === 'maxCandidatesPerRound'
    );
    assert.throws(
      () => resolveCortexPolicy({ maxEvidenceInAnswer: badNum }),
      (err) => isPolicyInvalid(err) && err.path === 'maxEvidenceInAnswer'
    );
  }

  assert.throws(
    () => resolveCortexPolicy({ maxRounds: 9 }),
    (err) => isPolicyInvalid(err) && err.path === 'maxRounds'
  );
  assert.throws(
    () => resolveCortexPolicy({ maxCandidatesPerRound: 201 }),
    (err) => isPolicyInvalid(err) && err.path === 'maxCandidatesPerRound'
  );
  assert.throws(
    () => resolveCortexPolicy({ maxEvidenceInAnswer: 33 }),
    (err) => isPolicyInvalid(err) && err.path === 'maxEvidenceInAnswer'
  );

  for (const badBool of [0, 1, 'true', 'false', null, {}]) {
    assert.throws(
      () => resolveCortexPolicy({ requireCitations: badBool }),
      (err) => isPolicyInvalid(err) && err.path === 'requireCitations'
    );
  }
});

test('normalizeCortexQuestion fails closed on non-strings, whitespace DoS, and prototype pollution while keeping valid inputs intact', () => {
  for (const bad of [null, undefined, 123, {}, [], true, Symbol('q')]) {
    assert.throws(
      () => normalizeCortexQuestion(bad),
      (err) => isPolicyInvalid(err) && err.path === 'question'
    );
  }

  assert.throws(
    () => normalizeCortexQuestion('   \n\t  '),
    (err) => isPolicyInvalid(err) && err.path === 'question'
  );
  assert.throws(
    () => normalizeCortexQuestion('a'.repeat(4001)),
    (err) => isPolicyInvalid(err) && err.path === 'question'
  );
  // Raw whitespace DoS (> 65536 chars) rejected immediately
  assert.throws(
    () => normalizeCortexQuestion(' '.repeat(70_000) + 'a'),
    (err) => isPolicyInvalid(err) && err.path === 'question'
  );

  const origTrim = String.prototype.trim;
  const origReplace = String.prototype.replace;
  try {
    String.prototype.trim = () => 'hijacked';
    String.prototype.replace = () => 'hijacked';
    assert.equal(
      normalizeCortexQuestion('  hello\n\t  world  '),
      'hello world'
    );
  } finally {
    String.prototype.trim = origTrim;
    String.prototype.replace = origReplace;
  }
});

test('resolveCortexPolicy and validateCortexPolicy reject non-enumerable allowed fields and Proxy-hidden allowed fields', () => {
  const nonEnum = {};
  Object.defineProperty(nonEnum, 'maxRounds', {
    value: 2,
    enumerable: false,
    configurable: true,
    writable: true,
  });
  assert.throws(() => resolveCortexPolicy(nonEnum), isPolicyInvalid);
  assert.throws(
    () =>
      validateCortexPolicy(
        Object.defineProperty({ ...CORTEX_DEFAULT_POLICY }, 'maxRounds', {
          value: 4,
          enumerable: false,
          configurable: true,
          writable: true,
        })
      ),
    isPolicyInvalid
  );

  // Resist Object.prototype.enumerable pollution
  const nullDesc = (obj) => Object.assign(Object.create(null), obj);
  try {
    Object.defineProperty(
      Object.prototype,
      'enumerable',
      nullDesc({ value: true, configurable: true, writable: true })
    );
    assert.throws(() => resolveCortexPolicy(nonEnum), isPolicyInvalid);
  } finally {
    delete Object.prototype.enumerable;
  }

  // Proxy whose ownKeys omits an allowed key: use otherwise-valid fixtures so
  // the error unambiguously proves ownKeys/descriptor discrepancy detection.
  let partialDescReads = 0;
  const hidingPartialProxy = new Proxy(
    { maxRounds: 3 },
    {
      ownKeys() {
        return [];
      },
      getOwnPropertyDescriptor(target, prop) {
        partialDescReads += 1;
        return Reflect.getOwnPropertyDescriptor(target, prop);
      },
    }
  );
  assert.throws(
    () => resolveCortexPolicy(hidingPartialProxy),
    (err) =>
      isPolicyInvalid(err) &&
      err.path === 'maxRounds' &&
      err.message === 'Hidden policy field: maxRounds.'
  );
  assert.ok(partialDescReads >= 1);

  let fullDescReads = 0;
  const hidingFullProxy = new Proxy(
    { ...CORTEX_DEFAULT_POLICY, maxRounds: 3 },
    {
      ownKeys(target) {
        return Reflect.ownKeys(target).filter((k) => k !== 'maxRounds');
      },
      getOwnPropertyDescriptor(target, prop) {
        fullDescReads += 1;
        return Reflect.getOwnPropertyDescriptor(target, prop);
      },
    }
  );
  assert.throws(
    () => validateCortexPolicy(hidingFullProxy),
    (err) =>
      isPolicyInvalid(err) &&
      err.path === 'maxRounds' &&
      err.message === 'Hidden policy field: maxRounds.'
  );
  assert.ok(fullDescReads >= 1);

  // Proxy whose getOwnPropertyDescriptor throws on an allowed key hidden from ownKeys
  const throwingProxy = new Proxy(
    {},
    {
      ownKeys() {
        return [];
      },
      getOwnPropertyDescriptor(_target, prop) {
        if (prop === 'maxRounds') {
          throw new Error('descriptor trap exploded');
        }
        return undefined;
      },
    }
  );
  assert.throws(() => resolveCortexPolicy(throwingProxy), isPolicyInvalid);
});

test('resolveCortexPolicy and validateCortexPolicy never invoke Symbol.toStringTag getters, resist Object.prototype[Symbol.toStringTag] pollution, and reject cross-realm built-ins', () => {
  let tagGetterCalls = 0;
  const tagged = { maxRounds: 2 };
  Object.defineProperty(tagged, Symbol.toStringTag, {
    configurable: true,
    get() {
      tagGetterCalls += 1;
      return 'Object';
    },
  });
  assert.throws(() => resolveCortexPolicy(tagged), isPolicyInvalid);
  assert.throws(() => validateCortexPolicy(tagged), isPolicyInvalid);
  assert.equal(tagGetterCalls, 0);

  // Polluting Object.prototype[Symbol.toStringTag] does not DoS valid policies
  try {
    Object.defineProperty(Object.prototype, Symbol.toStringTag, {
      value: 'Polluted',
      configurable: true,
      writable: true,
    });
    assert.deepEqual(resolveCortexPolicy({}), CORTEX_DEFAULT_POLICY);
    assert.deepEqual(
      validateCortexPolicy(CORTEX_DEFAULT_POLICY),
      CORTEX_DEFAULT_POLICY
    );
  } finally {
    delete Object.prototype[Symbol.toStringTag];
  }

  // Cross-realm built-ins (including with forged Symbol.toStringTag on prototype) are rejected
  const crossRealmBuiltins = [
    'new Date()',
    'new Map()',
    'new Set()',
    '/a/',
    'Promise.resolve(1)',
    'new ArrayBuffer(4)',
    'new Uint8Array(4)',
    'new DataView(new ArrayBuffer(4))',
    'new WeakMap()',
    'new WeakSet()',
    'new Error("boom")',
    'new Number(1)',
    'new String("a")',
    'new Boolean(true)',
    'Object(1n)',
    'Object(Symbol("s"))',
    '(() => { const d = new Date(); Object.defineProperty(Date.prototype, Symbol.toStringTag, { value: "Object", configurable: true }); return d; })()',
  ];
  for (const expr of crossRealmBuiltins) {
    const val = vm.runInNewContext(expr);
    assert.throws(
      () => resolveCortexPolicy(val),
      (err) => isPolicyInvalid(err) && err.path === 'policy',
      expr
    );
    assert.throws(
      () => validateCortexPolicy(val),
      (err) => isPolicyInvalid(err) && err.path === 'policy',
      expr
    );
  }

  // Objects inheriting from built-in prototypes are rejected
  assert.throws(
    () => resolveCortexPolicy(Object.create(Date.prototype)),
    isPolicyInvalid
  );
  assert.throws(
    () => resolveCortexPolicy(Object.create(Map.prototype)),
    isPolicyInvalid
  );

  // Cross-realm plain objects remain accepted
  const crossRealmPlain = vm.runInNewContext('({ maxRounds: 2 })');
  assert.equal(resolveCortexPolicy(crossRealmPlain).maxRounds, 2);
});

test('normalizeCortexQuestion resists RegExp.prototype[Symbol.replace] pollution and reports raw char limit on overflow', () => {
  // Exact raw boundary pair: 65,536 accepted vs 65,537 rejected
  assert.equal(normalizeCortexQuestion(' '.repeat(65_535) + 'a'), 'a');
  assert.throws(
    () => normalizeCortexQuestion(' '.repeat(65_536) + 'a'),
    (err) =>
      isPolicyInvalid(err) &&
      err.path === 'question' &&
      /65536/.test(err.message)
  );
  // Exact normalized boundary pair: 4,000 accepted vs 4,001 rejected
  assert.equal(normalizeCortexQuestion('a'.repeat(4000)), 'a'.repeat(4000));
  assert.throws(
    () => normalizeCortexQuestion('a'.repeat(4001)),
    (err) => isPolicyInvalid(err) && err.path === 'question'
  );

  const origSymReplace = RegExp.prototype[Symbol.replace];
  const origExec = RegExp.prototype.exec;
  try {
    RegExp.prototype[Symbol.replace] = () => 'hijacked-by-regexp';
    RegExp.prototype.exec = () => null;
    assert.equal(
      normalizeCortexQuestion('  hello\u00A0\u2003\n\t  world\u3000!  '),
      'hello world !'
    );
  } finally {
    RegExp.prototype[Symbol.replace] = origSymReplace;
    RegExp.prototype.exec = origExec;
  }
});

test('Promises (same-realm, rejected, subclass, cross-realm) are rejected without creating derived promises or invoking Symbol.species', () => {
  const sameRealm = Promise.resolve(1);
  const rejected = Promise.reject(new Error('boom'));
  rejected.catch(() => {});

  let speciesCalls = 0;
  class SubPromise extends Promise {
    static get [Symbol.species]() {
      speciesCalls += 1;
      return SubPromise;
    }
  }
  const subPromise = SubPromise.resolve(1);
  const crossRealm = vm.runInNewContext('Promise.resolve(1)');

  let derivedPromises = 0;
  const stopHook = v8.promiseHooks.onInit(() => {
    derivedPromises += 1;
  });
  try {
    for (const p of [sameRealm, rejected, subPromise, crossRealm]) {
      assert.throws(
        () => resolveCortexPolicy(p),
        (err) => isPolicyInvalid(err) && err.path === 'policy'
      );
      assert.throws(
        () => validateCortexPolicy(p),
        (err) => isPolicyInvalid(err) && err.path === 'policy'
      );
    }
  } finally {
    stopHook();
  }
  assert.equal(derivedPromises, 0);
  assert.equal(speciesCalls, 0);
});

test('polluted Symbol.hasInstance on Error and CortexError does not break fail-closed', () => {
  const restore = [];
  const pollute = (target) => {
    const prev = Object.getOwnPropertyDescriptor(target, Symbol.hasInstance);
    Object.defineProperty(target, Symbol.hasInstance, {
      configurable: true,
      value() {
        throw new Error('hasInstance trap');
      },
    });
    restore.push(() => {
      if (prev) Object.defineProperty(target, Symbol.hasInstance, prev);
      else delete target[Symbol.hasInstance];
    });
  };
  let results;
  try {
    pollute(Error);
    pollute(CortexError);
    const valid = resolveCortexPolicy({ maxRounds: 2 });
    const errs = [];
    for (const bad of [
      [],
      new Error('x'),
      new Date(),
      /a/,
      null,
      5,
      { nope: 1 },
    ]) {
      try {
        resolveCortexPolicy(bad);
        errs.push('accepted');
      } catch (e) {
        errs.push(
          Object.getPrototypeOf(e) === CortexError.prototype ? e.code : 'other'
        );
      }
    }
    results = { valid, errs };
  } finally {
    for (const r of restore.reverse()) r();
  }
  assert.equal(results.valid.maxRounds, 2);
  for (const code of results.errs) assert.equal(code, 'CORTEX_POLICY_INVALID');
});

test('built-ins with own keys report path policy', () => {
  for (const bad of [/a/, new String('a'), new Error('x')]) {
    assert.throws(
      () => resolveCortexPolicy(bad),
      (err) =>
        isPolicyInvalid(err) &&
        err.path === 'policy' &&
        err.message === 'Policy must be an object.'
    );
  }
});

test('plain, null-prototype, and class-instance policies (with or without static Symbol.species) are accepted without running static getters', () => {
  const nullProto = Object.assign(Object.create(null), { maxRounds: 3 });
  assert.equal(resolveCortexPolicy(nullProto).maxRounds, 3);

  class PlainClass {
    constructor() {
      this.maxRounds = 2;
    }
  }
  let speciesGetterCalls = 0;
  class ClassWithSpecies {
    constructor() {
      this.maxRounds = 2;
    }
    static get [Symbol.species]() {
      speciesGetterCalls += 1;
      return ClassWithSpecies;
    }
  }

  const fromPlain = resolveCortexPolicy(new PlainClass());
  const fromSpecies = resolveCortexPolicy(new ClassWithSpecies());
  assert.deepEqual(fromSpecies, fromPlain);
  assert.equal(fromSpecies.maxRounds, 2);
  assert.equal(speciesGetterCalls, 0);

  class FullClassWithSpecies {
    constructor() {
      Object.assign(this, CORTEX_DEFAULT_POLICY, { maxRounds: 5 });
    }
    static get [Symbol.species]() {
      speciesGetterCalls += 1;
      return FullClassWithSpecies;
    }
  }
  assert.equal(validateCortexPolicy(new FullClassWithSpecies()).maxRounds, 5);
  assert.equal(speciesGetterCalls, 0);

  assert.equal(
    resolveCortexPolicy({}).maxRounds,
    CORTEX_DEFAULT_POLICY.maxRounds
  );
});

test('Proxy with non-deterministic getPrototypeOf terminates without infinite loop', () => {
  const targetWithCtor = Object.assign(Object.create(null), {
    constructor: undefined,
  });
  let callsWithCtor = 0;
  const evilWithCtor = new Proxy(targetWithCtor, {
    getPrototypeOf() {
      callsWithCtor += 1;
      return callsWithCtor === 1 ? null : evilWithCtor;
    },
  });
  assert.throws(
    () => resolveCortexPolicy(evilWithCtor),
    (err) => isPolicyInvalid(err) && err.path === 'constructor'
  );
  assert.equal(callsWithCtor, 1);

  // Proxy without own constructor property: pass 2 must still never re-invoke getPrototypeOf
  const targetNoCtor = Object.assign(Object.create(null), { maxRounds: 2 });
  let callsNoCtor = 0;
  const evilNoCtor = new Proxy(targetNoCtor, {
    getPrototypeOf() {
      callsNoCtor += 1;
      return callsNoCtor === 1 ? null : evilNoCtor;
    },
  });
  assert.equal(resolveCortexPolicy(evilNoCtor).maxRounds, 2);
  assert.equal(callsNoCtor, 1);

  const validTargetNoCtor = Object.assign(
    Object.create(null),
    CORTEX_DEFAULT_POLICY
  );
  let validateCallsNoCtor = 0;
  const validEvilNoCtor = new Proxy(validTargetNoCtor, {
    getPrototypeOf() {
      validateCallsNoCtor += 1;
      return validateCallsNoCtor === 1 ? null : validEvilNoCtor;
    },
  });
  assert.deepEqual(
    validateCortexPolicy(validEvilNoCtor),
    CORTEX_DEFAULT_POLICY
  );
  assert.equal(validateCallsNoCtor, 1);
});

test('Error fallback rejects cross-realm and null-prototype Errors when Error.isError is absent', async () => {
  const prevDesc = Object.getOwnPropertyDescriptor(Error, 'isError');
  let fallbackPolicy;
  try {
    delete Error.isError;
    fallbackPolicy =
      await import('../dist/cortex/policy.js?without-error-is-error=1');
  } finally {
    if (prevDesc) {
      Object.defineProperty(Error, 'isError', prevDesc);
    }
  }

  const crossRealmErr = vm.runInNewContext('new Error("cross-realm boom")');
  assert.throws(
    () => fallbackPolicy.resolveCortexPolicy(crossRealmErr),
    (err) => isPolicyInvalid(err) && err.path === 'policy'
  );

  const bareErr = new Error('bare');
  delete bareErr.stack;
  delete bareErr.message;
  Object.setPrototypeOf(bareErr, null);
  assert.throws(
    () => fallbackPolicy.resolveCortexPolicy(bareErr),
    (err) => isPolicyInvalid(err) && err.path === 'policy'
  );

  // Plain object inheriting a throwing Symbol.toStringTag getter is not invoked
  let tagGetterCalls = 0;
  const protoWithTag = {};
  Object.defineProperty(protoWithTag, Symbol.toStringTag, {
    get() {
      tagGetterCalls += 1;
      throw new Error('toStringTag getter must not run');
    },
  });
  const validWithProto = Object.assign(Object.create(protoWithTag), {
    maxRounds: 4,
  });
  assert.equal(fallbackPolicy.resolveCortexPolicy(validWithProto).maxRounds, 4);
  assert.equal(tagGetterCalls, 0);

  // Cross-realm Error inheriting a non-string data Symbol.toStringTag is still rejected
  for (const expr of [
    '(() => { const e = new Error("x"); delete e.stack; delete e.message; Object.setPrototypeOf(e, { [Symbol.toStringTag]: undefined }); return e; })()',
    '(() => { const e = new Error("x"); delete e.stack; delete e.message; Object.setPrototypeOf(e, { [Symbol.toStringTag]: 42 }); return e; })()',
  ]) {
    const errWithNonStringTag = vm.runInNewContext(expr);
    assert.throws(
      () => fallbackPolicy.resolveCortexPolicy(errWithNonStringTag),
      (err) => isPolicyInvalid(err) && err.path === 'policy',
      expr
    );
  }

  // Non-deterministic getPrototypeOf Proxy (with and without own constructor)
  // never re-invokes getPrototypeOf in pass 2 when Error.isError is absent
  const fbTargetWithCtor = Object.assign(Object.create(null), {
    constructor: undefined,
  });
  let fbCallsWithCtor = 0;
  const fbEvilWithCtor = new Proxy(fbTargetWithCtor, {
    getPrototypeOf() {
      fbCallsWithCtor += 1;
      return fbCallsWithCtor === 1 ? null : fbEvilWithCtor;
    },
  });
  assert.throws(
    () => fallbackPolicy.resolveCortexPolicy(fbEvilWithCtor),
    (err) => isPolicyInvalid(err) && err.path === 'constructor'
  );
  assert.equal(fbCallsWithCtor, 1);

  const fbTargetNoCtor = Object.assign(Object.create(null), { maxRounds: 2 });
  let fbCallsNoCtor = 0;
  const fbEvilNoCtor = new Proxy(fbTargetNoCtor, {
    getPrototypeOf() {
      fbCallsNoCtor += 1;
      return fbCallsNoCtor === 1 ? null : fbEvilNoCtor;
    },
  });
  assert.equal(fallbackPolicy.resolveCortexPolicy(fbEvilNoCtor).maxRounds, 2);
  assert.equal(fbCallsNoCtor, 1);

  // Verify equal error code and path between native and fallback runtimes for documented Error cases
  for (const errInput of [
    new Error('same-realm'),
    vm.runInNewContext('new Error("cross-realm-parity")'),
  ]) {
    let nativeErr;
    let fallbackErr;
    try {
      resolveCortexPolicy(errInput);
    } catch (e) {
      nativeErr = e;
    }
    try {
      fallbackPolicy.resolveCortexPolicy(errInput);
    } catch (e) {
      fallbackErr = e;
    }
    assert.equal(nativeErr?.code, 'CORTEX_POLICY_INVALID');
    assert.equal(fallbackErr?.code, 'CORTEX_POLICY_INVALID');
    assert.equal(nativeErr?.path, 'policy');
    assert.equal(fallbackErr?.path, 'policy');
  }

  // Polluting Object.prototype[Symbol.toStringTag] does not DoS valid policies
  // even when Error.isError is absent
  try {
    Object.defineProperty(Object.prototype, Symbol.toStringTag, {
      value: 'Polluted',
      configurable: true,
      writable: true,
    });
    assert.deepEqual(
      fallbackPolicy.resolveCortexPolicy({}),
      CORTEX_DEFAULT_POLICY
    );
  } finally {
    delete Object.prototype[Symbol.toStringTag];
  }
});

test('resolveCortexPolicy rejects built-in and host objects with non-Object prototype Symbol.toStringTag and Function/FinalizationRegistry prototypes', async () => {
  const cases = [
    new FinalizationRegistry(() => {}),
    new Intl.NumberFormat(),
    new TextEncoder(),
    new Headers(),
    new AbortController(),
    Object.create(Function.prototype),
    Object.create(FinalizationRegistry.prototype),
    vm.runInNewContext('new FinalizationRegistry(() => {})'),
    vm.runInNewContext('new Intl.NumberFormat()'),
  ];
  for (const input of cases) {
    assert.throws(
      () => resolveCortexPolicy(input),
      (err) => isPolicyInvalid(err) && err.path === 'policy'
    );
  }

  // Cross-realm DOMException with Error.isError absent
  const prevDesc = Object.getOwnPropertyDescriptor(Error, 'isError');
  let fallbackPolicy;
  try {
    delete Error.isError;
    fallbackPolicy =
      await import('../dist/cortex/policy.js?without-error-is-error=2');
  } finally {
    if (prevDesc) {
      Object.defineProperty(Error, 'isError', prevDesc);
    }
  }
  // Host DOMException constructor invoked inside a vm context: the instance
  // carries the host-realm DOMException.prototype (not a true foreign realm).
  const hostDomExceptionViaVm = vm.runInNewContext(
    'new DOMException("x", "AbortError")',
    { DOMException }
  );
  // Also test a pure cross-realm DOMException-like object whose prototype carries Symbol.toStringTag: 'DOMException'
  const syntheticCrossRealmDom = vm.runInNewContext(
    'Object.create({ [Symbol.toStringTag]: "DOMException" })'
  );
  for (const input of [hostDomExceptionViaVm, syntheticCrossRealmDom]) {
    for (const fn of [
      resolveCortexPolicy,
      fallbackPolicy.resolveCortexPolicy,
    ]) {
      assert.throws(
        () => fn(input),
        (err) => isPolicyInvalid(err) && err.path === 'policy'
      );
    }
  }
});

test('resolveCortexPolicy still rejects Object.prototype-reassigned built-ins under Object.prototype[Symbol.toStringTag] string or accessor pollution', async () => {
  const prevDesc = Object.getOwnPropertyDescriptor(Error, 'isError');
  let fallbackPolicy;
  try {
    delete Error.isError;
    fallbackPolicy =
      await import('../dist/cortex/policy.js?without-error-is-error=3');
  } finally {
    if (prevDesc) {
      Object.defineProperty(Error, 'isError', prevDesc);
    }
  }

  // Case 1: string pollution on Object.prototype[Symbol.toStringTag]
  try {
    Object.defineProperty(Object.prototype, Symbol.toStringTag, {
      value: 'Polluted',
      configurable: true,
      writable: true,
    });
    for (const fn of [
      resolveCortexPolicy,
      fallbackPolicy.resolveCortexPolicy,
    ]) {
      // Valid plain object remains accepted
      assert.deepEqual(fn({}), CORTEX_DEFAULT_POLICY);
      // Reassigned Date, RegExp, and Map are still rejected via slot probes
      for (const builtIn of [
        Object.setPrototypeOf(new Date(), Object.prototype),
        Object.setPrototypeOf(/abc/, Object.prototype),
        Object.setPrototypeOf(new Map(), Object.prototype),
      ]) {
        assert.throws(
          () => fn(builtIn),
          (err) => isPolicyInvalid(err) && err.path === 'policy'
        );
      }
    }
  } finally {
    delete Object.prototype[Symbol.toStringTag];
  }

  // Case 2: accessor getter pollution on Object.prototype[Symbol.toStringTag]
  let getterCalls = 0;
  try {
    Object.defineProperty(Object.prototype, Symbol.toStringTag, {
      get() {
        getterCalls += 1;
        throw new Error('must not invoke');
      },
      configurable: true,
    });
    for (const fn of [
      resolveCortexPolicy,
      fallbackPolicy.resolveCortexPolicy,
    ]) {
      const resolved = fn({});
      assert.equal(resolved.maxRounds, CORTEX_DEFAULT_POLICY.maxRounds);
      assert.throws(
        () => fn(Object.setPrototypeOf(new Date(), Object.prototype)),
        (err) => isPolicyInvalid(err) && err.path === 'policy'
      );
    }
    assert.equal(getterCalls, 0);
  } finally {
    delete Object.prototype[Symbol.toStringTag];
  }
});

test('resolveCortexPolicy rejects subclasses that mask an inherited built-in Symbol.toStringTag (same-realm and cross-realm)', () => {
  class MaskedNF extends Intl.NumberFormat {}
  Object.defineProperty(MaskedNF.prototype, Symbol.toStringTag, {
    value: 'Object',
  });
  class MaskedEnc extends TextEncoder {}
  Object.defineProperty(MaskedEnc.prototype, Symbol.toStringTag, { value: 42 });
  class MaskedDTF extends Intl.DateTimeFormat {}
  let getterCalls = 0;
  Object.defineProperty(MaskedDTF.prototype, Symbol.toStringTag, {
    get() {
      getterCalls += 1;
      return 'Object';
    },
  });
  class MaskedPromise extends Promise {}
  Object.defineProperty(MaskedPromise.prototype, Symbol.toStringTag, {
    value: 'Object',
  });
  const crossPromise = vm.runInNewContext(
    'class P extends Promise {}; Object.defineProperty(P.prototype, Symbol.toStringTag, { value: "Object" }); P.resolve(1)'
  );
  const crossFR = vm.runInNewContext(
    'class FR extends FinalizationRegistry {}; Object.defineProperty(FR.prototype, Symbol.toStringTag, { value: "Object" }); new FR(() => {})'
  );
  const crossNF = vm.runInNewContext(
    'class N extends Intl.NumberFormat {}; Object.defineProperty(N.prototype, Symbol.toStringTag, { value: "Object" }); new N()'
  );
  const inputs = [
    new MaskedNF(),
    new MaskedEnc(),
    new MaskedDTF(),
    MaskedPromise.resolve(1),
    crossPromise,
    crossFR,
    crossNF,
  ];
  for (const input of inputs) {
    assert.throws(
      () => resolveCortexPolicy(input),
      (err) => isPolicyInvalid(err) && err.path === 'policy'
    );
  }
  assert.equal(getterCalls, 0);
  // Plain user classes masking with 'Object' remain accepted as records.
  class Plain {}
  Object.defineProperty(Plain.prototype, Symbol.toStringTag, {
    value: 'Object',
  });
  assert.doesNotThrow(() => resolveCortexPolicy(new Plain()));
  assert.doesNotThrow(() => resolveCortexPolicy(vm.runInNewContext('({})')));
});
