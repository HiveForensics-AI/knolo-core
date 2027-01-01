import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import { digest } from '../dist/experimental/kar/canonicalize.js';
import {
  MAX_DOSSIER_SNAPSHOT_NODES,
  MAX_TRACE_SNAPSHOT_NODES,
  cloneSnapshotJson,
  createCortexSnapshotCache,
  normalizeCortexError,
  snapshotCortexJson,
} from '../dist/cortex/snapshot.js';
import { buildPack } from '../dist/index.js';
import {
  CortexError,
  askCortex,
  cortexAnswerRoot,
  cortexEvidenceRoot,
  cortexTraceRoot,
  createCortexDossier,
  createCortexSession,
  explainCortexAnswer,
  explainCortexTrace,
  verifyCortexDossier,
} from '../dist/cortex/index.js';

async function citedTrace() {
  const bytes = await buildPack([
    { id: 'alpha', text: 'Alpha inspection of the valve passed on Monday.' },
    { id: 'beta', text: 'Beta inspection of the pump failed on Tuesday.' },
  ]);
  const session = await createCortexSession({
    image: bytes,
    model: {
      selectEvidence({ hits }) {
        return {
          selectedIds: hits.slice(0, 2).map((hit) => hit.id),
          reason: 'top',
        };
      },
      synthesizeAnswer({ evidence }) {
        return {
          text: 'The valve inspection passed.',
          claims: [
            {
              text: 'The valve inspection passed.',
              evidenceIds: [evidence[0].id],
            },
          ],
          citations: evidence.map((item) => ({ evidenceId: item.id })),
        };
      },
    },
  });
  const trace = await askCortex(session, {
    question: 'valve inspection',
    mode: 'evidence_answer',
  });
  assert.equal(trace.answer.status, 'ANSWERED');
  assert.ok(trace.answer.citations.length >= 1);
  return trace;
}

function resealTrace(trace) {
  const answerRoot = cortexAnswerRoot(trace.answer);
  const evidenceRoot = cortexEvidenceRoot(trace.selectedEvidence);
  const traceRoot = cortexTraceRoot({
    questionDigest: trace.questionDigest,
    image: trace.image,
    policy: trace.policy,
    rounds: trace.rounds,
    selectedIds: trace.selectedEvidence.map((item) => item.id),
    karEvaluations: trace.karEvaluations,
    karPlan: trace.karPlan,
    answerRoot,
    evidenceRoot,
  });
  trace.receipt = { ...trace.receipt, answerRoot, evidenceRoot, traceRoot };
  return trace;
}

// Rename one selected evidence id everywhere so citations can carry prototype names.
function renameEvidence(trace, from, to) {
  const swap = (id) => (id === from ? to : id);
  for (const item of trace.selectedEvidence) item.id = swap(item.id);
  for (const round of trace.rounds) {
    for (const key of Object.keys(round)) {
      if (Array.isArray(round[key])) {
        round[key] = round[key].map((value) =>
          typeof value === 'string' ? swap(value) : value
        );
      }
    }
    if (Array.isArray(round.rejected)) {
      for (const item of round.rejected)
        if (item && typeof item === 'object' && 'id' in item)
          item.id = swap(item.id);
    }
  }
  trace.answer.citations = trace.answer.citations.map((c) => ({
    ...c,
    evidenceId: swap(c.evidenceId),
  }));
  trace.answer.claims = trace.answer.claims.map((c) => ({
    ...c,
    evidenceIds: c.evidenceIds.map(swap),
  }));
  return resealTrace(trace);
}

function resealDossier(dossier) {
  const { dossierRoot: _ignored, ...body } = dossier;
  dossier.dossierRoot = digest(body);
  return dossier;
}

const isCortexError = (error) => error instanceof CortexError;

test('explainCortexAnswer groups citations and returns detached copies', async () => {
  const trace = await citedTrace();
  const explained = explainCortexAnswer(trace);
  assert.equal(explainCortexTrace, explainCortexAnswer);
  const id = trace.answer.citations[0].evidenceId;
  assert.deepEqual(
    explained.citationMap[id],
    trace.answer.citations.filter((c) => c.evidenceId === id)
  );
  assert.notEqual(explained.finalAnswer, trace.answer);
  assert.notEqual(explained.rounds, trace.rounds);
  assert.notEqual(explained.selectedEvidence, trace.selectedEvidence);
  assert.notEqual(explained.citationMap[id][0], trace.answer.citations[0]);
  assert.deepEqual(explained.finalAnswer, trace.answer);
  explained.finalAnswer.text = 'mutated';
  explained.rounds.push({});
  assert.notEqual(trace.answer.text, 'mutated');
});

for (const id of [
  'toString',
  'constructor',
  '__proto__',
  'valueOf',
  'hasOwnProperty',
  'isPrototypeOf',
]) {
  test(
    'explainCortexAnswer handles prototype-named evidenceId ' + id,
    async () => {
      const base = await citedTrace();
      const from = base.answer.citations[0].evidenceId;
      const trace = renameEvidence(structuredClone(base), from, id);
      assert.equal(trace.answer.citations[0].evidenceId, id);
      const explained = explainCortexAnswer(trace);
      assert.equal(Object.getPrototypeOf(explained.citationMap), null);
      assert.equal(
        Object.prototype.hasOwnProperty.call(explained.citationMap, id),
        true
      );
      assert.equal(Array.isArray(explained.citationMap[id]), true);
      assert.equal(
        explained.citationMap[id].length,
        trace.answer.citations.filter((c) => c.evidenceId === id).length
      );
      assert.equal(explained.citationMap[id][0].evidenceId, id);
      assert.equal(Object.getPrototypeOf(explained.citationMap), null);
    }
  );
}

test('explainCortexAnswer keeps several citations for the same evidenceId together', async () => {
  const trace = await citedTrace();
  const copy = structuredClone(trace);
  copy.answer.citations.push({ ...copy.answer.citations[0] });
  resealTrace(copy);
  const explained = explainCortexAnswer(copy);
  assert.equal(
    explained.citationMap[copy.answer.citations[0].evidenceId].length,
    2
  );
});

test('explainCortexAnswer reads accessor properties once and returns the validated snapshot', async () => {
  const trace = await citedTrace();
  let reads = 0;
  const original = trace.question;
  Object.defineProperty(trace, 'question', {
    configurable: true,
    enumerable: true,
    get() {
      reads += 1;
      return reads === 1 ? original : 'changed question';
    },
  });
  const explained = explainCortexAnswer(trace);
  assert.equal(reads, 1);
  assert.equal(explained.question, original);
});

test('explainCortexAnswer ignores inherited trace fields and rejects non-plain, sparse, or undefined input', async () => {
  const trace = await citedTrace();
  const inherited = Object.create(trace);
  assert.throws(() => explainCortexAnswer(inherited), isCortexError);
  assert.throws(
    () => explainCortexAnswer(Object.assign([], trace)),
    isCortexError
  );
  const sparse = structuredClone(trace);
  sparse.rounds = new Array(1);
  assert.throws(() => explainCortexAnswer(sparse), isCortexError);
  const undef = structuredClone(trace);
  undef.karPlan = undefined;
  undef.extraUndefined = undefined;
  assert.throws(() => explainCortexAnswer(undef), isCortexError);
  const { proxy, revoke } = Proxy.revocable(structuredClone(trace), {});
  revoke();
  assert.throws(() => explainCortexAnswer(proxy), isCortexError);
});

