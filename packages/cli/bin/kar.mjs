import { spawnSync } from 'node:child_process';
import { existsSync, lstatSync, mkdirSync, writeFileSync } from 'node:fs';
import {
  KAR_CLI_MAX_IMAGE_BYTES,
  KAR_CLI_MAX_TEXT_BYTES,
  readBounded,
  readBoundedJson,
  readBoundedText,
} from './kar-limits.mjs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const UTF8_DECODER = new TextDecoder('utf-8', { fatal: true });

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const USAGE = `Usage: knolo kar <evaluate|verify|explain|inspect|graph|package|produce|domain|dossier|coverage|benchmark|demo|conformance> [options]

Knolo Adversarial Retrieval over a Committed Evidence Graph. Semantics are kar-1-research-1.
This command does not change V4 query, BM25, or MMR.
CEG authoring compiles source into the frozen sidecar. It does not change retrieval.
Producers propose CEG Source. They do not write committed graph bytes.
Domain Pack relation rules are review-required until a human gold gate says otherwise.

  knolo kar evaluate --image knowledge.knolo --graph knowledge.kar.json --plan plan.json --query "..."
  knolo kar verify   --image knowledge.knolo --graph knowledge.kar.json --plan plan.json --query "..." --result result.json
  knolo kar explain  --result result.json [--image knowledge.knolo --graph knowledge.kar.json --plan plan.json --query "..."]
  knolo kar inspect  --image knowledge.knolo --graph knowledge.kar.json [--plan plan.json] [--query "..."]
  knolo kar graph build --image knowledge.knolo --source knowledge.ceg.yaml --out knowledge.kar.json
  knolo kar graph lint|review|inspect|diff|validate|check|rebuild
  knolo kar graph import claim-graph|json
  knolo kar package --image knowledge.knolo --graph knowledge.kar.json --out dist/my-knowledge-kar/
  knolo kar package verify dist/my-knowledge-kar/
  knolo kar produce rules --image knowledge.knolo --domain domains/contracts --out proposals.json
  knolo kar produce review proposals.json
  knolo kar produce apply --proposals proposals.json --out generated.ceg.yaml
  knolo kar domain validate domains/contracts
  knolo kar domain inspect domains/contracts
  knolo kar domain test domains/contracts
  knolo kar dossier build --image knowledge.knolo --graph knowledge.kar.json --plan plan.json --query "..." --out dossier/
  knolo kar dossier verify dossier/
  knolo kar coverage build --image knowledge.knolo --graph knowledge.kar.json --plan plan.json --query "..." --out coverage/
  knolo kar coverage build --image knowledge.knolo --graph knowledge.kar.json --domain domains/contracts-v4 --query "..." --out coverage/
  knolo kar coverage verify coverage/
  knolo kar benchmark annotate --packet packet.json --decisions decisions.json --out labels.json --role human --reviewer-id <id>
  knolo kar benchmark adjudicate --packet packet.json --a pass-a.json --b pass-b.json --decisions decisions.json --out gold.json --role human-adjudicator --reviewer-id <id>
  knolo kar benchmark agreement --a pass-a.json --b pass-b.json
  knolo kar demo
  knolo kar conformance

  --json              Print the machine-readable evaluation, build, or inspection
  --auto              Write accepted deterministic producer output as CEG Source

Exit status is 0 for a completed command, including a KAR abstention.
coverage build exits 0 when the report is written, including gap and blocked rows.
verify, dossier verify, coverage verify, and conformance return non-zero when a check fails.
`;

