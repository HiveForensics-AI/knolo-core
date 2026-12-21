/**
 * Split timings for the public V6 surface.
 *
 * This does not replace research/kar-1 benchmarks and does not write their
 * result files. It measures one small committed graph:
 * session creation, warm evaluation, cold verification, and CEG compilation.
 *
 *   node scripts/bench-kar-v6-surface.mjs
 */
import { mkdirSync, realpathSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { performance } from 'node:perf_hooks';
import { fileURLToPath } from 'node:url';
import { createKnowledgeImageV5 } from '@knolo/core';
import { createKarSession, evaluateKar, verifyKar } from '@knolo/core/kar';
import {
  cegNodeId,
  compileCegSource,
  parseCegSource,
} from '@knolo/core/kar/authoring';

const encoder = new TextEncoder();
const DEFAULT_REPS = 30;
const MAX_REPS = 100000;
const allowedOptions = new Set(['--reps', '--output']);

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

function normalizeZero(value) {
  return Object.is(value, -0) ? 0 : value;
}

function validateSafeInt(value, label, min = 1, max = Number.MAX_SAFE_INTEGER) {
  if (
    typeof value !== 'number' ||
    !Number.isSafeInteger(value) ||
    Object.is(value, -0) ||
    value < min ||
    value > max
  ) {
    throw new RangeError(
      `Invalid ${label}: expected a safe integer in [${min}, ${max}].`
    );
  }
  return value;
}

const MAX_ARRAY_LENGTH = 0xffffffff;

function readStrictArray(value, label) {
  let isArr = false;
  try {
    isArr = Array.isArray(value);
  } catch {
    throw new TypeError(`${label} must be an array.`);
  }
  if (!isArr) {
    throw new TypeError(`${label} must be an array.`);
  }
  let len;
  try {
    len = value.length;
  } catch {
    throw new TypeError(`${label} length could not be read.`);
  }
  validateSafeInt(len, `${label}.length`, 0, MAX_ARRAY_LENGTH);
  const items = [];
  for (let i = 0; i < len; i += 1) {
    let hasOwn;
    try {
      hasOwn = Object.prototype.hasOwnProperty.call(value, i);
    } catch {
      throw new TypeError(`${label}[${i}] could not be read.`);
    }
    if (!hasOwn) {
      throw new RangeError(`${label} must not be sparse (missing index ${i}).`);
    }
    let item;
    try {
      item = value[i];
    } catch {
      throw new TypeError(`${label}[${i}] could not be read.`);
    }
    let currentLen;
    try {
      currentLen = value.length;
    } catch {
      throw new TypeError(`${label} length could not be read.`);
    }
    if (currentLen !== len) {
      throw new RangeError(`${label} length changed during read.`);
    }
    items.push(item);
  }
  return items;
}

export function median(values) {
  const raw = readStrictArray(values, 'values');
  if (raw.length === 0) {
    throw new RangeError('values must be a non-empty array.');
  }
  const numbers = [];
  for (let i = 0; i < raw.length; i += 1) {
    const num = raw[i];
    if (typeof num !== 'number' || !Number.isFinite(num)) {
      throw new RangeError(`values[${i}] must be a finite number.`);
    }
    numbers.push(normalizeZero(num));
  }
  const sorted = [...numbers].sort((left, right) => left - right);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) {
    return normalizeZero(sorted[mid]);
  }
  const a = sorted[mid - 1];
  const b = sorted[mid];
  const midValue =
    (a >= 0 && b >= 0) || (a <= 0 && b <= 0) ? a + (b - a) / 2 : (a + b) / 2;
  return normalizeZero(midValue);
}

export function time(fn, iterations = DEFAULT_REPS) {
  if (typeof fn !== 'function') {
    throw new TypeError('fn must be a function.');
  }
  const count = validateSafeInt(iterations, 'iterations', 1, MAX_REPS);
  const samples = [];
  for (let index = 0; index < count; index += 1) {
    const elapsed = fn();
    if (
      typeof elapsed !== 'number' ||
      !Number.isFinite(elapsed) ||
      Object.is(elapsed, -0) ||
      elapsed < 0
    ) {
      throw new RangeError(
        'Timed callback must return a finite non-negative number.'
      );
    }
    samples.push(elapsed);
  }
  return median(samples);
}

function validateOutputPath(value) {
  if (
    typeof value !== 'string' ||
    value.trim().length === 0 ||
    value.includes('\0') ||
    value.trim().startsWith('-')
  ) {
    throw new RangeError('Invalid --output value.');
  }
  return path.resolve(value);
}

