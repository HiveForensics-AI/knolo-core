import test from 'node:test';
import assert from 'node:assert/strict';
import { cegBindingId } from '../dist/experimental/kar/authoring/ids.js';

function makeValidParts(overrides = {}) {
  return {
    nodeId: 'node-1',
    evidenceId: 'ev-1',
    requirements: ['req-a', 'req-b'],
    authority: 1,
    unauthorized: null,
    validFrom: null,
    validUntil: null,
    provenance: null,
    ...overrides,
  };
}

test('cegBindingId: revoked Proxy and throwing getPrototypeOf Proxy throw clean TypeError', () => {
  const { proxy: revoked, revoke } = Proxy.revocable({}, {});
  revoke();
  assert.throws(() => cegBindingId(revoked), {
    name: 'TypeError',
    message: 'CEG binding id parts must be a plain object.',
  });

  const throwingProto = new Proxy(
    {},
    {
      getPrototypeOf() {
        throw new Error('proto boom');
      },
    }
  );
  assert.throws(() => cegBindingId(throwingProto), {
    name: 'TypeError',
    message: 'CEG binding id parts must be a plain object.',
  });
});

test('cegBindingId: single-pass reads preserve this and reject symbol/non-enumerable/throwing properties', () => {
  let nodeIdReads = 0;
  let observedThis = null;
  const parts = makeValidParts();
  Object.defineProperty(parts, 'nodeId', {
    enumerable: true,
    configurable: true,
    get() {
      nodeIdReads += 1;
      observedThis = this;
      return 'node-1';
    },
  });
  const id = cegBindingId(parts);
  assert.equal(typeof id, 'string');
  assert.equal(nodeIdReads, 1);
  assert.equal(observedThis, parts);

  // Symbol key must be rejected
  const withSym = makeValidParts();
  withSym[Symbol('extra')] = 1;
  assert.throws(() => cegBindingId(withSym), {
    name: 'TypeError',
  });

  // Unknown non-enumerable key must be rejected
  const withHidden = makeValidParts();
  Object.defineProperty(withHidden, 'hiddenExtra', {
    value: 'sneaky',
    enumerable: false,
  });
  assert.throws(() => cegBindingId(withHidden), {
    name: 'TypeError',
  });

  // Throwing getter must be normalized to TypeError
  const withThrowingGetter = makeValidParts();
  Object.defineProperty(withThrowingGetter, 'provenance', {
    enumerable: true,
    get() {
      throw new Error('getter boom');
    },
  });
  assert.throws(() => cegBindingId(withThrowingGetter), {
    name: 'TypeError',
  });
});

test('cegBindingId: requirements Proxy hardening (revoked, -0/negative/NaN, huge DoS length, single-pass)', () => {
  const { proxy: revokedReqs, revoke } = Proxy.revocable([], {});
  revoke();
  assert.throws(
    () => cegBindingId(makeValidParts({ requirements: revokedReqs })),
    {
      name: 'TypeError',
      message: 'requirements must be an array.',
    }
  );

  for (const badLen of [-0, -1, Number.NaN, 1.5]) {
    const badReqs = new Proxy([], {
      getOwnPropertyDescriptor(target, prop) {
        if (prop === 'length') {
          return {
            value: badLen,
            writable: true,
            enumerable: false,
            configurable: false,
          };
        }
        return Reflect.getOwnPropertyDescriptor(target, prop);
      },
      get(target, prop, receiver) {
        if (prop === 'length') return badLen;
        return Reflect.get(target, prop, receiver);
      },
    });
    assert.throws(
      () => cegBindingId(makeValidParts({ requirements: badReqs })),
      {
        name: 'TypeError',
      }
    );
  }

  const hugeReqs = new Proxy([], {
    getOwnPropertyDescriptor(target, prop) {
      if (prop === 'length') {
        return {
          value: 1_000_000,
          writable: true,
          enumerable: false,
          configurable: false,
        };
      }
      return Reflect.getOwnPropertyDescriptor(target, prop);
    },
    get(target, prop, receiver) {
      if (prop === 'length') return 1_000_000;
      return Reflect.get(target, prop, receiver);
    },
  });
  assert.throws(
    () => cegBindingId(makeValidParts({ requirements: hugeReqs })),
    {
      name: 'RangeError',
    }
  );

  // Single-pass read on requirements[0] with preserved this
  let elemReads = 0;
  let elemThis = null;
  const reqArr = ['placeholder'];
  Object.defineProperty(reqArr, '0', {
    enumerable: true,
    configurable: true,
    get() {
      elemReads += 1;
      elemThis = this;
      return 'req-only';
    },
  });
  const id = cegBindingId(makeValidParts({ requirements: reqArr }));
  assert.equal(typeof id, 'string');
  assert.equal(elemReads, 1);
  assert.equal(elemThis, reqArr);
});
