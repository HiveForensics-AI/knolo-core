import assert from 'node:assert/strict';
import test from 'node:test';
import {
  anchorRoot,
  memberIdAnchors,
  resolveAnchor,
} from '../dist/experimental/kar/anchor.js';
import { KarError } from '../dist/experimental/kar/types.js';

const isPlanInvalid = (err) =>
  err instanceof KarError && err.code === 'KAR_PLAN_INVALID';

test('anchor helpers throw KarError(KAR_PLAN_INVALID) on revoked Proxies instead of raw TypeError', () => {
  const revokedCommitment = Proxy.revocable(
    { mode: null, procedure: null, witness: null, nodes: [] },
    {}
  );
  revokedCommitment.revoke();
  assert.throws(() => anchorRoot(revokedCommitment.proxy), isPlanInvalid);

  const revokedNodes = Proxy.revocable(['n1'], {});
  revokedNodes.revoke();
  assert.throws(
    () =>
      anchorRoot({
        mode: 'recompute',
        procedure: 'member-id-v1',
        witness: null,
        nodes: revokedNodes.proxy,
      }),
    isPlanInvalid
  );

  const revokedWitness = Proxy.revocable([{ nodeId: 'n1' }], {});
  revokedWitness.revoke();
  assert.throws(
    () =>
      resolveAnchor('q', new Set(['n1']), {
        mode: 'supplied',
        witness: revokedWitness.proxy,
      }),
    isPlanInvalid
  );

  const revokedRecord = Proxy.revocable({ nodeId: 'n1' }, {});
  revokedRecord.revoke();
  assert.throws(
    () =>
      resolveAnchor('q', new Set(['n1']), {
        mode: 'supplied',
        witness: [revokedRecord.proxy],
      }),
    isPlanInvalid
  );

  const revokedLookup = Proxy.revocable(new Set(['n1']), {});
  revokedLookup.revoke();
  assert.throws(
    () => memberIdAnchors('n1', revokedLookup.proxy),
    isPlanInvalid
  );

  const revokedAnchor = Proxy.revocable(
    { mode: 'recompute', procedure: 'member-id-v1' },
    {}
  );
  revokedAnchor.revoke();
  assert.throws(
    () => resolveAnchor('n1', new Set(['n1']), revokedAnchor.proxy),
    isPlanInvalid
  );
});

test('anchor helpers wrap throwing getters into KarError(KAR_PLAN_INVALID)', () => {
  const throwingCommitment = {};
  Object.defineProperty(throwingCommitment, 'mode', {
    enumerable: true,
    get() {
      throw new Error('boom mode');
    },
  });
  assert.throws(() => anchorRoot(throwingCommitment), isPlanInvalid);

  const throwingWitness = {};
  Object.defineProperty(throwingWitness, 'nodeId', {
    enumerable: true,
    get() {
      throw new Error('boom nodeId');
    },
  });
  assert.throws(
    () =>
      resolveAnchor('q', new Set(['n1']), {
        mode: 'supplied',
        witness: [throwingWitness],
      }),
    isPlanInvalid
  );

  const throwingLookup = {};
  Object.defineProperty(throwingLookup, 'has', {
    enumerable: true,
    get() {
      throw new Error('boom has');
    },
  });
  assert.throws(() => memberIdAnchors('n1', throwingLookup), isPlanInvalid);
});

test('anchor helpers reject invalid Proxy array lengths and mid-loop length mutation', () => {
  for (const badLen of [-0, -1, Number.NaN, Number.POSITIVE_INFINITY]) {
    const badLenProxy = new Proxy([], {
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
      () =>
        anchorRoot({
          mode: 'recompute',
          procedure: 'member-id-v1',
          witness: null,
          nodes: badLenProxy,
        }),
      isPlanInvalid
    );
    assert.throws(
      () =>
        resolveAnchor('q', new Set(['n1']), {
          mode: 'supplied',
          witness: badLenProxy,
        }),
      isPlanInvalid
    );
  }

  // Mid-loop push + pop restores final length to 2, bypassing end-of-loop length checks.
  const mutating = new Array(2);
  Object.defineProperty(mutating, 0, {
    enumerable: true,
    get() {
      mutating.push('injected');
      return 'n1';
    },
  });
  Object.defineProperty(mutating, 1, {
    enumerable: true,
    get() {
      mutating.pop();
      return 'n2';
    },
  });
  assert.throws(
    () =>
      anchorRoot({
        mode: 'recompute',
        procedure: 'member-id-v1',
        witness: null,
        nodes: mutating,
      }),
    isPlanInvalid
  );
});