test('explainCortexAnswer does not let callers pollute Object.prototype through __proto__', async () => {
  const trace = await citedTrace();
  const copy = JSON.parse(JSON.stringify(trace));
  Object.defineProperty(copy, '__proto__', {
    value: { polluted: true },
    enumerable: true,
    configurable: true,
    writable: true,
  });
  // An extra own __proto__ key is not a trace field; behavior must not pollute prototypes.
  try {
    explainCortexAnswer(copy);
  } catch (error) {
    assert.equal(isCortexError(error), true);
  }
  assert.equal({}.polluted, undefined);
});

test('verifyCortexDossier accepts a valid dossier and JSON round-trip', async () => {
  const trace = await citedTrace();
  const dossier = createCortexDossier(trace);
  assert.deepEqual(verifyCortexDossier(dossier, trace), { ok: true });
  assert.deepEqual(
    verifyCortexDossier(
      JSON.parse(JSON.stringify(dossier)),
      JSON.parse(JSON.stringify(trace))
    ),
    { ok: true }
  );
  assert.deepEqual(
    verifyCortexDossier(Object.assign(Object.create(null), dossier), trace),
    { ok: true }
  );
});

test('verifyCortexDossier rejects arrays and non-plain objects as dossiers', async () => {
  const trace = await citedTrace();
  const dossier = createCortexDossier(trace);
  const arrayDossier = Object.assign([], dossier);
  const arrayResult = verifyCortexDossier(arrayDossier, trace);
  assert.equal(arrayResult.ok, false);
  assert.equal(arrayResult.message, 'Dossier must be an object.');
  class Dossier {}
  const instance = Object.assign(new Dossier(), dossier);
  assert.equal(verifyCortexDossier(instance, trace).ok, false);
  for (const bad of [null, undefined, 1, 'x', true]) {
    const result = verifyCortexDossier(bad, trace);
    assert.equal(result.ok, false);
  }
});

test('verifyCortexDossier rejects inherited format and dossierRoot', async () => {
  const trace = await citedTrace();
  const dossier = createCortexDossier(trace);
  const inheritedFormat = Object.create({ format: dossier.format });
  Object.assign(inheritedFormat, dossier);
  delete inheritedFormat.format;
  const r1 = verifyCortexDossier(inheritedFormat, trace);
  assert.equal(r1.ok, false);
  const inheritedRoot = Object.create({ dossierRoot: dossier.dossierRoot });
  Object.assign(inheritedRoot, dossier);
  delete inheritedRoot.dossierRoot;
  const r2 = verifyCortexDossier(inheritedRoot, trace);
  assert.equal(r2.ok, false);
  // A null-prototype dossier is plain, so the own-property check itself decides.
  const nullProto = Object.assign(Object.create(null), dossier);
  delete nullProto.dossierRoot;
  Object.setPrototypeOf(nullProto, { dossierRoot: dossier.dossierRoot });
  assert.equal(verifyCortexDossier(nullProto, trace).ok, false);
  const ownless = Object.assign(Object.create(null), dossier);
  delete ownless.format;
  assert.equal(
    verifyCortexDossier(ownless, trace).message,
    'Unsupported dossier format.'
  );
  const ownlessRoot = Object.assign(Object.create(null), dossier);
  delete ownlessRoot.dossierRoot;
  const r3 = verifyCortexDossier(ownlessRoot, trace);
  assert.equal(r3.ok, false);
  assert.equal(r3.code, 'CORTEX_ROOT_MISMATCH');
});

test('verifyCortexDossier rejects undefined where the canonical form would read null', async () => {
  const trace = await citedTrace();
  const dossier = createCortexDossier(trace);
  const topLevel = { ...dossier, extra: undefined };
  assert.equal(verifyCortexDossier(topLevel, trace).ok, false);
  const nested = structuredClone(dossier);
  nested.answer.undefinedField = undefined;
  resealDossier(nested);
  const r = verifyCortexDossier(nested, trace);
  assert.equal(r.ok, false);
  const inTrace = structuredClone(trace);
  inTrace.karPlan = undefined;
  assert.equal(verifyCortexDossier(dossier, inTrace).ok, false);
  const hole = structuredClone(dossier);
  hole.selectedEvidence = new Array(hole.selectedEvidence.length);
  resealDossier(hole);
  assert.equal(verifyCortexDossier(hole, trace).ok, false);
});

test('verifyCortexDossier reads each dossier and trace getter once', async () => {
  const trace = await citedTrace();
  const dossier = createCortexDossier(trace);
  let dossierReads = 0;
  const withGetter = { ...dossier };
  Object.defineProperty(withGetter, 'question', {
    enumerable: true,
    configurable: true,
    get() {
      dossierReads += 1;
      return dossierReads === 1 ? dossier.question : 'another question';
    },
  });
  const r1 = verifyCortexDossier(withGetter, trace);
  assert.equal(dossierReads, 1);
  assert.deepEqual(r1, { ok: true });

  let traceReads = 0;
  const traceGetter = structuredClone(trace);
  Object.defineProperty(traceGetter, 'question', {
    enumerable: true,
    configurable: true,
    get() {
      traceReads += 1;
      return traceReads === 1 ? trace.question : 'another question';
    },
  });
  const r2 = verifyCortexDossier(dossier, traceGetter);
  assert.equal(traceReads, 1);
  assert.deepEqual(r2, { ok: true });
});

test('verifyCortexDossier fails closed without throwing on malformed input', async () => {
  const trace = await citedTrace();
  const dossier = createCortexDossier(trace);
  const revoked = Proxy.revocable({ ...dossier }, {});
  revoked.revoke();
  const revokedTrace = Proxy.revocable(structuredClone(trace), {});
  revokedTrace.revoke();
  const throwing = { ...dossier };
  Object.defineProperty(throwing, 'format', {
    enumerable: true,
    get() {
      throw new Error('boom');
    },
  });
  const throwingCortex = { ...dossier };
  Object.defineProperty(throwingCortex, 'question', {
    enumerable: true,
    get() {
      throw new CortexError(
        'CORTEX_TRACE_INVALID',
        'getter failed',
        'dossier.question'
      );
    },
  });
  const hostileMessage = { ...dossier };
  Object.defineProperty(hostileMessage, 'question', {
    enumerable: true,
    get() {
      throw {
        get message() {
          throw new Error('nested');
        },
      };
    },
  });
  const circular = { ...dossier };
  circular.self = circular;
  const symbolKey = { ...dossier, [Symbol('s')]: 1 };
  const bigint = { ...dossier, big: 1n };
  const cases = [
    [revoked.proxy, trace],
    [dossier, revokedTrace.proxy],
    [throwing, trace],
    [throwingCortex, trace],
    [hostileMessage, trace],
    [circular, trace],
    [symbolKey, trace],
    [bigint, trace],
    [dossier, null],
    [dossier, undefined],
    [dossier, []],
  ];
  for (const [d, t] of cases) {
    let result;
    assert.doesNotThrow(() => {
      result = verifyCortexDossier(d, t);
    });
    assert.equal(result.ok, false);
    assert.equal(typeof result.code, 'string');
    assert.equal(typeof result.message, 'string');
  }
});