const SUBCOMMAND_FLAGS = new Map([
  ['evaluate', new Set(['image', 'graph', 'plan', 'query', 'json'])],
  ['verify', new Set(['image', 'graph', 'plan', 'query', 'result'])],
  ['explain', new Set(['result', 'image', 'graph', 'plan', 'query', 'json'])],
  ['inspect', new Set(['image', 'graph', 'plan', 'query', 'json'])],
  ['demo', new Set()],
  ['conformance', new Set()],
  ['dossier build', new Set(['image', 'graph', 'plan', 'query', 'out', 'json'])],
  ['dossier verify', new Set()],
  [
    'coverage build',
    new Set(['image', 'graph', 'out', 'plan', 'query', 'domain', 'template', 'queries', 'json']),
  ],
  ['coverage verify', new Set(['domain'])],
]);

function assertSubcommandArgs(label, extraPositionals, flags, argv = []) {
  if (extraPositionals.length > 0) {
    throw new Error(`Unexpected kar ${label} argument "${extraPositionals[0]}".\n${USAGE}`);
  }
  if (argv.includes('--__proto__')) {
    throw new Error(`Unknown kar option "--__proto__" for ${label}.\n${USAGE}`);
  }
  const allowed = SUBCOMMAND_FLAGS.get(label);
  if (!allowed) return;
  for (const key of Object.keys(flags)) {
    if (key === 'planList' || key === 'queryList' || key === 'templateList' || key === 'help') {
      continue;
    }
    if (!allowed.has(key)) {
      throw new Error(`Unknown kar option "--${key}" for ${label}.\n${USAGE}`);
    }
  }
}

export async function runKarCli(argv) {
  const { command, positionals, flags } = parseArgs(argv);
  if (!command || command === 'help' || flags.help) {
    console.log(USAGE.trim());
    return;
  }
  if (command === 'graph' || command === 'package') {
    const { runKarAuthoring } = await import('./kar-graph.mjs');
    return runKarAuthoring(command, positionals.slice(1), flags);
  }
  if (command === 'produce' || command === 'domain') {
    const { runKarProduce } = await import('./kar-produce.mjs');
    return runKarProduce(command, positionals.slice(1), flags);
  }
  if (command === 'benchmark') {
    const { runKarBenchmark } = await import('./kar-benchmark.mjs');
    return runKarBenchmark(positionals.slice(1), flags);
  }
  if (command === 'demo') {
    assertSubcommandArgs('demo', positionals.slice(1), flags, argv);
    return runRepoScript(path.join('examples', 'kar-v6', 'run.mjs'));
  }
  if (command === 'conformance') {
    assertSubcommandArgs('conformance', positionals.slice(1), flags, argv);
    return runRepoScript(path.join('conformance', 'kar', 'v1', 'run.mjs'));
  }
  const kar = await loadKar();
  if (command === 'dossier') return dossierCommand(kar, positionals.slice(1), flags, argv);
  if (command === 'coverage') return coverageCommand(kar, positionals.slice(1), flags, argv);
  if (command === 'evaluate') {
    assertSubcommandArgs('evaluate', positionals.slice(1), flags, argv);
    return evaluateCommand(kar, flags);
  }
  if (command === 'verify') {
    assertSubcommandArgs('verify', positionals.slice(1), flags, argv);
    return verifyCommand(kar, flags);
  }
  if (command === 'explain') {
    assertSubcommandArgs('explain', positionals.slice(1), flags, argv);
    return explainCommand(kar, flags);
  }
  if (command === 'inspect') {
    assertSubcommandArgs('inspect', positionals.slice(1), flags, argv);
    return inspectCommand(kar, flags);
  }
  throw new Error(`Unknown kar command "${command}".\n${USAGE}`);
}

async function evaluateCommand(kar, flags) {
  const { session, plan, query } = openSession(kar, flags, true);
  const result = kar.evaluateKar(session, { proposition: query, plan });
  if (flags.json) {
    console.log(JSON.stringify(result, null, 2));
    return;
  }
  console.log(kar.renderKarEvaluation(result));
}

