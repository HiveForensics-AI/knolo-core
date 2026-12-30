import assert from 'node:assert/strict';
import {
  existsSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  truncateSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import vm from 'node:vm';
import { createKnowledgeImageV5, createKnowledgeRunV1 } from '../dist/index.js';
import { DurableKnowledgeRunStoreV5 } from '../dist/node.js';

function makeTempDir(prefix) {
  return mkdtempSync(join(tmpdir(), prefix));
}

function makeInitialRun(agentId = 'agent-a', createdAt = 10) {
  const image = createKnowledgeImageV5({
    objects: [
      {
        kind: 'metadata',
        bytes: new TextEncoder().encode(`run image ${agentId}`),
        meta: {},
      },
    ],
  });
  return createKnowledgeRunV1({
    agentId,
    imageStateRoot: image.stateRoot,
    input: { task: agentId },
    createdAt,
  });
}

test('DurableKnowledgeRunStoreV5 refuses live/dangling symlinks and oversized store files without leaking locks', (t) => {
  const dir = makeTempDir('knolo-run-nofollow-');
  t.after(() => rmSync(dir, { recursive: true, force: true }));

  const realPath = join(dir, 'real-run.v5');
  const seed = DurableKnowledgeRunStoreV5.open(realPath, makeInitialRun());
  seed.close();
  const saved = readFileSync(realPath);

  const linkPath = join(dir, 'link-run.v5');
  symlinkSync(realPath, linkPath);
  assert.throws(
    () => DurableKnowledgeRunStoreV5.open(linkPath),
    /regular file/i
  );
  assert.equal(existsSync(`${linkPath}.lock`), false);
  assert.deepEqual(readFileSync(realPath), saved);

  const danglingPath = join(dir, 'dangling-run.v5');
  symlinkSync(join(dir, 'missing-run.v5'), danglingPath);
  assert.throws(
    () => DurableKnowledgeRunStoreV5.open(danglingPath, makeInitialRun()),
    /regular file/i
  );
  assert.equal(existsSync(`${danglingPath}.lock`), false);
  assert.equal(existsSync(join(dir, 'missing-run.v5')), false);

  assert.throws(() => DurableKnowledgeRunStoreV5.open(dir), /regular file/i);
  assert.equal(existsSync(`${dir}.lock`), false);
  assert.throws(
    () => DurableKnowledgeRunStoreV5.open(`${dir}/..`),
    /directory path/i
  );
  assert.throws(
    () => DurableKnowledgeRunStoreV5.open(tmpdir()),
    /regular file/i
  );

  const bigPath = join(dir, 'oversized-run.v5');
  writeFileSync(bigPath, '');
  truncateSync(bigPath, 64 * 1024 * 1024 + 1);
  assert.throws(() => DurableKnowledgeRunStoreV5.open(bigPath), /exceeds/i);
  assert.equal(existsSync(`${bigPath}.lock`), false);
});

test('DurableKnowledgeRunStoreV5 snapshotValue rejects revoked Proxies, O(1) sparse/huge/mutating arrays, and NaN/Infinity/-0 cleanly', (t) => {
  const dir = makeTempDir('knolo-run-snap-');
  t.after(() => rmSync(dir, { recursive: true, force: true }));

  const base = makeInitialRun();
  const revokedArr = Proxy.revocable([], {});
  revokedArr.revoke();

  const hugeLenProxy = new Proxy([], {
    get(target, prop, receiver) {
      if (prop === 'length') return 5_000_000_000;
      return Reflect.get(target, prop, receiver);
    },
  });
  const negZeroLenProxy = new Proxy([], {
    get(target, prop, receiver) {
      if (prop === 'length') return -0;
      return Reflect.get(target, prop, receiver);
    },
  });
  let mutReads = 0;
  const mutLen0ToNeg0 = new Proxy([], {
    get(target, prop, receiver) {
      if (prop === 'length') {
        mutReads += 1;
        return mutReads === 1 ? 0 : -0;
      }
      return Reflect.get(target, prop, receiver);
    },
  });
  const sparse10m = new Array(10_000_000);
  const sparseTail = [];
  sparseTail[10_000_000] = base.events[0];

  const badRuns = [
    { ...base, events: revokedArr.proxy },
    { ...base, events: hugeLenProxy },
    { ...base, events: negZeroLenProxy },
    { ...base, events: mutLen0ToNeg0 },
    { ...base, events: sparse10m },
    { ...base, events: sparseTail },
    { ...base, input: { bad: Number.NaN } },
    { ...base, input: { bad: Number.POSITIVE_INFINITY } },
    { ...base, input: { bad: Number.NEGATIVE_INFINITY } },
    { ...base, input: { bad: -0 } },
    (() => {
      const rab = new ArrayBuffer(16, { maxByteLength: 64 });
      const oob = new Uint8Array(rab, 8, 4);
      rab.resize(4);
      return { ...base, input: { bytes: oob } };
    })(),
  ];

  const t0 = Date.now();
  for (let i = 0; i < badRuns.length; i += 1) {
    const p = join(dir, `bad-${i}.v5`);
    assert.throws(
      () => DurableKnowledgeRunStoreV5.open(p, badRuns[i]),
      (err) =>
        err instanceof Error &&
        !(err instanceof TypeError) &&
        !(err instanceof RangeError) &&
        /Malformed V5 durable run/i.test(err.message),
      `badRuns[${i}] must throw Malformed V5 durable run`
    );
    assert.equal(existsSync(`${p}.lock`), false);
  }
  assert.ok(Date.now() - t0 < 1000, 'sparse/huge array rejection must be O(1)');
});

test('DurableKnowledgeRunStoreV5 rejects prototype-stripped URL, URLSearchParams, DOMException, WeakRef, FinalizationRegistry, and rejected Promise runs', async (t) => {
  const dir = makeTempDir('knolo-run-brands-');
  t.after(() => rmSync(dir, { recursive: true, force: true }));

  let unhandled = 0;
  const onUnhandled = () => {
    unhandled += 1;
  };
  process.on('unhandledRejection', onUnhandled);
  try {
    const base = makeInitialRun();
    const rejected = Promise.reject(new Error('probe'));
    rejected.catch(() => {});
    const xrRejected = vm.runInNewContext(
      'const p = Promise.reject(new Error("xr")); p.catch(() => {}); Object.setPrototypeOf(p, null); p'
    );
    const exotics = [
      Object.assign(
        Object.setPrototypeOf(new URL('https://example.com'), null),
        base
      ),
      Object.assign(
        Object.setPrototypeOf(new URL('https://example.com'), Object.prototype),
        base
      ),
      Object.assign(
        Object.setPrototypeOf(new URLSearchParams('a=1'), null),
        base
      ),
      Object.assign(
        Object.setPrototypeOf(new URLSearchParams('a=1'), Object.prototype),
        base
      ),
      Object.assign(Object.setPrototypeOf(new DOMException('d'), null), base),
      Object.assign(
        Object.setPrototypeOf(new DOMException('d'), Object.prototype),
        base
      ),
      Object.assign(Object.setPrototypeOf(new WeakRef({}), null), base),
      Object.assign(
        Object.setPrototypeOf(new FinalizationRegistry(() => {}), null),
        base
      ),
      Object.assign(Object.setPrototypeOf(rejected, null), base),
      Object.assign(xrRejected, base),
    ];

    for (let i = 0; i < exotics.length; i += 1) {
      const p = join(dir, `exotic-${i}.v5`);
      assert.throws(
        () => DurableKnowledgeRunStoreV5.open(p, exotics[i]),
        /Malformed V5 durable run/i
      );
      assert.equal(existsSync(`${p}.lock`), false);
    }

    await new Promise((resolve) => setTimeout(resolve, 20));
    assert.equal(unhandled, 0);
  } finally {
    process.off('unhandledRejection', onUnhandled);
  }
});
