import { mkdirSync, writeFileSync } from 'node:fs';
import { performance } from 'node:perf_hooks';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const scriptPath = fileURLToPath(import.meta.url);
const here = path.dirname(scriptPath);
const outDir = path.resolve(here, '../../../docs/kar');
const sizes = [100, 1000, 10000, 50000];
const families = [
  { name: 'chain-degree-1', degree: 1, depth: (count) => count - 1 },
  { name: 'local-degree-3-depth-4', degree: 3, depth: () => 4 },
];
const HAS_OWN = Object.prototype.hasOwnProperty;

let benchDepsPromise = null;
function loadBenchDeps() {
  if (!benchDepsPromise) {
    benchDepsPromise = Promise.all([
      import('../../../research/kar-1/dist/anchor.js'),
      import('../../../research/kar-1/dist/closure.js'),
      import('../../../research/kar-1/dist/cover.js'),
      import('../../../research/kar-1/dist/graph.js'),
      import('../../../research/kar-1/dist/index.js'),
      import('../../../research/kar-1/dist/plan.js'),
      import('../dist/experimental/kar/canonicalize.js'),
      import('../dist/experimental/kar/closure.js'),
      import('../dist/experimental/kar/cover.js'),
      import('../dist/experimental/kar/index.js'),
    ]).then(
      ([
        anchorMod,
        researchCloseMod,
        researchCoverMod,
        graphMod,
        researchIndexMod,
        planMod,
        canonMod,
        coreCloseMod,
        coreCoverMod,
        coreIndexMod,
      ]) => ({
        resolveAnchor: anchorMod.resolveAnchor,
        researchClose: researchCloseMod.closeFrontiers,
        researchCover: researchCoverMod.selectCover,
        prepareGraph: graphMod.prepareGraph,
        prepareImage: graphMod.prepareImage,
        researchEvaluate: researchIndexMod.evaluate,
        researchVerify: researchIndexMod.verify,
        validatePlan: planMod.validatePlan,
        canonicalize: canonMod.canonicalize,
        digest: canonMod.digest,
        coreClose: coreCloseMod.closeFrontiers,
        coreCover: coreCoverMod.selectCover,
        createKarProjectionSession: coreIndexMod.createKarProjectionSession,
        evaluateKar: coreIndexMod.evaluateKar,
        verifyKarProjection: coreIndexMod.verifyKarProjection,
      })
    );
  }
  return benchDepsPromise;
}

function isArraySafe(value) {
  try {
    return Array.isArray(value);
  } catch {
    return false;
  }
}

function roundFixed(value, digits) {
  const rounded = Number(value.toFixed(digits));
  return Object.is(rounded, -0) ? 0 : rounded;
}

function validateSamples(samples) {
  if (!isArraySafe(samples)) {
    throw new TypeError('samples must be an array.');
  }
  let len;
  try {
    len = samples.length;
  } catch {
    throw new TypeError('samples length is unreadable.');
  }
  if (
    typeof len !== 'number' ||
    !Number.isSafeInteger(len) ||
    Object.is(len, -0) ||
    len <= 0
  ) {
    throw new RangeError('samples must be a non-empty array of finite numbers.');
  }
  const out = new Array(len);
  for (let i = 0; i < len; i += 1) {
    let has;
    try {
      has = HAS_OWN.call(samples, i);
    } catch {
      throw new TypeError('samples is unreadable.');
    }
    if (!has) {
      throw new RangeError(`samples[${i}] must not be a sparse hole.`);
    }
    let value;
    try {
      value = samples[i];
    } catch {
      throw new TypeError(`samples[${i}] is unreadable.`);
    }
    if (
      typeof value !== 'number' ||
      !Number.isFinite(value) ||
      Object.is(value, -0)
    ) {
      throw new RangeError(`samples[${i}] must be a finite number (not -0).`);
    }
    out[i] = value;
  }
  return out;
}

function compareNumbers(left, right) {
  return left < right ? -1 : left > right ? 1 : 0;
}

