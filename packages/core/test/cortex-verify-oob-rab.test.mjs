import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import { verifyCortexAnswer } from '../dist/cortex/index.js';

test('W12-BUG-06: verifyCortexAnswer rejects shrunk OOB ResizableArrayBuffer Uint8Array image and Float32Array queryEmbedding', async () => {
  const rabImg = new ArrayBuffer(64, { maxByteLength: 128 });
  const oobU8 = new Uint8Array(rabImg, 16, 16);
  rabImg.resize(8);

  const imgVerdict = await verifyCortexAnswer({
    image: oobU8,
    question: 'q',
    result: null,
  });
  assert.equal(imgVerdict.ok, false);
  assert.equal(imgVerdict.code, 'CORTEX_IMAGE_INVALID');

  const rabEmb = new ArrayBuffer(64, { maxByteLength: 128 });
  const oobF32 = new Float32Array(rabEmb, 16, 4);
  rabEmb.resize(8);

  const embVerdict = await verifyCortexAnswer({
    image: null,
    question: 'q',
    result: {},
    queryEmbedding: oobF32,
  });
  assert.equal(embVerdict.ok, false);
  assert.equal(embVerdict.code, 'CORTEX_TRACE_INVALID');
});

test('W12-BUG-06: live empty ArrayBuffer(0) with spoofed own detached:true is not falsely rejected as detached', async () => {
  const liveEmpty = new ArrayBuffer(0);
  Object.defineProperty(liveEmpty, 'detached', {
    value: true,
    enumerable: true,
    configurable: true,
  });
  const verdict = await verifyCortexAnswer({
    image: liveEmpty,
    question: 'q',
    result: null,
  });
  // Live ArrayBuffer(0) passes snapshotImageBytes and proceeds to trace validation (CORTEX_TRACE_INVALID),
  // rather than being falsely rejected as a detached image (CORTEX_IMAGE_INVALID).
  assert.equal(verdict.ok, false);
  assert.equal(verdict.code, 'CORTEX_TRACE_INVALID');

  const detached = new ArrayBuffer(8);
  structuredClone(detached, { transfer: [detached] });
  const detachedVerdict = await verifyCortexAnswer({
    image: detached,
    question: 'q',
    result: null,
  });
  assert.equal(detachedVerdict.ok, false);
  assert.equal(detachedVerdict.code, 'CORTEX_IMAGE_INVALID');
});

test('W12-BUG-06: single-read input fields, Symbol.iterator immunity, and Node 20/22 stripped exotic rejection', async () => {
  const unhandled = [];
  const onUnhandled = (reason) => unhandled.push(reason);
  process.on('unhandledRejection', onUnhandled);
  try {
    let imageReads = 0;
    let questionReads = 0;
    const input = {};
    Object.defineProperty(input, 'image', {
      enumerable: true,
      get() {
        imageReads += 1;
        return new Uint8Array([1, 2, 3]);
      },
    });
    Object.defineProperty(input, 'question', {
      enumerable: true,
      get() {
        questionReads += 1;
        return 'q';
      },
    });
    Object.defineProperty(input, 'result', {
      enumerable: true,
      get() {
        return null;
      },
    });
    const res = await verifyCortexAnswer(input);
    assert.equal(res.ok, false);
    assert.equal(imageReads, 1);
    assert.equal(questionReads, 1);

    // Stripped exotics passed as verification input fail closed
    const strip = (x) => Object.setPrototypeOf(x, null);
    const rej = (() => {
      const p = Promise.reject(new Error('probe'));
      p.catch(() => {});
      return strip(p);
    })();
    const exotics = [
      strip(new URL('https://example.com')),
      strip(new URLSearchParams('a=1')),
      strip(new WeakRef({})),
      strip(new FinalizationRegistry(() => {})),
      strip(new DOMException('bad')),
      strip(new AbortController()),
      strip(new AbortController().signal),
      strip(new EventTarget()),
      strip(new Blob([])),
      strip(new TextEncoder()),
      strip(new TextDecoder()),
      strip(new Event('x')),
      strip(new ReadableStream()),
      strip(new WritableStream()),
      strip(new TransformStream()),
      strip(new Headers()),
      strip(new FormData()),
      strip(new Response('')),
      strip(new Request('https://example.com')),
      strip(new Intl.DateTimeFormat('en-US')),
      strip(new Intl.NumberFormat('en-US')),
      strip(new Intl.Collator('en-US')),
      strip(new Intl.PluralRules('en-US')),
      strip(new Intl.RelativeTimeFormat('en-US')),
      strip(new Intl.ListFormat('en-US')),
      strip(new Intl.Segmenter('en-US')),
      strip(new Intl.DisplayNames(['en'], { type: 'region' })),
      strip(new Intl.Locale('en-US')),
      strip([][Symbol.iterator]()),
      strip(''[Symbol.iterator]()),
      strip(''.matchAll(/a/g)),
      strip(new Map().entries()),
      strip(new Set().values()),
      strip((function* () {})()),
      rej,
      strip(vm.runInNewContext('new WeakRef({})')),
    ];
    for (const exotic of exotics) {
      const v = await verifyCortexAnswer(exotic);
      assert.equal(v.ok, false);
      assert.equal(v.code, 'CORTEX_TRACE_INVALID');
    }
    assert.equal(unhandled.length, 0);
  } finally {
    process.off('unhandledRejection', onUnhandled);
  }
});

test('W12-BUG-06: verifyCortexAnswer returns non-empty fallback message on empty/whitespace Error and hostile throws', async () => {
  const rev = Proxy.revocable({}, {});
  rev.revoke();
  const throwingProto = new Proxy(
    {},
    {
      getPrototypeOf() {
        throw new Error('PROTO_BOOM');
      },
    }
  );
  const throws = [
    new Error(''),
    new Error('   '),
    rev.proxy,
    throwingProto,
    Object.create(null),
    Symbol('boom'),
  ];
  for (const thrown of throws) {
    const res = await verifyCortexAnswer({
      get image() {
        throw thrown;
      },
    });
    assert.equal(res.ok, false);
    assert.equal(res.code, 'CORTEX_TRACE_INVALID');
    assert.equal(typeof res.message, 'string');
    assert.ok(res.message.trim().length > 0);
  }
});
