/**
 * Split timings for the public V6 surface.
 *
 * This does not replace research/kar-1 benchmarks and does not write their
 * result files. It measures one small committed graph:
 * session creation, warm evaluation, cold verification, and CEG compilation.
 *
 *   node scripts/bench-kar-v6-surface.mjs
 */
import { performance } from 'node:perf_hooks';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createKnowledgeImageV5 } from '@knolo/core';
import { createKarSession, evaluateKar, verifyKar } from '@knolo/core/kar';
import {
  cegNodeId,
  compileCegSource,
  parseCegSource,
} from '@knolo/core/kar/authoring';

const encoder = new TextEncoder();
const ARRAY_IS_ARRAY = Array.isArray;
const HAS_OWN = Object.prototype.hasOwnProperty;
const REFLECT_APPLY = Reflect.apply;
const MAX_MEDIAN_SAMPLES = 1_000_000;
const reps = 30;
const sourceText = `format: ceg-source-1
concepts:
  customer:
    label: Customer
  allowance:
    label: Cancellation allowance
  bar:
    label: Cancellation bar
evidence:
  policy:
    source: policy.txt
  contract:
    source: contract.txt
relations:
  - from: customer
    type: permits
    to: allowance
  - from: customer
    type: prohibits
    to: bar
bindings:
  - concept: allowance
    evidence: policy
    requirements:
      - cancel-allowed
  - concept: bar
    evidence: contract
    requirements:
      - cancel-barred
requirements:
  - cancel-allowed
  - cancel-barred
`;
const documents = [
  { source: 'policy.txt', text: 'The customer may cancel. evidence' },
  { source: 'contract.txt', text: 'The customer may not cancel. evidence' },
];
const plan = {
  version: 1,
  anchor: {
    mode: 'supplied',
    witness: [{ nodeId: cegNodeId('customer'), queryTerm: 'evidence' }],
  },
  frontierMap: { permits: 'F_S', prohibits: 'F_O' },
  depth: 2,
  cardinalityBound: 8,
  coverageMode: 'requirements',
  requirements: {
    F_S: ['cancel-allowed'],
    F_O: ['cancel-barred'],
    F_Q: [],
    F_T: [],
    F_A: [],
  },
  floors: { F_S: '1', F_O: '1', F_Q: '0', F_T: '0', F_A: '0' },
  profile: 'minimum-cover',
  asOf: '2026-06-01',
  minAuthority: null,
  bounds: {
    maxAnchorNodes: 8,
    maxClosureNodes: 32,
    maxClosureEdges: 32,
    maxFrontierEvidence: 8,
    maxRequirementsPerFrontier: 4,
    maxEvidenceBindings: 8,
    maxCoverVisits: 1000,
  },
  lexical: null,
};
const proposition = 'The customer may cancel.';

function safeIsArray(value) {
  try {
    return ARRAY_IS_ARRAY(value);
  } catch {
    return false;
  }
}

function safeHasOwn(target, key) {
  try {
    return { ok: true, has: REFLECT_APPLY(HAS_OWN, target, [key]) };
  } catch {
    return { ok: false, has: false };
  }
}

function assertPositiveCount(count, label) {
  if (
    typeof count !== 'number' ||
    !Number.isSafeInteger(count) ||
    count <= 0 ||
    Object.is(count, -0) ||
    count > MAX_MEDIAN_SAMPLES
  ) {
    throw new RangeError(`${label} count must be a positive safe integer`);
  }
}

