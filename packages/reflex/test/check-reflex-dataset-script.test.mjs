import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const NOOP = () => {};
const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, '../../..');
const scriptPath = path.join(repoRoot, 'scripts/check-reflex-dataset.mjs');

function makeEnvelope(count = 500, kind = 'synthetic-test') {
  return {
    schema: 'knolo.reflex.benchmark-dataset/v1',
    kind,
    taskType: 'intent-classification',
    source: { name: 'fixture-ds' },
    tasks: Array.from({ length: count }, (_, idx) => ({
      id: `t-${idx + 1}`,
      family: `fam-${idx % 5}`,
      query: `query ${idx + 1}`,
      expectedIntent: `fam-${idx % 5}`,
    })),
  };
}

function runScript(args) {
  return execFileSync(process.execPath, [scriptPath, ...args], {
    cwd: repoRoot,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  });
}

function reparent(value, proto, extra = {}) {
  Object.setPrototypeOf(value, proto);
  return Object.assign(value, extra);
}

test('check-reflex-dataset rejects extra args, unknown flags, and non-object/non-array JSON', () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'knolo-ds-check-'));
  try {
    const validPath = path.join(dir, 'valid.json');
    writeFileSync(
      validPath,
      JSON.stringify(makeEnvelope(500, 'synthetic-test')),
      'utf8'
    );
    const parsedOut = JSON.parse(runScript([validPath]));
    assert.equal(parsedOut.status, 'synthetic-test-only');
    assert.equal(parsedOut.tasks, 500);

    // Extra positional argument must be rejected
    assert.throws(
      () => runScript([validPath, 'extra-arg']),
      /Usage: node scripts\/check-reflex-dataset\.mjs <tasks\.json>/
    );

    // Unknown flag must fail with usage error rather than file-not-found
    assert.throws(
      () => runScript(['--unknown']),
      /Usage: node scripts\/check-reflex-dataset\.mjs <tasks\.json>/
    );

    // Primitive / null JSON root must fail with clear root validation error
    const nullPath = path.join(dir, 'null.json');
    writeFileSync(nullPath, 'null', 'utf8');
    assert.throws(
      () => runScript([nullPath]),
      /Benchmark dataset file must contain a JSON array or dataset envelope object/
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('checkReflexDatasetInput rejects custom-prototype, exotic-brand, and revoked-Proxy inputs and snapshots envelope once', async () => {
  const { checkReflexDatasetInput } =
    await import('../../../scripts/check-reflex-dataset.mjs');
  const envelope = makeEnvelope(500, 'synthetic-test');
  const arrayRes = checkReflexDatasetInput(envelope.tasks);
  assert.equal(arrayRes.datasetKind, null);
  assert.equal(arrayRes.status, 'unclassified-only');

  const nullProtoEnvelope = Object.assign(Object.create(null), envelope);
  const envRes = checkReflexDatasetInput(nullProtoEnvelope);
  assert.equal(envRes.datasetKind, 'synthetic-test');
  assert.equal(envRes.status, 'synthetic-test-only');

  // Single-read TOCTOU snapshot: tasks and kind getters are each read once.
  let tasksReads = 0;
  let kindReads = 0;
  const toctouEnvelope = {
    schema: envelope.schema,
    taskType: envelope.taskType,
    source: envelope.source,
  };
  Object.defineProperty(toctouEnvelope, 'tasks', {
    enumerable: true,
    configurable: true,
    get() {
      tasksReads += 1;
      return tasksReads === 1 ? envelope.tasks : [];
    },
  });
  Object.defineProperty(toctouEnvelope, 'kind', {
    enumerable: true,
    configurable: true,
    get() {
      kindReads += 1;
      return kindReads === 1 ? 'synthetic-test' : 'production';
    },
  });
  const snapRes = checkReflexDatasetInput(toctouEnvelope);
  assert.equal(tasksReads, 1);
  assert.equal(kindReads, 1);
  assert.equal(snapRes.datasetKind, 'synthetic-test');
  assert.equal(snapRes.status, 'synthetic-test-only');

  const customProtoEnvelope = Object.assign(
    Object.create({ kind: 'production' }),
    envelope
  );
  delete customProtoEnvelope.kind;
  assert.throws(
    () => checkReflexDatasetInput(customProtoEnvelope),
    /Benchmark dataset file must contain a JSON array or dataset envelope object/
  );

  // Exotic built-ins reparented to BOTH null and Object.prototype
  const exoticFactories = [
    () =>
      Object.assign(new Error('e', { cause: () => {} }), {
        [Symbol.toStringTag]: 'Object',
      }),
    () => new DOMException('dom'),
    () => new WeakRef({}),
    () => new FinalizationRegistry(NOOP),
    () => {
      const p = Promise.reject(new Error('rejected-fixture'));
      p.catch(NOOP);
      return p;
    },
    () => new URL('https://example.com'),
    () => new URLSearchParams('a=1'),
    () => new AbortController(),
    () => new AbortController().signal,
    () => new Blob(['x']),
    () => new EventTarget(),
    () => new Event('x'),
    () => new ReadableStream(),
    () => new WritableStream(),
    () => new TransformStream(),
    () => new Intl.DateTimeFormat(),
    () => new Intl.NumberFormat(),
    () => new Intl.Collator(),
    () => new Intl.PluralRules(),
    () => new Intl.RelativeTimeFormat(),
    () => new Intl.ListFormat(),
    () => new Intl.Segmenter(),
    () => new Intl.DisplayNames('en', { type: 'region' }),
    () => new Intl.Locale('en'),
    () => new Headers(),
    () => new FormData(),
    () => new Response(),
    () => new Request('https://example.com'),
    () => new TextEncoder(),
    () => new TextDecoder(),
    () => [1][Symbol.iterator](),
    () => 'a'[Symbol.iterator](),
    () => 'a'.matchAll(/a/g),
    () => new Map().entries(),
    () => new Set().values(),
    () => (function* () {})(),
    () => vm.runInNewContext('new WeakRef({})'),
  ];
  for (const makeExotic of exoticFactories) {
    for (const proto of [null, Object.prototype]) {
      const candidate = reparent(makeExotic(), proto, envelope);
      assert.throws(
        () => checkReflexDatasetInput(candidate),
        /Benchmark dataset file must contain a JSON array or dataset envelope object/
      );
    }
  }

  const revoked = Proxy.revocable({}, {});
  revoked.revoke();
  assert.throws(
    () => checkReflexDatasetInput(revoked.proxy),
    /Benchmark dataset file must contain a JSON array or dataset envelope object/
  );

  // Non-writable Error.stackTraceLimit must not break brand probing.
  const origLimitDesc = Object.getOwnPropertyDescriptor(
    Error,
    'stackTraceLimit'
  );
  if (origLimitDesc?.configurable) {
    Object.defineProperty(Error, 'stackTraceLimit', {
      value: origLimitDesc.value,
      writable: false,
      enumerable: origLimitDesc.enumerable,
      configurable: true,
    });
    try {
      assert.equal(
        checkReflexDatasetInput(envelope).status,
        'synthetic-test-only'
      );
      assert.throws(
        () => checkReflexDatasetInput(reparent(new Headers(), null, envelope)),
        /Benchmark dataset file must contain a JSON array or dataset envelope object/
      );
    } finally {
      Object.defineProperty(Error, 'stackTraceLimit', origLimitDesc);
    }
  }

  // Stateful Proxy must never be cached in WeakSet across calls.
  let hasTag = false;
  let symGetCalls = 0;
  const statefulProxy = new Proxy(
    { ...envelope },
    {
      has(target, prop) {
        if (prop === Symbol.toStringTag) return hasTag;
        return Reflect.has(target, prop);
      },
      get(target, prop, receiver) {
        if (typeof prop === 'symbol') symGetCalls += 1;
        return Reflect.get(target, prop, receiver);
      },
    }
  );
  assert.equal(
    checkReflexDatasetInput(statefulProxy).status,
    'synthetic-test-only'
  );
  const callsAfterFirst = symGetCalls;
  assert.equal(
    checkReflexDatasetInput(statefulProxy).status,
    'synthetic-test-only'
  );
  assert.ok(symGetCalls > callsAfterFirst);
  hasTag = true;
  assert.throws(
    () => checkReflexDatasetInput(statefulProxy),
    /Benchmark dataset file must contain a JSON array or dataset envelope object/
  );
});