test('verifyCortexDossier still detects tampering and resealed forgeries', async () => {
  const trace = await citedTrace();
  const dossier = createCortexDossier(trace);
  const tampered = structuredClone(dossier);
  tampered.answer.text = 'changed';
  assert.equal(verifyCortexDossier(tampered, trace).ok, false);
  const forged = structuredClone(dossier);
  forged.question = 'A different question';
  resealDossier(forged);
  const result = verifyCortexDossier(forged, trace);
  assert.equal(result.ok, false);
  assert.equal(result.code, 'CORTEX_ROOT_MISMATCH');
});

test('verifyCortexDossier and explainCortexAnswer reject non-enumerable object keys and array indexes', async () => {
  const trace = await citedTrace();
  const dossier = createCortexDossier(trace);

  // Non-enumerable array index must be rejected (never laundered into enumerable).
  const hiddenArrayItem = structuredClone(dossier);
  assert.ok(hiddenArrayItem.selectedEvidence.length > 0);
  Object.defineProperty(hiddenArrayItem.selectedEvidence, '0', {
    value: hiddenArrayItem.selectedEvidence[0],
    enumerable: false,
    configurable: true,
  });
  const resArr = verifyCortexDossier(hiddenArrayItem, trace);
  assert.equal(resArr.ok, false);
  assert.equal(resArr.code, 'CORTEX_TRACE_INVALID');

  // Non-enumerable own property on dossier must be rejected (not silently ignored).
  const hiddenKeyDossier = structuredClone(dossier);
  Object.defineProperty(hiddenKeyDossier, 'tampered', {
    value: 'evil',
    enumerable: false,
    configurable: true,
  });
  const resKey = verifyCortexDossier(hiddenKeyDossier, trace);
  assert.equal(resKey.ok, false);
  assert.equal(resKey.code, 'CORTEX_TRACE_INVALID');

  const hiddenKeyTrace = structuredClone(trace);
  Object.defineProperty(hiddenKeyTrace, 'tampered', {
    value: 'evil',
    enumerable: false,
    configurable: true,
  });
  assert.throws(
    () => explainCortexAnswer(hiddenKeyTrace),
    (err) => err instanceof CortexError && err.code === 'CORTEX_TRACE_INVALID'
  );
});

test('snapshotCortexJson rejects -0, NaN, Infinity, giant sparse arrays, extra array props, deep nesting, and DAGs', async () => {
  const trace = await citedTrace();
  const dossier = createCortexDossier(trace);

  // -0 rejected
  const negZero = structuredClone(trace);
  negZero.rounds[0].round = -0;
  assert.throws(
    () => explainCortexAnswer(negZero),
    (err) => err instanceof CortexError && err.code === 'CORTEX_TRACE_INVALID'
  );
  const resNegZero = verifyCortexDossier(dossier, negZero);
  assert.equal(resNegZero.ok, false);
  assert.equal(resNegZero.code, 'CORTEX_TRACE_INVALID');

  // NaN / Infinity rejected
  for (const badNum of [
    Number.NaN,
    Number.POSITIVE_INFINITY,
    Number.NEGATIVE_INFINITY,
  ]) {
    const badTrace = structuredClone(trace);
    badTrace.rounds[0].round = badNum;
    const res = verifyCortexDossier(dossier, badTrace);
    assert.equal(res.ok, false);
    assert.equal(res.code, 'CORTEX_TRACE_INVALID');
  }

  // Giant sparse array rejected promptly
  const giant = structuredClone(dossier);
  giant.selectedEvidence = new Array(50_000_000);
  const t0 = process.hrtime.bigint();
  const resGiant = verifyCortexDossier(giant, trace);
  const msGiant = Number(process.hrtime.bigint() - t0) / 1e6;
  assert.equal(resGiant.ok, false);
  assert.equal(resGiant.code, 'CORTEX_TRACE_INVALID');
  assert.ok(msGiant < 2000, 'giant sparse array took ' + msGiant + 'ms');

  // Extra own property on array rejected
  const extraArr = structuredClone(dossier);
  extraArr.selectedEvidence.extra = 1;
  const resExtra = verifyCortexDossier(extraArr, trace);
  assert.equal(resExtra.ok, false);
  assert.equal(resExtra.code, 'CORTEX_TRACE_INVALID');

  // Accessor on array element is read at most once
  const accArr = structuredClone(dossier);
  const firstItem = accArr.selectedEvidence[0];
  let arrReads = 0;
  Object.defineProperty(accArr.selectedEvidence, '0', {
    enumerable: true,
    configurable: true,
    get() {
      arrReads += 1;
      return arrReads === 1 ? firstItem : { tampered: true };
    },
  });
  const resAcc = verifyCortexDossier(accArr, trace);
  assert.equal(arrReads, 1);
  assert.equal(resAcc.ok, true);

  // Deep nesting (>64) fails closed without RangeError stack overflow
  let deep = { leaf: 1 };
  for (let i = 0; i < 200; i += 1) deep = { next: deep };
  const resDeep = verifyCortexDossier(deep, trace);
  assert.equal(resDeep.ok, false);
  assert.equal(resDeep.code, 'CORTEX_TRACE_INVALID');

  // 40-level acyclic DAG fails closed promptly without exponential blowup
  let dag = { v: 1 };
  for (let i = 0; i < 40; i += 1) dag = { a: dag, b: dag };
  const t1 = process.hrtime.bigint();
  const resDag = verifyCortexDossier(dag, trace);
  const msDag = Number(process.hrtime.bigint() - t1) / 1e6;
  assert.equal(resDag.ok, false);
  assert.equal(resDag.code, 'CORTEX_TRACE_INVALID');
  assert.ok(msDag < 2000, 'DAG rejection took ' + msDag + 'ms');
});

