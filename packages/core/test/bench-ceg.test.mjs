import assert from 'node:assert/strict';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import vm from 'node:vm';
import {
  assertSidecarChanged,
  payloadEqual,
  runCegBenchmark,
  sourceFor,
  utf8ByteLength,
  validateIsoDate,
  writeReportAtomic,
} from '../scripts/bench-ceg.mjs';

function buildStrippedExotics(validFields) {
  const factories = [
    () => new Error('err'),
    () => new Date(),
    () => /re/,
    () => new Map(),
    () => new Set(),
    () => new WeakMap(),
    () => new WeakSet(),
    () => new WeakRef({}),
    () => new FinalizationRegistry(() => {}),
    () => {
      const p = Promise.reject(new Error('rejected'));
      p.catch(() => {});
      return p;
    },
    () => new ArrayBuffer(4),
    () => new URL('https://example.com'),
    () => new URLSearchParams('a=1'),
    () => new AbortController(),
    () => new AbortController().signal,
    () => new Blob(['x']),
    () => new TextEncoder(),
    () => new TextDecoder(),
    () => new DOMException('x'),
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
    () => new Map().values(),
    () => new Set().values(),
  ];
  const out = [];
  for (const make of factories) {
    out.push(Object.assign(Object.setPrototypeOf(make(), null), validFields));
    out.push(
      Object.assign(
        Object.setPrototypeOf(make(), Object.prototype),
        validFields
      )
    );
  }
  return out;
}

test('payloadEqual, assertSidecarChanged, and utf8ByteLength handle cross-realm Uint8Array and reject prototype spoofs, detached, and shrunk OOB resizable buffers', () => {
  assert.equal(payloadEqual('{"a":1}', '{"a":1}'), true);
  assert.equal(payloadEqual('{"a":1}', '{"a":2}'), false);

  const first = new Uint8Array([1, 2, 3, 4]);
  const copy = new Uint8Array([1, 2, 3, 4]);
  assert.notEqual(first, copy);
  assert.equal(payloadEqual(first, copy), true);

  const crossRealm = vm.runInNewContext('new Uint8Array([1, 2, 3, 4])');
  assert.equal(payloadEqual(crossRealm, first), true);
  assert.equal(utf8ByteLength(crossRealm), 4);

  const backed = new Uint8Array([99, 1, 2, 3, 4, 88]);
  const slice = backed.subarray(1, 5);
  assert.equal(payloadEqual(first, slice), true);

  const liveRab = new ArrayBuffer(8, { maxByteLength: 16 });
  const liveRabView = new Uint8Array(liveRab, 2, 4);
  liveRabView.set([1, 2, 3, 4]);
  assert.equal(payloadEqual(liveRabView, first), true);
  assert.equal(utf8ByteLength(liveRabView), 4);

  const oobRab = new ArrayBuffer(8, { maxByteLength: 16 });
  const oobView = new Uint8Array(oobRab, 4, 4);
  oobRab.resize(2);
  assert.throws(() => payloadEqual(oobView, new Uint8Array(0)), TypeError);
  assert.throws(() => utf8ByteLength(oobView), TypeError);

  const sab = new SharedArrayBuffer(4);
  const sabView = new Uint8Array(sab);
  sabView.set([1, 2, 3, 4]);
  assert.equal(payloadEqual(sabView, first), true);
  assert.equal(utf8ByteLength(sabView), 4);

  const spoofed = Object.setPrototypeOf(
    { byteLength: 4, 0: 1, 1: 2, 2: 3, 3: 4 },
    Uint8Array.prototype
  );
  assert.throws(() => payloadEqual(spoofed, first), TypeError);
  const evilSpoof = Object.setPrototypeOf(
    { byteLength: 'EVIL' },
    Uint8Array.prototype
  );
  assert.throws(() => utf8ByteLength(evilSpoof), TypeError);

  const detached = new Uint8Array([1, 2, 3, 4]);
  const mc = new MessageChannel();
  mc.port1.postMessage(detached.buffer, [detached.buffer]);
  mc.port1.close();
  mc.port2.close();
  assert.throws(() => payloadEqual(detached, first), TypeError);
  assert.throws(() => utf8ByteLength(detached), TypeError);

  const mutated = new Uint8Array([1, 2, 9, 4]);
  assert.equal(payloadEqual(first, mutated), false);
  assert.equal(payloadEqual(first, new Uint8Array([1, 2, 3])), false);
  assert.throws(() => payloadEqual(first, '{"a":1}'), TypeError);
  assert.throws(() => payloadEqual(first, [1, 2, 3, 4]), TypeError);

  assert.throws(
    () =>
      assertSidecarChanged(
        { bytes: '{"a":1}', semanticRoot: 'sha256-1' },
        { bytes: '{"a":1}', semanticRoot: 'sha256-2' }
      ),
    /relation edit did not change the sidecar/
  );
  assert.throws(
    () =>
      assertSidecarChanged(
        { bytes: crossRealm, semanticRoot: 'sha256-1' },
        { bytes: copy, semanticRoot: 'sha256-2' }
      ),
    /relation edit did not change the sidecar/
  );
  assert.throws(
    () =>
      assertSidecarChanged(
        { bytes: '{"a":1}', semanticRoot: 'sha256-same' },
        { bytes: '{"a":2}', semanticRoot: 'sha256-same' }
      ),
    /relation edit did not change the semanticRoot/
  );
  assert.doesNotThrow(() =>
    assertSidecarChanged(
      { bytes: '{"a":1}', semanticRoot: 'sha256-1' },
      { bytes: '{"a":2}', semanticRoot: 'sha256-2' }
    )
  );
  assert.equal(utf8ByteLength('abc'), 3);
  assert.equal(utf8ByteLength('\u00e9'), 2);
  assert.equal(utf8ByteLength(first), 4);
  assert.throws(() => utf8ByteLength(123), TypeError);
});

