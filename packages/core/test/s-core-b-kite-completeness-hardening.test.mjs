import assert from 'node:assert/strict';
import test from 'node:test';
import { KiteError } from '../dist/kite/errors.js';
import {
  completenessGapIds,
  coveredObligationIds,
  negativeCollections,
  openRequirementIds,
} from '../dist/kite/completeness.js';

test('kite/completeness rejects prototype-stripped exotic built-ins across rules, completeness, and declarations', () => {
  const validRule = { id: 'c1', collection: 'approvals', obligationId: 'ob1' };
  const validDecl = { id: 'c1', collection: 'approvals', signed: true };
  const validComp = {
    format: 'knolo-kite-completeness-1',
    declarations: [validDecl],
  };

  assert.deepEqual(
    coveredObligationIds([validRule], validComp, new Set(['ob1'])),
    ['ob1']
  );

  const strippedError = Object.setPrototypeOf(new Error('x'), null);
  Object.defineProperty(strippedError, Symbol.toStringTag, { value: 'Object' });
  const argsObj = (function () {
    return arguments;
  })();

  for (const exotic of [
    strippedError,
    argsObj,
    new Date(),
    new Map(),
    Promise.resolve(1),
    new WeakRef({}),
    new FinalizationRegistry(() => {}),
  ]) {
    Object.assign(exotic, validRule);
    assert.throws(
      () => coveredObligationIds([exotic], validComp, new Set(['ob1'])),
      (err) => err instanceof KiteError && err.code === 'KITE_RULES_INVALID'
    );
    assert.throws(
      () => negativeCollections([exotic]),
      (err) => err instanceof KiteError && err.code === 'KITE_RULES_INVALID'
    );

    const exoticComp = Object.assign(
      Object.setPrototypeOf(new Error('c'), null),
      validComp
    );
    Object.defineProperty(exoticComp, Symbol.toStringTag, { value: 'Object' });
    assert.throws(
      () => completenessGapIds([validRule], exoticComp),
      (err) => err instanceof KiteError && err.code === 'KITE_RULES_INVALID'
    );

    const exoticDecl = Object.assign(
      Object.setPrototypeOf(new Error('d'), null),
      validDecl
    );
    Object.defineProperty(exoticDecl, Symbol.toStringTag, { value: 'Object' });
    assert.throws(
      () =>
        completenessGapIds([validRule], {
          format: 'knolo-kite-completeness-1',
          declarations: [exoticDecl],
        }),
      (err) => err instanceof KiteError && err.code === 'KITE_RULES_INVALID'
    );
  }
});

test('kite/completeness rejects huge sparse arrays immediately without OOM or long loops', () => {
  const validComp = { format: 'knolo-kite-completeness-1', declarations: [] };
  const hugeSparse = new Array(10_000_000);
  assert.throws(
    () => coveredObligationIds(hugeSparse, validComp, new Set()),
    (err) => err instanceof KiteError && err.code === 'KITE_RULES_INVALID'
  );
  assert.throws(
    () => openRequirementIds(hugeSparse, new Set(), new Set()),
    (err) => err instanceof KiteError && err.code === 'KITE_RULES_INVALID'
  );
  assert.throws(
    () => completenessGapIds(hugeSparse, validComp),
    (err) => err instanceof KiteError && err.code === 'KITE_RULES_INVALID'
  );
  assert.throws(
    () => negativeCollections(hugeSparse),
    (err) => err instanceof KiteError && err.code === 'KITE_RULES_INVALID'
  );
});

test('kite/completeness fails closed with KiteError on revoked Proxies', () => {
  const validRule = { id: 'c1', collection: 'approvals', obligationId: 'ob1' };
  const validComp = { format: 'knolo-kite-completeness-1', declarations: [] };
  const revokedArr = Proxy.revocable([validRule], {});
  revokedArr.revoke();
  const revokedObj = Proxy.revocable(validComp, {});
  revokedObj.revoke();
  const revokedSet = Proxy.revocable(new Set(['ob1']), {});
  revokedSet.revoke();

  assert.throws(
    () => coveredObligationIds(revokedArr.proxy, validComp, new Set(['ob1'])),
    (err) => err instanceof KiteError && err.code === 'KITE_RULES_INVALID'
  );
  assert.throws(
    () => openRequirementIds(revokedArr.proxy, new Set(), new Set()),
    (err) => err instanceof KiteError && err.code === 'KITE_RULES_INVALID'
  );
  assert.throws(
    () => completenessGapIds(revokedArr.proxy, validComp),
    (err) => err instanceof KiteError && err.code === 'KITE_RULES_INVALID'
  );
  assert.throws(
    () => negativeCollections(revokedArr.proxy),
    (err) => err instanceof KiteError && err.code === 'KITE_RULES_INVALID'
  );
  assert.throws(
    () =>
      completenessGapIds([validRule], {
        format: 'knolo-kite-completeness-1',
        declarations: revokedArr.proxy,
      }),
    (err) => err instanceof KiteError && err.code === 'KITE_RULES_INVALID'
  );
  assert.throws(
    () => coveredObligationIds([validRule], revokedObj.proxy, new Set(['ob1'])),
    (err) => err instanceof KiteError && err.code === 'KITE_RULES_INVALID'
  );
  assert.throws(
    () => coveredObligationIds([validRule], validComp, revokedSet.proxy),
    (err) => err instanceof KiteError && err.code === 'KITE_RULES_INVALID'
  );
});

test('kite/completeness rejects stripped URL/URLSearchParams/DOMException/MapIterator/SetIterator/Generator/rejected Promise, revoked Proxy, and 0->-0 mutating length', () => {
  const validComp = { format: 'knolo-kite-completeness-1', declarations: [] };
  const rejectedPromise = Promise.reject(new Error('probe-reject'));
  rejectedPromise.catch(() => {});
  const ruleFields = { id: 'r1', collection: 'c1', obligationId: 'o1' };

  for (const exotic of [
    Object.assign(
      Object.setPrototypeOf(new URL('https://example.test'), null),
      ruleFields
    ),
    Object.assign(
      Object.setPrototypeOf(new URLSearchParams('a=1'), null),
      ruleFields
    ),
    Object.assign(
      Object.setPrototypeOf(new DOMException('boom'), null),
      ruleFields
    ),
    Object.assign(Object.setPrototypeOf(new Map().entries(), null), ruleFields),
    Object.assign(Object.setPrototypeOf(new Set().values(), null), ruleFields),
    Object.assign(Object.setPrototypeOf((function* () {})(), null), ruleFields),
    Object.assign(Object.setPrototypeOf(rejectedPromise, null), ruleFields),
  ]) {
    assert.throws(
      () => coveredObligationIds([exotic], validComp, new Set()),
      (err) => err instanceof KiteError && err.code === 'KITE_RULES_INVALID'
    );
    assert.throws(
      () => negativeCollections([exotic]),
      (err) => err instanceof KiteError && err.code === 'KITE_RULES_INVALID'
    );
  }

  let lenReads = 0;
  const negZeroMut = new Proxy([], {
    get(target, prop, receiver) {
      if (prop === 'length') {
        lenReads += 1;
        return lenReads === 1 ? 0 : -0;
      }
      return Reflect.get(target, prop, receiver);
    },
  });
  assert.throws(
    () => coveredObligationIds(negZeroMut, validComp, new Set()),
    (err) =>
      err instanceof KiteError &&
      err.code === 'KITE_RULES_INVALID' &&
      /changed during validation/.test(err.message)
  );
});