async function verifyCommand(kar, flags) {
  const image = readBytes(required(flags, 'image'));
  const graph = readJson(required(flags, 'graph'));
  const plan = readJson(required(flags, 'plan'));
  const query = required(flags, 'query');
  const result = readJson(required(flags, 'result'));
  const verdict = kar.verifyKar({ image, graph, proposition: query, plan, result });
  if (!verdict.ok) {
    console.log(verdict.code);
    console.log(verdict.reason);
    process.exitCode = 1;
    return;
  }
  console.log('VERIFIED');
}

async function explainCommand(kar, flags) {
  const result = readJson(required(flags, 'result'));
  const wantsResolution = flags.image || flags.graph || flags.plan || flags.query;
  if (wantsResolution && !(flags.image && flags.graph && flags.plan && flags.query)) {
    throw new Error('Resolving evidence text requires --image, --graph, --plan, and --query together. Certificate-only explanation uses --result alone.');
  }
  const explanation = wantsResolution
    ? kar.explainKarResult(openSession(kar, flags, true).session, result)
    : kar.explainKarCertificate(result);
  if (flags.json) {
    console.log(JSON.stringify(explanation, null, 2));
    return;
  }
  console.log(kar.renderKarExplanation(explanation));
}

async function inspectCommand(kar, flags) {
  const { session, plan } = openSession(kar, flags, false);
  const graph = session.graph;
  const symbols = [...new Set(graph.relations.map((relation) => relation.relation))].sort();
  const complexity = plan ? kar.inspectKarComplexity(session, plan, flags.query ?? '') : null;
  const report = {
    experimental: true,
    semantics: 'kar-1-research-1',
    stateRoot: session.image.stateRoot,
    knowledgeRoot: session.image.knowledgeRoot,
    objectRoot: session.image.objectRoot,
    commitDigest: session.image.commitDigest,
    semanticRoot: session.roots.semanticRoot,
    nodes: graph.nodes.length,
    relations: graph.relations.length,
    evidenceBindings: graph.bindings.length,
    relationTypes: symbols,
    cover: complexity,
    bounds: plan ? plan.bounds : null,
  };
  if (flags.json) {
    console.log(JSON.stringify(report, null, 2));
    return;
  }
  const lines = [
    'KAR INSPECTION',
    `V5 state root        ${report.stateRoot ?? '(none)'}`,
    `KAR knowledge root   ${report.knowledgeRoot}`,
    `CEG semantic root    ${report.semanticRoot}`,
    `object root          ${report.objectRoot ?? '(none)'}`,
    `commit digest        ${report.commitDigest ?? '(none)'}`,
    `nodes                ${report.nodes}`,
    `relations            ${report.relations}`,
    `evidence bindings    ${report.evidenceBindings}`,
    `relation types       ${symbols.join(', ') || '(none)'}`,
  ];
  if (!complexity) {
    lines.push('cover complexity     plan not supplied');
  } else {
    lines.push(`cover risk           ${complexity.risk}`);
    lines.push(`candidates           ${complexity.candidates}`);
    lines.push(`distinct masks       ${complexity.distinctRequirementMasks}`);
    lines.push(`cardinality bound    ${complexity.cardinalityBound}`);
    lines.push(`max cover visits     ${complexity.maxCoverVisits}`);
    lines.push(`combination bound    ${complexity.estimatedCombinationUpperBound}`);
  }
  if (plan && plan.bounds && typeof plan.bounds === 'object') {
    lines.push(`resource bounds      closureNodes ${plan.bounds.maxClosureNodes}, closureEdges ${plan.bounds.maxClosureEdges}, coverVisits ${plan.bounds.maxCoverVisits}`);
  }
  console.log(lines.join('\n'));
}

function dossierCommand(kar, args, flags, argv = []) {
  if (!kar.createKarDossier || !kar.renderKarDossier || !kar.verifyKarDossier) {
    throw new Error('Could not load the KAR dossier API. Build packages/core first.');
  }
  const sub = args[0];
  if (sub === 'build') {
    assertSubcommandArgs('dossier build', args.slice(1), flags, argv);
    return buildDossier(kar, flags);
  }
  if (sub === 'verify') {
    assertSubcommandArgs('dossier verify', args.slice(2), flags, argv);
    return verifyDossier(kar, args[1]);
  }
  throw new Error(`Unknown dossier command "${sub ?? ''}".\n${USAGE}`);
}

