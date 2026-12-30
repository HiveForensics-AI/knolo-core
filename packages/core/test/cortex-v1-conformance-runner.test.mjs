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
  DEFAULT_EXPECTED_PATH,
  decodeBase64Strict,
  hasProvenClaim,
  parseAcceptFlag,
  readJsonFileStrict,
  runCortexConformance,
  validateStoredVector,
  writeReportAtomic,
} from '../../../conformance/cortex/v1/run.mjs';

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

test('parseAcceptFlag, decodeBase64Strict, hasProvenClaim, and validateStoredVector fail closed', async () => {
  assert.equal(parseAcceptFlag(undefined), false);
  assert.equal(parseAcceptFlag(''), false);
  assert.equal(parseAcceptFlag('0'), false);
  assert.equal(parseAcceptFlag(false), false);
  assert.equal(parseAcceptFlag('1'), true);
  assert.equal(parseAcceptFlag(true), true);
  assert.throws(() => parseAcceptFlag('true'), RangeError);
  assert.throws(() => parseAcceptFlag('yes'), RangeError);
  assert.throws(() => parseAcceptFlag('2'), RangeError);

  const bytes = decodeBase64Strict(Buffer.from('knolo-v1').toString('base64'));
  assert.equal(Buffer.from(bytes).toString('utf8'), 'knolo-v1');
  assert.throws(() => decodeBase64Strict(''), TypeError);
  assert.throws(() => decodeBase64Strict('!!!not-base64!!!'), TypeError);
  assert.throws(() => decodeBase64Strict('abc'), TypeError);
  assert.throws(() => decodeBase64Strict('AB=='), TypeError);

  assert.equal(hasProvenClaim({ text: '' }), false);
  assert.equal(hasProvenClaim({ text: 'proven' }), true);
  assert.equal(hasProvenClaim({ text: 'PROVEN' }), true);
  assert.equal(hasProvenClaim({ nested: ['Proven claim'] }), true);
  assert.throws(() => hasProvenClaim(null), TypeError);

  // Single-read TOCTOU check on stored.trace.receipt.traceRoot
  let traceRootReads = 0;
  const toctouVector = {
    image: Buffer.from('knolo-v1').toString('base64'),
    trace: {
      question: 'valve inspection',
      receipt: {
        get traceRoot() {
          traceRootReads += 1;
          return traceRootReads === 1 ? 'sha256-valid' : '';
        },
      },
      answer: { gaps: [] },
    },
  };
  const validated = validateStoredVector(toctouVector);
  assert.equal(traceRootReads, 1);
  assert.equal(validated.traceRoot, 'sha256-valid');

  // Missing or non-array answer.gaps rejected upfront
  assert.throws(
    () =>
      validateStoredVector({
        image: Buffer.from('knolo-v1').toString('base64'),
        trace: {
          question: 'valve',
          receipt: { traceRoot: 'sha256-abc' },
        },
      }),
    TypeError
  );
  assert.throws(
    () =>
      validateStoredVector({
        image: Buffer.from('knolo-v1').toString('base64'),
        trace: {
          question: 'valve',
          receipt: { traceRoot: 'sha256-abc' },
          answer: { gaps: 'not-array' },
        },
      }),
    TypeError
  );

  // Proxy throwing revoked Proxy normalized to TypeError (incl. JSON.stringify getter/toJSON in hasProvenClaim)
  const rev = Proxy.revocable({}, {});
  rev.revoke();
  assert.throws(
    () =>
      validateStoredVector({
        get image() {
          throw rev.proxy;
        },
      }),
    TypeError
  );
  assert.throws(
    () =>
      hasProvenClaim({
        get claims() {
          throw rev.proxy;
        },
      }),
    TypeError
  );
  assert.throws(
    () =>
      hasProvenClaim({
        toJSON() {
          throw rev.proxy;
        },
      }),
    TypeError
  );

  // Both raw and prototype-stripped rejected Promises must not fire unhandledRejection
  const unhandled = [];
  const onUnhandled = (reason) => unhandled.push(reason);
  process.on('unhandledRejection', onUnhandled);
  try {
    const bare1 = Object.setPrototypeOf(
      Promise.reject(new Error('cortex-unhandled-1')),
      null
    );
    const bare2 = Object.setPrototypeOf(
      Promise.reject(new Error('cortex-unhandled-2')),
      null
    );
    assert.throws(() => hasProvenClaim(bare1), TypeError);
    await assert.rejects(() => runCortexConformance(bare2), TypeError);
    assert.throws(
      () => hasProvenClaim(Promise.reject(new Error('raw-hp'))),
      TypeError
    );
    assert.throws(
      () => validateStoredVector(Promise.reject(new Error('raw-vs'))),
      TypeError
    );
    await assert.rejects(
      () => runCortexConformance(Promise.reject(new Error('raw-rx'))),
      TypeError
    );
    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(unhandled.length, 0);
  } finally {
    process.off('unhandledRejection', onUnhandled);
  }
});

