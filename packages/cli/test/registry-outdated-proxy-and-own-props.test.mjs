import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { classifyPin, runHubOutdated } from '../bin/registry/outdated.mjs';

const SHA_A = 'a'.repeat(64);
const SHA_B = 'b'.repeat(64);

test('classifyPin rejects null, arrays, revoked Proxies, missing fields, and custom-prototype objects while accepting null-prototype records', () => {
  assert.throws(
    () => classifyPin(null, { version: '1.0.0', sha256: SHA_A }),
    /requires pinned and latest objects/
  );
  assert.throws(
    () => classifyPin({ version: '1.0.0', sha256: SHA_A }, null),
    /requires pinned and latest objects/
  );
  assert.throws(
    () => classifyPin([], { version: '1.0.0', sha256: SHA_A }),
    /requires pinned and latest objects/
  );
  // Previously classifyPin({}, {}) returned 'current' because undefined === undefined.
  assert.throws(
    () => classifyPin({}, {}),
    /requires string version and sha256/
  );

  const { proxy: revoked, revoke } = Proxy.revocable(
    { version: '1.0.0', sha256: SHA_A },
    {}
  );
  revoke();
  assert.throws(
    () => classifyPin(revoked, { version: '1.0.0', sha256: SHA_A }),
    /requires pinned and latest objects/
  );
  assert.throws(
    () => classifyPin({ version: '1.0.0', sha256: SHA_A }, revoked),
    /requires pinned and latest objects/
  );

  const inheritedPin = Object.create({ version: '1.0.0', sha256: SHA_A });
  assert.throws(
    () => classifyPin(inheritedPin, { version: '1.0.0', sha256: SHA_A }),
    /requires pinned and latest objects/
  );

  const inheritedLatest = Object.create({ version: '1.0.0', sha256: SHA_A });
  assert.throws(
    () => classifyPin({ version: '1.0.0', sha256: SHA_A }, inheritedLatest),
    /requires pinned and latest objects/
  );

  const inheritedYanked = Object.assign(Object.create({ yanked: true }), {
    version: '1.0.0',
    sha256: SHA_A,
  });
  assert.throws(
    () => classifyPin({ version: '1.0.0', sha256: SHA_A }, inheritedYanked),
    /requires pinned and latest objects/
  );

  const nullPin = Object.assign(Object.create(null), {
    version: '1.0.0',
    sha256: SHA_A,
  });
  const nullLatest = Object.assign(Object.create(null), {
    version: '1.0.0',
    sha256: SHA_A,
  });
  assert.equal(classifyPin(nullPin, nullLatest), 'current');

  assert.throws(
    () =>
      classifyPin(
        { version: '1.0.0', sha256: SHA_A },
        { version: '1.0.0', sha256: SHA_A, yanked: 'yes' }
      ),
    /boolean yanked/
  );

  // Equivalent dotted versions with matching/mismatched digests preserve existing contract.
  assert.equal(
    classifyPin(
      { version: '1.02.0', sha256: SHA_A },
      { version: '1.2.0', sha256: SHA_A }
    ),
    'current'
  );
  assert.equal(
    classifyPin(
      { version: '1.02.0', sha256: SHA_A },
      { version: '1.2.0', sha256: SHA_B }
    ),
    'pin-mismatch'
  );
});