function buildDossier(kar, flags) {
  const out = path.resolve(process.cwd(), required(flags, 'out'));
  if (lstatSync(path.join(out, 'manifest.json'), { throwIfNoEntry: false })) {
    throw new Error(`Refusing to overwrite ${out}`);
  }
  const imagePath = path.resolve(process.cwd(), required(flags, 'image'));
  const graphPath = path.resolve(process.cwd(), required(flags, 'graph'));
  const planPath = path.resolve(process.cwd(), required(flags, 'plan'));
  const proposition = required(flags, 'query');
  const image = readBytes(imagePath);
  const graphBytes = readBounded(graphPath, KAR_CLI_MAX_TEXT_BYTES);
  const planBytes = readBounded(planPath, KAR_CLI_MAX_TEXT_BYTES);
  const graph = parseUtf8JsonBytes(graphBytes, graphPath);
  const plan = parseUtf8JsonBytes(planBytes, planPath);
  const dossier = kar.createKarDossier({ image, graph, plan, proposition });
  mkdirSync(out, { recursive: true });
  writeExclusive(path.join(out, 'knowledge.knolo'), image, out);
  writeExclusive(path.join(out, 'knowledge.kar.json'), graphBytes, out);
  writeExclusive(path.join(out, 'plan.json'), planBytes, out);
  writeExclusive(path.join(out, 'manifest.json'), `${JSON.stringify(dossier.manifest, null, 2)}\n`, out);
  writeExclusive(path.join(out, 'certificate.json'), `${JSON.stringify(dossier.certificate, null, 2)}\n`, out);
  writeExclusive(path.join(out, 'result.json'), `${JSON.stringify(dossier.evaluation, null, 2)}\n`, out);
  writeExclusive(path.join(out, 'evidence.md'), kar.renderKarDossier(dossier), out);
  if (flags.json) console.log(JSON.stringify(dossier.manifest, null, 2));
  else console.log(`${dossier.statusStatement}\n${out}`);
}

function verifyDossier(kar, directory) {
  if (!directory) throw new Error('Missing dossier directory.\nknolo kar dossier verify dossier/');
  const dir = path.resolve(process.cwd(), directory);
  const image = readBytes(path.join(dir, 'knowledge.knolo'));
  const graph = readJson(path.join(dir, 'knowledge.kar.json'));
  const plan = readJson(path.join(dir, 'plan.json'));
  const manifest = readJson(path.join(dir, 'manifest.json'));
  const certificate = readJson(path.join(dir, 'certificate.json'));
  const evaluation = readJson(path.join(dir, 'result.json'));
  const evidenceMarkdown = readBoundedText(path.join(dir, 'evidence.md'));
  const proposition =
    evaluation &&
    typeof evaluation === 'object' &&
    Object.prototype.hasOwnProperty.call(evaluation, 'proposition') &&
    typeof evaluation.proposition === 'string'
      ? evaluation.proposition
      : '';
  if (!proposition) {
    console.log('KAR_RESULT_INVALID');
    console.log('The dossier result has no proposition.');
    process.exitCode = 1;
    return;
  }
  const verdict = kar.verifyKarDossier({
    image,
    graph,
    plan,
    proposition,
    manifest,
    certificate,
    evaluation,
    evidenceMarkdown,
  });
  if (!verdict.ok) {
    console.log(verdict.code);
    console.log(verdict.reason);
    process.exitCode = 1;
    return;
  }
  console.log('VERIFIED');
}

