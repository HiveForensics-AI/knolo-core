import assert from 'node:assert/strict';
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {
  DEFAULT_FAMILIES,
  FRONTIER_SIZE,
  build,
  measure,
  percentile,
  runScaleBenchmark,
  summarize,
  writeReportAtomic,
} from '../bench/scale.mjs';

function makeStrippedExotics() {
  const rejected = Promise.reject(new Error('probe'));
  rejected.catch(() => {});
  const factories = [
    () => new Date(),
    () => /a/,
    () => new Map(),
    () => new Set(),
    () => new WeakMap(),
    () => new WeakSet(),
    () => new WeakRef({}),
    () => new FinalizationRegistry(() => {}),
    () => rejected,
    () => new Error('e'),
    () => new ArrayBuffer(4),
    () => new Uint8Array(4),
    () => new DataView(new ArrayBuffer(4)),
    () => new URL('https://example.com'),
    () => new URLSearchParams('a=1'),
    () => new AbortController(),
    () => new AbortController().signal,
    () => new Blob(['x']),
    () => new TextEncoder(),
    () => new TextDecoder(),
    () => new DOMException('bad'),
    () => new EventTarget(),
    () => new Event('x'),
    () => new ReadableStream(),
    () => new WritableStream(),
    () => new TransformStream(),
    () => new Headers(),
    () => new FormData(),
    () => new Response('x'),
    () => new Request('https://example.com'),
    () => new Intl.DateTimeFormat('en'),
    () => new Intl.NumberFormat('en'),
    () => new Intl.Collator('en'),
    () => new Intl.PluralRules('en'),
    () => new Intl.RelativeTimeFormat('en'),
    () => new Intl.ListFormat('en'),
    () => new Intl.Segmenter('en'),
    () => new Intl.DisplayNames('en', { type: 'region' }),
    () => new Intl.Locale('en'),
    () => [][Symbol.iterator](),
    () => ''[Symbol.iterator](),
    () => 'a'.matchAll(/a/g),
  ];
  const out = [];
  for (const factory of factories) {
    out.push(Object.setPrototypeOf(factory(), null));
    out.push(Object.setPrototypeOf(factory(), Object.prototype));
  }
  return out;
}

test('percentile and summarize reject empty, sparse, non-finite, and -0 samples', () => {
  assert.deepEqual(summarize([10, 2, 8, 4, 6]), { p50: 6, p95: 10, max: 10 });
  assert.equal(percentile([5, 1, 9], 0), 1);
  assert.equal(percentile([5, 1, 9], 100), 9);

  assert.throws(() => percentile([], 50), RangeError);
  assert.throws(() => summarize([]), RangeError);
  assert.throws(() => percentile([1, Number.NaN, 2], 50), RangeError);
  assert.throws(() => summarize([1, Number.POSITIVE_INFINITY]), RangeError);
  assert.throws(() => summarize([-0, 1]), RangeError);
  assert.throws(() => percentile([1, 2], -1), RangeError);
  assert.throws(() => percentile([1, 2], 101), RangeError);
  assert.throws(() => percentile([1, 2], Number.NaN), RangeError);
  assert.throws(() => percentile([1, 2], -0), RangeError);

  const sparse = new Array(3);
  sparse[0] = 1;
  sparse[2] = 3;
  assert.throws(() => summarize(sparse), TypeError);

  const large = Array.from({ length: 150000 }, (_, i) => i + 1);
  const summary = summarize(large);
  assert.equal(summary.max, 150000);
});

test('FRONTIER_SIZE guards malformed, sparse, Proxy, TOCTOU, and exotic inputs without unhandled rejections', async () => {
  assert.equal(FRONTIER_SIZE({ ok: false }), 0);
  assert.equal(
    FRONTIER_SIZE({ ok: true, frontiers: { F_S: ['e01', 'e02'], F_O: [] } }),
    2
  );
  assert.equal(
    FRONTIER_SIZE(
      Object.assign(Object.create(null), {
        ok: true,
        frontiers: Object.assign(Object.create(null), { F_S: ['e01'] }),
      })
    ),
    1
  );

  assert.throws(() => FRONTIER_SIZE(null), TypeError);
  assert.throws(() => FRONTIER_SIZE({ ok: true }), TypeError);
  assert.throws(
    () => FRONTIER_SIZE({ ok: true, frontiers: { F_S: 'not-array' } }),
    TypeError
  );
  const sparse = new Array(2);
  sparse[0] = 'e01';
  assert.throws(
    () => FRONTIER_SIZE({ ok: true, frontiers: { F_S: sparse } }),
    TypeError
  );

  // Proxy getter throwing a revoked Proxy must normalize to TypeError (never leak raw revoked Proxy)
  const revoked = Proxy.revocable({ ok: true, frontiers: { F_S: [] } }, {});
  revoked.revoke();
  assert.throws(() => FRONTIER_SIZE(revoked.proxy), TypeError);
  assert.throws(
    () =>
      FRONTIER_SIZE({
        get ok() {
          throw revoked.proxy;
        },
      }),
    TypeError
  );

  // Shrinking array Proxy caught by end-length stability check
  let reads = 0;
  const unstableIds = new Proxy(['e01', 'e02'], {
    get(target, prop, receiver) {
      if (prop === 'length') {
        reads += 1;
        return reads === 1 ? 2 : 1;
      }
      return Reflect.get(target, prop, receiver);
    },
  });
  assert.throws(
    () => FRONTIER_SIZE({ ok: true, frontiers: { F_S: unstableIds } }),
    TypeError
  );

  // Both raw and prototype-stripped rejected Promises must not fire unhandledRejection
  const unhandled = [];
  const onUnhandled = (reason) => unhandled.push(reason);
  process.on('unhandledRejection', onUnhandled);
  try {
    const bareRejected = Object.setPrototypeOf(
      Promise.reject(new Error('scale-unhandled')),
      null
    );
    assert.throws(() => FRONTIER_SIZE(bareRejected), TypeError);
    assert.throws(
      () => FRONTIER_SIZE(Promise.reject(new Error('raw-fs'))),
      TypeError
    );
    assert.throws(
      () => runScaleBenchmark(Promise.reject(new Error('raw-rs'))),
      TypeError
    );
    assert.throws(
      () => summarize(Promise.reject(new Error('raw-sum'))),
      TypeError
    );
    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(unhandled.length, 0);
  } finally {
    process.off('unhandledRejection', onUnhandled);
  }

  for (const exotic of makeStrippedExotics()) {
    assert.throws(() => FRONTIER_SIZE(exotic), TypeError);
    assert.throws(
      () => FRONTIER_SIZE({ ok: true, frontiers: exotic }),
      TypeError
    );
  }
});

