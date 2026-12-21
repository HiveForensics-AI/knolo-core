/**
 * CEG compiler scaling. Full rebuild only.
 * Does not write docs/kar/benchmarks.json.
 *
 *   node --expose-gc scripts/bench-ceg.mjs
 */
import { mkdirSync, realpathSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createKnowledgeImageV5 } from '../dist/index.js';
import {
  openEvidenceCatalog,
  resolveEvidenceSelector,
} from '../dist/experimental/kar/authoring/catalog.js';
import {
  compileCegSource,
  lintCegSource,
  parseCegSource,
} from '../dist/experimental/kar/authoring/index.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const defaultOutPath = path.resolve(
  here,
  '../../../docs/kar/ceg-benchmarks.json'
);
const defaultSizes = [100, 1000, 10000, 50000, 100000];
const defaultRebuildSize = 50000;
const encoder = new TextEncoder();
const allowedOptions = new Set(['--sizes', '--rebuild-size', '--output']);

function heap() {
  if (typeof global.gc === 'function') global.gc();
  return process.memoryUsage().heapUsed;
}

export function utf8ByteLength(text) {
  if (typeof text !== 'string') {
    throw new TypeError('Expected a string for UTF-8 byte length calculation.');
  }
  return encoder.encode(text).byteLength;
}

function validatePositiveInt(value, label, min = 1) {
  if (
    typeof value !== 'number' ||
    !Number.isSafeInteger(value) ||
    Object.is(value, -0) ||
    value < min
  ) {
    throw new RangeError(
      `Invalid ${label}: expected a safe integer >= ${min}.`
    );
  }
  return value;
}

function parseIntString(raw, label, min) {
  if (typeof raw !== 'string' || !/^\d+$/.test(raw)) {
    throw new RangeError(`Invalid ${label} value.`);
  }
  const num = Number(raw);
  return validatePositiveInt(num, label, min);
}

function validateOutputPath(value) {
  if (
    typeof value !== 'string' ||
    value.trim().length === 0 ||
    value.includes('\0') ||
    value.startsWith('-')
  ) {
    throw new RangeError('Invalid --output value.');
  }
  return path.resolve(value);
}

export function parseBenchCegArgs(argv) {
  if (!Array.isArray(argv)) {
    throw new TypeError('Arguments must be an array.');
  }
  const seen = new Set();
  let sizes = [...defaultSizes];
  let rebuildSize = defaultRebuildSize;
  let outPath = defaultOutPath;
  let sawHelp = false;

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--help' || arg === '-h') {
      sawHelp = true;
      continue;
    }
    if (!allowedOptions.has(arg)) {
      throw new Error(`Unknown option ${arg}.`);
    }
    if (seen.has(arg)) {
      throw new Error(`Duplicate option ${arg}.`);
    }
    seen.add(arg);
    if (i + 1 >= argv.length) {
      throw new Error(`Missing value for ${arg}.`);
    }
    const raw = argv[i + 1];
    i += 1;
    if (arg === '--sizes') {
      if (typeof raw !== 'string') {
        throw new RangeError('Invalid --sizes value.');
      }
      const parts = raw.split(',');
      if (parts.length === 0 || parts.some((p) => p.length === 0)) {
        throw new RangeError('Invalid --sizes value.');
      }
      sizes = parts.map((p) => parseIntString(p, '--sizes', 1));
    } else if (arg === '--rebuild-size') {
      rebuildSize = parseIntString(raw, '--rebuild-size', 2);
    } else if (arg === '--output') {
      outPath = validateOutputPath(raw);
    }
  }

  if (sawHelp) {
    return { help: true };
  }
  return { help: false, sizes, rebuildSize, outPath };
}

export function sourceFor(count, evidenceId) {
  validatePositiveInt(count, 'count', 1);
  if (typeof evidenceId !== 'string' || evidenceId.trim().length === 0) {
    throw new TypeError('evidenceId must be a non-empty string.');
  }
  const concepts = {};
  const relations = [];
  const bindings = [];
  for (let index = 0; index < count; index += 1) {
    const name = `n${String(index).padStart(6, '0')}`;
    concepts[name] = { label: `Node ${index}` };
    if (index > 0) {
      const previous = `n${String(index - 1).padStart(6, '0')}`;
      relations.push({ from: previous, type: 'permits', to: name });
    }
    bindings.push({
      concept: name,
      evidence: 'doc',
      requirements: ['req'],
      authority: index % 97,
    });
  }
  return {
    format: 'ceg-source-1',
    concepts,
    evidence: { doc: { objectId: evidenceId } },
    relations,
    bindings,
    requirements: ['req'],
  };
}

