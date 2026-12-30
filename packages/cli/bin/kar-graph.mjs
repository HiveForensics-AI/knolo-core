import { lstatSync, mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { types } from 'node:util';
import {
  KAR_CLI_MAX_IMAGE_BYTES,
  readBounded,
  readBoundedJson,
  readBoundedText,
  resolveUserPath,
} from './kar-limits.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const decoder = new TextDecoder('utf-8', { fatal: true });

const GRAPH_USAGE = `Usage: knolo kar graph <command> [options]

Author, compile, and review a Committed Evidence Graph. Retrieval stays kar-1-research-1.

  knolo kar graph lint knowledge.ceg.yaml [--image knowledge.knolo] [--plan plan.json]
  knolo kar graph review knowledge.ceg.yaml [--image knowledge.knolo]
  knolo kar graph build --image knowledge.knolo --source knowledge.ceg.yaml --out knowledge.kar.json [--plan plan.json]
  knolo kar graph validate --image knowledge.knolo --graph knowledge.kar.json [--build knowledge.kar.build.json]
  knolo kar graph inspect knowledge.kar.json [--image knowledge.knolo] [--plan plan.json]
  knolo kar graph diff old.kar.json new.kar.json
  knolo kar graph check --image knowledge.knolo --graph knowledge.kar.json
  knolo kar graph rebuild --image knowledge.knolo --source knowledge.ceg.yaml --previous old.kar.json --out new.kar.json
  knolo kar graph import claim-graph --image knowledge.knolo --out imported.ceg.yaml [--claim claim.json] [--block-map map.json]
  knolo kar graph import json --input ontology.json --mapping mapping.json --out knowledge.ceg.yaml

  --json              Print machine-readable output
`;

const PACKAGE_USAGE = `Usage: knolo kar package --image knowledge.knolo --graph knowledge.kar.json --out dist/my-knowledge-kar/
       knolo kar package verify dist/my-knowledge-kar/

The directory is the distribution. The manifest pairs one Knowledge Image with one CEG.
`;

const HAS_OWN = Object.prototype.hasOwnProperty;
const OBJ_TO_STRING = Object.prototype.toString;
const WEAKREF_DEREF =
  typeof WeakRef === 'function' ? WeakRef.prototype.deref : undefined;
const FINALIZATION_UNREGISTER =
  typeof FinalizationRegistry === 'function'
    ? FinalizationRegistry.prototype.unregister
    : undefined;
const URL_HREF_GET =
  typeof URL === 'function'
    ? Object.getOwnPropertyDescriptor(URL.prototype, 'href')?.get
    : undefined;
const URL_SEARCH_PARAMS_HAS =
  typeof URLSearchParams === 'function'
    ? URLSearchParams.prototype.has
    : undefined;
const SENTINEL_OBJ = {};
const CONTROL_CHAR_PATTERN = /[\u0000-\u001f\u007f]/;
const WINDOWS_DRIVE_PREFIX_PATTERN = /^[A-Za-z]:/;

function isArraySafe(value) {
  try {
    return Array.isArray(value);
  } catch {
    return false;
  }
}

function hasExoticBrand(value) {
  if (
    types.isNativeError(value) ||
    types.isDate(value) ||
    types.isRegExp(value) ||
    types.isMap(value) ||
    types.isSet(value) ||
    types.isWeakMap(value) ||
    types.isWeakSet(value) ||
    types.isPromise(value) ||
    types.isBoxedPrimitive(value) ||
    types.isAnyArrayBuffer(value) ||
    types.isArrayBufferView(value) ||
    types.isArgumentsObject(value) ||
    types.isGeneratorObject(value) ||
    types.isMapIterator(value) ||
    types.isSetIterator(value) ||
    types.isModuleNamespaceObject(value) ||
    types.isExternal(value)
  ) {
    return true;
  }
  if (WEAKREF_DEREF) {
    try {
      Reflect.apply(WEAKREF_DEREF, value, []);
      return true;
    } catch {
      // not a WeakRef
    }
  }
  if (FINALIZATION_UNREGISTER) {
    try {
      Reflect.apply(FINALIZATION_UNREGISTER, value, [SENTINEL_OBJ]);
      return true;
    } catch {
      // not a FinalizationRegistry
    }
  }
  if (URL_HREF_GET) {
    try {
      Reflect.apply(URL_HREF_GET, value, []);
      return true;
    } catch {
      // not a URL
    }
  }
  if (URL_SEARCH_PARAMS_HAS) {
    try {
      Reflect.apply(URL_SEARCH_PARAMS_HAS, value, ['a']);
      return true;
    } catch {
      // not a URLSearchParams
    }
  }
  return false;
}

function isPlainRecord(value) {
  if (!value || typeof value !== 'object') return false;
  try {
    if (Array.isArray(value)) return false;
    if (value instanceof Error) return false;
    const proto = Object.getPrototypeOf(value);
    if (proto !== Object.prototype && proto !== null) return false;
    if (Reflect.apply(HAS_OWN, value, [Symbol.toStringTag])) return false;
    if (Reflect.apply(OBJ_TO_STRING, value, []) !== '[object Object]') {
      return false;
    }
    if (hasExoticBrand(value)) return false;
    return true;
  } catch {
    return false;
  }
}

function readOwnProp(record, key) {
  try {
    return Object.hasOwn(record, key) ? record[key] : undefined;
  } catch {
    return undefined;
  }
}

function ownSafe(record, key) {
  if (!isPlainRecord(record)) return undefined;
  return readOwnProp(record, key);
}

function snapshotDenseArraySoft(value) {
  if (!isArraySafe(value)) return [];
  let len;
  try {
    len = value.length;
  } catch {
    return [];
  }
  if (
    typeof len !== 'number' ||
    !Number.isSafeInteger(len) ||
    len < 0 ||
    Object.is(len, -0)
  ) {
    return [];
  }
  if (len > 0) {
    try {
      if (!Object.hasOwn(value, 0) || !Object.hasOwn(value, len - 1)) {
        return [];
      }
    } catch {
      return [];
    }
  }
  const items = [];
  for (let i = 0; i < len; i += 1) {
    let hasItem;
    let item;
    try {
      hasItem = Object.hasOwn(value, i);
      item = hasItem ? value[i] : undefined;
    } catch {
      return [];
    }
    if (!hasItem) return [];
    items.push(item);
  }
  let endLen;
  try {
    endLen = value.length;
  } catch {
    return [];
  }
  if (!Object.is(endLen, len)) return [];
  return items;
}

function readPositional(positionals, index) {
  if (!isArraySafe(positionals)) return undefined;
  try {
    return Object.hasOwn(positionals, index) ? positionals[index] : undefined;
  } catch {
    return undefined;
  }
}

function flagBool(flags, name) {
  return ownSafe(flags, name) === true;
}

function formatArg(value) {
  if (typeof value === 'string') return value;
  try {
    return String(value);
  } catch {
    return '<non-string>';
  }
}

export async function runKarAuthoring(command, positionals, flags) {
  if (command === 'package') return runPackage(positionals, flags);
  return runGraph(positionals, flags);
}

async function runGraph(positionals, flags) {
  const sub = readPositional(positionals, 0);
  if (sub === undefined || sub === '' || sub === 'help') {
    console.log(GRAPH_USAGE.trim());
    return;
  }
  if (
    sub !== 'lint' &&
    sub !== 'review' &&
    sub !== 'build' &&
    sub !== 'rebuild' &&
    sub !== 'validate' &&
    sub !== 'inspect' &&
    sub !== 'diff' &&
    sub !== 'check' &&
    sub !== 'import'
  ) {
    throw new Error(
      `Unknown kar graph command "${formatArg(sub)}".\n${GRAPH_USAGE}`
    );
  }
  const authoring = await loadAuthoring();
  if (sub === 'lint') return lintCommand(authoring, positionals, flags);
  if (sub === 'review') return reviewCommand(authoring, positionals, flags);
  if (sub === 'build') return buildCommand(authoring, flags, false);
  if (sub === 'rebuild') return buildCommand(authoring, flags, true);
  if (sub === 'validate') return validateCommand(authoring, flags);
  if (sub === 'inspect') return inspectCommand(authoring, positionals, flags);
  if (sub === 'diff') return diffCommand(authoring, positionals, flags);
  if (sub === 'check') return checkCommand(authoring, flags);
  return importCommand(authoring, positionals, flags);
}

async function runPackage(positionals, flags) {
  const sub = readPositional(positionals, 0);
  if (sub === 'help') {
    console.log(PACKAGE_USAGE.trim());
    return;
  }
  if (sub !== undefined && sub !== '' && sub !== 'verify') {
    throw new Error(
      `Unknown kar package command "${formatArg(sub)}".\n${PACKAGE_USAGE}`
    );
  }
  const authoring = await loadAuthoring();
  if (sub === 'verify') return verifyPackage(authoring, positionals, flags);
  return packageCommand(authoring, flags);
}

async function lintCommand(authoring, positionals, flags) {
  const parsed = readSource(
    authoring,
    readPositional(positionals, 1) ?? ownSafe(flags, 'source')
  );
  if (!parsed.ok) return fail(flags, parsed.diagnostics);
  const catalog = await maybeCatalog(authoring, ownSafe(flags, 'image'));
  if (catalog && !catalog.ok) return fail(flags, catalog.diagnostics);
  const planPath = ownSafe(flags, 'plan');
  const diagnostics = authoring.lintCegSource(parsed.source, {
    catalog: catalog ? catalog.catalog : undefined,
    plan: planPath ? readJson(planPath) : undefined,
  });
  const errors = diagnostics.filter((item) => item.severity === 'error');
  if (flagBool(flags, 'json')) {
    console.log(
      JSON.stringify({ ok: errors.length === 0, diagnostics }, null, 2)
    );
  } else if (diagnostics.length === 0) {
    console.log('CEG LINT\n\nno findings');
  } else {
    console.log('CEG LINT\n');
    printDiagnostics(diagnostics);
  }
  if (errors.length > 0) process.exitCode = 1;
}

async function reviewCommand(authoring, positionals, flags) {
  const parsed = readSource(
    authoring,
    readPositional(positionals, 1) ?? ownSafe(flags, 'source')
  );
  if (!parsed.ok) return fail(flags, parsed.diagnostics);
  const catalog = await maybeCatalog(authoring, ownSafe(flags, 'image'));
  if (catalog && !catalog.ok) return fail(flags, catalog.diagnostics);
  const review = authoring.reviewCegSource(
    parsed.source,
    catalog ? catalog.catalog : undefined
  );
  if (flagBool(flags, 'json')) console.log(JSON.stringify(review, null, 2));
  else console.log(authoring.renderCegReview(review));
  if (review.diagnostics.some((item) => item.severity === 'error'))
    process.exitCode = 1;
}

async function buildCommand(authoring, flags, rebuild) {
  const parsed = readSource(authoring, required(flags, 'source'));
  if (!parsed.ok) return fail(flags, parsed.diagnostics);
  const image = readBytes(required(flags, 'image'));
  const out = required(flags, 'out');
  // Read --previous before anything is written. It may be the --out file.
  const previous = rebuild ? readJson(required(flags, 'previous')) : undefined;
  const planPath = ownSafe(flags, 'plan');
  const plan = planPath ? readJson(planPath) : undefined;
  const compiled = authoring.compileCegSource({
    source: parsed.source,
    image,
    plan,
  });
  if (!compiled.ok) return fail(flags, compiled.diagnostics);
  const buildFile = buildPathFor(out);
  const diff = rebuild
    ? authoring.diffCegGraphs(previous, compiled.sidecar)
    : null;
  if (diff && !diff.ok) return fail(flags, diff.diagnostics);
  writeFileSync(resolve(out), compiled.bytes);
  writeFileSync(
    resolve(buildFile),
    authoring.serializeCegBuild(compiled.buildInfo)
  );
  const warnings = compiled.diagnostics.filter(
    (item) => item.severity === 'warning'
  );
  const report = {
    ok: true,
    stateRoot: compiled.sidecar.stateRoot,
    knowledgeRoot: compiled.sidecar.knowledgeRoot,
    semanticRoot: compiled.semanticRoot,
    objectRoot: compiled.sidecar.objectRoot,
    commitDigest: compiled.sidecar.commitDigest,
    nodes: compiled.sidecar.graph.nodes.length,
    relations: compiled.sidecar.graph.relations.length,
    bindings: compiled.sidecar.graph.bindings.length,
    warnings,
    output: out,
    build: buildFile,
    diff,
  };
  if (flagBool(flags, 'json')) {
    console.log(JSON.stringify(report, null, 2));
    return;
  }
  const lines = [
    rebuild ? 'CEG REBUILT' : 'CEG COMPILED',
    '',
    `Knowledge state root  ${report.stateRoot}`,
    `Knowledge root        ${report.knowledgeRoot}`,
    `Semantic root         ${report.semanticRoot}`,
    `Nodes                 ${report.nodes}`,
    `Relations             ${report.relations}`,
    `Bindings              ${report.bindings}`,
    `Warnings              ${warnings.length}`,
    `Output file           ${out}`,
    `Build record          ${buildFile}`,
  ];
  if (warnings.length > 0) {
    lines.push('');
    for (const item of warnings) lines.push(`${item.code}  ${item.message}`);
  }
  if (diff) {
    lines.push('');
    lines.push(...diffLines(diff));
  }
  console.log(lines.join('\n'));
}

async function validateCommand(authoring, flags) {
  const image = readBytes(required(flags, 'image'));
  const graph = readJson(required(flags, 'graph'));
  const buildFlag = ownSafe(flags, 'build');
  const checked = buildFlag
    ? authoring.validateCegBuild({ image, graph, build: readJson(buildFlag) })
    : authoring.checkCegFreshness({ image, graph });
  if (!checked.ok) return fail(flags, checked.diagnostics);
  const quality = authoring.inspectCegQuality(graph);
  if (!quality.ok) return fail(flags, quality.diagnostics);
  const report = {
    ok: true,
    semanticRoot: checked.semanticRoot,
    nodes: quality.quality.nodeCount,
    relations: quality.quality.relationCount,
    bindings: quality.quality.bindingCount,
  };
  if (flagBool(flags, 'json')) console.log(JSON.stringify(report, null, 2));
  else {
    console.log(
      [
        'CEG VALID',
        '',
        `Semantic root  ${report.semanticRoot}`,
        `Nodes          ${report.nodes}`,
        `Relations      ${report.relations}`,
        `Bindings       ${report.bindings}`,
      ].join('\n')
    );
  }
}

export function extractInspectCollections(graph) {
  const graphOk = isPlainRecord(graph);
  const nested = graphOk ? readOwnProp(graph, 'graph') : undefined;
  const committed = nested !== undefined ? nested : graph;
  const committedOk = nested !== undefined ? isPlainRecord(committed) : graphOk;
  const bindings = committedOk
    ? snapshotDenseArraySoft(readOwnProp(committed, 'bindings'))
    : [];
  const relations = committedOk
    ? snapshotDenseArraySoft(readOwnProp(committed, 'relations'))
    : [];
  const authorities = [];
  const froms = [];
  const untils = [];
  const reqSet = new Set();
  for (const binding of bindings) {
    if (!isPlainRecord(binding)) continue;
    const auth = readOwnProp(binding, 'authority');
    if (
      typeof auth === 'number' &&
      Number.isSafeInteger(auth) &&
      !Object.is(auth, -0)
    ) {
      authorities.push(auth);
    }
    const validFrom = readOwnProp(binding, 'validFrom');
    if (typeof validFrom === 'string') froms.push(validFrom);
    const validUntil = readOwnProp(binding, 'validUntil');
    if (typeof validUntil === 'string') untils.push(validUntil);
    for (const req of snapshotDenseArraySoft(
      readOwnProp(binding, 'requirements')
    )) {
      if (typeof req === 'string') reqSet.add(req);
    }
  }
  froms.sort();
  untils.sort();
  const requirements = [...reqSet].sort();
  const symbolSet = new Set();
  for (const relation of relations) {
    if (!isPlainRecord(relation)) continue;
    const symbol = readOwnProp(relation, 'relation');
    if (typeof symbol === 'string') symbolSet.add(symbol);
  }
  const symbols = [...symbolSet].sort();
  return {
    committed,
    bindings,
    relations,
    authorities,
    froms,
    untils,
    requirements,
    symbols,
  };
}

async function inspectCommand(authoring, positionals, flags) {
  const file = readPositional(positionals, 1) ?? ownSafe(flags, 'graph');
  if (!file) throw new Error('Missing graph path');
  const graph = readJson(file);
  const quality = authoring.inspectCegQuality(graph);
  if (!quality.ok) return fail(flags, quality.diagnostics);
  const { committed, authorities, froms, untils, requirements, symbols } =
    extractInspectCollections(graph);
  let freshness = null;
  const imageFlag = ownSafe(flags, 'image');
  if (imageFlag) {
    freshness = authoring.checkCegFreshness({
      image: readBytes(imageFlag),
      graph,
    });
  }
  let readiness = null;
  const planFlag = ownSafe(flags, 'plan');
  if (planFlag) {
    readiness = authoring.inspectKarReadiness(graph, [readJson(planFlag)]);
  }
  const provenance = ownSafe(committed, 'provenance');
  const knowledgeRootVal = ownSafe(committed, 'knowledgeRoot');
  const report = {
    producer: ownSafe(provenance, 'producer') ?? null,
    knowledgeRoot: quality.quality ? (knowledgeRootVal ?? null) : null,
    semanticRoot: quality.quality.semanticRoot,
    nodes: quality.quality.nodeCount,
    relations: quality.quality.relationCount,
    bindings: quality.quality.bindingCount,
    relationSymbols: symbols,
    requirements,
    authority: authorityRange(authorities),
    validity: {
      from: froms[0] ?? null,
      until: untils[untils.length - 1] ?? null,
    },
    components: quality.quality.componentCount,
    largestComponent: quality.quality.largestComponent,
    unboundNodes: quality.quality.unboundNodes,
    image: freshness,
    readiness: readiness && readiness.ok ? readiness.readiness : readiness,
  };
  if (flagBool(flags, 'json')) console.log(JSON.stringify(report, null, 2));
  else {
    const lines = [
      'CEG INSPECT',
      '',
      `producer             ${report.producer ?? '(none)'}`,
      `knowledgeRoot        ${knowledgeRootVal ?? '(none)'}`,
      `semanticRoot         ${report.semanticRoot}`,
      `node count           ${report.nodes}`,
      `relation count       ${report.relations}`,
      `binding count        ${report.bindings}`,
      `relation symbols     ${symbols.join(', ') || '(none)'}`,
      `requirements         ${requirements.join(', ') || '(none)'}`,
      `authority range      ${report.authority ? `${report.authority.min}..${report.authority.max}` : '(none)'}`,
      `validity range       ${report.validity.from || report.validity.until ? `${report.validity.from ?? ''}..${report.validity.until ?? ''}` : '(none)'}`,
      `connected components ${report.components}`,
      `largest component    ${report.largestComponent}`,
      `unbound nodes        ${report.unboundNodes}`,
    ];
    if (freshness) {
      lines.push(
        `image binding        ${freshness.ok ? 'bound' : freshness.diagnostics.map((item) => item.code).join(', ')}`
      );
    }
    console.log(lines.join('\n'));
  }
  if (freshness && !freshness.ok) process.exitCode = 1;
}

function diffCommand(authoring, positionals, flags) {
  const before = readPositional(positionals, 1) ?? ownSafe(flags, 'old');
  const after = readPositional(positionals, 2) ?? ownSafe(flags, 'new');
  if (!before || !after)
    throw new Error(
      'Usage: knolo kar graph diff <old.kar.json> <new.kar.json>'
    );
  const diff = authoring.diffCegGraphs(readJson(before), readJson(after));
  if (!diff.ok) return fail(flags, diff.diagnostics);
  if (flagBool(flags, 'json')) console.log(JSON.stringify(diff, null, 2));
  else console.log(['CEG DIFF', '', ...diffLines(diff)].join('\n'));
}

function checkCommand(authoring, flags) {
  const checked = authoring.checkCegFreshness({
    image: readBytes(required(flags, 'image')),
    graph: readJson(required(flags, 'graph')),
  });
  if (!checked.ok) return fail(flags, checked.diagnostics);
  const report = { ok: true, semanticRoot: checked.semanticRoot };
  if (flagBool(flags, 'json')) console.log(JSON.stringify(report, null, 2));
  else console.log(`CEG BOUND\n\nSemantic root  ${checked.semanticRoot}`);
}

function importCommand(authoring, positionals, flags) {
  const kind = readPositional(positionals, 1);
  const out = required(flags, 'out');
  if (kind === 'claim-graph') return importClaim(authoring, flags, out);
  if (kind === 'json') return importJson(authoring, flags, out);
  throw new Error('Usage: knolo kar graph import <claim-graph|json> ...');
}

function importClaim(authoring, flags, out) {
  const image = readBytes(required(flags, 'image'));
  const claimFlag = ownSafe(flags, 'claim');
  const claim = claimFlag
    ? readJson(claimFlag)
    : authoring.readImageClaimGraph(image);
  const graph = claimFlag ? { ok: true, claim } : claim;
  if (!graph.ok) return fail(flags, graph.diagnostics);
  const blockMapFlag = ownSafe(flags, 'block-map');
  const blockEvidence = blockMapFlag ? readJson(blockMapFlag) : undefined;
  const imported = authoring.importClaimGraph(
    graph.claim,
    blockEvidence ? { blockEvidence } : {}
  );
  if (!imported.ok) return fail(flags, imported.diagnostics);
  writeSource(authoring, out, imported.source);
  finishImport(flags, out, imported.diagnostics);
}

function importJson(authoring, flags, out) {
  const imported = authoring.importJsonGraph(
    readJson(required(flags, 'input')),
    readJson(required(flags, 'mapping'))
  );
  if (!imported.ok) return fail(flags, imported.diagnostics);
  writeSource(authoring, out, imported.source);
  finishImport(flags, out, imported.diagnostics);
}

function finishImport(flags, out, diagnostics) {
  if (flagBool(flags, 'json'))
    console.log(
      JSON.stringify({ ok: true, output: out, diagnostics }, null, 2)
    );
  else {
    console.log(`CEG IMPORTED\n\nOutput file  ${out}`);
    if (diagnostics.length > 0) {
      console.log('');
      printDiagnostics(diagnostics);
    }
  }
}

function packageCommand(authoring, flags) {
  const image = readBytes(required(flags, 'image'));
  const graphFile = required(flags, 'graph');
  const graphBytes = readBytes(graphFile);
  const graph = parseGraphBytes(graphBytes, graphFile);
  const packed = authoring.buildDistributionFiles({ image, graphBytes, graph });
  if (!packed.ok) return fail(flags, packed.diagnostics);
  const out = resolve(required(flags, 'out'));
  if (lstatSync(out, { throwIfNoEntry: false })?.isSymbolicLink()) {
    throw new Error(`Refusing to write through symlink ${out}.`);
  }
  mkdirSync(out, { recursive: true });
  for (const [name, bytes] of Object.entries(packed.files)) {
    if (
      typeof name !== 'string' ||
      name.length === 0 ||
      name === '.' ||
      name === '..' ||
      name.includes('/') ||
      name.includes('\\') ||
      CONTROL_CHAR_PATTERN.test(name) ||
      WINDOWS_DRIVE_PREFIX_PATTERN.test(name) ||
      path.isAbsolute(name)
    ) {
      throw new Error(`Invalid KAR package entry name "${name}".`);
    }
    const target = path.join(out, name);
    if (lstatSync(target, { throwIfNoEntry: false })?.isSymbolicLink()) {
      throw new Error(`Refusing to write through symlink ${target}.`);
    }
    writeFileSync(target, bytes);
  }
  const report = { ok: true, output: out, manifest: packed.manifest };
  if (flagBool(flags, 'json')) console.log(JSON.stringify(report, null, 2));
  else {
    console.log(
      [
        'KAR PACKAGED',
        '',
        `Output directory  ${out}`,
        `Semantic root     ${packed.manifest.kar.semanticRoot}`,
        `Knowledge root    ${packed.manifest.image.knowledgeRoot}`,
        `Image sha256      ${packed.manifest.image.sha256}`,
        `CEG sha256        ${packed.manifest.kar.sha256}`,
      ].join('\n')
    );
  }
}

function parseGraphBytes(bytes, file) {
  let text;
  try {
    text = decoder.decode(bytes);
  } catch (error) {
    if (!(error instanceof TypeError)) throw error;
    throw new Error(`KAR_INPUT_NOT_UTF8: ${file} is not valid UTF-8.`, {
      cause: error,
    });
  }
  return JSON.parse(text);
}

function verifyPackage(authoring, positionals, flags) {
  const directory = readPositional(positionals, 1);
  if (!directory)
    throw new Error('Usage: knolo kar package verify <directory>');
  const extra = readPositional(positionals, 2);
  if (extra !== undefined) {
    throw new Error(
      `Unexpected kar package verify argument "${formatArg(extra)}".\n${PACKAGE_USAGE}`
    );
  }
  const dir = resolve(directory);
  const image = readBytes(path.join(dir, 'knowledge.knolo'));
  const graphPath = path.join(dir, 'knowledge.kar.json');
  const graphBytes = readBytes(graphPath);
  const manifest = readJson(path.join(dir, 'kar-manifest.json'));
  const graph = parseGraphBytes(graphBytes, graphPath);
  const loaded = authoring.loadKarBundle({
    image,
    graph,
    manifest,
    graphBytes,
  });
  if (!loaded.ok) return fail(flags, loaded.diagnostics);
  if (flagBool(flags, 'json')) {
    console.log(
      JSON.stringify({ ok: true, semanticRoot: loaded.semanticRoot }, null, 2)
    );
    return;
  }
  console.log(`KAR BUNDLE VERIFIED\n\nSemantic root  ${loaded.semanticRoot}`);
}

function authorityRange(values) {
  if (values.length === 0) return null;
  let min = values[0];
  let max = values[0];
  for (const value of values) {
    if (value < min) min = value;
    if (value > max) max = value;
  }
  return { min, max };
}

function diffLines(diff) {
  if (!diff.ok)
    return diff.diagnostics.map((item) => `${item.code}  ${item.message}`);
  return [
    `old SemanticRoot       ${diff.semanticRoot.before}`,
    `new SemanticRoot       ${diff.semanticRoot.after}`,
    `nodes added            ${diff.nodes.added.length}`,
    `nodes removed          ${diff.nodes.removed.length}`,
    `relations added        ${diff.relations.added.length}`,
    `relations removed      ${diff.relations.removed.length}`,
    `bindings added         ${diff.bindings.added.length}`,
    `bindings removed       ${diff.bindings.removed.length}`,
    `authority changes      ${diff.authority.length}`,
    `validity changes       ${diff.validity.length}`,
    `requirement changes    ${diff.requirements.length}`,
  ];
}

function writeSource(authoring, file, source) {
  const text = /\.json$/i.test(file)
    ? authoring.emitCegSourceJson(source)
    : authoring.emitCegSourceYaml(source);
  writeFileSync(resolve(file), text);
}

function readSource(authoring, file) {
  if (!file) throw new Error('Missing CEG source path');
  return authoring.parseCegSource(readBoundedText(file));
}

async function maybeCatalog(authoring, image) {
  if (!image) return null;
  const opened = authoring.openEvidenceCatalog
    ? authoring.openEvidenceCatalog(readBytes(image))
    : null;
  if (opened) return opened;
  const catalog = await loadCatalog();
  return catalog.openEvidenceCatalog(readBytes(image));
}

function fail(flags, diagnostics) {
  if (flagBool(flags, 'json'))
    console.log(JSON.stringify({ ok: false, diagnostics }, null, 2));
  else printDiagnostics(diagnostics);
  process.exitCode = 1;
}

function printDiagnostics(diagnostics) {
  for (const item of diagnostics) {
    console.log(
      `${item.severity}  ${item.code}  ${item.path}  ${item.message}`
    );
  }
}

function buildPathFor(out) {
  if (/\.json$/i.test(out))
    return `${out.slice(0, -'.json'.length)}.build.json`;
  return `${out}.build.json`;
}

function required(flags, name) {
  if (!isPlainRecord(flags)) {
    throw new Error(`Missing --${name}`);
  }
  let hasFlag;
  let value;
  try {
    hasFlag = Object.hasOwn(flags, name);
    value = hasFlag ? flags[name] : undefined;
  } catch {
    throw new Error(`Missing --${name}`);
  }
  if (!hasFlag || typeof value !== 'string' || value.trim().length === 0) {
    throw new Error(`Missing --${name}`);
  }
  return value;
}

function resolve(file) {
  return resolveUserPath(file);
}

function readBytes(file) {
  return readBounded(file, KAR_CLI_MAX_IMAGE_BYTES);
}

function readJson(file) {
  return readBoundedJson(file);
}

async function loadAuthoring() {
  const loaded = await loadFirst(
    [
      path.resolve(
        __dirname,
        '../../core/dist/experimental/kar/authoring/index.js'
      ),
      '@knolo/core/experimental/kar/authoring',
    ],
    (mod) => mod.compileCegSource && mod.parseCegSource
  );
  if (!loaded)
    throw new Error(
      'Could not load @knolo/core/experimental/kar/authoring. Build packages/core first.'
    );
  return loaded;
}

async function loadCatalog() {
  const loaded = await loadFirst(
    [
      path.resolve(
        __dirname,
        '../../core/dist/experimental/kar/authoring/catalog.js'
      ),
    ],
    (mod) => mod.openEvidenceCatalog
  );
  if (!loaded)
    throw new Error(
      'Could not load the CEG evidence catalog. Build packages/core first.'
    );
  return loaded;
}

async function loadFirst(candidates, accept) {
  for (const candidate of candidates) {
    try {
      const href = candidate.startsWith('@')
        ? candidate
        : pathToFileURL(candidate).href;
      const loaded = await import(href);
      if (accept(loaded)) return loaded;
    } catch {
      // Try the next candidate.
    }
  }
  return null;
}
