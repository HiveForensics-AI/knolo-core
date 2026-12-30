import assert from 'node:assert/strict';
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import vm from 'node:vm';
import { loadDomainDirectory, runKarProduce } from '../bin/kar-produce.mjs';

const NOOP = () => {};

test('loadDomainDirectory rejects prototype-stripped exotics, revoked Proxies, sparse/mutating arrays, and reserved plan names', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'knolo-kar-produce-'));
  try {
    writeFileSync(path.join(dir, 'domain.yaml'), 'id: test\n', 'utf8');

    const { proxy: revokedDoc, revoke } = Proxy.revocable({ id: 'test' }, {});
    revoke();
    const strippedRejected = Object.setPrototypeOf(
      Promise.reject(new Error('silent')),
      null
    );
    Promise.prototype.then.call(strippedRejected, NOOP, NOOP);

    const crossRealmWeakRef = Object.setPrototypeOf(
      vm.runInNewContext('new WeakRef({})'),
      null
    );
    const crossRealmRegistry = Object.setPrototypeOf(
      vm.runInNewContext('new FinalizationRegistry(() => {})'),
      null
    );
    const crossRealmRejected = Object.setPrototypeOf(
      vm.runInNewContext('Promise.reject(new Error("xr"))'),
      null
    );
    Promise.prototype.then.call(crossRealmRejected, NOOP, NOOP);

    const taggedPlain = Object.defineProperty({}, Symbol.toStringTag, {
      value: 'Object',
    });

    const exotics = [
      revokedDoc,
      Object.setPrototypeOf(new Error('x'), null),
      Object.setPrototypeOf(new Date(), null),
      Object.setPrototypeOf(/a/, null),
      Object.setPrototypeOf(new Map(), null),
      Object.setPrototypeOf(new Set(), null),
      Object.setPrototypeOf(new WeakMap(), null),
      Object.setPrototypeOf(new WeakSet(), null),
      Object.setPrototypeOf(new WeakRef({}), null),
      Object.setPrototypeOf(new FinalizationRegistry(NOOP), null),
      Object.setPrototypeOf(Promise.resolve(1), null),
      strippedRejected,
      Object.setPrototypeOf(new Uint8Array(4), null),
      Object.setPrototypeOf(new ArrayBuffer(4), null),
      Object.setPrototypeOf(new Number(1), null),
      Object.setPrototypeOf(new String('a'), null),
      Object.setPrototypeOf(new Boolean(true), null),
      Object.setPrototypeOf(new URL('https://example.com'), null),
      Object.setPrototypeOf(new URL('https://example.com'), Object.prototype),
      Object.setPrototypeOf(new URLSearchParams('a=1'), null),
      Object.setPrototypeOf(new URLSearchParams('a=1'), Object.prototype),
      crossRealmWeakRef,
      crossRealmRegistry,
      crossRealmRejected,
      taggedPlain,
    ];

    for (const exotic of exotics) {
      const res = loadDomainDirectory(
        {
          parseAuthoringDocument: () => ({ ok: true, value: exotic }),
          interpretDomainPack: (v) => ({ ok: true, pack: v, diagnostics: [] }),
        },
        dir
      );
      assert.equal(res.ok, false);
      assert.equal(res.diagnostics[0].code, 'CEG_DOMAIN_INVALID');
    }

    const { proxy: revokedRules, revoke: revokeRules } = Proxy.revocable(
      [],
      {}
    );
    revokeRules();
    const sparseHuge = [];
    sparseHuge.length = 10_000_000;
    const negZeroLen = new Proxy([], {
      get(target, prop, receiver) {
        if (prop === 'length') return -0;
        return Reflect.get(target, prop, receiver);
      },
    });
    const mutatingLen = new Proxy([{}], {
      get(target, prop, receiver) {
        if (prop === '0') target.push({});
        return Reflect.get(target, prop, receiver);
      },
    });
    for (const badRules of [
      revokedRules,
      'not-an-array',
      sparseHuge,
      negZeroLen,
      mutatingLen,
    ]) {
      const res = loadDomainDirectory(
        {
          parseAuthoringDocument: () => ({
            ok: true,
            value: { id: 'test', rules: badRules },
          }),
          interpretDomainPack: (v) => ({ ok: true, pack: v, diagnostics: [] }),
        },
        dir
      );
      assert.equal(res.ok, false);
      assert.match(res.diagnostics[0].message, /must be an array/);
    }

    const throwingDoc = {};
    Object.defineProperty(throwingDoc, 'rules', {
      enumerable: true,
      get() {
        throw new Error('getter boom');
      },
    });
    const throwRes = loadDomainDirectory(
      {
        parseAuthoringDocument: () => ({ ok: true, value: throwingDoc }),
        interpretDomainPack: (v) => ({ ok: true, pack: v, diagnostics: [] }),
      },
      dir
    );
    assert.equal(throwRes.ok, false);
    assert.equal(throwRes.diagnostics[0].code, 'CEG_DOMAIN_INVALID');

    const protoPlans = JSON.parse('{"__proto__":{"x":1}}');
    const badProtoRes = loadDomainDirectory(
      {
        parseAuthoringDocument: () => ({
          ok: true,
          value: { id: 'test', planTemplates: protoPlans },
        }),
        interpretDomainPack: (v) => ({ ok: true, pack: v, diagnostics: [] }),
      },
      dir
    );
    assert.equal(badProtoRes.ok, false);
    assert.match(badProtoRes.diagnostics[0].message, /__proto__/);

    mkdirSync(path.join(dir, 'plans'));
    writeFileSync(path.join(dir, 'plans', 'constructor.json'), '{}', 'utf8');
    const badFileRes = loadDomainDirectory(
      {
        parseAuthoringDocument: () => ({ ok: true, value: { id: 'test' } }),
        interpretDomainPack: (v) => ({ ok: true, pack: v, diagnostics: [] }),
      },
      dir
    );
    assert.equal(badFileRes.ok, false);
    assert.match(
      badFileRes.diagnostics[0].message,
      /Invalid plan template name/
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('runKarProduce rejects inherited, whitespace-only, exotic, and revoked-Proxy flags', async () => {
  const inheritedFlags = Object.create({
    image: 'x.knolo',
    domain: 'd',
    out: 'o.json',
  });
  await assert.rejects(
    () => runKarProduce('produce', ['rules'], inheritedFlags),
    /Missing --image/
  );
  await assert.rejects(
    () =>
      runKarProduce('produce', ['rules'], {
        image: '   ',
        domain: 'd',
        out: 'o.json',
      }),
    /Missing --image/
  );
  const { proxy: revokedFlags, revoke } = Proxy.revocable(
    { image: 'x.knolo', domain: 'd', out: 'o.json' },
    {}
  );
  revoke();
  await assert.rejects(
    () => runKarProduce('produce', ['rules'], revokedFlags),
    /Missing --image/
  );
});

test('kar-produce formats non-string subcommands safely and does not rely on Node-24 Error.isError', async () => {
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
      () => runKarProduce('produce', [badSub], {}),
      (err) =>
        err instanceof Error &&
        !(err instanceof TypeError) &&
        /Unknown kar produce command "<non-string>"/.test(err.message)
    );
    await assert.rejects(
      () => runKarProduce('domain', [badSub], {}),
      (err) =>
        err instanceof Error &&
        !(err instanceof TypeError) &&
        /Unknown kar domain command "<non-string>"/.test(err.message)
    );
  }
  const src = readFileSync(
    new URL('../bin/kar-produce.mjs', import.meta.url),
    'utf8'
  );
  assert.equal(src.includes('Error.isError'), false);
});