test('verifyCortexDossier and explainCortexAnswer defend against Proxy double-trap and fake CortexError/Error spoofing', async () => {
  const trace = await citedTrace();
  const dossier = createCortexDossier(trace);

  // Single getOwnPropertyDescriptor and single getPrototypeOf per object on Proxy.
  const descCalls = new Map();
  let protoCalls = 0;
  const proxyDossier = new Proxy(structuredClone(dossier), {
    getPrototypeOf(target) {
      protoCalls += 1;
      return Reflect.getPrototypeOf(target);
    },
    getOwnPropertyDescriptor(target, prop) {
      descCalls.set(prop, (descCalls.get(prop) ?? 0) + 1);
      return Reflect.getOwnPropertyDescriptor(target, prop);
    },
  });
  const resProxy = verifyCortexDossier(proxyDossier, trace);
  assert.equal(resProxy.ok, true);
  assert.equal(protoCalls, 1);
  for (const [prop, count] of descCalls) {
    assert.equal(
      count,
      1,
      'descriptor for ' + String(prop) + ' should be read once, got ' + count
    );
  }

  // Fake CortexError with non-string code/message thrown by getter must normalize to CORTEX_TRACE_INVALID + string message.
  const fakeCortexErrDossier = { ...structuredClone(dossier) };
  Object.defineProperty(fakeCortexErrDossier, 'question', {
    enumerable: true,
    get() {
      const fake = Object.create(CortexError.prototype);
      fake.code = 12345;
      fake.message = { notAString: true };
      throw fake;
    },
  });
  const resFakeCortex = verifyCortexDossier(fakeCortexErrDossier, trace);
  assert.equal(resFakeCortex.ok, false);
  assert.equal(resFakeCortex.code, 'CORTEX_TRACE_INVALID');
  assert.equal(typeof resFakeCortex.message, 'string');

  const fakeErrDossier = { ...structuredClone(dossier) };
  Object.defineProperty(fakeErrDossier, 'question', {
    enumerable: true,
    get() {
      const fake = Object.create(Error.prototype);
      fake.message = 42;
      throw fake;
    },
  });
  const resFakeErr = verifyCortexDossier(fakeErrDossier, trace);
  assert.equal(resFakeErr.ok, false);
  assert.equal(resFakeErr.code, 'CORTEX_TRACE_INVALID');
  assert.equal(typeof resFakeErr.message, 'string');

  // Same for explainCortexAnswer: fake CortexError thrown by getter is normalized.
  const fakeCortexErrTrace = { ...structuredClone(trace) };
  Object.defineProperty(fakeCortexErrTrace, 'question', {
    enumerable: true,
    get() {
      const fake = Object.create(CortexError.prototype);
      fake.code = 999;
      fake.message = { evil: true };
      throw fake;
    },
  });
  assert.throws(
    () => explainCortexAnswer(fakeCortexErrTrace),
    (err) =>
      err instanceof CortexError &&
      err.code === 'CORTEX_TRACE_INVALID' &&
      typeof err.message === 'string'
  );
});

test('C1: getter with spoofed own .call property cannot bypass verifyCortexDossier, explainCortexAnswer, or array elements', async () => {
  const trace = await citedTrace();
  const dossier = createCortexDossier(trace);

  // 1. Dossier question getter returns a different question, while its own
  // .call property returns the original question. Reflect.apply must invoke
  // the real getter once and never touch getter.call.
  let realCalls1 = 0;
  let spoofCalls1 = 0;
  const spoofedGetter1 = function () {
    realCalls1 += 1;
    return 'A completely different question?';
  };
  Object.defineProperty(spoofedGetter1, 'call', {
    value() {
      spoofCalls1 += 1;
      return dossier.question;
    },
    enumerable: false,
    configurable: true,
    writable: true,
  });
  const forgedDossier = { ...structuredClone(dossier) };
  Object.defineProperty(forgedDossier, 'question', {
    enumerable: true,
    configurable: true,
    get: spoofedGetter1,
  });
  const res = verifyCortexDossier(forgedDossier, trace);
  assert.equal(res.ok, false);
  assert.equal(res.code, 'CORTEX_ROOT_MISMATCH');
  assert.equal(realCalls1, 1);
  assert.equal(spoofCalls1, 0);

  // 2. Same attack on explainCortexAnswer trace.question.
  let realCalls2 = 0;
  let spoofCalls2 = 0;
  const spoofedGetter2 = function () {
    realCalls2 += 1;
    return 'Tampered question?';
  };
  Object.defineProperty(spoofedGetter2, 'call', {
    value() {
      spoofCalls2 += 1;
      return trace.question;
    },
    enumerable: false,
    configurable: true,
    writable: true,
  });
  const forgedTrace = { ...structuredClone(trace) };
  Object.defineProperty(forgedTrace, 'question', {
    enumerable: true,
    configurable: true,
    get: spoofedGetter2,
  });
  assert.throws(
    () => explainCortexAnswer(forgedTrace),
    (err) => err instanceof CortexError && err.code === 'CORTEX_ROOT_MISMATCH'
  );
  assert.equal(realCalls2, 1);
  assert.equal(spoofCalls2, 0);

  // 3. Array index getter with spoofed own .call property.
  let realCalls3 = 0;
  let spoofCalls3 = 0;
  const spoofedElemGetter = function () {
    realCalls3 += 1;
    return 'real-element';
  };
  Object.defineProperty(spoofedElemGetter, 'call', {
    value() {
      spoofCalls3 += 1;
      return 'spoofed-element';
    },
    enumerable: false,
    configurable: true,
    writable: true,
  });
  const arr = ['placeholder'];
  Object.defineProperty(arr, 0, {
    enumerable: true,
    configurable: true,
    get: spoofedElemGetter,
  });
  const snap = snapshotCortexJson(arr, 'arr');
  assert.deepEqual(snap, ['real-element']);
  assert.equal(realCalls3, 1);
  assert.equal(spoofCalls3, 0);
});