export function parseBenchKarV6SurfaceArgs(argv) {
  const args = readStrictArray(argv, 'argv');
  for (let i = 0; i < args.length; i += 1) {
    if (typeof args[i] !== 'string') {
      throw new TypeError(`argv[${i}] must be a string.`);
    }
  }
  const seen = new Set();
  let reps = DEFAULT_REPS;
  let output = null;

  for (let i = 0; i < args.length; i += 1) {
    const flag = args[i];
    if (!allowedOptions.has(flag)) {
      throw new RangeError(`Unknown option: ${flag}`);
    }
    if (seen.has(flag)) {
      throw new RangeError(`Duplicate option: ${flag}`);
    }
    seen.add(flag);
    if (i + 1 >= args.length) {
      throw new RangeError(`Missing value for ${flag}`);
    }
    const val = args[i + 1];
    i += 1;
    if (flag === '--reps') {
      if (!/^\d+$/.test(val)) {
        throw new RangeError('Invalid --reps value.');
      }
      reps = validateSafeInt(Number(val), '--reps', 1, MAX_REPS);
    } else if (flag === '--output') {
      output = validateOutputPath(val);
    }
  }

  return { reps, output };
}

function assertOptionsObject(options) {
  if (!options || typeof options !== 'object') {
    throw new TypeError('Options must be an object.');
  }
  let isArr = false;
  try {
    isArr = Array.isArray(options);
  } catch {
    throw new TypeError('Options must be a readable object.');
  }
  if (isArr) {
    throw new TypeError('Options must be an object, not an array.');
  }
}

function readOption(options, key) {
  let hasOwn;
  try {
    hasOwn = Object.prototype.hasOwnProperty.call(options, key);
  } catch {
    throw new TypeError(`options.${key} could not be read.`);
  }
  if (!hasOwn) {
    return undefined;
  }
  try {
    return options[key];
  } catch {
    throw new TypeError(`options.${key} could not be read.`);
  }
}

export function runKarV6SurfaceBenchmark(options = {}) {
  assertOptionsObject(options);
  const rawReps = readOption(options, 'reps');
  const reps =
    rawReps !== undefined
      ? validateSafeInt(rawReps, 'reps', 1, MAX_REPS)
      : DEFAULT_REPS;
  const rawOutput = readOption(options, 'output');
  const output =
    rawOutput !== undefined && rawOutput !== null
      ? validateOutputPath(rawOutput)
      : null;
  const rawSilent = readOption(options, 'silent');
  if (rawSilent !== undefined && typeof rawSilent !== 'boolean') {
    throw new TypeError('options.silent must be a boolean.');
  }
  const silent = rawSilent === true;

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
  }, reps);
  const compiled = compileCegSource({
    source: parsed.source,
    image: image.bytes,
  });
  if (!compiled.ok) throw new Error(JSON.stringify(compiled.diagnostics));

  const sessionMs = time(() => {
    const started = performance.now();
    createKarSession({ image: image.bytes, graph: compiled.sidecar });
    return performance.now() - started;
  }, reps);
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
  }, reps);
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
    if (!verification.ok) {
      throw new Error(verification.code ?? 'verify failed');
    }
    return elapsed;
  }, reps);

  const report = {
    reps,
    nodes: 3,
    relations: 2,
    compileMs,
    sessionMs,
    warmEvalMs,
    coldVerifyMs,
    status: 'SATISFIED',
  };
  if (output) {
    mkdirSync(path.dirname(output), { recursive: true });
    writeFileSync(output, `${JSON.stringify(report, null, 2)}\n`);
  }
  if (!silent) {
    console.log(JSON.stringify(report, null, 2));
  }
  return report;
}

function canonicalizePath(filePath) {
  const resolved = path.resolve(filePath);
  try {
    const realpath = realpathSync.native ?? realpathSync;
    return realpath(resolved);
  } catch {
    return resolved;
  }
}

function isMainModule() {
  try {
    if (typeof process.argv[1] !== 'string' || process.argv[1].length === 0) {
      return false;
    }
    const entry = canonicalizePath(process.argv[1]);
    const self = canonicalizePath(fileURLToPath(import.meta.url));
    if (process.platform === 'win32') {
      return entry.toLowerCase() === self.toLowerCase();
    }
    return entry === self;
  } catch {
    return false;
  }
}

if (isMainModule()) {
  const parsed = parseBenchKarV6SurfaceArgs(process.argv.slice(2));
  runKarV6SurfaceBenchmark(parsed);
}