test('runCegBenchmark executes end-to-end with dynamic ISO date, atomic write, and rebuild verification', () => {
  const tmpDir = mkdtempSync(path.join(os.tmpdir(), 'knolo-bench-ceg-'));
  try {
    const outPath = path.join(tmpDir, 'nested', 'ceg-benchmarks.json');
    const logs = [];
    const report = runCegBenchmark({
      sizes: [4, 8],
      rebuildSize: 4,
      outPath,
      log: (line) => logs.push(line),
      name: 'plain',
      message: 'plain',
      code: 1,
      type: 'plain',
      status: 200,
      method: 'GET',
      locked: false,
      baseName: 'en',
    });

    assert.match(report.generated, /^\d{4}-\d{2}-\d{2}$/);
    assert.notEqual(report.generated, '2026-10-10');
    assert.equal(report.compiler, 'ceg-source-1');
    assert.equal(report.rows.length, 2);
    assert.equal(report.rows[0].nodes, 4);
    assert.equal(report.rows[0].relations, 3);
    assert.equal(report.rows[1].nodes, 8);
    assert.equal(report.rows[1].relations, 7);
    assert.equal(report.rebuild50k.semanticRootChanged, true);
    assert.equal(logs.length, 3);

    const disk = JSON.parse(readFileSync(outPath, 'utf8'));
    assert.deepEqual(disk, report);
    assert.deepEqual(readdirSync(path.dirname(outPath)), [
      'ceg-benchmarks.json',
    ]);
  } finally {
    rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('validateIsoDate, sourceFor, and runCegBenchmark reject non-coercible, all 84 stripped exotic built-ins, inherited, and invalid options upfront', () => {
  assert.equal(validateIsoDate('2026-12-30'), '2026-12-30');
  assert.throws(() => validateIsoDate('2026-02-31'), RangeError);
  assert.throws(() => validateIsoDate('2026-13-01'), RangeError);
  assert.throws(() => validateIsoDate('not-a-date'), RangeError);
  assert.throws(() => validateIsoDate(Object.create(null)), TypeError);
  assert.throws(
    () =>
      validateIsoDate({
        toString() {
          throw new Error('USER_BOOM');
        },
      }),
    TypeError
  );

  const { proxy: revoked, revoke } = Proxy.revocable({}, {});
  revoke();
  assert.throws(() => validateIsoDate(revoked), TypeError);

  assert.throws(() => sourceFor(0, 'ev-1'), RangeError);
  assert.throws(() => sourceFor(-1, 'ev-1'), RangeError);
  assert.throws(() => sourceFor(1.5, 'ev-1'), RangeError);
  assert.throws(() => sourceFor(2, ''), TypeError);

  const sparse = new Array(2);
  sparse[1] = 4;
  assert.throws(
    () => runCegBenchmark({ sizes: sparse, writeFile: false, log: () => {} }),
    RangeError
  );
  const throwingRevokedSizes = new Proxy([4], {
    get(target, prop, receiver) {
      if (prop === 'length') throw revoked;
      return Reflect.get(target, prop, receiver);
    },
  });
  assert.throws(
    () =>
      runCegBenchmark({
        sizes: throwingRevokedSizes,
        writeFile: false,
        log: () => {},
      }),
    RangeError
  );
  assert.throws(
    () =>
      runCegBenchmark({
        sizes: [4],
        rebuildSize: 1,
        writeFile: false,
        log: () => {},
      }),
    RangeError
  );

  const validFields = {
    sizes: [4],
    rebuildSize: 4,
    writeFile: false,
    log: () => {},
  };
  const strippedExotics = buildStrippedExotics(validFields);
  assert.equal(strippedExotics.length, 84);
  for (const badOpts of [
    null,
    [],
    revoked,
    DOMException.prototype,
    EventTarget.prototype,
    Headers.prototype,
    Intl.DateTimeFormat.prototype,
    Object.create(validFields),
    ...strippedExotics,
  ]) {
    assert.throws(() => runCegBenchmark(badOpts), TypeError);
  }

  const tmpDir = mkdtempSync(path.join(os.tmpdir(), 'knolo-bench-ceg-opts-'));
  try {
    const outPath = path.join(tmpDir, 'never-written.json');
    let compileCalled = false;
    assert.throws(
      () =>
        runCegBenchmark({
          sizes: [4],
          rebuildSize: 4,
          outPath,
          writeFile: 'false',
          log: () => {},
          compileFn: () => {
            compileCalled = true;
            return { ok: false, diagnostics: [] };
          },
        }),
      TypeError
    );
    assert.equal(compileCalled, false);
    assert.equal(existsSync(outPath), false);

    assert.throws(
      () =>
        runCegBenchmark({
          sizes: [4],
          rebuildSize: 4,
          writeFile: false,
          log: 123,
          compileFn: () => {
            compileCalled = true;
            return { ok: false, diagnostics: [] };
          },
        }),
      TypeError
    );
    assert.equal(compileCalled, false);

    assert.throws(
      () =>
        runCegBenchmark({
          sizes: [4],
          rebuildSize: 4,
          outPath: '',
          writeFile: true,
          log: () => {},
          compileFn: () => {
            compileCalled = true;
            return { ok: false, diagnostics: [] };
          },
        }),
      TypeError
    );
    assert.equal(compileCalled, false);

    assert.throws(
      () =>
        runCegBenchmark({
          sizes: [4],
          rebuildSize: 4,
          outPath,
          log: () => {},
          lintFn: () => 'not-an-array',
        }),
      TypeError
    );
    assert.throws(
      () =>
        runCegBenchmark({
          sizes: [4],
          rebuildSize: 4,
          outPath,
          log: () => {},
          lintFn: () => [null],
        }),
      TypeError
    );
    const hugeSparseDiags = new Array(10_000_000);
    assert.throws(
      () =>
        runCegBenchmark({
          sizes: [4],
          rebuildSize: 4,
          outPath,
          log: () => {},
          lintFn: () => hugeSparseDiags,
        }),
      TypeError
    );
    assert.throws(
      () =>
        runCegBenchmark({
          sizes: [4],
          rebuildSize: 4,
          outPath,
          log: () => {},
          lintFn: () => [
            {
              severity: 'error',
              code: 'CEG_SYNTHETIC_ERROR',
              path: 'relations',
              message: 'synthetic lint failure',
            },
          ],
        }),
      /lint 4 .*CEG_SYNTHETIC_ERROR/
    );
    assert.throws(
      () =>
        runCegBenchmark({
          sizes: [4],
          rebuildSize: 4,
          outPath,
          log: () => {},
          compileFn: () => null,
        }),
      TypeError
    );
    assert.equal(existsSync(outPath), false);
  } finally {
    rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('writeReportAtomic refuses undefined JSON, trailing separators, NUL bytes, directories, leaf symlinks, and symlinked ancestor dirs', () => {
  const tmpDir = mkdtempSync(path.join(os.tmpdir(), 'knolo-bench-ceg-atomic-'));
  try {
    const undefPath = path.join(tmpDir, 'undef.json');
    assert.throws(() => writeReportAtomic(undefPath, undefined), TypeError);
    assert.equal(existsSync(undefPath), false);

    assert.throws(() => writeReportAtomic('', {}), TypeError);
    assert.throws(
      () => writeReportAtomic(path.join(tmpDir, 'bad\0.json'), {}),
      TypeError
    );
    const trailingSlashPath = path.join(tmpDir, 'should-be-dir') + path.sep;
    assert.throws(
      () => writeReportAtomic(trailingSlashPath, { ok: 1 }),
      TypeError
    );
    assert.equal(existsSync(path.join(tmpDir, 'should-be-dir')), false);
    assert.throws(
      () => writeReportAtomic(tmpDir, { ok: true }),
      /Refusing to overwrite directory/
    );

    const targetFile = path.join(tmpDir, 'target.json');
    writeFileSync(targetFile, '{"keep":true}\n', 'utf8');
    const linkPath = path.join(tmpDir, 'link.json');
    let symlinkCreated = false;
    try {
      symlinkSync(targetFile, linkPath);
      symlinkCreated = true;
    } catch (err) {
      if (!err || (err.code !== 'EPERM' && err.code !== 'EACCES')) {
        throw err;
      }
    }
    if (symlinkCreated) {
      assert.throws(
        () => writeReportAtomic(linkPath, { overwritten: true }),
        /Refusing to overwrite symbolic link/
      );
      assert.equal(readFileSync(targetFile, 'utf8'), '{"keep":true}\n');
    }

    const realSubDir = path.join(tmpDir, 'real-dir');
    mkdirSync(realSubDir);
    const symDir = path.join(tmpDir, 'sym-dir');
    symlinkSync(
      realSubDir,
      symDir,
      process.platform === 'win32' ? 'junction' : 'dir'
    );
    assert.throws(
      () => writeReportAtomic(symDir, { overwritten: true }),
      /Refusing to overwrite symbolic link/
    );
    assert.throws(
      () =>
        writeReportAtomic(path.join(symDir, 'escaped.json'), { pwned: true }),
      /Refusing to traverse symbolic link ancestor/
    );
    assert.equal(existsSync(path.join(realSubDir, 'escaped.json')), false);
  } finally {
    rmSync(tmpDir, { recursive: true, force: true });
  }
});