test('C2: shared DAG objects across trace and dossier are read once while preserving cycle and depth limits', async () => {
  const trace = await citedTrace();
  const dossier = createCortexDossier(trace);

  // Shared citation object referenced in trace.answer.citations[0],
  // dossier.answer.citations[0], and dossier.citations[0].
  let getterCalls = 0;
  let descCalls = 0;
  let ownKeysCalls = 0;
  let protoCalls = 0;
  const baseCitation = structuredClone(trace.answer.citations[0]);
  const citationTarget = { ...baseCitation };
  Object.defineProperty(citationTarget, 'excerpt', {
    enumerable: true,
    configurable: true,
    get() {
      getterCalls += 1;
      return getterCalls === 1 ? baseCitation.excerpt : 'MUTATED';
    },
  });
  const sharedCitation = new Proxy(citationTarget, {
    getOwnPropertyDescriptor(target, key) {
      if (key === 'excerpt') descCalls += 1;
      return Reflect.getOwnPropertyDescriptor(target, key);
    },
    ownKeys(target) {
      ownKeysCalls += 1;
      return Reflect.ownKeys(target);
    },
    getPrototypeOf(target) {
      protoCalls += 1;
      return Reflect.getPrototypeOf(target);
    },
  });

  const sharedTrace = structuredClone(trace);
  sharedTrace.answer.citations[0] = sharedCitation;
  const sharedDossier = structuredClone(dossier);
  sharedDossier.answer.citations[0] = sharedCitation;
  sharedDossier.citations[0] = sharedCitation;

  const verifyRes = verifyCortexDossier(sharedDossier, sharedTrace);
  assert.equal(verifyRes.ok, true);
  assert.equal(getterCalls, 1);
  assert.equal(descCalls, 1);
  assert.equal(ownKeysCalls, 1);
  assert.equal(protoCalls, 1);

  // Shared answer object between trace and dossier: answer.text read once.
  let answerTextReads = 0;
  const baseAnswer = structuredClone(trace.answer);
  const sharedAnswer = { ...baseAnswer };
  Object.defineProperty(sharedAnswer, 'text', {
    enumerable: true,
    configurable: true,
    get() {
      answerTextReads += 1;
      return answerTextReads === 1 ? baseAnswer.text : 'DIFFERENT';
    },
  });
  const trace2 = structuredClone(trace);
  trace2.answer = sharedAnswer;
  const dossier2 = structuredClone(dossier);
  dossier2.answer = sharedAnswer;
  assert.equal(verifyCortexDossier(dossier2, trace2).ok, true);
  assert.equal(answerTextReads, 1);

  // Repeated citation object inside a single trace passed to explainCortexAnswer.
  let repeatedReads = 0;
  const repBase = structuredClone(trace.answer.citations[0]);
  const repCitation = { ...repBase };
  Object.defineProperty(repCitation, 'evidenceId', {
    enumerable: true,
    configurable: true,
    get() {
      repeatedReads += 1;
      return repeatedReads === 1 ? repBase.evidenceId : 'nonexistent';
    },
  });
  const trace3 = structuredClone(trace);
  trace3.answer.citations = [repCitation, repCitation];
  trace3.receipt.answerRoot = cortexAnswerRoot({
    ...trace3.answer,
    citations: [repBase, repBase],
  });
  trace3.receipt.traceRoot = cortexTraceRoot({
    questionDigest: trace3.questionDigest,
    image: trace3.image,
    policy: trace3.policy,
    rounds: trace3.rounds,
    selectedIds: trace3.selectedEvidence.map((item) => item.id),
    karEvaluations: trace3.karEvaluations,
    karPlan: trace3.karPlan,
    answerRoot: trace3.receipt.answerRoot,
    evidenceRoot: trace3.receipt.evidenceRoot,
  });
  const explained = explainCortexAnswer(trace3);
  assert.equal(explained.finalAnswer.citations.length, 2);
  assert.equal(repeatedReads, 1);

  // Reusing a cached subtree at a depth where depth + height > 64 must still fail
  // on the cached-height branch (61 wrappers -> tall at depth 63, 63 + 1 = 64 passes;
  // 62 wrappers -> tall at depth 64, 64 <= 64 enters cache hit, 64 + 1 = 65 > 64 rejects).
  const tall = { a: { b: 1 } }; // height 1
  let deep61 = { ref: tall };
  for (let i = 0; i < 61; i += 1) {
    deep61 = { next: deep61 };
  }
  const okSnap = snapshotCortexJson({ first: tall, deep: deep61 }, 'root');
  assert.ok(okSnap && typeof okSnap === 'object');

  const deep62 = { next: deep61 };
  assert.throws(
    () => snapshotCortexJson({ first: tall, deep: deep62 }, 'root'),
    (err) => err instanceof CortexError && err.code === 'CORTEX_TRACE_INVALID'
  );
});

test('C3: ambient Object.prototype pollution (data and throwing getter) does not leak into snapshots, explain, or verify', async () => {
  const trace = await citedTrace();
  const dossier = createCortexDossier(trace);
  const nullProtoTrace = Object.assign(
    Object.create(null),
    structuredClone(trace)
  );
  delete nullProtoTrace.karEvaluations;

  // 1. Polluted data property on Object.prototype
  Object.defineProperty(Object.prototype, 'karEvaluations', {
    value: [{ polluted: true }],
    configurable: true,
    writable: true,
    enumerable: false,
  });
  try {
    const explained = explainCortexAnswer(nullProtoTrace);
    assert.deepEqual(explained.karEvaluations, []);
    const verified = verifyCortexDossier(dossier, nullProtoTrace);
    assert.equal(verified.ok, true);
  } finally {
    delete Object.prototype.karEvaluations;
  }

  // 2. Polluted throwing getter on Object.prototype
  let protoGetterCalls = 0;
  Object.defineProperty(Object.prototype, 'karEvaluations', {
    get() {
      protoGetterCalls += 1;
      throw new Error('ambient prototype getter should never run');
    },
    configurable: true,
    enumerable: false,
  });
  try {
    const explained = explainCortexAnswer(nullProtoTrace);
    assert.deepEqual(explained.karEvaluations, []);
    const verified = verifyCortexDossier(dossier, nullProtoTrace);
    assert.equal(verified.ok, true);
    assert.equal(protoGetterCalls, 0);
  } finally {
    delete Object.prototype.karEvaluations;
  }
});

test('C4: normalizeCortexError reads error fields once and rejects mutating/forged/revoked errors', () => {
  // Flipping CortexError-like object: 1st read returns valid string, 2nd returns non-string.
  let codeReads = 0;
  let msgReads = 0;
  const flippingCortex = Object.create(CortexError.prototype);
  Object.defineProperty(flippingCortex, 'code', {
    get() {
      codeReads += 1;
      return codeReads === 1 ? 'CORTEX_ROOT_MISMATCH' : 123;
    },
  });
  Object.defineProperty(flippingCortex, 'message', {
    get() {
      msgReads += 1;
      return msgReads === 1 ? 'first message' : { note: 'second' };
    },
  });
  const norm1 = normalizeCortexError(flippingCortex, 'fallback', 'dossier');
  assert.equal(codeReads, 1);
  assert.equal(msgReads, 1);
  assert.equal(norm1.code, 'CORTEX_ROOT_MISMATCH');
  assert.equal(norm1.message, 'first message');

  // Disallowed code on CortexError.prototype -> normalized to CORTEX_TRACE_INVALID
  const badCodeErr = Object.create(CortexError.prototype);
  badCodeErr.code = 'NOT_A_REAL_CODE';
  badCodeErr.message = 'spoofed code';
  const norm2 = normalizeCortexError(badCodeErr, 'fallback', 'dossier');
  assert.equal(norm2.code, 'CORTEX_TRACE_INVALID');
  assert.equal(norm2.message, 'spoofed code');

  // Flipping Error.prototype object
  let errMsgReads = 0;
  const flippingErr = Object.create(Error.prototype);
  Object.defineProperty(flippingErr, 'message', {
    get() {
      errMsgReads += 1;
      return errMsgReads === 1 ? 'boom' : 88;
    },
  });
  const norm3 = normalizeCortexError(flippingErr, 'fallback', 'dossier');
  assert.equal(errMsgReads, 1);
  assert.equal(norm3.code, 'CORTEX_TRACE_INVALID');
  assert.equal(norm3.message, 'boom');

  // Revoked Proxy thrown as error
  const revoked = Proxy.revocable({}, {});
  revoked.revoke();
  const norm4 = normalizeCortexError(revoked.proxy, 'fallback', 'dossier');
  assert.equal(norm4.code, 'CORTEX_TRACE_INVALID');
  assert.equal(norm4.message, 'fallback');
});

