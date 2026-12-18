import assert from 'node:assert/strict';
import test from 'node:test';
import { digest } from '../dist/experimental/kar/canonicalize.js';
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
    (err) => err instanceof CortexError && err.code === 'CORTEX_TRACE_INVALID',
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
    (err) => err instanceof CortexError && err.code === 'CORTEX_TRACE_INVALID',
  );
  const resNegZero = verifyCortexDossier(dossier, negZero);
  assert.equal(resNegZero.ok, false);
  assert.equal(resNegZero.code, 'CORTEX_TRACE_INVALID');

  // NaN / Infinity rejected
  for (const badNum of [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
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
    assert.equal(count, 1, 'descriptor for ' + String(prop) + ' should be read once, got ' + count);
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
    (err) => err instanceof CortexError && err.code === 'CORTEX_TRACE_INVALID' && typeof err.message === 'string',
  );
});