function percentileFromSorted(sorted, p) {
  if (
    typeof p !== 'number' ||
    !Number.isFinite(p) ||
    Object.is(p, -0) ||
    p < 0 ||
    p > 100
  ) {
    throw new RangeError('percentile p must be a finite number in [0, 100].');
  }
  const rank = Math.ceil((p / 100) * sorted.length);
  return sorted[Math.min(sorted.length - 1, Math.max(0, rank - 1))];
}

export function percentile(samples, p) {
  const sorted = validateSamples(samples).sort(compareNumbers);
  return percentileFromSorted(sorted, p);
}

export function maxSample(samples) {
  const copy = validateSamples(samples);
  let max = copy[0];
  for (let i = 1; i < copy.length; i += 1) {
    if (copy[i] > max) max = copy[i];
  }
  return max;
}

export function summarize(samples) {
  const copy = validateSamples(samples);
  let max = copy[0];
  for (let i = 1; i < copy.length; i += 1) {
    if (copy[i] > max) max = copy[i];
  }
  copy.sort(compareNumbers);
  return {
    p50: roundFixed(percentileFromSorted(copy, 50), 3),
    p95: roundFixed(percentileFromSorted(copy, 95), 3),
    max: roundFixed(max, 3),
  };
}

export function computeSpeedup(baselineMedian, candidateMedian) {
  if (
    typeof baselineMedian !== 'number' ||
    !Number.isFinite(baselineMedian) ||
    Object.is(baselineMedian, -0) ||
    baselineMedian < 0 ||
    typeof candidateMedian !== 'number' ||
    !Number.isFinite(candidateMedian) ||
    Object.is(candidateMedian, -0) ||
    candidateMedian <= 0
  ) {
    return null;
  }
  const ratio = baselineMedian / candidateMedian;
  if (!Number.isFinite(ratio)) return null;
  const rounded = roundFixed(ratio, 2);
  return Number.isFinite(rounded) ? rounded : null;
}

function build(count, degree) {
  const width = String(count - 1).length;
  const idOf = (index) => `n${String(index).padStart(width, '0')}`;
  const nodes = [];
  const relations = [];
  for (let index = 0; index < count; index += 1) nodes.push(idOf(index));
  for (let index = 0; index < count; index += 1) {
    for (let step = 1; step <= degree; step += 1) {
      const target = index + step;
      if (target >= count) continue;
      relations.push({ id: `r-${idOf(index)}-${step}`, from: idOf(index), relation: 'supports', to: idOf(target) });
    }
  }
  const evidence = [];
  const bindings = [];
  const bound = Math.min(8, count - 1);
  for (let index = 1; index <= bound; index += 1) {
    const evidenceId = `e${String(index).padStart(2, '0')}`;
    evidence.push({ id: evidenceId, text: `scale evidence ${evidenceId}` });
    bindings.push({ id: `b-${evidenceId}`, nodeId: idOf(index), evidenceId, requirements: ['need'] });
  }
  const image = { version: 1, evidence };
  return { image, nodes, relations, bindings, anchor: idOf(0) };
}

function repsFor(count) {
  if (count <= 100) return 15;
  if (count <= 1000) return 9;
  if (count <= 10000) return 5;
  return 3;
}