test('C5: oversized dense array and wide object fail budget check before reading any element/property descriptor', () => {
  let arrayElemDescReads = 0;
  const bigArray = new Array(100_001).fill(0);
  const trackedArray = new Proxy(bigArray, {
    getOwnPropertyDescriptor(target, key) {
      if (key !== 'length') arrayElemDescReads += 1;
      return Reflect.getOwnPropertyDescriptor(target, key);
    },
  });
  assert.throws(
    () => snapshotCortexJson(trackedArray, 'bigArray'),
    (err) => err instanceof CortexError && err.code === 'CORTEX_TRACE_INVALID'
  );
  assert.equal(arrayElemDescReads, 0);

  let objDescReads = 0;
  const bigObj = Object.create(null);
  for (let i = 0; i < 100_001; i += 1) {
    bigObj['k' + i] = 0;
  }
  const trackedObj = new Proxy(bigObj, {
    getOwnPropertyDescriptor(target, key) {
      objDescReads += 1;
      return Reflect.getOwnPropertyDescriptor(target, key);
    },
  });
  assert.throws(
    () => snapshotCortexJson(trackedObj, 'bigObj'),
    (err) => err instanceof CortexError && err.code === 'CORTEX_TRACE_INVALID'
  );
  assert.equal(objDescReads, 0);
});

test('C6: 17,000-citation trace round-trips through createCortexDossier and verifyCortexDossier after JSON serialization, with exact budget boundaries', async () => {
  const trace = await citedTrace();
  const baseCitation = trace.answer.citations[0];
  const bigTrace = structuredClone(trace);
  bigTrace.answer.citations = Array.from({ length: 17_000 }, () => ({
    ...baseCitation,
  }));
  bigTrace.receipt.answerRoot = cortexAnswerRoot(bigTrace.answer);
  bigTrace.receipt.traceRoot = cortexTraceRoot({
    questionDigest: bigTrace.questionDigest,
    image: bigTrace.image,
    policy: bigTrace.policy,
    rounds: bigTrace.rounds,
    selectedIds: bigTrace.selectedEvidence.map((item) => item.id),
    karEvaluations: bigTrace.karEvaluations,
    karPlan: bigTrace.karPlan,
    answerRoot: bigTrace.receipt.answerRoot,
    evidenceRoot: bigTrace.receipt.evidenceRoot,
  });

  const explained = explainCortexAnswer(bigTrace);
  assert.equal(explained.finalAnswer.citations.length, 17_000);

  const created = createCortexDossier(bigTrace);
  assert.equal(created.verified, true);

  // JSON round-trip breaks object aliasing so citations are duplicated in full.
  const jsonDossier = JSON.parse(JSON.stringify(created));
  const jsonTrace = JSON.parse(JSON.stringify(bigTrace));
  const verifyRes = verifyCortexDossier(jsonDossier, jsonTrace);
  assert.equal(verifyRes.ok, true);

  // Exact node budget boundary: MAX_TRACE_SNAPSHOT_NODES accepted, +1 rejected.
  const maxAccepted = new Array(MAX_TRACE_SNAPSHOT_NODES - 1).fill(1);
  assert.equal(
    snapshotCortexJson(
      maxAccepted,
      'max',
      createCortexSnapshotCache(),
      MAX_TRACE_SNAPSHOT_NODES
    ).length,
    MAX_TRACE_SNAPSHOT_NODES - 1
  );
  const firstRejected = new Array(MAX_TRACE_SNAPSHOT_NODES).fill(1);
  assert.throws(
    () =>
      snapshotCortexJson(
        firstRejected,
        'over',
        createCortexSnapshotCache(),
        MAX_TRACE_SNAPSHOT_NODES
      ),
    (err) => err instanceof CortexError && err.code === 'CORTEX_TRACE_INVALID'
  );

  // Dossier budget boundary: MAX_DOSSIER_SNAPSHOT_NODES accepted, +1 rejected.
  const maxDossierArr = new Array(MAX_DOSSIER_SNAPSHOT_NODES - 1).fill(1);
  assert.equal(
    snapshotCortexJson(
      maxDossierArr,
      'maxDossier',
      createCortexSnapshotCache(),
      MAX_DOSSIER_SNAPSHOT_NODES
    ).length,
    MAX_DOSSIER_SNAPSHOT_NODES - 1
  );
  const overDossierArr = new Array(MAX_DOSSIER_SNAPSHOT_NODES).fill(1);
  assert.throws(
    () =>
      snapshotCortexJson(
        overDossierArr,
        'overDossier',
        createCortexSnapshotCache(),
        MAX_DOSSIER_SNAPSHOT_NODES
      ),
    (err) => err instanceof CortexError && err.code === 'CORTEX_TRACE_INVALID'
  );

  // Direct createCortexDossier reads trace getters once.
  let directReads = 0;
  const singleReadTrace = structuredClone(trace);
  const origText = singleReadTrace.answer.text;
  Object.defineProperty(singleReadTrace.answer, 'text', {
    enumerable: true,
    configurable: true,
    get() {
      directReads += 1;
      return directReads === 1 ? origText : 'MUTATED';
    },
  });
  const directDossier = createCortexDossier(singleReadTrace);
  assert.equal(directReads, 1);
  assert.equal(verifyCortexDossier(directDossier, trace).ok, true);
});

test('C7: -0 array length and non-canonical numbers on extra fields are rejected', async () => {
  const trace = await citedTrace();
  const dossier = createCortexDossier(trace);

  // Empty array in dossier.gaps whose length descriptor returns -0.
  const negZeroLengthArray = new Proxy([], {
    getOwnPropertyDescriptor(target, key) {
      if (key === 'length') {
        return {
          value: -0,
          writable: true,
          enumerable: false,
          configurable: false,
        };
      }
      return Reflect.getOwnPropertyDescriptor(target, key);
    },
  });
  const badDossier = { ...structuredClone(dossier), gaps: negZeroLengthArray };
  const res = verifyCortexDossier(badDossier, trace);
  assert.equal(res.ok, false);
  assert.equal(res.code, 'CORTEX_TRACE_INVALID');

  // Non-canonical numbers on an extra field ignored by validateCortexTrace.
  for (const badNum of [-0, Number.NaN, Number.POSITIVE_INFINITY]) {
    const extraTrace = { ...structuredClone(trace), extraMetric: badNum };
    assert.throws(
      () => explainCortexAnswer(extraTrace),
      (err) => err instanceof CortexError && err.code === 'CORTEX_TRACE_INVALID'
    );
  }
});

