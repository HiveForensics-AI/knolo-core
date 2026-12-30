import {
  lstatSync,
  readdirSync,
  statSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs';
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

const PRODUCE_USAGE = `Usage: knolo kar produce <rules|ontology|model|review|apply> [options]

Producers propose CEG Source. They do not write a Committed Evidence Graph.
compileCegSource remains the only writer of committed bytes.

  knolo kar produce rules --image knowledge.knolo --domain domains/contracts --out proposals.json
  knolo kar produce rules --image knowledge.knolo --domain domains/contracts --out generated.ceg.yaml --auto
  knolo kar produce review proposals.json
  knolo kar produce apply --proposals proposals.json --decisions decisions.json --out generated.ceg.yaml
  knolo kar produce ontology --input ontology.json --mapping mapping.json --out proposals.json [--image knowledge.knolo]
  knolo kar produce model --input model.json --out proposals.json [--image knowledge.knolo] [--domain domains/contracts]

  --auto              Write accepted deterministic output as CEG Source
  --json              Print machine-readable output

--auto does not accept model output. An existing --out file is left unchanged.
`;

const DOMAIN_USAGE = `Usage: knolo kar domain <validate|inspect|test> <domain-directory>

  knolo kar domain validate domains/contracts
  knolo kar domain inspect domains/contracts
  knolo kar domain test domains/contracts

  --json              Print machine-readable output
`;

const RESERVED_PLAN_NAMES = new Set(['__proto__', 'constructor', 'prototype']);
const HAS_OWN = Object.prototype.hasOwnProperty;
const OBJ_TO_STRING = Object.prototype.toString;
const PROMISE_THEN = Promise.prototype.then;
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
const NOOP = () => {};

function isArraySafe(value) {
  try {
    return Array.isArray(value);
  } catch {
    return false;
  }
}

function readOwnSafe(record, key) {
  if (!record || typeof record !== 'object') {
    return { ok: false, has: false, value: undefined };
  }
  try {
    const has = Object.hasOwn(record, key);
    const value = has ? record[key] : undefined;
    return { ok: true, has, value };
  } catch {
    return { ok: false, has: false, value: undefined };
  }
}

function snapshotDenseArray(value) {
  if (!isArraySafe(value)) return { ok: false, items: [] };
  let len;
  try {
    len = value.length;
  } catch {
    return { ok: false, items: [] };
  }
  if (
    typeof len !== 'number' ||
    !Number.isSafeInteger(len) ||
    len < 0 ||
    Object.is(len, -0)
  ) {
    return { ok: false, items: [] };
  }
  if (len > 0) {
    try {
      if (!Object.hasOwn(value, 0) || !Object.hasOwn(value, len - 1)) {
        return { ok: false, items: [] };
      }
    } catch {
      return { ok: false, items: [] };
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
      return { ok: false, items: [] };
    }
    if (!hasItem) return { ok: false, items: [] };
    items.push(item);
  }
  let endLen;
  try {
    endLen = value.length;
  } catch {
    return { ok: false, items: [] };
  }
  if (!Object.is(endLen, len)) return { ok: false, items: [] };
  return { ok: true, items };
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
  try {
    Reflect.apply(PROMISE_THEN, value, [NOOP, NOOP]);
    return true;
  } catch {
    // not a Promise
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

function readPositional(positionals, index) {
  if (!isArraySafe(positionals)) return undefined;
  try {
    return Object.hasOwn(positionals, index) ? positionals[index] : undefined;
  } catch {
    return undefined;
  }
}

function optionalFlag(flags, name) {
  if (!isPlainRecord(flags)) return undefined;
  const entry = readOwnSafe(flags, name);
  return entry.ok && entry.has ? entry.value : undefined;
}

function flagBool(flags, name) {
  return optionalFlag(flags, name) === true;
}

function formatSubcommand(value) {
  if (typeof value === 'string') return value;
  try {
    return String(value);
  } catch {
    return '<non-string>';
  }
}

export async function runKarProduce(command, positionals, flags) {
  if (command === 'domain') return runDomain(positionals, flags);
  return runProduce(positionals, flags);
}

async function runProduce(positionals, flags) {
  const sub = readPositional(positionals, 0);
  if (sub === undefined || sub === '' || sub === 'help') {
    console.log(PRODUCE_USAGE.trim());
    return;
  }
  if (
    sub !== 'rules' &&
    sub !== 'ontology' &&
    sub !== 'model' &&
    sub !== 'review' &&
    sub !== 'apply'
  ) {
    throw new Error(
      `Unknown kar produce command "${formatSubcommand(sub)}".\n${PRODUCE_USAGE}`
    );
  }
  const authoring = await loadAuthoring();
  if (sub === 'rules') return produceRules(authoring, flags);
  if (sub === 'ontology') return produceOntology(authoring, flags);
  if (sub === 'model') return produceModel(authoring, flags);
  if (sub === 'review') return reviewProposals(authoring, positionals, flags);
  return applyProposals(authoring, flags);
}

async function runDomain(positionals, flags) {
  const sub = readPositional(positionals, 0);
  if (sub === undefined || sub === '' || sub === 'help') {
    console.log(DOMAIN_USAGE.trim());
    return;
  }
  if (sub !== 'validate' && sub !== 'inspect' && sub !== 'test') {
    throw new Error(
      `Unknown kar domain command "${formatSubcommand(sub)}".\n${DOMAIN_USAGE}`
    );
  }
  const authoring = await loadAuthoring();
  const directory =
    readPositional(positionals, 1) ?? optionalFlag(flags, 'domain');
  if (!directory) throw new Error('Missing domain directory.');
  const loaded = loadDomainDirectory(authoring, directory);
  if (!loaded.ok) return fail(flags, loaded.diagnostics);
  if (sub === 'validate') return validateDomain(authoring, loaded, flags);
  if (sub === 'inspect') return inspectDomain(authoring, loaded, flags);
  return testDomain(authoring, loaded, flags);
}

async function produceRules(authoring, flags) {
  const image = readBytes(required(flags, 'image'));
  const loaded = loadDomainDirectory(authoring, required(flags, 'domain'));
  if (!loaded.ok) return fail(flags, loaded.diagnostics);
  const ran = authoring.runRuleProducer({ pack: loaded.pack, image });
  if (!ran.ok) return fail(flags, ran.diagnostics);
  if (flagBool(flags, 'auto'))
    return writeAutoSource(authoring, flags, ran.run);
  const out = required(flags, 'out');
  writeRun(out, ran.run);
  if (flagBool(flags, 'json'))
    console.log(
      JSON.stringify(
        {
          ok: true,
          proposals: ran.run.proposals.length,
          domainPackRoot: ran.run.provenance.domainPackRoot,
        },
        null,
        2
      )
    );
  else
    console.log(
      `CEG PRODUCER RUN\nproposals        ${ran.run.proposals.length}\ndomain pack      ${ran.run.provenance.domainPackRoot}\nwrote            ${out}`
    );
}

async function produceOntology(authoring, flags) {
  const ontology = readJson(required(flags, 'input'));
  const mapping = readJson(required(flags, 'mapping'));
  const imageFlag = optionalFlag(flags, 'image');
  const image = imageFlag ? readBytes(imageFlag) : undefined;
  const auto = flagBool(flags, 'auto');
  const ran = authoring.runOntologyProducer({
    ontology,
    mapping,
    image,
    auto,
  });
  if (!ran.ok) return fail(flags, ran.diagnostics);
  if (auto) return writeAutoSource(authoring, flags, ran.run);
  const out = required(flags, 'out');
  writeRun(out, ran.run);
  if (flagBool(flags, 'json'))
    console.log(
      JSON.stringify({ ok: true, proposals: ran.run.proposals.length }, null, 2)
    );
  else
    console.log(
      `CEG PRODUCER RUN\nproposals        ${ran.run.proposals.length}\nwrote            ${out}`
    );
}

async function produceModel(authoring, flags) {
  if (flagBool(flags, 'auto'))
    throw new Error(
      'Model output cannot be auto-accepted. Review proposals, then apply explicit decisions.'
    );
  const output = readJson(required(flags, 'input'));
  const imageFlag = optionalFlag(flags, 'image');
  const image = imageFlag ? readBytes(imageFlag) : undefined;
  let catalog;
  if (image) {
    const openEvidenceCatalog =
      authoring.openEvidenceCatalog ??
      (await loadCatalog()).openEvidenceCatalog;
    const opened = openEvidenceCatalog(image);
    if (!opened.ok) return fail(flags, opened.diagnostics);
    catalog = opened.catalog;
  }
  let domainPack;
  const domainFlag = optionalFlag(flags, 'domain');
  if (domainFlag) {
    const loaded = loadDomainDirectory(authoring, domainFlag);
    if (!loaded.ok) return fail(flags, loaded.diagnostics);
    domainPack = loaded.pack;
  }
  const ran = authoring.validateModelProposals({ output, catalog, domainPack });
  if (!ran.ok) return fail(flags, ran.diagnostics);
  const out = required(flags, 'out');
  writeRun(out, ran.run);
  if (flagBool(flags, 'json'))
    console.log(
      JSON.stringify(
        {
          ok: true,
          proposals: ran.run.proposals.length,
          autoAcceptModelOutput: false,
        },
        null,
        2
      )
    );
  else
    console.log(
      `CEG PRODUCER RUN\nproposals        ${ran.run.proposals.length}\nmodel output     PROPOSED\nwrote            ${out}`
    );
}

function reviewProposals(authoring, positionals, flags) {
  const file =
    readPositional(positionals, 1) ?? optionalFlag(flags, 'proposals');
  if (!file) throw new Error('Missing producer run path.');
  const run = readJson(file);
  const text = authoring.renderProducerReview(run);
  if (flagBool(flags, 'json')) {
    console.log(JSON.stringify(run, null, 2));
    return;
  }
  console.log(text);
}

function applyProposals(authoring, flags) {
  const run = readJson(required(flags, 'proposals'));
  const decisionsFlag = optionalFlag(flags, 'decisions');
  const decisions = decisionsFlag
    ? readJson(decisionsFlag)
    : { format: 'ceg-decisions-1', decisions: [] };
  const applied = authoring.applyProducerDecisions(run, decisions);
  if (!applied.ok) return fail(flags, applied.diagnostics);
  const out = required(flags, 'out');
  writeNew(
    out,
    /\.json$/i.test(out)
      ? authoring.emitCegSourceJson(applied.source)
      : authoring.emitCegSourceYaml(applied.source)
  );
  if (flagBool(flags, 'json'))
    console.log(
      JSON.stringify(
        {
          ok: true,
          concepts: Object.keys(applied.source.concepts).length,
          relations: applied.source.relations.length,
        },
        null,
        2
      )
    );
  else
    console.log(
      `CEG SOURCE\nconcepts         ${Object.keys(applied.source.concepts).length}\nrelations        ${applied.source.relations.length}\nwrote            ${out}`
    );
}

function validateDomain(authoring, loaded, flags) {
  const report = {
    ok: true,
    id: loaded.pack.id,
    version: loaded.pack.version,
    domainPackRoot: authoring.domainPackRoot(loaded.pack),
    rules: loaded.pack.rules.length,
    fixtures: loaded.fixtures.length,
    plans: Object.keys(loaded.pack.planTemplates).sort(),
  };
  if (flagBool(flags, 'json')) console.log(JSON.stringify(report, null, 2));
  else
    console.log(
      `CEG DOMAIN VALID\nid               ${report.id}\nversion          ${report.version}\nroot             ${report.domainPackRoot}`
    );
}

function inspectDomain(authoring, loaded, flags) {
  if (flagBool(flags, 'json')) {
    console.log(
      JSON.stringify(
        {
          id: loaded.pack.id,
          version: loaded.pack.version,
          domainPackRoot: authoring.domainPackRoot(loaded.pack),
          description: loaded.pack.description ?? null,
          relations: [...loaded.pack.relations].sort(),
          conceptKinds: loaded.pack.conceptKinds.map((kind) => kind.id).sort(),
          rules: loaded.pack.rules.length,
          planTemplates: Object.keys(loaded.pack.planTemplates).sort(),
          fixtures: loaded.fixtures.length,
        },
        null,
        2
      )
    );
    return;
  }
  console.log(authoring.inspectDomainPack(loaded.pack, loaded.fixtures.length));
}

function testDomain(authoring, loaded, flags) {
  const report = authoring.testDomainFixtures(loaded.pack, loaded.fixtures);
  if (flagBool(flags, 'json')) console.log(JSON.stringify(report, null, 2));
  else console.log(authoring.renderDomainTest(report));
  if (!report.ok || report.unmatchedRules.length > 0) process.exitCode = 1;
}

function writeAutoSource(authoring, flags, run) {
  const out = required(flags, 'out');
  const production = productionPath(out);
  const outPath = resolve(out);
  const productionResolved = resolve(production);
  if (pathExistsOrSymlink(productionResolved)) {
    throw new Error(
      `Refusing to overwrite ${production}. Choose a new --out path.`
    );
  }
  const sourceText = /\.json$/i.test(out)
    ? authoring.emitCegSourceJson(run.fragment)
    : authoring.emitCegSourceYaml(run.fragment);
  writeNew(out, sourceText);
  try {
    writeNew(production, `${JSON.stringify(run, null, 2)}\n`);
  } catch (error) {
    try {
      unlinkSync(outPath);
    } catch {
      // Preserve the write failure that triggered rollback.
    }
    throw error;
  }
  console.log(
    `CEG SOURCE\nwrote            ${out}\nproduction       ${production}`
  );
}

function writeRun(file, run) {
  writeNew(file, `${JSON.stringify(run, null, 2)}\n`);
}

function domainError(filePath, message) {
  return {
    ok: false,
    diagnostics: [
      {
        severity: 'error',
        code: 'CEG_DOMAIN_INVALID',
        path: filePath,
        message,
      },
    ],
  };
}

export function loadDomainDirectory(authoring, directory) {
  const resolved = resolve(directory);
  const parsed = authoring.parseAuthoringDocument(
    readBoundedText(path.join(resolved, 'domain.yaml'))
  );
  if (!parsed.ok) return parsed;
  const value = parsed.value;
  if (!isPlainRecord(value)) {
    return domainError('domain.yaml', 'Domain document must be an object.');
  }
  let hasDocProto;
  try {
    hasDocProto = Object.hasOwn(value, '__proto__');
  } catch {
    return domainError('domain.yaml', 'Domain document must be an object.');
  }
  if (hasDocProto) {
    return domainError(
      'domain.yaml',
      'Domain document must not contain __proto__.'
    );
  }
  const normalized = {};
  try {
    for (const key of Object.keys(value)) {
      if (key === 'rules' || key === 'planTemplates') continue;
      if (key === '__proto__') {
        return domainError(
          'domain.yaml',
          'Domain document must not contain __proto__.'
        );
      }
      Object.defineProperty(normalized, key, {
        value: value[key],
        enumerable: true,
        writable: true,
        configurable: true,
      });
    }
  } catch {
    return domainError('domain.yaml', 'Domain document must be an object.');
  }

  const rules = [];
  const rulesDir = path.join(resolved, 'rules');
  if (pathExistsOrSymlink(rulesDir)) {
    if (lstatSync(rulesDir).isSymbolicLink()) {
      return domainError(
        'rules',
        'Domain rules directory must not be a symlink.'
      );
    }
    if (!statSync(rulesDir).isDirectory()) {
      return domainError('rules', 'rules path must be a directory.');
    }
    for (const name of readdirSync(rulesDir)
      .filter((entry) => /\.(ya?ml|json)$/i.test(entry))
      .sort()) {
      const entryPath = path.join(rulesDir, name);
      if (lstatSync(entryPath).isSymbolicLink()) {
        return domainError(
          `rules/${name}`,
          'Domain rule files must not be symlinks.'
        );
      }
      const item = authoring.parseAuthoringDocument(readBoundedText(entryPath));
      if (!item.ok) return item;
      if (isArraySafe(item.value)) {
        const snap = snapshotDenseArray(item.value);
        if (!snap.ok) {
          return domainError(
            `rules/${name}`,
            'Domain rule file array must be a dense array.'
          );
        }
        for (const rule of snap.items) rules.push(rule);
      } else {
        rules.push(item.value);
      }
    }
  }

  const ownRules = readOwnSafe(value, 'rules');
  if (!ownRules.ok) {
    return domainError(
      'rules',
      'Domain rules field must be an array when present.'
    );
  }
  const existingRules = ownRules.has ? ownRules.value : undefined;
  const combinedRules = [...rules];
  if (existingRules !== undefined) {
    const snap = snapshotDenseArray(existingRules);
    if (!snap.ok) {
      return domainError(
        'rules',
        'Domain rules field must be an array when present.'
      );
    }
    for (const rule of snap.items) combinedRules.push(rule);
  }
  normalized.rules = combinedRules;

  const planTemplates = Object.create(null);
  const ownInlinePlans = readOwnSafe(value, 'planTemplates');
  if (!ownInlinePlans.ok) {
    return domainError(
      'planTemplates',
      'Inline planTemplates must be a plain object.'
    );
  }
  const inlinePlans = ownInlinePlans.has ? ownInlinePlans.value : undefined;
  if (inlinePlans !== undefined && !isPlainRecord(inlinePlans)) {
    return domainError(
      'planTemplates',
      'Inline planTemplates must be a plain object.'
    );
  }
  if (inlinePlans !== undefined) {
    let hasPlansProto;
    let planKeys;
    try {
      hasPlansProto = Object.hasOwn(inlinePlans, '__proto__');
      planKeys = hasPlansProto ? [] : Object.keys(inlinePlans);
    } catch {
      return domainError(
        'planTemplates',
        'Inline planTemplates must be a plain object.'
      );
    }
    if (hasPlansProto) {
      return domainError(
        'planTemplates',
        'planTemplates must not contain __proto__.'
      );
    }
    for (const key of planKeys) {
      if (RESERVED_PLAN_NAMES.has(key)) {
        return domainError(
          `planTemplates.${key}`,
          `Invalid plan template name "${key}".`
        );
      }
      const entry = readOwnSafe(inlinePlans, key);
      if (!entry.ok) {
        return domainError(
          `planTemplates.${key}`,
          'Inline planTemplates must be a plain object.'
        );
      }
      Object.defineProperty(planTemplates, key, {
        value: entry.value,
        enumerable: true,
        writable: true,
        configurable: true,
      });
    }
  }
  const plansDir = path.join(resolved, 'plans');
  if (pathExistsOrSymlink(plansDir)) {
    if (lstatSync(plansDir).isSymbolicLink()) {
      return domainError(
        'planTemplates',
        'Domain plans directory must not be a symlink.'
      );
    }
    if (!statSync(plansDir).isDirectory()) {
      return domainError('planTemplates', 'plans path must be a directory.');
    }
    for (const name of readdirSync(plansDir)
      .filter((entry) => /\.json$/i.test(entry))
      .sort()) {
      const key = name.replace(/\.json$/i, '');
      if (RESERVED_PLAN_NAMES.has(key)) {
        return domainError(
          `plans/${name}`,
          `Invalid plan template name "${key}".`
        );
      }
      const entryPath = path.join(plansDir, name);
      if (lstatSync(entryPath).isSymbolicLink()) {
        return domainError(
          `plans/${name}`,
          'Domain plan files must not be symlinks.'
        );
      }
      Object.defineProperty(planTemplates, key, {
        value: readBoundedJson(entryPath),
        enumerable: true,
        writable: true,
        configurable: true,
      });
    }
  }
  normalized.planTemplates = planTemplates;

  const fixtures = [];
  const fixturesDir = path.join(resolved, 'fixtures');
  if (pathExistsOrSymlink(fixturesDir)) {
    if (lstatSync(fixturesDir).isSymbolicLink()) {
      return domainError(
        'fixtures',
        'Domain fixtures directory must not be a symlink.'
      );
    }
    if (!statSync(fixturesDir).isDirectory()) {
      return domainError('fixtures', 'fixtures path must be a directory.');
    }
    for (const name of readdirSync(fixturesDir)
      .filter((entry) => /\.json$/i.test(entry))
      .sort()) {
      const entryPath = path.join(fixturesDir, name);
      if (lstatSync(entryPath).isSymbolicLink()) {
        return domainError(
          `fixtures/${name}`,
          'Domain fixture files must not be symlinks.'
        );
      }
      fixtures.push(readBoundedJson(entryPath));
    }
  }
  const interpreted = authoring.interpretDomainPack(normalized);
  if (!interpreted.ok) return interpreted;
  return {
    ok: true,
    pack: interpreted.pack,
    fixtures,
    diagnostics: interpreted.diagnostics,
  };
}

function productionPath(file) {
  return `${file.replace(/\.(ya?ml|json)$/i, '')}.production.json`;
}

function pathExistsOrSymlink(resolved) {
  try {
    lstatSync(resolved);
    return true;
  } catch (error) {
    if (error?.code === 'ENOENT') return false;
    throw error;
  }
}

function writeNew(file, text) {
  const resolved = resolve(file);
  if (pathExistsOrSymlink(resolved)) {
    throw new Error(`Refusing to overwrite ${file}. Choose a new --out path.`);
  }
  try {
    writeFileSync(resolved, text, { flag: 'wx' });
  } catch (error) {
    if (error?.code === 'EEXIST') {
      throw new Error(
        `Refusing to overwrite ${file}. Choose a new --out path.`
      );
    }
    throw error;
  }
}

function fail(flags, diagnostics) {
  if (flagBool(flags, 'json'))
    console.log(JSON.stringify({ ok: false, diagnostics }, null, 2));
  else {
    for (const item of diagnostics)
      console.log(
        `${item.severity}  ${item.code}  ${item.path}  ${item.message}`
      );
  }
  process.exitCode = 1;
}

function required(flags, name) {
  if (!isPlainRecord(flags)) {
    throw new Error(`Missing --${name}`);
  }
  const entry = readOwnSafe(flags, name);
  if (
    !entry.ok ||
    !entry.has ||
    typeof entry.value !== 'string' ||
    entry.value.trim().length === 0
  ) {
    throw new Error(`Missing --${name}`);
  }
  return entry.value;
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
    (mod) =>
      mod.runRuleProducer && mod.interpretDomainPack && mod.compileCegSource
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
