import { mkdirSync, realpathSync, writeFileSync } from 'node:fs';
import { performance } from 'node:perf_hooks';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { resolveAnchor } from '../../../research/kar-1/dist/anchor.js';
import { closeFrontiers as researchClose } from '../../../research/kar-1/dist/closure.js';
import { selectCover as researchCover } from '../../../research/kar-1/dist/cover.js';
import {
  prepareGraph,
  prepareImage,
} from '../../../research/kar-1/dist/graph.js';
import {
  evaluate as researchEvaluate,
  verify as researchVerify,
} from '../../../research/kar-1/dist/index.js';
import { validatePlan } from '../../../research/kar-1/dist/plan.js';
import { canonicalize, digest } from '../dist/experimental/kar/canonicalize.js';
import { closeFrontiers as coreClose } from '../dist/experimental/kar/closure.js';
import { selectCover as coreCover } from '../dist/experimental/kar/cover.js';
import {
  createKarProjectionSession,
  evaluateKar,
  verifyKarProjection,
} from '../dist/experimental/kar/index.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const defaultOutDir = path.resolve(here, '../../../docs/kar');
const defaultSizes = [100, 1000, 10000, 50000];
const familyCatalog = [
  { name: 'chain-degree-1', degree: 1, depth: (count) => count - 1 },
  { name: 'local-degree-3-depth-4', degree: 3, depth: () => 4 },
];
const familyByName = new Map(
  familyCatalog.map((family) => [family.name, family])
);
const MAX_NODE_COUNT = 1_000_000;
const MAX_REPS = 10_000;
const allowedOptions = new Set(['--sizes', '--families', '--reps', '--output']);

function normalizeZero(value) {
  return Object.is(value, -0) ? 0 : value;
}

function roundFixed(value, digits) {
  const rounded = Number(value.toFixed(digits));
  return normalizeZero(rounded);
}