test('build, measure, and runScaleBenchmark validate upfront outPath, Proxy sizes, and write atomically', () => {
  assert.throws(() => build(1, 1), RangeError);
  assert.throws(() => build(10, 0), RangeError);
  assert.throws(() => build(-0, 1), RangeError);

  // Upfront outPath validation must reject BEFORE calling family.depth() / measure()
  let depthCalled = false;
  assert.throws(
    () =>
      runScaleBenchmark({
        sizes: [10],
        families: [
          {
            name: 'upfront-check',
            degree: 1,
            depth: () => {
              depthCalled = true;
              return 4;
            },
          },
        ],
        reps: 1,
        writeFile: true,
        outPath: 'bad\0path.json',
        log: false,
      }),
    TypeError
  );
  assert.equal(depthCalled, false);

  // Proxy sizes throwing a revoked Proxy on .length must raise TypeError
  const rev = Proxy.revocable({}, {});
  rev.revoke();
  const badSizes = new Proxy([10], {
    get(target, prop, receiver) {
      if (prop === 'length') throw rev.proxy;
      return Reflect.get(target, prop, receiver);
    },
  });
  assert.throws(
    () => runScaleBenchmark({ sizes: badSizes, writeFile: false, log: false }),
    TypeError
  );

  const tmpDir = mkdtempSync(path.join(os.tmpdir(), 'knolo-scale-test-'));
  try {
    const outPath = path.join(tmpDir, 'scale-results.json');
    const rows = runScaleBenchmark({
      sizes: [12],
      families: [DEFAULT_FAMILIES[0]],
      reps: 2,
      outPath,
      writeFile: true,
      log: false,
    });
    assert.equal(rows.length, 1);
    assert.equal(rows[0].status, 'SATISFIED');
    assert.equal(rows[0].visitedEdges, 11);
    assert.equal(rows[0].frontierSize, 8);
    assert.equal(rows[0].reps, 2);

    const parsed = JSON.parse(readFileSync(outPath, 'utf8'));
    assert.equal(parsed.length, 1);
    assert.equal(parsed[0].nodes, 12);

    const benignFamily = {
      name: 'plain-family',
      message: 'ok',
      code: 1,
      degree: 1,
      depth: () => 4,
    };
    const row2 = measure(10, benignFamily, { reps: 1 });
    assert.equal(row2.family, 'plain-family');

    for (const exotic of makeStrippedExotics()) {
      assert.throws(() => runScaleBenchmark(exotic), TypeError);
      assert.throws(() => measure(10, exotic), TypeError);
    }

    assert.throws(() => writeReportAtomic(outPath, 123), TypeError);
    assert.throws(() => writeReportAtomic('', '{}'), TypeError);
    assert.throws(() => writeReportAtomic(`${outPath}\0`, '{}'), TypeError);
    assert.throws(
      () => writeReportAtomic(`${tmpDir}${path.sep}`, '{}'),
      TypeError
    );
    assert.throws(() => writeReportAtomic(tmpDir, '{}'), /directory/i);

    const victim = path.join(tmpDir, 'victim.json');
    writeFileSync(victim, '{"keep":true}\n', 'utf8');
    const leafLink = path.join(tmpDir, 'leaf-link.json');
    const realSub = path.join(tmpDir, 'real-sub');
    mkdirSync(realSub);
    const dirLink = path.join(tmpDir, 'dir-link');
    let symOk = true;
    try {
      symlinkSync(victim, leafLink);
      symlinkSync(realSub, dirLink, 'dir');
    } catch {
      symOk = false;
    }
    if (symOk) {
      assert.throws(
        () => writeReportAtomic(leafLink, '{"overwrite":true}\n'),
        /symbolic link/i
      );
      assert.equal(readFileSync(victim, 'utf8'), '{"keep":true}\n');
      assert.throws(
        () => writeReportAtomic(path.join(dirLink, 'out.json'), '{}'),
        /symbolic link/i
      );
    }
  } finally {
    rmSync(tmpDir, { recursive: true, force: true });
  }
});
