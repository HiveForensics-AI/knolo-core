import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';
import {
  extractInspectCollections,
  runKarAuthoring,
} from '../bin/kar-graph.mjs';

const NOOP = () => {};

test('runKarAuthoring rejects inherited, blank, exotic, revoked-Proxy flags and NUL-byte package paths', async () => {
  const inheritedFlags = Object.create({
    source: 'a.ceg.yaml',
    image: 'a.knolo',
    out: 'out.kar.json',
  });
  await assert.rejects(
    () => runKarAuthoring('graph', ['build'], inheritedFlags),
    /Missing --source/
  );

  await assert.rejects(
    () =>
      runKarAuthoring('graph', ['build'], {
        source: '   ',
        image: 'a.knolo',
        out: 'out.kar.json',
      }),
    /Missing --source/
  );

  await assert.rejects(
    () => runKarAuthoring('package', ['verify', 'bad\0dir'], {}),
    /KAR_INPUT_PATH_INVALID/
  );

  const { proxy: revokedFlags, revoke: revokeFlags } = Proxy.revocable(
    { source: 'a.ceg.yaml' },
    {}
  );
  revokeFlags();
  await assert.rejects(
    () => runKarAuthoring('graph', ['build'], revokedFlags),
    /Missing --source/
  );

  const hostileSubs = [
    Object.create(null),
    {
      toString() {
        throw new Error('toString boom');
      },
    },
    {
      [Symbol.toPrimitive]() {
        throw new Error('toPrimitive boom');
      },
    },
  ];
  for (const badSub of hostileSubs) {
    await assert.rejects(
      () => runKarAuthoring('graph', [badSub], {}),
      (err) =>
        err instanceof Error &&
        !(err instanceof TypeError) &&
        /Unknown kar graph command "<non-string>"/.test(err.message)
    );
    await assert.rejects(
      () => runKarAuthoring('package', [badSub], {}),
      (err) =>
        err instanceof Error &&
        !(err instanceof TypeError) &&
        /Unknown kar package command "<non-string>"/.test(err.message)
    );
    await assert.rejects(
      () => runKarAuthoring('package', ['verify', 'some-dir', badSub], {}),
      (err) =>
        err instanceof Error &&
        !(err instanceof TypeError) &&
        /Unexpected kar package verify argument "<non-string>"/.test(
          err.message
        )
    );
  }
});

test('kar-graph guards package entry names, uppercase .JSON build paths, and avoids Error.isError', () => {
  const source = readFileSync(
    new URL('../bin/kar-graph.mjs', import.meta.url),
    'utf8'
  );
  assert.equal(source.includes('resolveUserPath(file)'), true);
  assert.equal(source.includes('isSymbolicLink()'), true);
  assert.equal(source.includes('/\\.json$/i.test(out)'), true);
  assert.equal(source.includes('Error.isError'), false);
});

test('kar-graph inspect collection extraction fails closed on revoked Proxies, sparse 10M arrays, -0, exotics, and Symbols', () => {
  const { proxy: revokedBindings, revoke: revokeB } = Proxy.revocable([], {});
  const { proxy: revokedRelations, revoke: revokeR } = Proxy.revocable([], {});
  const { proxy: revokedReqs, revoke: revokeQ } = Proxy.revocable(
    ['req-a'],
    {}
  );
  revokeB();
  revokeR();
  revokeQ();

  const fromRevokedLists = extractInspectCollections({
    graph: {
      bindings: revokedBindings,
      relations: revokedRelations,
    },
  });
  assert.deepEqual(fromRevokedLists.bindings, []);
  assert.deepEqual(fromRevokedLists.relations, []);
  assert.deepEqual(fromRevokedLists.requirements, []);
  assert.deepEqual(fromRevokedLists.symbols, []);

  const fromRevokedReqs = extractInspectCollections({
    bindings: [
      {
        authority: 2,
        requirements: revokedReqs,
      },
      {
        authority: -0,
        requirements: ['req-ok', Symbol('skip')],
      },
    ],
    relations: [{ relation: 'supports' }],
  });
  assert.deepEqual(fromRevokedReqs.authorities, [2]);
  assert.deepEqual(fromRevokedReqs.requirements, ['req-ok']);
  assert.deepEqual(fromRevokedReqs.symbols, ['supports']);

  // Sparse [10_000_000], -0 length, and mutating length arrays fail closed in O(1).
  const sparseHuge = [];
  sparseHuge.length = 10_000_000;
  const negZeroLen = new Proxy([], {
    get(target, prop, receiver) {
      if (prop === 'length') return -0;
      return Reflect.get(target, prop, receiver);
    },
  });
  const mutatingLen = new Proxy([{ authority: 1 }], {
    get(target, prop, receiver) {
      if (prop === '0') target.push({ authority: 2 });
      return Reflect.get(target, prop, receiver);
    },
  });
  for (const badArr of [sparseHuge, negZeroLen, mutatingLen]) {
    const res = extractInspectCollections({
      bindings: badArr,
      relations: badArr,
    });
    assert.deepEqual(res.bindings, []);
    assert.deepEqual(res.relations, []);
  }

  // Prototype-stripped exotics (incl. cross-realm WeakRef/FR/rejected Promise) fail closed cleanly.
  const strippedRejected = Object.setPrototypeOf(
    Promise.reject(new Error('silent')),
    null
  );
  Promise.prototype.then.call(strippedRejected, NOOP, NOOP);
  const crossRealmWeakRef = Object.setPrototypeOf(
    vm.runInNewContext('new WeakRef({})'),
    null
  );
  const crossRealmRejected = Object.setPrototypeOf(
    vm.runInNewContext('Promise.reject(new Error("xr"))'),
    null
  );
  Promise.prototype.then.call(crossRealmRejected, NOOP, NOOP);

  for (const exotic of [
    Object.setPrototypeOf(new Error('x'), null),
    Object.setPrototypeOf(new WeakRef({}), null),
    Object.setPrototypeOf(new FinalizationRegistry(NOOP), null),
    Object.setPrototypeOf(new URL('https://example.com'), null),
    Object.setPrototypeOf(new URL('https://example.com'), Object.prototype),
    Object.setPrototypeOf(new URLSearchParams('a=1'), null),
    Object.setPrototypeOf(new URLSearchParams('a=1'), Object.prototype),
    strippedRejected,
    crossRealmWeakRef,
    crossRealmRejected,
    Object.defineProperty({}, Symbol.toStringTag, { value: 'Object' }),
  ]) {
    const res = extractInspectCollections(exotic);
    assert.deepEqual(res.bindings, []);
    assert.deepEqual(res.relations, []);
  }
});