export function median(values) {
  if (!safeIsArray(values)) {
    throw new RangeError('median requires a non-empty array of finite numbers');
  }
  let len;
  try {
    len = values.length;
  } catch {
    throw new TypeError('median input length could not be read');
  }
  if (
    typeof len !== 'number' ||
    !Number.isSafeInteger(len) ||
    len <= 0 ||
    Object.is(len, -0)
  ) {
    throw new RangeError('median requires a non-empty array of finite numbers');
  }
  const firstOwn = safeHasOwn(values, 0);
  if (!firstOwn.ok) {
    throw new TypeError('median input threw while checking index 0');
  }
  if (!firstOwn.has) {
    throw new TypeError('median input must not be sparse at index 0');
  }
  if (len > MAX_MEDIAN_SAMPLES) {
    throw new RangeError(
      `median input length exceeds limit ${MAX_MEDIAN_SAMPLES}`
    );
  }
  const sorted = [];
  for (let i = 0; i < len; i += 1) {
    const own = i === 0 ? firstOwn : safeHasOwn(values, i);
    if (!own.ok) {
      throw new TypeError(`median input threw while checking index ${i}`);
    }
    if (!own.has) {
      throw new TypeError(`median input must not be sparse at index ${i}`);
    }
    let v;
    try {
      v = values[i];
    } catch {
      throw new TypeError(`median input threw while reading index ${i}`);
    }
    if (typeof v !== 'number' || !Number.isFinite(v) || Object.is(v, -0)) {
      throw new RangeError(
        `median value at index ${i} must be a finite non-negative-zero number`
      );
    }
    sorted.push(v);
  }
  let endLen;
  try {
    endLen = values.length;
  } catch {
    throw new TypeError('median input length could not be re-read');
  }
  if (endLen !== len) {
    throw new TypeError('median input length mutated during read');
  }
  sorted.sort((left, right) => left - right);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 0) {
    const lo = sorted[mid - 1];
    const hi = sorted[mid];
    const sum = lo + hi;
    const avg = Number.isFinite(sum) ? sum / 2 : lo / 2 + hi / 2;
    return Object.is(avg, -0) ? 0 : avg;
  }
  return sorted[mid];
}

export function time(fn, count = reps) {
  if (typeof fn !== 'function') {
    throw new TypeError('time requires a function');
  }
  assertPositiveCount(count, 'time');
  const samples = [];
  for (let index = 0; index < count; index += 1) {
    const sample = fn();
    if (
      typeof sample !== 'number' ||
      !Number.isFinite(sample) ||
      sample < 0 ||
      Object.is(sample, -0)
    ) {
      throw new RangeError(
        `time sample ${index} must be a non-negative finite number`
      );
    }
    samples.push(sample);
  }
  return median(samples);
}

export function runBench(count = reps) {
  assertPositiveCount(count, 'runBench');
  const image = createKnowledgeImageV5({
    actor: 'kar-v6-surface-bench',
    sequence: 1,
    objects: documents.map((document) => ({
      kind: 'chunk',
      bytes: encoder.encode(document.text),
      meta: { source: document.source },
    })),
  });
  const parsed = parseCegSource(sourceText);
  if (!parsed.ok) throw new Error(JSON.stringify(parsed.diagnostics));

  const compileMs = time(() => {
    const started = performance.now();
    const compiled = compileCegSource({
      source: parsed.source,
      image: image.bytes,
    });
    const elapsed = performance.now() - started;
    if (!compiled.ok) throw new Error(JSON.stringify(compiled.diagnostics));
    return elapsed;
  }, count);
  const compiled = compileCegSource({
    source: parsed.source,
    image: image.bytes,
  });
  if (!compiled.ok) throw new Error(JSON.stringify(compiled.diagnostics));

  const sessionMs = time(() => {
    const started = performance.now();
    createKarSession({ image: image.bytes, graph: compiled.sidecar });
    return performance.now() - started;
  }, count);
  const session = createKarSession({
    image: image.bytes,
    graph: compiled.sidecar,
  });
  evaluateKar(session, { proposition, plan });
  const warmEvalMs = time(() => {
    const started = performance.now();
    const result = evaluateKar(session, { proposition, plan });
    const elapsed = performance.now() - started;
    if (result.status !== 'SATISFIED') throw new Error(result.status);
    return elapsed;
  }, count);
  const coldVerifyMs = time(() => {
    const result = evaluateKar(session, { proposition, plan });
    const started = performance.now();
    const verification = verifyKar({
      image: image.bytes,
      graph: compiled.sidecar,
      proposition,
      plan,
      result,
    });
    const elapsed = performance.now() - started;
    if (!verification.ok) throw new Error(verification.code ?? 'verify failed');
    return elapsed;
  }, count);

  return {
    reps: count,
    nodes: 3,
    relations: 2,
    compileMs,
    sessionMs,
    warmEvalMs,
    coldVerifyMs,
    status: 'SATISFIED',
  };
}

let isDirect = false;
try {
  isDirect =
    typeof process.argv[1] === 'string' &&
    process.argv[1].length > 0 &&
    path.resolve(process.argv[1]) ===
      path.resolve(fileURLToPath(import.meta.url));
} catch {
  isDirect = false;
}
if (isDirect) {
  console.log(JSON.stringify(runBench(reps), null, 2));
}