function validateSafeInt(value, label, min = 1, max = Number.MAX_SAFE_INTEGER) {
  if (
    typeof value !== 'number' ||
    !Number.isSafeInteger(value) ||
    Object.is(value, -0) ||
    value < min ||
    value > max
  ) {
    const bounds =
      max < Number.MAX_SAFE_INTEGER ? `in [${min}, ${max}]` : `>= ${min}`;
    throw new RangeError(
      `Invalid ${label}: expected a safe integer ${bounds}.`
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
  if (
    typeof len !== 'number' ||
    !Number.isSafeInteger(len) ||
    Object.is(len, -0) ||
    len < 0 ||
    len > MAX_ARRAY_LENGTH
  ) {
    throw new RangeError(`Invalid ${label} length.`);
  }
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

function readFiniteNumbers(samples, label) {
  const raw = readStrictArray(samples, label);
  if (raw.length === 0) {
    throw new RangeError(`${label} must be a non-empty array.`);
  }
  const numbers = [];
  for (let i = 0; i < raw.length; i += 1) {
    const num = raw[i];
    if (typeof num !== 'number' || !Number.isFinite(num)) {
      throw new RangeError(`${label}[${i}] must be a finite number.`);
    }
    numbers.push(normalizeZero(num));
  }
  return numbers;
}

function percentileFromSorted(sorted, p) {
  const rank = Math.ceil((p / 100) * sorted.length);
  return normalizeZero(
    sorted[Math.min(sorted.length - 1, Math.max(0, rank - 1))]
  );
}

export function percentile(samples, p) {
  const numbers = readFiniteNumbers(samples, 'samples');
  if (
    typeof p !== 'number' ||
    !Number.isFinite(p) ||
    Object.is(p, -0) ||
    p < 0 ||
    p > 100
  ) {
    throw new RangeError('Percentile p must be a finite number in [0, 100].');
  }
  const sorted = [...numbers].sort((left, right) => left - right);
  return percentileFromSorted(sorted, p);
}

export function summarize(samples) {
  const numbers = readFiniteNumbers(samples, 'samples');
  const sorted = [...numbers].sort((left, right) => left - right);
  const maxVal = sorted[sorted.length - 1];
  return {
    p50: roundFixed(percentileFromSorted(sorted, 50), 3),
    p95: roundFixed(percentileFromSorted(sorted, 95), 3),
    max: roundFixed(maxVal, 3),
  };
}

export function computeSpeedup(baselineMs, candidateMs) {
  if (
    typeof baselineMs !== 'number' ||
    !Number.isFinite(baselineMs) ||
    Object.is(baselineMs, -0) ||
    baselineMs < 0
  ) {
    throw new RangeError('baselineMs must be a finite non-negative number.');
  }
  if (
    typeof candidateMs !== 'number' ||
    !Number.isFinite(candidateMs) ||
    Object.is(candidateMs, -0) ||
    candidateMs < 0
  ) {
    throw new RangeError('candidateMs must be a finite non-negative number.');
  }
  if (candidateMs === 0) {
    return null;
  }
  const ratio = baselineMs / candidateMs;
  if (!Number.isFinite(ratio)) {
    return null;
  }
  return roundFixed(ratio, 2);
}

export function build(count, degree) {
  validateSafeInt(count, 'count', 2, MAX_NODE_COUNT);
  validateSafeInt(degree, 'degree', 1, MAX_NODE_COUNT);
  const width = String(count - 1).length;
  const idOf = (index) => `n${String(index).padStart(width, '0')}`;
  const nodes = [];
  const relations = [];
  for (let index = 0; index < count; index += 1) nodes.push(idOf(index));
  for (let index = 0; index < count; index += 1) {
    for (let step = 1; step <= degree; step += 1) {
      const target = index + step;
      if (target >= count) continue;
      relations.push({
        id: `r-${idOf(index)}-${step}`,
        from: idOf(index),
        relation: 'supports',
        to: idOf(target),
      });
    }
  }
  const evidence = [];
  const bindings = [];
  const bound = Math.min(8, count - 1);
  for (let index = 1; index <= bound; index += 1) {
    const evidenceId = `e${String(index).padStart(2, '0')}`;
    evidence.push({ id: evidenceId, text: `scale evidence ${evidenceId}` });
    bindings.push({
      id: `b-${evidenceId}`,
      nodeId: idOf(index),
      evidenceId,
      requirements: ['need'],
    });
  }
  const image = { version: 1, evidence };
  return { image, nodes, relations, bindings, anchor: idOf(0) };
}

export function repsFor(count) {
  validateSafeInt(count, 'count', 1, MAX_NODE_COUNT);
  if (count <= 100) return 15;
  if (count <= 1000) return 9;
  if (count <= 10000) return 5;
  return 3;
}

function parseIntToken(raw, label, min, max = Number.MAX_SAFE_INTEGER) {
  if (typeof raw !== 'string' || !/^\d+$/.test(raw)) {
    throw new RangeError(`Invalid ${label} value.`);
  }
  return validateSafeInt(Number(raw), label, min, max);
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

export function parseBenchKarArgs(argv) {
  const args = readStrictArray(argv, 'argv');
  for (let i = 0; i < args.length; i += 1) {
    if (typeof args[i] !== 'string') {
      throw new TypeError(`argv[${i}] must be a string.`);
    }
  }
  const seen = new Set();
  let sizes = [...defaultSizes];
  let families = familyCatalog.map((family) => family.name);
  let reps = null;
  let output = path.join(defaultOutDir, 'benchmarks.json');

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
    if (flag === '--sizes') {
      const parts = val.split(',');
      const selected = [];
      const seenSizes = new Set();
      for (const part of parts) {
        const parsedSize = parseIntToken(part, '--sizes', 2, MAX_NODE_COUNT);
        if (seenSizes.has(parsedSize)) {
          throw new RangeError(`Duplicate --sizes value: ${parsedSize}`);
        }
        seenSizes.add(parsedSize);
        selected.push(parsedSize);
      }
      sizes = selected;
    } else if (flag === '--families') {
      const parts = val.split(',');
      const selected = [];
      const seenFamilies = new Set();
      for (const name of parts) {
        if (!familyByName.has(name) || seenFamilies.has(name)) {
          throw new RangeError(`Invalid --families value: ${name}`);
        }
        seenFamilies.add(name);
        selected.push(name);
      }
      families = selected;
    } else if (flag === '--reps') {
      reps = parseIntToken(val, '--reps', 1, MAX_REPS);
    } else if (flag === '--output') {
      output = validateOutputPath(val);
    }
  }

  return { sizes, families, reps, output };
}

function measure(count, family, repsOverride = null) {
  const built = build(count, family.degree);
  const depth = family.depth(count);
  const graph = {
    version: 1,
    knowledgeRoot: digest(built.image),
    provenance: { producer: 'hand', note: `scale-${count}-d${family.degree}` },
    nodes: built.nodes.map((id) => ({ id })),
    relations: built.relations,
    bindings: built.bindings,
  };
  const plan = {
    version: 1,
    anchor: {
      mode: 'supplied',
      witness: [{ nodeId: built.anchor, queryTerm: 'scale' }],
    },
    frontierMap: { supports: 'F_S' },
    depth,
    cardinalityBound: 1,
    coverageMode: 'requirements',
    requirements: { F_S: ['need'], F_O: [], F_Q: [], F_T: [], F_A: [] },
    floors: { F_S: '1', F_O: '0', F_Q: '0', F_T: '0', F_A: '0' },
    profile: 'minimum-cover',
    asOf: '2026-10-10',
    minAuthority: null,
    bounds: {
      maxAnchorNodes: 4,
      maxClosureNodes: count + 2,
      maxClosureEdges: built.relations.length + 2,
      maxFrontierEvidence: 16,
      maxRequirementsPerFrontier: 4,
      maxEvidenceBindings: 16,
      maxCoverVisits: 100000,
    },
    lexical: null,
  };
  const preparedImage = prepareImage(built.image);
  const preparedGraph = prepareGraph(graph);
  const validated = validatePlan(plan);
  const nodeIds = new Set(preparedGraph.nodes.map((node) => node.id));
  const resolved = resolveAnchor(
    'scale the lodging rule',
    nodeIds,
    validated.anchor
  );
  const researchResult = researchEvaluate(
    built.image,
    graph,
    'scale the lodging rule',
    plan
  );
  const reps =
    repsOverride !== null
      ? validateSafeInt(repsOverride, 'reps', 1, MAX_REPS)
      : repsFor(count);
  const buckets = {
    researchClosure: [],
    researchCover: [],
    researchVerify: [],
    session: [],
    coldEval: [],
    warmEval: [],
    closure: [],
    cover: [],
    verify: [],
    heap: [],
  };
  let edges = 0;
  let status = '';
  for (let rep = 0; rep < reps; rep += 1) {
    if (typeof globalThis.gc === 'function') globalThis.gc();
    const researchClosureStart = performance.now();
    const researchClosed = researchClose(
      preparedGraph,
      validated,
      resolved.commitment.nodes
    );
    buckets.researchClosure.push(performance.now() - researchClosureStart);
    const researchCoverStart = performance.now();
    researchCover(
      validated,
      researchClosed.ok ? researchClosed.admissions : [],
      preparedImage.texts
    );
    buckets.researchCover.push(performance.now() - researchCoverStart);
    const researchVerifyStart = performance.now();
    const researchVerdict = researchVerify(
      built.image,
      graph,
      'scale the lodging rule',
      plan,
      researchResult
    );
    buckets.researchVerify.push(performance.now() - researchVerifyStart);
    if (!researchVerdict.ok) {
      throw new Error(`research verify failed ${family.name} ${count}`);
    }

    if (typeof globalThis.gc === 'function') globalThis.gc();
    const before = process.memoryUsage().heapUsed;
    const sessionStart = performance.now();
    const session = createKarProjectionSession({ image: built.image, graph });
    buckets.session.push(performance.now() - sessionStart);
    const coldStart = performance.now();
    const cold = evaluateKar(session, {
      proposition: 'scale the lodging rule',
      plan,
    });
    buckets.coldEval.push(performance.now() - coldStart);
    const warmStart = performance.now();
    const warm = evaluateKar(session, {
      proposition: 'scale the lodging rule',
      plan,
    });
    buckets.warmEval.push(performance.now() - warmStart);
    const closureStart = performance.now();
    const closed = coreClose(
      session.graph,
      validated,
      resolved.commitment.nodes,
      session.indexes
    );
    buckets.closure.push(performance.now() - closureStart);
    const coverStart = performance.now();
    const selected = coreCover(
      validated,
      closed.ok ? closed.admissions : [],
      session.texts
    );
    buckets.cover.push(performance.now() - coverStart);
    buckets.heap.push(process.memoryUsage().heapUsed - before);
    const verifyStart = performance.now();
    const verdict = verifyKarProjection(
      built.image,
      graph,
      'scale the lodging rule',
      plan,
      cold.certificate
    );
    buckets.verify.push(performance.now() - verifyStart);
    if (!verdict.ok) {
      throw new Error(
        `core verify failed ${family.name} ${count}: ${verdict.reason}`
      );
    }
    if (
      canonicalize(cold.certificate) !== canonicalize(researchResult) ||
      canonicalize(warm.certificate) !== canonicalize(researchResult)
    ) {
      throw new Error(`certificate mismatch ${family.name} ${count}`);
    }
    if (!closed.ok || !researchClosed.ok) {
      throw new Error(`closure failed ${family.name} ${count}`);
    }
    if (
      canonicalize(closed.witnesses) !== canonicalize(researchClosed.witnesses)
    ) {
      throw new Error(`witness mismatch ${family.name} ${count}`);
    }
    edges = closed.edges;
    status = selected.status;
    if (family.degree === 1 && depth === count - 1 && edges !== count - 1) {
      throw new Error(`expected ${count - 1} edges, saw ${edges}`);
    }
  }
  const researchP50 = percentile(buckets.researchClosure, 50);
  const coreP50 = percentile(buckets.closure, 50);
  return {
    family: family.name,
    nodes: count,
    degree: family.degree,
    depth,
    relations: built.relations.length,
    reps,
    status,
    visitedEdges: edges,
    frontierWitnessRoot: researchResult.roots.frontierWitnessRoot,
    karRoot: researchResult.roots.karRoot,
    certificateEqual: true,
    witnessesEqual: true,
    sessionMs: summarize(buckets.session),
    coldEvalMs: summarize(buckets.coldEval),
    warmEvalMs: summarize(buckets.warmEval),
    closureMs: summarize(buckets.closure),
    coverMs: summarize(buckets.cover),
    verifyMs: summarize(buckets.verify),
    researchClosureMs: summarize(buckets.researchClosure),
    researchCoverMs: summarize(buckets.researchCover),
    researchVerifyMs: summarize(buckets.researchVerify),
    heapBytes: summarize(buckets.heap),
    closureSpeedup: computeSpeedup(researchP50, coreP50),
  };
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

export function runKarBenchmark(options = {}) {
  assertOptionsObject(options);
  const rawSizes = readOption(options, 'sizes');
  const sizes =
    rawSizes !== undefined
      ? readStrictArray(rawSizes, 'sizes').map((n) =>
          validateSafeInt(n, 'size', 2, MAX_NODE_COUNT)
        )
      : [...defaultSizes];
  if (sizes.length === 0) {
    throw new RangeError('sizes must be non-empty.');
  }
  const seenSizes = new Set();
  for (const count of sizes) {
    if (seenSizes.has(count)) {
      throw new RangeError(`Duplicate size: ${count}`);
    }
    seenSizes.add(count);
  }
  const rawFamilies = readOption(options, 'families');
  const familyNames =
    rawFamilies !== undefined
      ? readStrictArray(rawFamilies, 'families')
      : familyCatalog.map((family) => family.name);
  if (familyNames.length === 0) {
    throw new RangeError('families must be non-empty.');
  }
  const seenFamilies = new Set();
  const selectedFamilies = familyNames.map((name) => {
    if (typeof name !== 'string' || !familyByName.has(name)) {
      throw new RangeError(`Unknown family: ${String(name)}`);
    }
    if (seenFamilies.has(name)) {
      throw new RangeError(`Duplicate family: ${name}`);
    }
    seenFamilies.add(name);
    return familyByName.get(name);
  });
  const rawReps = readOption(options, 'reps');
  const repsOverride =
    rawReps !== undefined && rawReps !== null
      ? validateSafeInt(rawReps, 'reps', 1, MAX_REPS)
      : null;
  const rawOutput = readOption(options, 'output');
  const output =
    rawOutput !== undefined
      ? validateOutputPath(rawOutput)
      : path.join(defaultOutDir, 'benchmarks.json');
  const rawSilent = readOption(options, 'silent');
  if (rawSilent !== undefined && typeof rawSilent !== 'boolean') {
    throw new TypeError('options.silent must be a boolean.');
  }
  const silent = rawSilent === true;

  const results = [];
  for (const family of selectedFamilies) {
    for (const count of sizes) {
      const row = measure(count, family, repsOverride);
      results.push(row);
      mkdirSync(path.dirname(output), { recursive: true });
      writeFileSync(
        output,
        `${JSON.stringify({ generatedAt: '2026-10-10', results }, null, 2)}\n`
      );
      if (!silent) {
        console.log(
          `${row.family} n=${row.nodes} researchClosure=${row.researchClosureMs.p50} coreClosure=${row.closureMs.p50} speedup=${row.closureSpeedup} warm=${row.warmEvalMs.p50} session=${row.sessionMs.p50} verify=${row.verifyMs.p50}`
        );
      }
    }
  }
  if (!silent) {
    console.log('bench-kar complete');
  }
  return { generatedAt: '2026-10-10', results };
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
  const parsed = parseBenchKarArgs(process.argv.slice(2));
  runKarBenchmark(parsed);
}