test('C8: explainCortexAnswer, createCortexDossier, and verifyCortexDossier work without globalThis.structuredClone and stay detached', async () => {
  const trace = await citedTrace();
  const baselineExplanation = explainCortexAnswer(trace);
  const baselineDossier = createCortexDossier(trace);

  const savedDescriptor = Object.getOwnPropertyDescriptor(
    globalThis,
    'structuredClone'
  );
  Object.defineProperty(globalThis, 'structuredClone', {
    value: undefined,
    configurable: true,
    writable: true,
  });
  try {
    const noGlobalExplanation = explainCortexAnswer(trace);
    const noGlobalDossier = createCortexDossier(trace);
    const verified = verifyCortexDossier(noGlobalDossier, trace);

    assert.equal(verified.ok, true);
    assert.deepStrictEqual(noGlobalExplanation, baselineExplanation);
    assert.deepStrictEqual(noGlobalDossier, baselineDossier);
    assert.equal(noGlobalDossier.dossierRoot, baselineDossier.dossierRoot);
    assert.equal(noGlobalDossier.traceRoot, baselineDossier.traceRoot);
    assert.equal(noGlobalDossier.answerRoot, baselineDossier.answerRoot);
    assert.equal(noGlobalDossier.evidenceRoot, baselineDossier.evidenceRoot);

    // Mutating the returned projections must not mutate the source trace.
    const originalQuestion = trace.question;
    const originalText = trace.answer.text;
    noGlobalExplanation.finalAnswer.text = 'mutated';
    noGlobalDossier.answer.text = 'mutated';
    assert.equal(trace.question, originalQuestion);
    assert.equal(trace.answer.text, originalText);
  } finally {
    if (savedDescriptor) {
      Object.defineProperty(globalThis, 'structuredClone', savedDescriptor);
    } else {
      delete globalThis.structuredClone;
    }
  }
});

test('C9: mixed-realm trace wrapper is accepted while foreign class instances and inherited wrappers remain rejected', async () => {
  const trace = await citedTrace();
  const baselineExplanation = explainCortexAnswer(trace);
  const baselineDossier = createCortexDossier(trace);

  // Outer object created in another JS realm wrapping local trace properties.
  const foreignWrapper = vm.runInNewContext('Object.assign({}, localTrace)', {
    localTrace: trace,
  });
  assert.notEqual(Object.getPrototypeOf(foreignWrapper), Object.prototype);

  const foreignExplanation = explainCortexAnswer(foreignWrapper);
  const foreignDossier = createCortexDossier(foreignWrapper);
  const verified = verifyCortexDossier(foreignDossier, foreignWrapper);

  assert.equal(verified.ok, true);
  assert.deepStrictEqual(foreignExplanation, baselineExplanation);
  assert.deepStrictEqual(foreignDossier, baselineDossier);

  // Foreign class instances and Object.create wrappers must still be rejected.
  const foreignClassTrace = vm.runInNewContext(
    'class T {}; Object.assign(new T(), localTrace)',
    { localTrace: trace }
  );
  assert.throws(
    () => explainCortexAnswer(foreignClassTrace),
    (err) => err instanceof CortexError && err.code === 'CORTEX_TRACE_INVALID'
  );

  const foreignInheritedTrace = vm.runInNewContext(
    'Object.create(localTrace)',
    { localTrace: trace }
  );
  assert.throws(
    () => explainCortexAnswer(foreignInheritedTrace),
    (err) => err instanceof CortexError && err.code === 'CORTEX_TRACE_INVALID'
  );
});

test('C10: revoked and throwing prototype Proxies fail closed as CORTEX_TRACE_INVALID without leaking V8 proxy messages', async () => {
  const trace = await citedTrace();
  const dossier = createCortexDossier(trace);

  const { proxy: revokedProto, revoke: revokeProto } = Proxy.revocable({}, {});
  revokeProto();
  const objWithRevokedProto = Object.create(revokedProto);

  const throwingProto = new Proxy(
    {},
    {
      getPrototypeOf() {
        throw 'boom';
      },
    }
  );
  const objWithThrowingProto = Object.create(throwingProto);

  const { proxy: revokedCtor, revoke: revokeCtor } = Proxy.revocable(
    function FakeCtor() {},
    {}
  );
  revokeCtor();
  const nullProtoWithRevokedCtor = Object.create(null);
  Object.defineProperty(nullProtoWithRevokedCtor, 'constructor', {
    value: revokedCtor,
    enumerable: false,
    writable: true,
    configurable: true,
  });
  const objWithRevokedCtorProto = Object.create(nullProtoWithRevokedCtor);

  const cases = [
    ['revokedProto', objWithRevokedProto],
    ['throwingProto', objWithThrowingProto],
    ['revokedCtorProto', objWithRevokedCtorProto],
  ];

  for (const [label, hostile] of cases) {
    assert.throws(
      () => snapshotCortexJson(hostile, 'trace'),
      (err) =>
        err instanceof CortexError &&
        err.code === 'CORTEX_TRACE_INVALID' &&
        err.message === 'Only plain objects are accepted.',
      label + ' snapshotCortexJson'
    );
    assert.throws(
      () => createCortexDossier(hostile),
      (err) =>
        err instanceof CortexError &&
        err.code === 'CORTEX_TRACE_INVALID' &&
        err.message === 'Only plain objects are accepted.',
      label + ' createCortexDossier'
    );
    assert.throws(
      () => explainCortexAnswer(hostile),
      (err) =>
        err instanceof CortexError &&
        err.code === 'CORTEX_TRACE_INVALID' &&
        err.message === 'Only plain objects are accepted.',
      label + ' explainCortexAnswer'
    );
    const vTrace = verifyCortexDossier(dossier, hostile);
    assert.equal(vTrace.ok, false, label + ' verify trace');
    assert.equal(vTrace.code, 'CORTEX_TRACE_INVALID');
    assert.equal(vTrace.message, 'Only plain objects are accepted.');

    const vDossier = verifyCortexDossier(hostile, trace);
    assert.equal(vDossier.ok, false, label + ' verify dossier');
    assert.equal(vDossier.code, 'CORTEX_TRACE_INVALID');
    assert.equal(vDossier.message, 'Only plain objects are accepted.');
  }

  // Non-plain objects must be rejected before ownKeys trap is invoked.
  let ownKeysCalled = false;
  const nonPlainWithTrap = new Proxy(new Date(), {
    ownKeys(target) {
      ownKeysCalled = true;
      return Reflect.ownKeys(target);
    },
  });
  assert.throws(
    () => snapshotCortexJson(nonPlainWithTrap, 'trace'),
    (err) =>
      err instanceof CortexError &&
      err.code === 'CORTEX_TRACE_INVALID' &&
      err.message === 'Only plain objects are accepted.'
  );
  assert.equal(ownKeysCalled, false);
});

test('C11: Object.prototype.get, set, and index 0 pollution do not break snapshot, clone, explain, create, or verify', async () => {
  const trace = await citedTrace();
  const baselineExplanation = explainCortexAnswer(trace);
  const baselineDossier = createCortexDossier(trace);

  const getDesc = Object.create(null);
  getDesc.value = () => 'polluted-get';
  getDesc.configurable = true;
  getDesc.writable = true;
  getDesc.enumerable = false;

  const setDesc = Object.create(null);
  setDesc.value = () => {};
  setDesc.configurable = true;
  setDesc.writable = true;
  setDesc.enumerable = false;

  try {
    Object.defineProperty(Object.prototype, 'get', getDesc);
    Object.defineProperty(Object.prototype, 'set', setDesc);

    const explanation = explainCortexAnswer(trace);
    const dossier = createCortexDossier(trace);
    const verified = verifyCortexDossier(dossier, trace);
    assert.equal(verified.ok, true);
    assert.deepStrictEqual(explanation, baselineExplanation);
    assert.deepStrictEqual(dossier, baselineDossier);
  } finally {
    delete Object.prototype.get;
    delete Object.prototype.set;
  }

  // Getter-only Object.prototype['0'] must not throw during snapshotArray / cloneSnapshotJson.
  const zeroDesc = Object.create(null);
  zeroDesc.get = function () {
    return 'polluted-index-0';
  };
  zeroDesc.configurable = true;
  zeroDesc.enumerable = false;
  try {
    Object.defineProperty(Object.prototype, '0', zeroDesc);
    const snap = snapshotCortexJson(trace, 'trace');
    const cloned = cloneSnapshotJson(snap);
    assert.deepStrictEqual(cloned, trace);
  } finally {
    delete Object.prototype['0'];
  }
});

