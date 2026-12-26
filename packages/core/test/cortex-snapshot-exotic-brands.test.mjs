import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import {
  CortexError,
  askCortex,
  createCortexDossier,
  createCortexSession,
  explainCortexAnswer,
  verifyCortexDossier,
} from '../dist/cortex/index.js';
import { snapshotCortexJson } from '../dist/cortex/snapshot.js';
import { buildPack } from '../dist/index.js';

function stripTo(instance, proto) {
  return Object.setPrototypeOf(instance, proto);
}

function makeStrippedError() {
  const err = new Error('boom');
  delete err.stack;
  delete err.message;
  return err;
}

function makeDetachedBuffer() {
  const buf = new ArrayBuffer(8);
  structuredClone(buf, { transfer: [buf] });
  return buf;
}

function buildExoticCases() {
  const cases = [
    ['Date', () => new Date(0)],
    ['Map', () => new Map([['k', 'v']])],
    ['Set', () => new Set(['v'])],
    ['WeakMap', () => new WeakMap()],
    ['WeakSet', () => new WeakSet()],
    ['Promise.resolve', () => Promise.resolve(1)],
    [
      'Promise.reject',
      () => {
        const p = Promise.reject(new Error('rejected'));
        p.catch(() => {});
        return p;
      },
    ],
    ['RegExp', () => /abc/],
    ['ArrayBuffer', () => new ArrayBuffer(8)],
    ['detached ArrayBuffer', () => makeDetachedBuffer()],
    ['DataView', () => new DataView(new ArrayBuffer(8))],
    ['Uint8Array', () => new Uint8Array([1, 2, 3])],
    ['Int32Array', () => new Int32Array([4, 5])],
    ['Boolean', () => new Boolean(true)],
    ['Number', () => new Number(42)],
    ['String', () => new String('abc')],
    ['Symbol', () => Object(Symbol('sym'))],
    ['BigInt', () => Object(1n)],
    ['Error (no own keys)', () => makeStrippedError()],
    [
      'Error (enumerable extra field)',
      () => Object.assign(makeStrippedError(), { a: 1 }),
    ],
    [
      'arguments',
      () => {
        const args = (function () {
          return arguments;
        })();
        delete args[Symbol.iterator];
        delete args.length;
        return args;
      },
    ],
    ['cross-realm Date', () => vm.runInNewContext('new Date(0)')],
    [
      'cross-realm Error',
      () => {
        const err = vm.runInNewContext('new Error("foreign")');
        delete err.stack;
        delete err.message;
        return err;
      },
    ],
  ];

  if (typeof SharedArrayBuffer === 'function') {
    cases.push(['SharedArrayBuffer', () => new SharedArrayBuffer(8)]);
  }
  if (typeof WeakRef === 'function') {
    cases.push(['WeakRef', () => new WeakRef({})]);
  }
  if (typeof FinalizationRegistry === 'function') {
    cases.push([
      'FinalizationRegistry',
      () => new FinalizationRegistry(() => {}),
    ]);
  }

  return cases;
}

const isTraceInvalid = (err) =>
  err instanceof CortexError && err.code === 'CORTEX_TRACE_INVALID';

const isRejectedNonPlain = (err) =>
  err instanceof CortexError &&
  err.code === 'CORTEX_TRACE_INVALID' &&
  err.message === 'Only plain objects are accepted.';

test('snapshotCortexJson rejects prototype-stripped and Object.prototype-reassigned exotic built-ins', () => {
  for (const proto of [null, Object.prototype]) {
    const labelSuffix = proto === null ? 'null-proto' : 'Object.prototype';
    for (const [name, create] of buildExoticCases()) {
      const rootInstance = stripTo(create(), proto);
      assert.throws(
        () => snapshotCortexJson(rootInstance, 'root'),
        isRejectedNonPlain,
        `${name} (${labelSuffix}) at root`
      );

      const nestedRecord = { nested: stripTo(create(), proto) };
      assert.throws(
        () => snapshotCortexJson(nestedRecord, 'root'),
        isRejectedNonPlain,
        `${name} (${labelSuffix}) nested in object`
      );

      const nestedArray = [stripTo(create(), proto)];
      assert.throws(
        () => snapshotCortexJson(nestedArray, 'root'),
        isRejectedNonPlain,
        `${name} (${labelSuffix}) nested in array`
      );
    }
  }

  // Own Symbol.toStringTag on a prototype-stripped Error or plain object is also rejected.
  const spoofedErr = stripTo(makeStrippedError(), null);
  Object.defineProperty(spoofedErr, Symbol.toStringTag, {
    value: 'Object',
    enumerable: true,
    configurable: true,
  });
  assert.throws(() => snapshotCortexJson(spoofedErr, 'root'), isTraceInvalid);
});

test('explainCortexAnswer, createCortexDossier, and verifyCortexDossier fail closed on stripped built-ins', async () => {
  const bytes = await buildPack([
    { id: 'alpha', text: 'Alpha valve inspection passed.' },
  ]);
  const session = await createCortexSession({
    image: bytes,
    model: {
      selectEvidence({ hits }) {
        return {
          selectedIds: hits.map((h) => h.id),
          reason: 'top',
        };
      },
      synthesizeAnswer({ evidence }) {
        return {
          text: 'Passed.',
          claims: [{ text: 'Passed.', evidenceIds: [evidence[0].id] }],
          citations: [{ evidenceId: evidence[0].id }],
        };
      },
    },
  });
  const trace = await askCortex(session, {
    question: 'valve',
    mode: 'evidence_answer',
  });
  const dossier = createCortexDossier(trace);

  for (const create of [
    () => stripTo(new Map(), null),
    () => stripTo(new Uint8Array([1, 2]), null),
    () => stripTo(makeStrippedError(), Object.prototype),
  ]) {
    const poisonedTrace = { ...structuredClone(trace), extra: create() };
    assert.throws(() => explainCortexAnswer(poisonedTrace), isTraceInvalid);
    assert.throws(() => createCortexDossier(poisonedTrace), isTraceInvalid);

    const poisonedDossier = { ...structuredClone(dossier), extra: create() };
    const verified = verifyCortexDossier(poisonedDossier, trace);
    assert.equal(verified.ok, false);
    assert.equal(verified.code, 'CORTEX_TRACE_INVALID');
  }
});

test('snapshotCortexJson continues to accept plain objects, null-prototype records, and cross-realm plain objects', () => {
  const nullProto = Object.assign(Object.create(null), { ok: true, count: 2 });
  const foreignPlain = vm.runInNewContext('({ ok: true, nested: [1, 2] })');
  const snap = snapshotCortexJson({ nullProto, foreignPlain }, 'root');
  assert.equal(Object.getPrototypeOf(snap), null);
  assert.equal(Object.getPrototypeOf(snap.nullProto), null);
  assert.equal(Object.getPrototypeOf(snap.foreignPlain), null);
  assert.deepEqual(JSON.parse(JSON.stringify(snap)), {
    nullProto: { ok: true, count: 2 },
    foreignPlain: { ok: true, nested: [1, 2] },
  });
});