test('runHubOutdated rejects revoked Proxy args/options, throwing option getters, and non-object latest responses cleanly', async (t) => {
  const { proxy: revokedArgs, revoke: revokeArgs } = Proxy.revocable([], {});
  revokeArgs();
  await assert.rejects(
    () => runHubOutdated(revokedArgs),
    /Usage: knolo outdated/
  );

  const { proxy: revokedOpts, revoke: revokeOpts } = Proxy.revocable({}, {});
  revokeOpts();
  await assert.rejects(
    () => runHubOutdated([], revokedOpts),
    /runHubOutdated options must be an object/
  );

  const throwingOpts = {
    get env() {
      throw new TypeError('env-boom');
    },
  };
  await assert.rejects(
    () => runHubOutdated([], throwingOpts),
    /runHubOutdated options must be an object/
  );

  const dir = mkdtempSync(path.join(tmpdir(), 'knolo-w7-outdated-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  writeFileSync(
    path.join(dir, 'knolo.lock.json'),
    `${JSON.stringify(
      {
        registry: 'https://hub.example.test',
        packs: {
          'acme/demo': { version: '1.0.0', sha256: SHA_A },
        },
      },
      null,
      2
    )}\n`
  );

  await assert.rejects(
    () =>
      runHubOutdated([], {
        cwd: dir,
        homeDir: dir,
        env: {},
        print: () => {},
        fetchImpl: async () =>
          new Response(JSON.stringify({ latest: [] }), { status: 200 }),
      }),
    /invalid latest version/
  );
});

test('classifyPin and runHubOutdated reject exotic built-ins, custom classes, control chars, sparse arrays, and 0 -> -0 length mutations', async () => {
  class CustomPin {}
  let unhandled = 0;
  const onUnhandled = () => {
    unhandled += 1;
  };
  process.on('unhandledRejection', onUnhandled);
  try {
    const rejected = Promise.reject(new Error('handled-outdated'));
    rejected.catch(() => {});
    async function* asyncGen() {
      yield 1;
    }

    const validFields = { version: '1.0.0', sha256: SHA_A };
    const exoticFactories = [
      () => new Date(),
      () => new Map(),
      () => new Set(),
      () => new WeakMap(),
      () => new WeakSet(),
      () => new WeakRef({}),
      () => new FinalizationRegistry(() => {}),
      () => new Error('boom'),
      () => rejected,
      () => new Number(1),
      () => new String('x'),
      () => new Boolean(true),
      () => new URL('https://example.test'),
      () => new URLSearchParams('a=1'),
      () => new DOMException('dom'),
      () => new AbortController(),
      () => new AbortController().signal,
      () => new Blob(['hi']),
      () => new TextEncoder(),
      () => new TextDecoder(),
      () => new ReadableStream(),
      () => new Map().entries(),
      () => new Set().values(),
      () =>
        (function* () {
          yield 1;
        })(),
      () => [][Symbol.iterator](),
      () => ''[Symbol.iterator](),
      () => ''.matchAll(/a/g),
      () => asyncGen(),
      () => ({ ...validFields, [Symbol.toStringTag]: 'Spoof' }),
    ];

    for (const make of exoticFactories) {
      for (const proto of [null, Object.prototype, undefined]) {
        const candidate = make();
        if (proto !== undefined) {
          Object.setPrototypeOf(candidate, proto);
        }
        try {
          Object.assign(candidate, validFields);
        } catch {
          /* read-only exotic */
        }
        assert.throws(
          () => classifyPin(candidate, validFields),
          /requires pinned and latest objects/
        );
        assert.throws(
          () => classifyPin(validFields, candidate),
          /requires pinned and latest objects/
        );
      }
    }

    assert.throws(
      () =>
        classifyPin(Object.assign(new CustomPin(), validFields), validFields),
      /requires pinned and latest objects/
    );

    const sparseArgs = [];
    sparseArgs.length = 1;
    await assert.rejects(
      () => runHubOutdated(sparseArgs),
      /Usage: knolo outdated/
    );

    const hugeArgs = new Proxy([], {
      get(target, prop, receiver) {
        if (prop === 'length') return 10_000_000;
        return Reflect.get(target, prop, receiver);
      },
    });
    await assert.rejects(
      () => runHubOutdated(hugeArgs),
      /Usage: knolo outdated/
    );

    // NUL and control-char argv rejection.
    await assert.rejects(
      () => runHubOutdated(['--json\0']),
      /Usage: knolo outdated/
    );
    await assert.rejects(
      () => runHubOutdated(['--registry', 'https://hub.example.test\0']),
      /Missing value for --registry/
    );
    await assert.rejects(
      () => runHubOutdated(['--registry', 'https://hub.example.test\n']),
      /Missing value for --registry/
    );
    await assert.rejects(
      () => runHubOutdated(['--registry', '-x']),
      /Missing value for --registry/
    );

    // Mid-parse length mutation and 0 -> -0 length mutation.
    let lenReads = 0;
    const negZeroMutatingArgs = new Proxy([], {
      get(target, prop, receiver) {
        if (prop === 'length') {
          lenReads += 1;
          return lenReads === 1 ? 0 : -0;
        }
        return Reflect.get(target, prop, receiver);
      },
    });
    await assert.rejects(
      () => runHubOutdated(negZeroMutatingArgs),
      /Usage: knolo outdated/
    );

    let stepReads = 0;
    const midMutatingArgs = new Proxy(['--json'], {
      get(target, prop, receiver) {
        if (prop === 'length') {
          stepReads += 1;
          return stepReads >= 3 ? 2 : 1;
        }
        return Reflect.get(target, prop, receiver);
      },
    });
    await assert.rejects(
      () => runHubOutdated(midMutatingArgs),
      /Usage: knolo outdated/
    );

    await new Promise((resolve) => setTimeout(resolve, 20));
    assert.equal(unhandled, 0);
  } finally {
    process.off('unhandledRejection', onUnhandled);
  }
});

test('classifyPin fails closed on throwing yanked getters/proxies and runHubOutdated rejects null options', async () => {
  const validPin = { version: '1.0.0', sha256: SHA_A };
  const throwingYanked = {
    version: '1.0.0',
    sha256: SHA_A,
    get yanked() {
      throw new Error('boom-yanked');
    },
  };
  assert.throws(() => classifyPin(validPin, throwingYanked), /yanked/);

  const proxyThrowingYanked = new Proxy(
    { version: '1.0.0', sha256: SHA_A },
    {
      get(target, prop, receiver) {
        if (prop === 'yanked') throw new Error('boom-proxy-yanked');
        return Reflect.get(target, prop, receiver);
      },
      getOwnPropertyDescriptor(target, prop) {
        if (prop === 'yanked') {
          return { configurable: true, enumerable: true, value: undefined };
        }
        return Reflect.getOwnPropertyDescriptor(target, prop);
      },
    }
  );
  assert.throws(() => classifyPin(validPin, proxyThrowingYanked), /yanked/);

  const proxyThrowingHasOwn = new Proxy(
    { version: '1.0.0', sha256: SHA_A },
    {
      getOwnPropertyDescriptor(target, prop) {
        if (prop === 'yanked') throw new Error('boom-hasown-yanked');
        return Reflect.getOwnPropertyDescriptor(target, prop);
      },
    }
  );
  assert.throws(() => classifyPin(validPin, proxyThrowingHasOwn), /yanked/);

  await assert.rejects(
    () => runHubOutdated(['--bogus'], null),
    /runHubOutdated options must be an object/
  );
  await assert.rejects(
    () => runHubOutdated([], null),
    /runHubOutdated options must be an object/
  );
});