async function coverageCommand(kar, args, flags, argv = []) {
  if (!kar.createKarCoverage || !kar.verifyKarCoverage || !kar.renderKarCoverage) {
    throw new Error('Could not load the KAR coverage API. Build packages/core first.');
  }
  const sub = args[0];
  if (sub === 'build') {
    assertSubcommandArgs('coverage build', args.slice(1), flags, argv);
    return buildCoverage(kar, flags);
  }
  if (sub === 'verify') {
    assertSubcommandArgs('coverage verify', args.slice(2), flags, argv);
    return verifyCoverage(kar, args[1], flags);
  }
  throw new Error(`Unknown coverage command "${sub ?? ''}".\n${USAGE}`);
}

async function buildCoverage(kar, flags) {
  const out = path.resolve(process.cwd(), required(flags, 'out'));
  if (lstatSync(path.join(out, 'manifest.json'), { throwIfNoEntry: false })) {
    throw new Error(`Refusing to overwrite ${out}`);
  }
  const imagePath = path.resolve(process.cwd(), required(flags, 'image'));
  const graphPath = path.resolve(process.cwd(), required(flags, 'graph'));
  const image = readBytes(imagePath);
  const graphBytes = readBounded(graphPath, KAR_CLI_MAX_TEXT_BYTES);
  const graph = parseUtf8JsonBytes(graphBytes, graphPath);
  const prepared = await coverageInputs(flags);
  if (!prepared.ok) {
    console.log(prepared.code);
    console.log(prepared.message);
    process.exitCode = 1;
    return;
  }
  let report;
  try {
    report = kar.createKarCoverage({
      image,
      graph,
      cases: prepared.cases,
      domainPack: prepared.domainPack,
    });
  } catch (error) {
    if (error && typeof error.code === 'string') {
      console.log(error.code);
      console.log(error.message);
      process.exitCode = 1;
      return;
    }
    throw error;
  }
  const ordered = [...prepared.cases].sort((left, right) => (left.id < right.id ? -1 : left.id > right.id ? 1 : 0));
  mkdirSync(out, { recursive: true });
  writeExclusive(path.join(out, 'knowledge.knolo'), image, out);
  writeExclusive(path.join(out, 'knowledge.kar.json'), graphBytes, out);
  const casesFile = { format: 'kar-coverage-cases-1', domainPack: report.domainPack, cases: ordered };
  writeExclusive(path.join(out, 'cases.json'), `${JSON.stringify(casesFile, null, 2)}\n`, out);
  writeExclusive(path.join(out, 'report.json'), `${JSON.stringify(report, null, 2)}\n`, out);
  writeExclusive(path.join(out, 'coverage.md'), kar.renderKarCoverage(report), out);
  writeExclusive(path.join(out, 'manifest.json'), `${JSON.stringify(report.manifest, null, 2)}\n`, out);
  if (flags.json) console.log(JSON.stringify(report.manifest, null, 2));
  else {
    for (const row of report.cases) console.log(`${row.id} ${row.disposition} ${row.statement}`);
    console.log(out);
  }
}