test('C12: full cross-realm JSON.parse trace and dossier round-trip preserves parity', async () => {
  const trace = await citedTrace();
  const baselineExplanation = explainCortexAnswer(trace);
  const baselineDossier = createCortexDossier(trace);

  const foreignTrace = vm.runInNewContext('JSON.parse(raw)', {
    raw: JSON.stringify(trace),
  });
  const foreignDossier = vm.runInNewContext('JSON.parse(raw)', {
    raw: JSON.stringify(baselineDossier),
  });
  assert.notEqual(Object.getPrototypeOf(foreignTrace), Object.prototype);
  assert.notEqual(Object.getPrototypeOf(foreignTrace.answer), Object.prototype);

  const explained = explainCortexAnswer(foreignTrace);
  const created = createCortexDossier(foreignTrace);
  const verified = verifyCortexDossier(foreignDossier, foreignTrace);

  assert.equal(verified.ok, true);
  assert.deepStrictEqual(explained, baselineExplanation);
  assert.deepStrictEqual(created, baselineDossier);
});

test('C13: shared nested citation metadata in a DAG trace is not aliased inside citationMap', async () => {
  const trace = await citedTrace();
  const sharedMeta = { span: [0, 5] };
  const baseCitation = {
    ...structuredClone(trace.answer.citations[0]),
    meta: sharedMeta,
  };
  const secondCitation = {
    ...structuredClone(trace.answer.citations[0]),
    meta: sharedMeta,
  };
  const dupTrace = structuredClone(trace);
  dupTrace.answer.citations = [baseCitation, secondCitation];
  resealTrace(dupTrace);

  const explained = explainCortexAnswer(dupTrace);
  const list = explained.citationMap[baseCitation.evidenceId];
  assert.equal(list.length, 2);
  assert.notEqual(list[0], list[1]);
  assert.notEqual(list[0].meta, list[1].meta);
  assert.notEqual(list[0].meta.span, list[1].meta.span);
  list[0].meta.span[0] = 99;
  assert.equal(list[1].meta.span[0], 0);
  assert.equal(explained.finalAnswer.citations[0].meta.span[0], 0);
  assert.equal(sharedMeta.span[0], 0);
});

test('C14: nested wide arrays and objects share one cumulative node budget (reserved slots)', () => {
  function counted(target) {
    const counter = { reads: 0 };
    const proxy = new Proxy(target, {
      getOwnPropertyDescriptor(t, key) {
        if (key !== 'length') counter.reads += 1;
        return Reflect.getOwnPropertyDescriptor(t, key);
      },
    });
    return { proxy, counter };
  }
  const maxNodes = 2000;
  const width = 1500;
  // 65 nested wide arrays: slot 0 points to the next level.
  const arrayCounters = [];
  let inner = 0;
  for (let level = 0; level < 65; level += 1) {
    const arr = new Array(width).fill(0);
    arr[0] = inner;
    const { proxy, counter } = counted(arr);
    arrayCounters.push(counter);
    inner = proxy;
  }
  assert.throws(
    () => snapshotCortexJson(inner, 'x', createCortexSnapshotCache(), maxNodes),
    (error) =>
      error instanceof CortexError &&
      error.code === 'CORTEX_TRACE_INVALID' &&
      /maximum snapshot node budget/.test(error.message)
  );
  const arrayReads = arrayCounters.reduce((sum, c) => sum + c.reads, 0);
  assert.ok(arrayReads <= width, 'array descriptor reads ' + arrayReads);

  // 65 nested wide plain objects: key k0 points to the next level.
  const objectCounters = [];
  let innerObj = 0;
  for (let level = 0; level < 65; level += 1) {
    const obj = {};
    obj.k0 = innerObj;
    for (let i = 1; i < width; i += 1) obj['k' + i] = 0;
    const { proxy, counter } = counted(obj);
    objectCounters.push(counter);
    innerObj = proxy;
  }
  assert.throws(
    () =>
      snapshotCortexJson(innerObj, 'x', createCortexSnapshotCache(), maxNodes),
    (error) =>
      error instanceof CortexError &&
      error.code === 'CORTEX_TRACE_INVALID' &&
      /maximum snapshot node budget/.test(error.message)
  );
  const objectReads = objectCounters.reduce((sum, c) => sum + c.reads, 0);
  assert.ok(objectReads <= width, 'object descriptor reads ' + objectReads);

  // Exact boundary: root + 2 nested arrays of total maxNodes nodes passes.
  const exactInner = new Array(998).fill(0);
  const exactOuter = new Array(1000).fill(0);
  exactOuter[0] = exactInner;
  // nodes = 1 (outer) + 1000 (outer children) + 998 (inner children) = 1999
  assert.doesNotThrow(() =>
    snapshotCortexJson(exactOuter, 'x', createCortexSnapshotCache(), 1999)
  );
  assert.throws(() =>
    snapshotCortexJson(exactOuter, 'x', createCortexSnapshotCache(), 1998)
  );

  // Full-scale budget: 65 nested arrays just under MAX_TRACE_SNAPSHOT_NODES
  // each are rejected after reading at most one level of descriptors.
  const bigWidth = MAX_TRACE_SNAPSHOT_NODES - 100;
  const shared = new Array(bigWidth).fill(0);
  const bigCounters = [];
  let big = 0;
  for (let level = 0; level < 65; level += 1) {
    const arr = shared.slice();
    arr[0] = big;
    const { proxy, counter } = counted(arr);
    bigCounters.push(counter);
    big = proxy;
  }
  assert.throws(() => explainCortexTrace(big));
  const bigReads = bigCounters.reduce((sum, c) => sum + c.reads, 0);
  assert.ok(bigReads <= bigWidth, 'full-scale descriptor reads ' + bigReads);
});

test('C15: verifyCortexDossier fails closed on a revoked Proxy dossier without leaking V8 messages', async () => {
  const trace = await citedTrace();
  const { proxy, revoke } = Proxy.revocable({}, {});
  revoke();
  const result = verifyCortexDossier(proxy, trace);
  assert.equal(result.ok, false);
  assert.equal(result.code, 'CORTEX_TRACE_INVALID');
  assert.equal(result.message, 'Dossier must be an object.');
  assert.doesNotMatch(JSON.stringify(result), /revoked|Proxy/i);
});