test('runCortexConformance validates paths upfront, verifies vectors, accepts cleanly, and rejects exotics', async () => {
  // Invalid expectedPath & storedTracePath rejected upfront before Cortex execution
  await assert.rejects(
    () =>
      runCortexConformance({
        expectedPath: 'bad\0path.json',
        accept: false,
        log: false,
      }),
    TypeError
  );
  await assert.rejects(
    () =>
      runCortexConformance({
        storedTracePath: 'bad\0trace.json',
        accept: true,
        log: false,
      }),
    TypeError
  );

  const actual = await runCortexConformance({ accept: false, log: false });
  const locked = JSON.parse(readFileSync(DEFAULT_EXPECTED_PATH, 'utf8'));
  assert.deepEqual(actual, locked);

  const benignResult = await runCortexConformance({
    name: 'plain-ok',
    message: 'ok',
    code: 1,
    accept: false,
    log: false,
  });
  assert.deepEqual(benignResult, locked);

  for (const exotic of makeStrippedExotics()) {
    await assert.rejects(() => runCortexConformance(exotic), TypeError);
    assert.throws(() => validateStoredVector(exotic), TypeError);
    assert.throws(() => hasProvenClaim(exotic), TypeError);
  }

  const tmpDir = mkdtempSync(path.join(os.tmpdir(), 'knolo-cortex-v1-test-'));
  try {
    const outExpected = path.join(tmpDir, 'expected.json');
    await runCortexConformance({
      expectedPath: outExpected,
      accept: true,
      log: false,
    });
    assert.deepEqual(JSON.parse(readFileSync(outExpected, 'utf8')), locked);

    const badUtf8 = path.join(tmpDir, 'bad-utf8.json');
    writeFileSync(badUtf8, Buffer.from([0x7b, 0xff, 0x7d]));
    assert.throws(() => readJsonFileStrict(badUtf8));

    const protoJson = path.join(tmpDir, 'proto.json');
    writeFileSync(protoJson, '{"__proto__":{"polluted":true}}', 'utf8');
    assert.throws(() => readJsonFileStrict(protoJson), /__proto__/);

    assert.throws(() => writeReportAtomic(outExpected, 42), TypeError);
    assert.throws(() => writeReportAtomic('', '{}'), TypeError);
    assert.throws(() => writeReportAtomic(`${outExpected}\0`, '{}'), TypeError);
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
      assert.throws(() => readJsonFileStrict(leafLink), /symbolic link/i);
      assert.throws(
        () => writeReportAtomic(leafLink, '{"overwrite":true}\n'),
        /symbolic link/i
      );
      assert.equal(readFileSync(victim, 'utf8'), '{"keep":true}\n');
      assert.throws(
        () => writeReportAtomic(path.join(dirLink, 'expected.json'), '{}'),
        /symbolic link/i
      );
    }
  } finally {
    rmSync(tmpDir, { recursive: true, force: true });
  }
});
