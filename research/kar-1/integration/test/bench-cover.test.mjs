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
  combinationSum,
  evaluateCell,
  privateRequirements,
  runCoverBenchmark,
  shared,
  summarizeCoverRows,
  writeReportAtomic,
} from '../bench/cover.mjs';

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

test('combinationSum uses exact BigInt arithmetic and rejects overflow or invalid inputs', () => {
  assert.equal(combinationSum(0, 0), 1);
  assert.equal(combinationSum(15, 15), 32768);
  assert.equal(combinationSum(20, 5), 21700);
  assert.equal(combinationSum(50, 50), 1125899906842624);

  assert.throws(() => combinationSum(60, 30), RangeError);
  assert.throws(() => combinationSum(1100, 550), RangeError);

  assert.throws(() => combinationSum(-1, 2), RangeError);
  assert.throws(() => combinationSum(2, -1), RangeError);
  assert.throws(() => combinationSum(-0, 1), RangeError);
  assert.throws(() => combinationSum(1, -0), RangeError);
  assert.throws(() => combinationSum(1.5, 1), RangeError);
  assert.throws(() => combinationSum(Number.NaN, 1), RangeError);
  assert.throws(() => combinationSum('5', 2), RangeError);
});

test('evaluateCell validates frontier assignments, verifies output, and handles exotics/Proxies safely', async () => {
  const cell = evaluateCell({
    name: 'shared-mask',
    candidates: 4,
    requirementIds: ['r0', 'r1'],
    frontiers: 2,
    cardinality: 2,
    assignment: shared,
  });
  assert.equal(cell.series, 'shared-mask');
  assert.equal(cell.status, 'SATISFIED');
  assert.equal(cell.combinationsThroughCardinality, 11);

  assert.throws(
    () =>
      evaluateCell({
        name: 'bad-assignment',
        candidates: 2,
        requirementIds: ['r0', 'r1'],
        frontiers: 2,
        cardinality: 1,
        assignment: () => ['unknown-req'],
      }),
    RangeError
  );

  assert.throws(
    () =>
      evaluateCell({
        name: 'empty-assignment',
        candidates: 2,
        requirementIds: ['r0'],
        frontiers: 1,
        cardinality: 1,
        assignment: () => [],
      }),
    RangeError
  );

  assert.throws(
    () =>
      evaluateCell({
        name: 'too-many-frontiers',
        candidates: 6,
        requirementIds: ['r0', 'r1', 'r2', 'r3', 'r4', 'r5'],
        frontiers: 6,
        cardinality: 1,
        assignment: shared,
      }),
    RangeError
  );
  assert.throws(
    () =>
      evaluateCell({
        name: 'frontiers-gt-reqs',
        candidates: 4,
        requirementIds: ['r0'],
        frontiers: 2,
        cardinality: 1,
        assignment: shared,
      }),
    RangeError
  );
  assert.throws(
    () =>
      evaluateCell({
        name: 'dup-reqs',
        candidates: 2,
        requirementIds: ['r0', 'r0'],
        frontiers: 1,
        cardinality: 1,
        assignment: shared,
      }),
    RangeError
  );

  const benign = evaluateCell({
    name: 'plain-ok',
    message: 'ok',
    code: 1,
    candidates: 2,
    requirementIds: ['p0', 'p1'],
    frontiers: 2,
    cardinality: 2,
    assignment: privateRequirements,
  });
  assert.equal(benign.status, 'SATISFIED');

  // Both raw and prototype-stripped rejected Promises must not trigger unhandledRejection
  const unhandled = [];
  const onUnhandled = (reason) => unhandled.push(reason);
  process.on('unhandledRejection', onUnhandled);
  try {
    const bareRejected = Object.setPrototypeOf(
      Promise.reject(new Error('cover-unhandled')),
      null
    );
    assert.throws(() => runCoverBenchmark(bareRejected), TypeError);
    assert.throws(
      () => runCoverBenchmark(Promise.reject(new Error('raw-rc'))),
      TypeError
    );
    assert.throws(
      () => evaluateCell(Promise.reject(new Error('raw-ec'))),
      TypeError
    );
    assert.throws(
      () => summarizeCoverRows(Promise.reject(new Error('raw-rows'))),
      TypeError
    );
    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(unhandled.length, 0);
  } finally {
    process.off('unhandledRejection', onUnhandled);
  }

  // Proxy throwing revoked Proxy on .length or getter must normalize to TypeError
  const rev = Proxy.revocable({}, {});
  rev.revoke();
  const badCounts = new Proxy([4], {
    get(target, prop, receiver) {
      if (prop === 'length') throw rev.proxy;
      return Reflect.get(target, prop, receiver);
    },
  });
  assert.throws(
    () =>
      runCoverBenchmark({
        candidateCounts: badCounts,
        writeFile: false,
        log: false,
      }),
    TypeError
  );

  let rowReads = 0;
  const unstableRows = new Proxy([cell], {
    get(target, prop, receiver) {
      if (prop === 'length') {
        rowReads += 1;
        return rowReads === 1 ? 1 : 0;
      }
      return Reflect.get(target, prop, receiver);
    },
  });
  assert.throws(() => summarizeCoverRows(unstableRows), TypeError);

  assert.throws(
    () =>
      summarizeCoverRows([
        {
          get series() {
            throw rev.proxy;
          },
        },
      ]),
    TypeError
  );

  for (const exotic of makeStrippedExotics()) {
    assert.throws(() => evaluateCell(exotic), TypeError);
    assert.throws(() => runCoverBenchmark(exotic), TypeError);
    assert.throws(() => summarizeCoverRows([exotic]), TypeError);
  }
});

test('runCoverBenchmark validates outPath upfront, writes atomically, and refuses symlink/directory paths', () => {
  // Upfront outPath validation fails fast without running the 470-cell default matrix
  const t0 = performance.now();
  assert.throws(
    () =>
      runCoverBenchmark({
        writeFile: true,
        outPath: 'bad\0path.json',
        log: false,
      }),
    TypeError
  );
  assert.equal(performance.now() - t0 < 500, true);

  const tmpDir = mkdtempSync(path.join(os.tmpdir(), 'knolo-cover-test-'));
  try {
    const outPath = path.join(tmpDir, 'cover-results.json');
    const summary = runCoverBenchmark({
      candidateCounts: [4],
      requirementCounts: [2],
      frontierCounts: [1, 2],
      cardinalities: [1, 2],
      outPath,
      writeFile: true,
      log: false,
    });
    assert.equal(summary.profile, 'minimum-cover');
    assert.equal(summary.cells > 0, true);
    const parsed = JSON.parse(readFileSync(outPath, 'utf8'));
    assert.equal(parsed.cells, summary.cells);
    assert.equal(parsed.rows.length, summary.cells);

    assert.throws(() => writeReportAtomic(outPath, null), TypeError);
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