export function runCegBenchmark(options = {}) {
  if (
    options === null ||
    typeof options !== 'object' ||
    Array.isArray(options)
  ) {
    throw new TypeError('Benchmark options must be a plain object.');
  }
  const sizes = options.sizes ?? defaultSizes;
  const rebuildSize = validatePositiveInt(
    options.rebuildSize ?? defaultRebuildSize,
    'rebuildSize',
    2
  );
  const outPath = validateOutputPath(options.outPath ?? defaultOutPath);
  if (!Array.isArray(sizes) || sizes.length === 0) {
    throw new RangeError(
      'sizes must be a non-empty array of positive safe integers.'
    );
  }
  for (const count of sizes) {
    validatePositiveInt(count, 'size', 1);
  }

  const image = createKnowledgeImageV5({
    actor: 'ceg-bench',
    sequence: 1,
    objects: [
      {
        kind: 'chunk',
        bytes: encoder.encode('bench evidence'),
        meta: { source: 'bench.md' },
      },
    ],
  });
  const opened = openEvidenceCatalog(image.bytes);
  if (!opened.ok) throw new Error(JSON.stringify(opened.diagnostics));
  const evidenceId = opened.catalog.objects[0].id;
  const rows = [];

  for (const count of sizes) {
    const source = sourceFor(count, evidenceId);
    const text = JSON.stringify(source);
    const parseStart = performance.now();
    const parsed = parseCegSource(text);
    const parseMs = performance.now() - parseStart;
    if (!parsed.ok) {
      throw new Error(
        `parse ${count} ${JSON.stringify(parsed.diagnostics.slice(0, 3))}`
      );
    }
    const beforeLint = heap();
    const lintStart = performance.now();
    lintCegSource(parsed.source, { catalog: opened.catalog });
    const lintMs = performance.now() - lintStart;
    const resolveStart = performance.now();
    const resolved = resolveEvidenceSelector(
      parsed.source.evidence.doc,
      opened.catalog,
      'evidence.doc'
    );
    const resolveMs = performance.now() - resolveStart;
    if (!resolved.ok) throw new Error(`resolve ${count}`);
    const beforeCompile = heap();
    const compileStart = performance.now();
    const compiled = compileCegSource({
      source: parsed.source,
      image: image.bytes,
      catalog: opened.catalog,
    });
    const compileMs = performance.now() - compileStart;
    const afterCompile = heap();
    if (!compiled.ok) {
      throw new Error(
        `compile ${count} ${JSON.stringify(compiled.diagnostics.slice(0, 3))}`
      );
    }
    rows.push({
      nodes: count,
      relations: count - 1,
      bindings: count,
      sourceBytes: utf8ByteLength(text),
      sidecarBytes: utf8ByteLength(compiled.bytes),
      parseMs: Number(parseMs.toFixed(3)),
      lintMs: Number(lintMs.toFixed(3)),
      resolveMs: Number(resolveMs.toFixed(3)),
      compileMs: Number(compileMs.toFixed(3)),
      heapBeforeLint: beforeLint,
      heapBeforeCompile: beforeCompile,
      heapAfterCompile: afterCompile,
      semanticRoot: compiled.semanticRoot,
    });
    console.log(JSON.stringify(rows[rows.length - 1]));
  }

  const changed = sourceFor(rebuildSize, evidenceId);
  const fullStart = performance.now();
  const full = compileCegSource({
    source: changed,
    image: image.bytes,
    catalog: opened.catalog,
  });
  const fullMs = performance.now() - fullStart;
  changed.relations[0].type = 'prohibits';
  const againStart = performance.now();
  const again = compileCegSource({
    source: changed,
    image: image.bytes,
    catalog: opened.catalog,
  });
  const againMs = performance.now() - againStart;
  if (!full.ok || !again.ok) throw new Error(`${rebuildSize} rebuild failed`);
  if (full.bytes === again.bytes) {
    throw new Error('relation edit did not change the sidecar');
  }

  const report = {
    generated: '2026-10-10',
    compiler: 'ceg-source-1',
    note: 'compileMs includes lint, evidence resolution, id derivation, and canonical sidecar serialization. Rebuild is a full compile. Incremental compilation is not implemented.',
    rows,
    rebuildSize,
    rebuild50k: {
      fullCompileMs: Number(fullMs.toFixed(3)),
      oneRelationFullRebuildMs: Number(againMs.toFixed(3)),
      semanticRootChanged: full.semanticRoot !== again.semanticRoot,
    },
  };
  mkdirSync(path.dirname(outPath), { recursive: true });
  writeFileSync(outPath, `${JSON.stringify(report, null, 2)}\n`);
  console.log(outPath);
  return report;
}

function resolveRealPath(targetPath) {
  try {
    return realpathSync(targetPath);
  } catch {
    return path.resolve(targetPath);
  }
}

export function isMainModule() {
  return (
    typeof process.argv[1] === 'string' &&
    resolveRealPath(process.argv[1]) ===
      resolveRealPath(fileURLToPath(import.meta.url))
  );
}

if (isMainModule()) {
  const parsed = parseBenchCegArgs(process.argv.slice(2));
  if (parsed.help) {
    console.log(
      'Usage: node [--expose-gc] scripts/bench-ceg.mjs [--sizes <csv>] [--rebuild-size <n>] [--output <path>]'
    );
  } else {
    runCegBenchmark(parsed);
  }
}