function measure(deps, count, family) {
  const {
    resolveAnchor,
    researchClose,
    researchCover,
    prepareGraph,
    prepareImage,
    researchEvaluate,
    researchVerify,
    validatePlan,
    canonicalize,
    digest,
    coreClose,
    coreCover,
    createKarProjectionSession,
    evaluateKar,
    verifyKarProjection,
  } = deps;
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
    anchor: { mode: 'supplied', witness: [{ nodeId: built.anchor, queryTerm: 'scale' }] },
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
  const resolved = resolveAnchor('scale the lodging rule', nodeIds, validated.anchor);
  const researchResult = researchEvaluate(built.image, graph, 'scale the lodging rule', plan);
  const reps = repsFor(count);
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
    if (global.gc) global.gc();
    const researchClosureStart = performance.now();
    const researchClosed = researchClose(preparedGraph, validated, resolved.commitment.nodes);
    buckets.researchClosure.push(performance.now() - researchClosureStart);
    const researchCoverStart = performance.now();
    researchCover(validated, researchClosed.ok ? researchClosed.admissions : [], preparedImage.texts);
    buckets.researchCover.push(performance.now() - researchCoverStart);
    const researchVerifyStart = performance.now();
    const researchVerdict = researchVerify(built.image, graph, 'scale the lodging rule', plan, researchResult);
    buckets.researchVerify.push(performance.now() - researchVerifyStart);
    if (!researchVerdict.ok) throw new Error(`research verify failed ${family.name} ${count}`);

    if (global.gc) global.gc();
    const before = process.memoryUsage().heapUsed;
    const sessionStart = performance.now();
    const session = createKarProjectionSession({ image: built.image, graph });
    buckets.session.push(performance.now() - sessionStart);
    const coldStart = performance.now();
    const cold = evaluateKar(session, { proposition: 'scale the lodging rule', plan });
    buckets.coldEval.push(performance.now() - coldStart);
    const warmStart = performance.now();
    const warm = evaluateKar(session, { proposition: 'scale the lodging rule', plan });
    buckets.warmEval.push(performance.now() - warmStart);
    const closureStart = performance.now();
    const closed = coreClose(session.graph, validated, resolved.commitment.nodes, session.indexes);
    buckets.closure.push(performance.now() - closureStart);
    const coverStart = performance.now();
    const selected = coreCover(validated, closed.ok ? closed.admissions : [], session.texts);
    buckets.cover.push(performance.now() - coverStart);
    buckets.heap.push(process.memoryUsage().heapUsed - before);
    const verifyStart = performance.now();
    const verdict = verifyKarProjection(built.image, graph, 'scale the lodging rule', plan, cold.certificate);
    buckets.verify.push(performance.now() - verifyStart);
    if (!verdict.ok) throw new Error(`core verify failed ${family.name} ${count}: ${verdict.reason}`);
    if (canonicalize(cold.certificate) !== canonicalize(researchResult) || canonicalize(warm.certificate) !== canonicalize(researchResult)) {
      throw new Error(`certificate mismatch ${family.name} ${count}`);
    }
    if (!closed.ok || !researchClosed.ok) throw new Error(`closure failed ${family.name} ${count}`);
    if (canonicalize(closed.witnesses) !== canonicalize(researchClosed.witnesses)) {
      throw new Error(`witness mismatch ${family.name} ${count}`);
    }
    edges = closed.edges;
    status = selected.status;
    if (family.degree === 1 && depth === count - 1 && edges !== count - 1) {
      throw new Error(`expected ${count - 1} edges, saw ${edges}`);
    }
  }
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
    closureSpeedup: computeSpeedup(percentile(buckets.researchClosure, 50), percentile(buckets.closure, 50)),
  };
}

export async function runBenchKar() {
  const deps = await loadBenchDeps();
  globalThis.__karDigest = { digest: deps.digest };
  const results = [];
  for (const family of families) {
    for (const count of sizes) {
      const row = measure(deps, count, family);
      results.push(row);
      mkdirSync(outDir, { recursive: true });
      writeFileSync(
        path.join(outDir, 'benchmarks.json'),
        `${JSON.stringify({ generatedAt: '2026-10-10', results }, null, 2)}\n`
      );
      console.log(
        `${row.family} n=${row.nodes} researchClosure=${row.researchClosureMs.p50} coreClosure=${row.closureMs.p50} speedup=${row.closureSpeedup} warm=${row.warmEvalMs.p50} session=${row.sessionMs.p50} verify=${row.verifyMs.p50}`
      );
    }
  }
  console.log('bench-kar complete');
  return results;
}

const isDirectRun =
  typeof process.argv[1] === 'string' &&
  path.resolve(process.argv[1]) === path.resolve(scriptPath);

if (isDirectRun) {
  await runBenchKar();
}