async function verifyCoverage(kar, directory, flags) {
  if (!directory) throw new Error('Missing coverage directory.\nknolo kar coverage verify coverage/');
  const dir = path.resolve(process.cwd(), directory);
  const image = readBytes(path.join(dir, 'knowledge.knolo'));
  const graph = readJson(path.join(dir, 'knowledge.kar.json'));
  const stored = readJson(path.join(dir, 'cases.json'));
  const manifest = readJson(path.join(dir, 'manifest.json'));
  const report = readJson(path.join(dir, 'report.json'));
  const rendering = readBoundedText(path.join(dir, 'coverage.md'));
  if (!stored || stored.format !== 'kar-coverage-cases-1' || !Array.isArray(stored.cases)) {
    console.log('KAR_COVERAGE_INVALID');
    console.log('cases.json is not a coverage case file.');
    process.exitCode = 1;
    return;
  }
  if (flags.domain) {
    const authoring = await loadAuthoring();
    const { loadDomainDirectory } = await import('./kar-produce.mjs');
    const loaded = loadDomainDirectory(authoring, flags.domain);
    if (!loaded.ok) {
      console.log(loaded.diagnostics[0].code);
      console.log(loaded.diagnostics[0].message);
      process.exitCode = 1;
      return;
    }
    const root = authoring.domainPackRoot(loaded.pack);
    const recorded = stored.domainPack;
    if (!recorded || recorded.root !== root || recorded.id !== loaded.pack.id || String(recorded.version) !== String(loaded.pack.version)) {
      console.log('KAR_RESULT_MISMATCH');
      console.log('domain pack root mismatch');
      process.exitCode = 1;
      return;
    }
  }
  const verdict = kar.verifyKarCoverage({
    image,
    graph,
    cases: stored.cases,
    domainPack: stored.domainPack ?? null,
    manifest,
    report,
    rendering,
  });
  if (!verdict.ok) {
    console.log(verdict.code);
    console.log(verdict.reason);
    process.exitCode = 1;
    return;
  }
  console.log('VERIFIED');
}

async function coverageInputs(flags) {
  const plans = flags.planList ?? [];
  const queries = flags.queryList ?? [];
  const templates = flags.templateList ?? [];
  if (plans.length > 0 && flags.domain) {
    return { ok: false, code: 'KAR_COVERAGE_INVALID', message: 'Use either repeated --plan or --domain, not both.' };
  }
  if (templates.length > 0 && !flags.domain) {
    return { ok: false, code: 'KAR_COVERAGE_INVALID', message: '--template requires --domain.' };
  }
  if (flags.queries && !flags.domain) {
    return { ok: false, code: 'KAR_COVERAGE_INVALID', message: '--queries requires --domain.' };
  }
  if (plans.length > 0) {
    if (flags.queries) {
      return { ok: false, code: 'KAR_COVERAGE_INVALID', message: 'Pair each --plan with --query. --queries is for --domain.' };
    }
    if (queries.length !== plans.length) {
      return { ok: false, code: 'KAR_COVERAGE_INVALID', message: 'Each --plan needs one --query in the same order.' };
    }
    return {
      ok: true,
      domainPack: null,
      cases: plans.map((file, index) => ({
        id: path.basename(file, path.extname(file)),
        proposition: queries[index],
        plan: readJson(path.resolve(process.cwd(), file)),
      })),
    };
  }
  if (!flags.domain) {
    return { ok: false, code: 'KAR_COVERAGE_INVALID', message: 'Coverage requires repeated --plan and --query, or --domain.' };
  }
  if (flags.queries && queries.length > 0) {
    return { ok: false, code: 'KAR_COVERAGE_INVALID', message: 'Use either --query or --queries.' };
  }
  if (!flags.queries && queries.length !== 1) {
    return { ok: false, code: 'KAR_COVERAGE_INVALID', message: 'Domain coverage needs one --query, or a --queries file.' };
  }
  const authoring = await loadAuthoring();
  const { loadDomainDirectory } = await import('./kar-produce.mjs');
  const loaded = loadDomainDirectory(authoring, flags.domain);
  if (!loaded.ok) {
    const diagnostic = loaded.diagnostics[0];
    return { ok: false, code: diagnostic?.code ?? 'CEG_DOMAIN_INVALID', message: diagnostic?.message ?? 'Domain pack did not load.' };
  }
  let queryMap;
  if (flags.queries) {
    const parsed = readJson(path.resolve(process.cwd(), flags.queries));
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return { ok: false, code: 'KAR_COVERAGE_INVALID', message: '--queries must be a JSON object.' };
    }
    queryMap = parsed;
  }
  const expanded = authoring.coverageCasesFromDomainPack({
    pack: loaded.pack,
    proposition: queryMap ? undefined : queries[0],
    templates: templates.length > 0 ? templates : undefined,
    queries: queryMap,
  });
  if (!expanded.ok) {
    const diagnostic = expanded.diagnostics[0];
    return { ok: false, code: diagnostic.code, message: diagnostic.message };
  }
  return { ok: true, cases: expanded.cases, domainPack: expanded.domainPack };
}

