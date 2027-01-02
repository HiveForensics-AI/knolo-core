import assert from 'node:assert/strict';
import test from 'node:test';
import {
  collapseKiteQuestion,
  parseKiteContract,
  resolveKiteBounds,
} from '../dist/kite/contract.js';
import { KiteError } from '../dist/kite/errors.js';

const VALID_OBLIGATION = {
  id: 'policy',
  kind: 'authority',
  term: 'security policy',
};

const VALID_CONTRACT = {
  format: 'knolo-kite-contract-1',
  question: 'Can contractor A access production?',
  obligations: [VALID_OBLIGATION],
};

test('parseKiteContract and resolveKiteBounds fail closed with KiteError on revoked Proxies and throwing traps/getters', () => {
  const { proxy: revObj, revoke: revokeObj } = Proxy.revocable({}, {});
  revokeObj();
  const { proxy: revArr, revoke: revokeArr } = Proxy.revocable([], {});
  revokeArr();

  assert.throws(
    () => parseKiteContract(revObj),
    (err) => err instanceof KiteError && err.code === 'KITE_CONTRACT_INVALID'
  );
  assert.throws(
    () => resolveKiteBounds(revObj),
    (err) => err instanceof KiteError && err.code === 'BOUND_EXCEEDED'
  );
  assert.throws(
    () => parseKiteContract({ ...VALID_CONTRACT, obligations: revArr }),
    (err) => err instanceof KiteError && err.code === 'KITE_CONTRACT_INVALID'
  );
  assert.throws(
    () => parseKiteContract({ ...VALID_CONTRACT, obligations: [revObj] }),
    (err) => err instanceof KiteError && err.code === 'KITE_CONTRACT_INVALID'
  );

  // Proxy revoking mid-parse after isObjectRecord
  let contractTrapCalls = 0;
  const revocableContract = Proxy.revocable(
    { ...VALID_CONTRACT },
    {
      get(target, prop, receiver) {
        contractTrapCalls += 1;
        if (prop === 'question') {
          revocableContract.revoke();
        }
        return Reflect.get(target, prop, receiver);
      },
    }
  );
  assert.throws(
    () => parseKiteContract(revocableContract.proxy),
    (err) => err instanceof KiteError && err.code === 'KITE_CONTRACT_INVALID'
  );
  assert.ok(contractTrapCalls >= 1);

  // Throwing getter on bounds and contract fields
  const throwingBounds = {
    get maxGraphNodes() {
      throw new Error('bounds getter boom');
    },
  };
  assert.throws(
    () => resolveKiteBounds(throwingBounds),
    (err) => err instanceof KiteError && err.code === 'BOUND_EXCEEDED'
  );

  const throwingOwnKeysBounds = new Proxy(
    {},
    {
      ownKeys() {
        throw new Error('ownKeys boom');
      },
    }
  );
  assert.throws(
    () => resolveKiteBounds(throwingOwnKeysBounds),
    (err) => err instanceof KiteError && err.code === 'BOUND_EXCEEDED'
  );

  const throwingObligation = {
    id: 'policy',
    kind: 'authority',
    get term() {
      throw new Error('term getter boom');
    },
  };
  assert.throws(
    () =>
      parseKiteContract({
        ...VALID_CONTRACT,
        obligations: [throwingObligation],
      }),
    (err) => err instanceof KiteError && err.code === 'KITE_CONTRACT_INVALID'
  );
});

test('collapseKiteQuestion rejects null, undefined, non-strings, and revoked Proxies with KiteError', () => {
  const { proxy: revObj, revoke } = Proxy.revocable({}, {});
  revoke();

  for (const bad of [
    null,
    undefined,
    123,
    -0,
    true,
    Symbol('q'),
    {},
    ['question'],
    Object.create(null),
    revObj,
  ]) {
    assert.throws(
      () => collapseKiteQuestion(bad),
      (err) =>
        err instanceof KiteError &&
        err.code === 'KITE_CONTRACT_INVALID' &&
        err.path === 'question'
    );
  }
  assert.equal(collapseKiteQuestion('  hello   world \n\t '), 'hello world');
});

test('parseKiteContract and resolveKiteBounds reject sparse 10M arrays, -0 length mutations, custom prototypes, and stripped web/generator exotics', async () => {
  const unhandled = [];
  const onUnhandled = (reason) => unhandled.push(reason);
  process.on('unhandledRejection', onUnhandled);
  try {
    // O(1) sparse 10M obligations
    const sparse = new Array(10_000_000);
    const start = Date.now();
    assert.throws(
      () => parseKiteContract({ ...VALID_CONTRACT, obligations: sparse }),
      (err) => err instanceof KiteError && err.code === 'KITE_CONTRACT_INVALID'
    );
    assert.ok(Date.now() - start < 250);

    // Proxy length returning -0
    const negZeroArr = new Proxy([], {
      get(target, prop, receiver) {
        if (prop === 'length') return -0;
        return Reflect.get(target, prop, receiver);
      },
    });
    assert.throws(
      () => parseKiteContract({ ...VALID_CONTRACT, obligations: negZeroArr }),
      (err) => err instanceof KiteError && err.code === 'KITE_CONTRACT_INVALID'
    );

    // -0 bound value rejected
    assert.throws(
      () => resolveKiteBounds({ maxGraphNodes: -0 }),
      (err) => err instanceof KiteError && err.code === 'BOUND_EXCEEDED'
    );

    // Stripped web/generator/error/rejected-Promise exotics & custom prototype
    const rejected = Promise.reject(new Error('contract-rejected'));
    rejected.catch(() => {});
    Object.setPrototypeOf(rejected, null);
    const exotics = [
      Object.setPrototypeOf(new URL('https://example.com'), null),
      Object.setPrototypeOf(new URLSearchParams('a=1'), null),
      Object.setPrototypeOf(new DOMException('boom'), null),
      Object.setPrototypeOf(new DOMException('boom'), Object.prototype),
      Object.setPrototypeOf(new AbortController().signal, null),
      Object.setPrototypeOf(new Blob(['a']), null),
      Object.setPrototypeOf(new TextEncoder(), null),
      Object.setPrototypeOf(new TextDecoder(), null),
      Object.setPrototypeOf((async function* () {})(), null),
      Object.create(Object.create(null)),
      rejected,
    ];
    for (const exotic of exotics) {
      Object.assign(exotic, { maxGraphNodes: 10 });
      assert.throws(
        () => resolveKiteBounds(exotic),
        (err) => err instanceof KiteError && err.code === 'BOUND_EXCEEDED'
      );
    }

    // Valid null-prototype contract and bounds succeed
    const nullContract = Object.assign(Object.create(null), {
      format: 'knolo-kite-contract-1',
      question: '  Is   policy   met? ',
      obligations: [Object.assign(Object.create(null), VALID_OBLIGATION)],
    });
    const parsed = parseKiteContract(nullContract);
    assert.equal(parsed.question, 'Is policy met?');
    const nullBounds = Object.assign(Object.create(null), {
      maxGraphNodes: 100,
    });
    assert.equal(resolveKiteBounds(nullBounds).maxGraphNodes, 100);

    await new Promise((resolve) => setTimeout(resolve, 20));
    assert.equal(unhandled.length, 0);
  } finally {
    process.off('unhandledRejection', onUnhandled);
  }
});