async function loadAuthoring() {
  const candidates = [
    '@knolo/core/kar/authoring',
    path.resolve(__dirname, '../../core/dist/kar/authoring/index.js'),
    path.resolve(__dirname, '../../core/dist/experimental/kar/authoring/index.js'),
    '@knolo/core/experimental/kar/authoring',
  ];
  for (const candidate of candidates) {
    try {
      const href = candidate.startsWith('@') ? candidate : pathToFileURL(candidate).href;
      const loaded = await import(href);
      if (loaded.coverageCasesFromDomainPack && loaded.domainPackRoot && loaded.parseAuthoringDocument) return loaded;
    } catch {
      // Try the next candidate.
    }
  }
  throw new Error('Could not load @knolo/core/kar/authoring. Build packages/core first.');
}

function openSession(kar, flags, requirePlan) {
  const image = readBytes(required(flags, 'image'));
  const graph = readJson(required(flags, 'graph'));
  const session = kar.createKarSession({ image, graph });
  if (!requirePlan && !flags.plan) return { session, plan: null, query: flags.query ?? '' };
  const plan = readJson(required(flags, 'plan'));
  const query = requirePlan ? required(flags, 'query') : flags.query ?? '';
  return { session, plan, query };
}

function runRepoScript(relative) {
  const root = findRepoRoot(process.cwd()) ?? findRepoRoot(path.resolve(__dirname, '../../..'));
  const script = root ? path.join(root, relative) : '';
  if (!root || !existsSync(script)) {
    throw new Error(`Could not find ${relative}. Run this command from a knolo-core checkout.`);
  }
  const result = spawnSync(process.execPath, [script], { stdio: 'inherit' });
  process.exitCode = result.status === null ? 1 : result.status;
}

function findRepoRoot(start) {
  let dir = start;
  for (let hop = 0; hop < 8; hop += 1) {
    if (existsSync(path.join(dir, 'packages', 'core', 'package.json')) && existsSync(path.join(dir, 'conformance', 'kar', 'v1', 'run.mjs'))) {
      return dir;
    }
    const parent = path.dirname(dir);
    if (parent === dir) return null;
    dir = parent;
  }
  return null;
}

async function loadKar() {
  const candidates = [
    '@knolo/core/kar',
    path.resolve(__dirname, '../../core/dist/kar/index.js'),
    path.resolve(__dirname, '../../core/dist/experimental/kar/index.js'),
    '@knolo/core/experimental/kar',
  ];
  for (const candidate of candidates) {
    try {
      const href = candidate.startsWith('@') ? candidate : pathToFileURL(candidate).href;
      const loaded = await import(href);
      if (loaded.createKarSession && loaded.evaluateKar && loaded.verifyKar) return loaded;
    } catch {
      // Try the next candidate.
    }
  }
  throw new Error('Could not load @knolo/core/kar. Build packages/core first.');
}

const KAR_VALUE_FLAGS = new Set([
  'a',
  'b',
  'block-map',
  'build',
  'claim',
  'decisions',
  'domain',
  'gold',
  'graph',
  'image',
  'input',
  'kar',
  'mapping',
  'new',
  'old',
  'other',
  'out',
  'pack',
  'packet',
  'plan',
  'previous',
  'proposals',
  'queries',
  'query',
  'result',
  'reviewer-id',
  'role',
  'source',
  'template',
]);

function isArraySafe(value) {
  try {
    return Array.isArray(value);
  } catch {
    return false;
  }
}

function parseArgs(argv) {
  if (!isArraySafe(argv)) {
    throw new Error('KAR arguments must be an array of strings.');
  }
  let len;
  try {
    len = argv.length;
  } catch {
    throw new Error('KAR arguments must be an array of strings.');
  }
  if (!Number.isSafeInteger(len) || len < 0 || Object.is(len, -0)) {
    throw new Error('KAR arguments must be an array of strings.');
  }
  const flags = Object.assign(Object.create(null), {
    planList: [],
    queryList: [],
    templateList: [],
  });
  const positionals = [];
  for (let index = 0; index < len; index += 1) {
    let hasArg;
    let arg;
    try {
      hasArg = Object.prototype.hasOwnProperty.call(argv, index);
      arg = hasArg ? argv[index] : undefined;
    } catch {
      throw new Error('KAR arguments must be strings.');
    }
    if (!hasArg || typeof arg !== 'string') {
      throw new Error('KAR arguments must be strings.');
    }
    if (arg.includes('\u0000')) {
      throw new Error('KAR arguments must not contain NUL bytes.');
    }
    if (arg === '--json') flags.json = true;
    else if (arg === '--auto') flags.auto = true;
    else if (arg === '--help' || arg === '-h') flags.help = true;
    else if (arg.startsWith('--')) {
      const key = arg.slice(2);
      if (!KAR_VALUE_FLAGS.has(key)) {
        throw new Error(`Unknown kar option "${arg}".\n${USAGE}`);
      }
      let hasVal = false;
      let value;
      try {
        hasVal =
          index + 1 < len &&
          Object.prototype.hasOwnProperty.call(argv, index + 1);
        value = hasVal ? argv[index + 1] : undefined;
      } catch {
        throw new Error(`Missing value for --${key}`);
      }
      if (!hasVal || typeof value !== 'string') {
        throw new Error(`Missing value for --${key}`);
      }
      if (value.includes('\u0000')) {
        throw new Error('KAR arguments must not contain NUL bytes.');
      }
      if (value.startsWith('--')) throw new Error(`Missing value for --${key}`);
      if (key === 'plan') flags.planList.push(value);
      else if (key === 'query') flags.queryList.push(value);
      else if (key === 'template') flags.templateList.push(value);
      flags[key] = value;
      index += 1;
    } else if (arg.startsWith('-') && arg.length > 1) {
      throw new Error(`Unknown kar option "${arg}".\n${USAGE}`);
    } else positionals.push(arg);
  }
  let endLen;
  try {
    endLen = argv.length;
  } catch {
    throw new Error('KAR arguments must not mutate during parsing.');
  }
  if (endLen !== len) {
    throw new Error('KAR arguments must not mutate during parsing.');
  }
  return { command: positionals[0] ?? '', positionals, flags };
}

function required(flags, name) {
  if (!Object.prototype.hasOwnProperty.call(flags, name) || !flags[name]) {
    throw new Error(`Missing --${name}`);
  }
  return flags[name];
}

function parseUtf8JsonBytes(bytes, file) {
  let text;
  try {
    text = UTF8_DECODER.decode(bytes);
  } catch (error) {
    if (!(error instanceof TypeError)) throw error;
    throw new Error(`KAR_INPUT_NOT_UTF8: ${file} is not valid UTF-8.`, {
      cause: error,
    });
  }
  return JSON.parse(text);
}

function writeExclusive(targetPath, data, label) {
  if (lstatSync(targetPath, { throwIfNoEntry: false })) {
    throw new Error(`Refusing to overwrite ${label}`);
  }
  try {
    writeFileSync(targetPath, data, { flag: 'wx' });
  } catch (error) {
    if (error && typeof error === 'object' && error.code === 'EEXIST') {
      throw new Error(`Refusing to overwrite ${label}`);
    }
    throw error;
  }
}

function readBytes(file) {
  return readBounded(file, KAR_CLI_MAX_IMAGE_BYTES);
}

function readJson(file) {
  return readBoundedJson(file);
}
