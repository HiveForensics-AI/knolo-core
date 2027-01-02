#!/usr/bin/env node

import { execFileSync } from 'node:child_process';
import {
  chmodSync,
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
  watch,
  writeFileSync,
} from 'node:fs';
import { promises as fs } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { loadCoreModule } from './load-core.mjs';
import { createRequire } from 'node:module';
import {
  isHubAddInvocation,
  runHubAdd,
  runHubInfo,
  runHubLogin,
  runHubLogout,
  runHubPublish,
  runHubSearch,
  runHubWhoami,
  runHubYank,
} from './registry/commands.mjs';
import { runHubAsk } from './registry/ask.mjs';
import { runHubOutdated } from './registry/outdated.mjs';
import { describeRegistryListPages } from './registry/pages.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);

const CONFIG_FILE = 'knolo.config.json';
const DEFAULT_CONFIG = {
  version: 1,
  sources: [{ name: 'docs', path: './docs' }],
  output: { path: './dist/knowledge.knolo' },
  query: { topK: 5 },
};
const SUPPORTED_EXTENSIONS = new Set(['.md', '.txt', '.json']);
const SKIP_DIRS = new Set([
  'node_modules',
  'dist',
  '.git',
  '.dfx',
  '.cargo-target',
]);
const SUBCOMMANDS = new Set([
  'init',
  'add',
  'mount',
  'build',
  'query',
  'inspect',
  'migrate',
  'verify',
  'verify-run',
  'run',
  'explain',
  'receipt',
  'lock',
  'diff',
  'dev',
  'v5',
  'search',
  'ask',
  'info',
  'outdated',
  'freshness',
  'drift',
  'eval',
  'login',
  'whoami',
  'logout',
  'publish',
  'yank',
  'semantic:index',
  'semantic:inspect',
  'semantic:validate',
  'kar',
  'compose',
  'attest',
  'verify-attestation',
  'cortex',
  'kite',
  'flight',
  'skill',
  'persona',
  'setup',
  'exchange',
  'research',
]);
const ICP_SUBCOMMANDS = new Set([
  'init',
  'build-pack',
  'upload',
  'query',
  'health',
  'info',
  'clear',
]);
const ICP_TEMPLATE_CANDIDATES = [
  path.resolve(__dirname, '../templates/icp-knowledge-canister'),
  path.resolve(__dirname, '../../../examples/icp-knowledge-canister'),
];

function createError(message) {
  return new Error(message);
}

const USAGE_EXIT_CODE = 2;
const TOP_LEVEL_COMMANDS = ['help', 'version', 'icp', ...SUBCOMMANDS];

function editDistance(a, b) {
  let previous = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i += 1) {
    const current = [i];
    for (let j = 1; j <= b.length; j += 1) {
      current[j] = Math.min(
        previous[j] + 1,
        current[j - 1] + 1,
        previous[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)
      );
    }
    previous = current;
  }
  return previous[b.length];
}

function suggestCommand(word) {
  const maxDistance = word.length <= 4 ? 1 : 2;
  let best = null;
  let bestDistance = Infinity;
  for (const candidate of TOP_LEVEL_COMMANDS) {
    const distance = editDistance(word.toLowerCase(), candidate);
    if (distance < bestDistance) {
      best = candidate;
      bestDistance = distance;
    }
  }
  return bestDistance <= maxDistance ? best : null;
}

// Direct mode treats the first argument as an input file. A bare word that is
// not a file is almost always a mistyped command, so report it as one instead
// of surfacing ENOENT. Arguments that look like paths keep the file error.
function unknownCommandError(word) {
  if (/[\\/.]/.test(word)) return null;
  if (existsSync(path.resolve(process.cwd(), word))) return null;
  const suggestion = suggestCommand(word);
  const error = createError(
    suggestion
      ? `Unknown command "${word}". Did you mean "${suggestion}"?`
      : `Unknown command "${word}". Run "knolo help" to list commands.`
  );
  error.exitCode = USAGE_EXIT_CODE;
  return error;
}

async function tryImport(filePath) {
  try {
    if (
      filePath.startsWith('.') ||
      filePath.startsWith('/') ||
      /^[A-Za-z]:[\\/]/.test(filePath)
    ) {
      return await import(pathToFileURL(filePath).href);
    }
    return await import(filePath);
  } catch {}
  try {
    return require(filePath);
  } catch {}
  return null;
}

function coreNamespaceReady(mod) {
  return Boolean(
    (mod?.buildPack && mod?.mountPack && mod?.query) ||
    (mod?.default?.buildPack && mod?.default?.mountPack && mod?.default?.query)
  );
}

async function loadCore() {
  let mod;
  try {
    mod = await loadCoreModule(
      [path.resolve(__dirname, '../../core/dist/index.js'), '@knolo/core'],
      coreNamespaceReady
    );
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    throw createError(
      `Could not load @knolo/core. Build packages/core first (npm run build --workspace @knolo/core). (${detail})`
    );
  }
  if (mod?.buildPack && mod?.mountPack && mod?.query) return mod;
  return mod.default;
}

function printVersion() {
  const cli = JSON.parse(
    readFileSync(path.join(__dirname, '../package.json'), 'utf8')
  );
  let coreVersion = 'unavailable';
  try {
    coreVersion = JSON.parse(
      readFileSync(require.resolve('@knolo/core/package.json'), 'utf8')
    ).version;
  } catch {
    coreVersion = 'unavailable';
  }
  console.log(`@knolo/cli ${cli.version}`);
  console.log(`@knolo/core ${coreVersion}`);
}

function printRootHelp() {
  console.log(`KnoLo CLI

Usage:
  knolo <command> [options]
  knolo <input.json> [output.knolo] [--agents ./agents] [--embeddings embeddings.json --model-id model]

Commands:
  init                    Initialize knolo.config.json and starter docs
  add <name> <path>       Add or update a local source entry, or install a Hub pack
  mount                   Pin a shared image into knolo-mcp.json
  search <query>          Search the Knolo Hub registry
  ask "<question>"        Answer from Hub excerpts with your model
  info <publisher>/<slug> Show a Hub registry pack
  outdated                Compare lockfile pins with the registry
  freshness               Audit claim/file review_by, owner, and source freshness
  drift                   Write a monthly source, claim, and pack drift report
  eval                    Run or compare a fixed evaluation question set
  login                   Store a Hub token locally
  whoami                  Show the stored Hub token prefix
  logout                  Remove the stored Hub token
  publish                 Publish a pack with a Hub Bearer token
  yank <pack>@<version>   Yank a released pack with a Hub Bearer token
  build                   Build a .knolo pack from configured sources
  query <question|EQL>    Query a V4 pack or a V5 image using its declared contract
  inspect <pack>          Inspect pack format, sections, and manifest
  migrate <pack>          Migrate a legacy pack to v4
  verify <pack>           Verify pack structure and cryptographic digests
  verify-run <run-log>    Verify a run log offline
  run                     Redact, seal, export, report, journal, or verify a run tree
  explain <receipt>       Verify and explain a query receipt
  receipt                 Export, verify, cite, journal, or report a portable receipt
  lock                    Show current and previous knolo.lock.json pins
  diff <pack-a> <pack-b>  Compare pack identities and source/chunk counts
  dev                     Watch config/sources and rebuild on change
  semantic:index          Build an embedding sidecar for a V4 pack via an Ollama endpoint
  semantic:inspect        Print a semantic sidecar summary
  semantic:validate       Check a semantic sidecar against its V4 pack and model
  v5                      Inspect, compress, decompress, and health-check a V5 Knowledge Image
  kar                     KAR evidence-set retrieval over a Committed Evidence Graph
  compose                 Compose Knowledge Images, packs, and attestations offline
  attest                  Create or verify a composition attestation
  verify-attestation      Same check as "knolo attest verify"
  cortex                  Bounded evidence retrieval with a verifiable trace
  kite                    Check a typed contract and replay its certificate
  flight                  Pack a flight-events-1 document into a V5 Knowledge Image
  skill                   Create and share a Knolo skill pack
  persona                 Build a signed persona pack and check its boundaries
  research                Package local research files into a V5 Knowledge Image
  setup                   Prepare a local index and print the hub next steps
  exchange                Offer or pull a verified Knowledge Image from a peer or relay
  icp                     Scaffold and operate an ICP-native knowledge canister

Global options:
  --debug                 Print stack traces for errors
  -h, --help              Show help
  -v, --version           Print the CLI and @knolo/core versions

Run "knolo <command> --help" for command details.`);
}

function printCommandHelp(command) {
  const help = {
    init: 'Usage: knolo init',
    add: 'Usage: knolo add <name> <path> | <publisher>/<slug>[@<version>] [--out <path>] [--force] [--json] [--registry <url>]',
    mount:
      'Usage: knolo mount add <publisher/slug@version | sha256:hex> --config <knolo-mcp.json> --policy <policy.json> [--path <image>] [--id <id>] [--agent <id>] [--audit-dir <dir>]\n       knolo mount list --config <knolo-mcp.json>\n       knolo mount remove <id> --config <knolo-mcp.json>\n\nAdds one mount beside the mounts already in the config. A digest is read from --path or the local cache and does not contact a registry. A missing publisher/slug@version runs knolo add. Bytes that do not match the pin are not written. The principal is one the policy allows for query and read. A box image uses box:reader. The image is not rebuilt.',
    search: `Usage: knolo search <query> [--format V4|V5] [--license <id>] [--official] [--agents] [--research] [--json] [--registry <url>]

${describeRegistryListPages('packs')}
--json prints the combined packs and omits nextCursor.`,
    ask: 'Usage: knolo ask "<question>" [--category <id>] [--all] [--model <name>] [--base-url <url>] [--limit <n>] [--evidence] [--hub <url>]\n\nPosts the question to Hub and sends the verified excerpts and skill instructions to an OpenAI-compatible chat endpoint. The default base URL is http://127.0.0.1:11434/v1 (Ollama). Set KNOLO_MODEL_BASE_URL and KNOLO_MODEL for another engine, including a cloud gateway such as https://api.x.ai/v1. KNOLO_MODEL_API_KEY is sent only to that endpoint.\nPass --category one or more times, or pass --all to search the entire hub. With neither, ask exits before the network call. --evidence prints skills first, then excerpts, and does not call a model. A plan limit does not call a model. --hub is the same registry override as --registry.',
    info: 'Usage: knolo info <publisher>/<slug> [--json] [--registry <url>]',
    outdated:
      'Usage: knolo outdated [--json] [--registry <url>]\n\nCompares knolo.lock.json pins with the latest releases. This contacts the registry for each pack and makes a second request for the locked manifest when versions differ. A withdrawn pin is reported as pin-yanked and a withdrawn latest release as yanked. It does not download bytes, change knolo.lock.json, or install an update.',
    freshness:
      'Usage: knolo freshness [<path-or-image>] [--as-of YYYY-MM-DD] [--expiring-within <days>] [--require-review-by] [--allow-missing-owner] [--allow-missing-source] [--fail-on-expiring] [--out <receipt.json>] [--json]\n       knolo freshness verify <receipt.json> [--pack <image.v5>] [--json]\n\nAudits claim-level and source-file freshness (review_by, owner, source) deterministically without calling a model or contacting the network.\nPass a V5 Knowledge Image (.v5 / .knolo), a source file (.md, .txt, .json), or a source folder. When omitted, reads configured sources from knolo.config.json.\nExits 0 when no error findings occur, and exits 1 when expired, invalid review_by, or required owner/source findings block the gate.\nverify recomputes the receipt digest and, when --pack is given, replays the check against the V5 image.\nA freshness receipt checks declared metadata against --as-of. It does not verify claim truth.',
    drift:
      'Usage: knolo drift [--month YYYY-MM] [--as-of YYYY-MM-DD] [--sources <dir>] [--previous <drift.json>] [--offline] [--receipts <export-dir>] [--pack <image.v5>] [--audit-dir <dir>] [--fail-on-drift] --out <dir>\n\nWrites drift.json and drift.html for changed sources, overdue claims, and newer pack versions. --offline marks registry checks as not checked. The report does not scan its own output as a source.',
    eval: 'Usage: knolo eval run --questions <file> --pack <image.v5> --out <file> [--policy <policy.json>] [--label <text>]\n       knolo eval compare --questions <file> --before <results.json> --after <results.json> --out <dir> [--judgments <file>]\n\nRuns a fixed question set against a local pack, or compares two result files. Measurements apply only to the supplied question set.',
    login:
      'Usage: knolo login [--token kno_…] [--stdin] [--registry <url>]\n\nStores the raw token locally. Hub write calls send Authorization: Bearer kno_….\nMint tokens at https://hub.knolo.dev/dashboard/tokens; login does not call POST /api/v1/tokens.',
    whoami: 'Usage: knolo whoami',
    logout: 'Usage: knolo logout',
    publish:
      'Usage: knolo publish <pack.knolo> --slug <slug> --version <version> --license <SPDX> [--publisher <handle>] [--readme <text>] [--sources <text>] [--intended-use <text>] [--category <id>] [--private] [--allow-private] [--allow-findings] [--json] [--registry <url>]\n\nA V5 image is checked locally before the account request. A finding stops the publish unless --allow-findings is set. Memory and transcripts need --allow-private. The override is printed. Uses the stored dashboard token as Authorization: Bearer kno_…. Hub issues a public Blob PUT grant; the CLI never needs PACKS_READ_WRITE_TOKEN.\nUploads go to the grant URL without the kno_ token. Complete sends the public Blob URL, then Hub verifies before release.\n--category is repeatable, from 1 to 3 of coding, math, science, news, business, security, writing, general. A new pack needs at least one. --private releases an owner-only pack on a Business or Enterprise plan. The success text omits the Blob URL.',
    yank: 'Usage: knolo yank <publisher>/<slug>@<version> [--json] [--registry <url>]\n\nUses the stored token as Authorization: Bearer kno_…. Yank is owner-only and leaves the public Blob in place.',
    build: 'Usage: knolo build',
    query:
      'Usage: knolo query <question|EQL> [--pack <path>] [--k <number>] [--receipt <file>] [--json]\n\nV4 packs accept natural-language queries. V5 images require bounded EQL such as: FROM chunk SEARCH "billing" LIMIT 5.',
    inspect: 'Usage: knolo inspect <pack.knolo>',
    migrate:
      'Usage: knolo migrate <pack.knolo> --out <new-pack.knolo> [--to 4]',
    verify: 'Usage: knolo verify <pack.knolo>',
    'verify-run':
      'Usage: knolo verify-run <run-log> [--packs <dir>] [--receipts <dir>] [--lock <knolo.lock.json>] [--answer <file>] [--expect-root <digest>] [--allow-incomplete] [--json] [--keys <file>] [--timestamp-roots <file>] [--journal <dir>] [--require-signature] [--require-anchor]\n\nChecks a knolo-runlog-v1 chain offline. It does not contact a registry. A missing receipt or pack, a digest mismatch, or an incomplete run exits non-zero. --allow-incomplete accepts a run that has no terminal entry. --expect-root compares the final entry digest. Unsigned logs still verify and are reported as unsigned. --require-signature and --require-anchor fail closed. A run log is an integrity check. It does not mean a claim is proven.',
    run: 'Usage: knolo run redact <run-log> --seq <n> --field <name> --out <dir> [--remove-local]\n       knolo run seal <run-log> --key <path> [--key-id <id>] [--anchor rfc3161 --tsa <url>]\n       knolo run export <run-log> --out <dir> [--packs <dir>] [--receipts <dir>] [--derived otel|in-toto]\n       knolo run report <export-dir> --out <report.html> [--format html|markdown]\n       knolo run report verify --report <report.html> --from <export-dir>\n       knolo run journal <run-log> --audit-dir <dir>\n       knolo run tree <run-log> --runs <dir>\n\nWrites a new redacted export and refuses to overwrite the source. Redacting an export does not erase the original local file. --remove-local removes the disclosed content from local storage. Tool names, model ids, and timestamps stay visible. Seal writes an Ed25519 checkpoint beside the log. Creating an RFC 3161 anchor is the only networked run-log operation and must be explicit. recordedAt remains local-clock time. An anchor only proves existence by the anchored time.',
    explain: 'Usage: knolo explain <receipt.json> --pack <pack.knolo>',
    receipt: `Usage: knolo receipt export <receipt-id> [--audit-dir <dir> | --config <knolo-mcp.json>] [--policy <policy.json>] [--out <file>] [--pack-ref <publisher/slug@version>] [--principal <id>] [--redact]
       knolo receipt export --all [--audit-dir <dir> | --config <knolo-mcp.json>] [--policy <policy.json>] --out <dir> [--pack-ref <publisher/slug@version>] [--principal <id>] [--redact]
       knolo receipt verify <bundle.json> --pack <image | publisher/slug@version> [--strict]
       knolo receipt cite <bundle.json> --pack <image | publisher/slug@version> [--out <file>] [--strict]
       knolo receipt cite <bundle.json> --pack <image | publisher/slug@version> --answer <file> [--receipt <bundle.json>] [--out <file>]
       knolo receipt journal verify|migrate|prune|checkpoint [--audit-dir <dir> | --config <knolo-mcp.json>]
       knolo receipt report --from <export-dir> --pack <image | publisher/slug@version> --out <report.html> [--previous <export-dir>] [--title <text>]
       knolo receipt report verify --report <report.html> --from <export-dir> --pack <image | publisher/slug@version>

Exports an openclaw-knolo-query-v1 or knolo-mcp-evidence-receipt-v1 record as a portable bundle.
With --all, walks auditDir, exports qualifying query receipts to --out <dir>, and writes manifest.json.
The bundle carries the pack pin, the principal, and the policy JSON. The image stores only the policy root.
Verify checks the bundle against a local image file or a knolo.lock.json cache entry.
cite prints a knolo-verified-answer-v1 object after that check succeeds. The object names the bundle file hash and the pack pin. It does not cover an answer sentence.
A publisher/slug@version argument is not downloaded. Receipt verify does not contact a registry.
The image is not rebuilt.
A receipt is an integrity check. It does not mean a claim is proven. SATISFIED means evidence requirements were met. This object does not decide a claim.
--redact omits the caller. New receipts keep a salted caller commitment and the record digest, so remaining fields still verify. Legacy redacted bundles without that commitment are marked legacy-redacted. --strict rejects those legacy bundles. The query text stays, because the plan is part of the proof. If the question is private, do not share the receipt.
Evidence verify checks the record digest and the image pins. It does not replay the tool, and it does not mean the outcome is true.
A failed cite prints nothing and writes nothing.
V4 receipt-v1 stays on knolo explain. This command does not add an MCP tool.`,
    lock: 'Usage: knolo lock history [publisher/slug]\n\nPrints the current pin and any previous pins kept in knolo.lock.json history.',
    diff: 'Usage: knolo diff <pack-a.knolo> <pack-b.knolo>',
    dev: 'Usage: knolo dev',
    v5: 'Usage: knolo v5 <info|health|studio|query|compress|decompress> <image.v5> [--out <file>] [--mode fast|balanced|max] [--attach-index]\n\nFor query: knolo v5 query <image.v5> <EQL> [--json] [--receipt <file>].',
    kar: 'Usage: knolo kar <evaluate|verify|explain|inspect|graph|package|produce|domain|dossier|coverage|benchmark|demo|conformance> [options]\n\nKnolo Adversarial Retrieval. Semantics are frozen at kar-1-research-1.\n\n  knolo kar evaluate --image knowledge.knolo --graph knowledge.kar.json --plan plan.json --query "..."\n  knolo kar verify   --image knowledge.knolo --graph knowledge.kar.json --plan plan.json --query "..." --result result.json\n  knolo kar explain  --result result.json\n  knolo kar inspect  --image knowledge.knolo --graph knowledge.kar.json [--plan plan.json]\n  knolo kar graph build --image knowledge.knolo --source knowledge.ceg.yaml --out knowledge.kar.json\n  knolo kar package --image knowledge.knolo --graph knowledge.kar.json --out dist/my-knowledge-kar/\n  knolo kar produce rules --image knowledge.knolo --domain domains/contracts-v4 --out proposals.json\n  knolo kar domain validate domains/contracts-v4\n  knolo kar dossier build --image knowledge.knolo --graph knowledge.kar.json --plan plan.json --query "..." --out dossier/\n  knolo kar dossier verify dossier/\n  knolo kar coverage build --image knowledge.knolo --graph knowledge.kar.json --plan plan.json --query "..." --out coverage/\n  knolo kar coverage verify coverage/\n  knolo kar benchmark annotate --packet packet.json --decisions decisions.json --out labels.json --role human --reviewer-id <id>\n  knolo kar demo\n  knolo kar conformance\n\n--json prints the machine-readable result. verify exits non-zero when the certificate does not match. Abstention is a result and exits 0. graph and package author a Committed Evidence Graph without changing retrieval. produce proposes CEG Source and does not write committed bytes. dossier packages one evaluation and fails closed when committed fields change. coverage reports met requirements, gaps, and plans that did not decide. A gap is not a false claim. benchmark labels gold without showing producer output. demo and conformance run from a knolo-core checkout.',
    compose:
      'Usage: knolo compose <create|verify|excerpt|query> [options]\n\nOffline composition of Knowledge Images, packs, KAR sidecars, Domain Packs, and bounded excerpts.\n\n  knolo compose create --members members.json --out composition/ [--host knowledge.knolo] [--availability material|digest] [--policy policy.json]\n  knolo compose verify composition/ [--require-material] [--member alias=path]\n  knolo compose excerpt --image knowledge.knolo --object <id> --out excerpt.json\n  knolo compose query --composition composition/ --eql "FROM chunk SEARCH \\"valve\\"" [--question "..."] [--json]\n\ncompositionRoot does not change a V5 state root or a KAR root. statement used means a query or evaluation ran. It does not mean SATISFIED, and it does not mean a claim is true or false. Hub attested: true is a listing flag and is not an attestation root. The CLI does not fetch Hub.',
    attest:
      'Usage: knolo attest <create|verify> [options]\n\n  knolo attest create --composition composition/composition.json --subject composition --statement mount|used|cited --out attestation.json [--sign-key key.json --principal <id> --key-id <id> --issued-at <ms> --expires-at <ms>]\n  knolo attest verify attestation.json [--composition composition.json] [--public-key key.json] [--now <ms>] [--content-only]\n\nstatement used means a query or KAR evaluation ran. It does not mean the claim is true or false. Hub attested: true is unrelated. Signing uses the supplied times. The CLI does not read the clock.',
    cortex:
      'Usage: knolo cortex <find|ask|explain|verify> [options]\n\nBounded evidence retrieval. The CLI does not call a model.\n\n  knolo cortex find <image> --question "..." [--top-k 100] --out candidates.json\n  knolo cortex ask <image> --question "..." [--graph file] [--plan plan.json] [--mode find_relevant] --out answer.cortex.json\n  knolo cortex explain answer.cortex.json\n  knolo cortex verify --image <image> --answer answer.cortex.json [--graph file]\n\nVerification recomputes the trace roots. It does not mean the answer is true. A KAR status of SATISFIED means evidence requirements were met. It does not mean a claim is proven.',
    kite: 'Usage: knolo kite <evaluate|verify> [options]\n\n  knolo kite evaluate --image <image.knolo> --contract <contract.json> --rules <rules.json> [--completeness <file>] [--changes <file>] [--bounds <file>] [--graph <file>] [--as-of YYYY-MM-DD] [--out <result.json>] [--json]\n  knolo kite verify --image <image.knolo> --contract <contract.json> --rules <rules.json> --certificate <certificate.json> [--completeness <file>] [--changes <file>] [--bounds <file>] [--graph <file>] [--as-of YYYY-MM-DD]\n\nEvaluation names unmet obligations and derives a verdict inside the declared changes. Verification recomputes that derivation. A certificate is an integrity check. It does not mean the claim is true. BOUND_EXCEEDED means the search did not finish and is not a certificate. This command ships in this package. It loads @knolo/core/kite.',
    research:
      'Usage: knolo research package --question <text> --agent <id> --out <image.knolo> --source <file> [--source <file>] [--cite <image.knolo> --trace <answer.cortex.json> [--graph <file>]] [--json]\n\nPacks local files into one V5 Knowledge Image. --agent is the host-supplied caller. --cite and --trace are both required or both omitted. --graph is required when the trace contains KAR evaluations, and it is the same file knolo cortex verify would use. A trace is verified against --cite before any write. A failed check writes nothing. When --cite is set, the image stores a digest-bound composition record for that image and does not copy its bytes. When --graph is set, the checked graph is stored. The command does not call a model and does not download an image. A packed trace is an integrity check. It does not mean a claim is proven. SATISFIED means the trace evidence requirements were met.\n\nUsage: knolo research verify <image.knolo> [--cited <file>]... [--require-material] [--json]\n\nVerifies the image roots, then re-checks a stored composition record, Cortex trace, and KAR graph with the existing verifiers. --cited supplies member bytes in member order. Without those bytes, digest mode succeeds and says the cited bytes were not supplied. --require-material fails when a member has no bytes. The command does not call a model and does not download an image. A verified trace is an integrity check. It does not mean a claim is proven. SATISFIED means evidence requirements were met.',
    flight:
      'Usage: knolo flight <ingest|verify-log> [options]\n\n  knolo flight ingest --events <events.json> --log <file> --out <image.knolo> [--json]\n  knolo flight verify-log --image <image.knolo> --log <file> [--json]\n\ningest packs a flight-events-1 document into a V5 Knowledge Image. It hashes --log and writes nothing when the hash or byte length differs. verify-log hashes --log again and compares it with the flight-log object. It writes nothing. A missing flight-log object fails closed. Neither command decodes the log. log.format is ulog, dataflash, or rosbag2. A later KAR status of SATISFIED means evidence requirements were met. It does not mean a flight was safe, legal, or compliant.',
    setup: `Usage: knolo setup [--registry <url>] [--root <dir>] [--agent <id>] [--auto-rebuild] [--reset] [--skills <path>] [--managed-skills <path>] [--memory <path>] [--transcripts <path>]

Resolves the hub the same way as the other hub commands.
Scans ~/.grok when that directory exists, plus every --root.
--root may be the parent of agent-data, or the agent-data directory itself.
Runs knolo-box init --tolerant, then knolo-box build --config.
Keeps an existing config and rebuilds it. Pass --reset to replace it.
--agent, --auto-rebuild, --root, and the scope paths merge into an existing config.
Always includes ~/.knolo/skills as a skills root.
When no skill folder is found, setup names the roots it scanned.
Pass --agent to set the caller name. Pass --auto-rebuild to rebuild on the next search.
Does not prompt. Does not install a pack or call the hub.
A missing knolo-box is printed, and setup still exits 0.
When more than one skill folder matches, pass --skills or --managed-skills.`,
    exchange: `Usage: knolo exchange <serve|offer|pull|export|import|adopt|discover|inspect|relay> --config <exchange.json>

  knolo exchange serve --config exchange.json
  knolo exchange offer <image.knolo> --to <peer> [--via <https-url>] --config exchange.json
  knolo exchange pull <offer-id> --from <peer-or-https-url> --config exchange.json
  knolo exchange export <image.knolo> --to <peer> --out <dir> --config exchange.json
  knolo exchange import <dir> --config exchange.json
  knolo exchange adopt <receipt-id> --store <file> --home <dir> --config exchange.json
  knolo exchange discover <handle> [--registry <url>]
  knolo exchange inspect <receipt-id> --home <dir> [--config exchange.json]
  knolo exchange relay --config relay.json

Pull, export, and import do not call Knolo Hub and do not write knolo.lock.json.
export writes offer.cbor and the image into a directory. import reads that
directory. Receiving an image verifies SHA-256 and the V5 state root. It does
not mount the image into a store or activate a skill. adopt opens a local
store only when policy.adopt is allow. discover reads a public publisher
advertisement and does not download pack bytes. relay stores the offer and
the image so the sender can go offline. It does not verify, mount, or adopt,
and it is not Knolo Hub. offer --via uploads to that relay instead of serve.`,
    skill: `Usage: knolo skill <init|check|pack|publish|install|search|info|list>

  knolo skill init <name> [--dir <parent>]
  knolo skill check [<dir>] [--query <text>] [--json]
  knolo skill pack [<dir>] [--out <dir>] [--json]
  knolo skill publish <pack> [--category <id>] [--registry <url>] [--json]
  knolo skill publish <pack> --hub <dir> [--json]
  knolo skill install <publisher>/<name> [--dir <path>] [--registry <url>] [--json]
  knolo skill install <name> --hub <dir> [--dir <path>] [--json]
  knolo skill install --pack <pack> [--dir <path>] [--json]
  knolo skill search <query> [--registry <url>] [--json]
  knolo skill info <publisher>/<name> [--registry <url>] [--json]
  knolo skill list [--registry <url>] [--json]

Creates a skill pack for the host agent. Knolo does not call a model.
A receipt is an integrity check. It does not mean a claim is proven.
SATISFIED means the evidence requirements were met.
publish sends the pack to https://hub.knolo.dev unless --hub names a
local directory. install checks the pin before it writes. It writes into
--dir, or into ~/.knolo/skills when --dir is omitted. A pin mismatch
writes nothing. ${describeRegistryListPages('skills')}
Search filters the combined catalog on this machine and does not send the query.
List prints every publisher/name from the pages that were read.
The hub stores packs and does not answer questions.`,
    persona: `Usage: knolo persona <init|build|verify|eval>

  knolo persona init <name> [--dir <parent>]
  knolo persona build <dir> [--out <file>] [--json]
  knolo persona verify <image> [--withdrawn <id>] [--json]
  knolo persona eval <image> --fixtures <file> [--json]

Builds a persona pack on the current V5 image.
Knolo core does not call a model. The host owns the model.
A receipt is an integrity check. It does not mean a claim is proven.
SATISFIED means the evidence requirements were met.
A KITE verdict describes the contract. It does not mean the claim is true.
verify fails when a withdrawn source id is still in the image.
An opt-out rebuild drops that file and produces a new pin.
The example adapter is examples/persona-chat.`,
    'verify-attestation':
      'Usage: knolo verify-attestation <attestation.json> [--composition composition.json] [--public-key key.json] [--keyring keyring.json] [--now <ms>] [--content-only]\n\nSame check as knolo attest verify. A bad signature exits 1 even when the content root matches. --content-only checks the content root and ignores the envelope. statement used is not a truth verdict. Hub attested: true is unrelated.',
    icp: 'Usage: knolo icp <command> [options]',
    'semantic:index':
      'Usage: knolo semantic:index --pack <path> [--out <path>] [--model <id>] [--endpoint <url>]',
    'semantic:inspect': 'Usage: knolo semantic:inspect --sidecar <path>',
    'semantic:validate':
      'Usage: knolo semantic:validate --pack <path> --sidecar <path> --model <id>',
  };
  console.log(help[command] ?? 'Unknown command.');
}

function printIcpHelp() {
  console.log(`KnoLo CLI - ICP

Usage:
  knolo icp <command> [options]

Commands:
  init <dir>                                Copy the bundled ICP canister template
  build-pack <docsDir> --out <file>         Build a lexical-only .knolo pack
  upload <packFile> --canister <name-or-id> Upload a pack with dfx canister call set_pack
  query <question> --canister <name-or-id>  Query the canister with search
  health --canister <name-or-id>            Call the canister health method
  info --canister <name-or-id>              Call the canister pack_info method
  clear --canister <name-or-id>             Clear the loaded pack (controller only)

Examples:
  knolo icp init ./icp-knowledge-canister
  knolo icp build-pack ./knowledge --out ./dist/knowledge.knolo
  knolo icp upload ./dist/knowledge.knolo --canister knolo_knowledge
  knolo icp query "alpha beta" --canister knolo_knowledge --k 5
  knolo icp health --canister knolo_knowledge
  knolo icp info --canister knolo_knowledge
  knolo icp clear --canister knolo_knowledge

Environment:
  DFX_BIN                                   Override the dfx executable path

Run "knolo icp <command> --help" for subcommand details.`);
}

function printIcpCommandHelp(command) {
  const help = {
    init: `Usage: knolo icp init <dir>

Copy the bundled ICP knowledge canister template into <dir>.

Example:
  knolo icp init ./icp-knowledge-canister`,
    'build-pack': `Usage: knolo icp build-pack <docsDir> --out <file>

Build a lexical-only .knolo pack from markdown, text, or JSON docs.

Examples:
  knolo icp build-pack ./knowledge --out ./dist/knowledge.knolo
  knolo icp build-pack ./docs --out ./packs/support.knolo`,
    upload: `Usage: knolo icp upload <packFile> --canister <name-or-id> [--label <text>]

Upload a .knolo pack through dfx canister call set_pack.

Examples:
  knolo icp upload ./dist/knowledge.knolo --canister knolo_knowledge
  knolo icp upload ./dist/knowledge.knolo --canister ux6qi-fyaaa-aaaab-qaaaq-cai --label release-2026-04-28`,
    query: `Usage: knolo icp query <question> --canister <name-or-id> [--k <number>]

Query the canister's search method directly over dfx.
--k accepts a decimal integer from 1 to 4294967295 (default: 5).

Examples:
  knolo icp query "alpha beta" --canister knolo_knowledge
  knolo icp query "billing escalation" --canister ux6qi-fyaaa-aaaab-qaaaq-cai --k 10`,
    health: `Usage: knolo icp health --canister <name-or-id>

Call the canister health query method.

Example:
  knolo icp health --canister knolo_knowledge`,
    info: `Usage: knolo icp info --canister <name-or-id>

Call the canister pack_info query method.

Example:
  knolo icp info --canister knolo_knowledge`,
    clear: `Usage: knolo icp clear --canister <name-or-id>

Clear the loaded pack. Requires a controller identity.

Example:
  knolo icp clear --canister knolo_knowledge`,
  };
  console.log(help[command] ?? 'Unknown ICP command.');
}

function parseArgv(argv) {
  const args = [...argv];
  const global = { debug: false };
  while (args[0] === '--debug') {
    global.debug = true;
    args.shift();
  }
  if (args[0] === '--help' || args[0] === '-h')
    return { global, command: 'help', commandArgs: [] };
  if (args[0] === '--version' || args[0] === '-v')
    return { global, command: 'version', commandArgs: [] };
  return { global, command: args[0] || 'help', commandArgs: args.slice(1) };
}

function readConfig(configPath = path.resolve(process.cwd(), CONFIG_FILE)) {
  if (!existsSync(configPath)) {
    throw createError(
      `Missing config file at ${path.relative(process.cwd(), configPath)}. Run "knolo init" first.`
    );
  }
  let parsed;
  try {
    parsed = JSON.parse(readFileSync(configPath, 'utf8'));
  } catch (error) {
    throw createError(`Invalid JSON in ${CONFIG_FILE}: ${error.message}`);
  }
  validateConfig(parsed);
  return parsed;
}

function validateConfig(config) {
  if (!config || typeof config !== 'object')
    throw createError(`${CONFIG_FILE} must be a JSON object.`);
  if (config.version !== 1)
    throw createError(`${CONFIG_FILE} must include "version": 1.`);
  if (!Array.isArray(config.sources))
    throw createError(`${CONFIG_FILE} must include a "sources" array.`);
  for (const [i, s] of config.sources.entries()) {
    if (!s?.name || typeof s.name !== 'string')
      throw createError(`sources[${i}].name must be a string.`);
    if (!s?.path || typeof s.path !== 'string')
      throw createError(`sources[${i}].path must be a string.`);
  }
  if (!config.output?.path || typeof config.output.path !== 'string') {
    throw createError(`${CONFIG_FILE} must include output.path.`);
  }
}

function writeConfig(config) {
  writeFileSync(
    path.resolve(process.cwd(), CONFIG_FILE),
    `${JSON.stringify(config, null, 2)}\n`
  );
}

async function cmdInit() {
  const cwd = process.cwd();
  const configPath = path.join(cwd, CONFIG_FILE);
  const docsDir = path.join(cwd, 'docs');
  const samplePath = path.join(docsDir, 'hello.md');

  if (!existsSync(configPath)) {
    writeFileSync(configPath, `${JSON.stringify(DEFAULT_CONFIG, null, 2)}\n`);
    console.log(`✔ created ${CONFIG_FILE}`);
  } else {
    console.log(`• kept existing ${CONFIG_FILE}`);
  }

  if (!existsSync(docsDir)) {
    mkdirSync(docsDir, { recursive: true });
    console.log('✔ created docs/');
  } else {
    console.log('• kept existing docs/');
  }

  const visibleEntries = readdirSync(docsDir).filter(
    (name) => !name.startsWith('.')
  );
  if (visibleEntries.length === 0 && !existsSync(samplePath)) {
    writeFileSync(
      samplePath,
      '# Hello from KnoLo\n\nThis is a starter document for KnoLo CLI demos.\n',
      'utf8'
    );
    console.log('✔ created docs/hello.md');
  } else {
    console.log('• did not create sample doc because docs/ is not empty');
  }
}

async function cmdAdd(args) {
  if (isHubAddInvocation(args)) {
    const core = await loadCore();
    return await runHubAdd(args, { core });
  }
  return await cmdAddLocal(args);
}

async function cmdAddLocal(args) {
  const [name, sourcePath] = args;
  if (!name || !sourcePath) throw createError('Usage: knolo add <name> <path>');

  const resolved = path.resolve(process.cwd(), sourcePath);
  if (!existsSync(resolved))
    throw createError(`Source path does not exist: ${sourcePath}`);

  const config = readConfig();
  const normalized =
    sourcePath.startsWith('.') || path.isAbsolute(sourcePath)
      ? sourcePath
      : `./${sourcePath}`;
  const existing = config.sources.find((s) => s.name === name);
  if (existing) {
    existing.path = normalized;
    console.log(`✔ updated source "${name}" -> ${normalized}`);
  } else {
    config.sources.push({ name, path: normalized });
    console.log(`✔ added source "${name}" -> ${normalized}`);
  }
  writeConfig(config);
  console.log(`✔ wrote ${CONFIG_FILE}`);
}

function resolveIcpTemplateDir() {
  for (const candidate of ICP_TEMPLATE_CANDIDATES) {
    if (existsSync(candidate) && statSync(candidate).isDirectory())
      return candidate;
  }
  throw createError(
    'Bundled ICP template not found. Reinstall @knolo/cli or run from the Knolo repo checkout.'
  );
}

function ensureDirectoryMissingOrEmpty(targetDir) {
  if (!existsSync(targetDir)) return;
  const stats = statSync(targetDir);
  if (!stats.isDirectory())
    throw createError(
      `Target path already exists and is not a directory: ${targetDir}`
    );
  const visibleEntries = readdirSync(targetDir);
  if (visibleEntries.length > 0) {
    throw createError(`Target directory is not empty: ${targetDir}`);
  }
}

function copyDirectoryContents(sourceDir, targetDir) {
  mkdirSync(targetDir, { recursive: true });
  const entries = readdirSync(sourceDir, { withFileTypes: true }).sort((a, b) =>
    a.name.localeCompare(b.name)
  );
  for (const entry of entries) {
    const sourcePath = path.join(sourceDir, entry.name);
    const targetPath = path.join(targetDir, entry.name);
    if (entry.isSymbolicLink()) continue;
    if (entry.isDirectory()) {
      copyDirectoryContents(sourcePath, targetPath);
      continue;
    }
    if (!entry.isFile()) continue;
    mkdirSync(path.dirname(targetPath), { recursive: true });
    copyFileSync(sourcePath, targetPath);
    chmodSync(targetPath, statSync(sourcePath).mode);
  }
}

function parseFlagArgs(args, { booleanFlags = [] } = {}) {
  const positional = [];
  const flags = {};
  const booleanSet = new Set(booleanFlags);

  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (!arg.startsWith('--')) {
      positional.push(arg);
      continue;
    }

    const name = arg.slice(2);
    if (!name) throw createError(`Unexpected flag: ${arg}`);
    if (booleanSet.has(name)) {
      flags[name] = true;
      continue;
    }

    const value = args[i + 1];
    if (value === undefined || value.startsWith('--')) {
      throw createError(`Missing value for ${arg}`);
    }
    flags[name] = value;
    i += 1;
  }

  return { positional, flags };
}

function parseIcpTopK(value) {
  const text = value.trim();
  const topK = Number(text);
  // The canister's search method takes a Candid nat32.
  if (!/^\+?\d+$/.test(text) || topK < 1 || topK > 0xffffffff) {
    throw createError('--k must be a positive integer from 1 to 4294967295.');
  }
  return topK;
}

function renderDidNat8Vec(bytes) {
  return bytes.length
    ? ` ${Array.from(bytes, (value) => `${value}`).join('; ')} `
    : '';
}

function withArgumentFile(prefix, contents, run) {
  const tempDir = mkdtempSync(path.join(tmpdir(), prefix));
  const argumentFile = path.join(tempDir, 'args.did');
  try {
    writeFileSync(argumentFile, contents, 'utf8');
    return run(argumentFile);
  } finally {
    rmSync(tempDir, { recursive: true, force: true });
  }
}

function runDfx(args, { cwd = process.cwd() } = {}) {
  const dfxBin = process.env.DFX_BIN || 'dfx';
  const env = { ...process.env };
  if (env.TERM === 'dumb') env.TERM = 'xterm-256color';

  try {
    const output = execFileSync(dfxBin, args, {
      cwd,
      encoding: 'utf8',
      env,
    });
    if (output) process.stdout.write(output);
    return output;
  } catch (error) {
    if (error?.status === 0) {
      const recovered = typeof error?.stdout === 'string' ? error.stdout : '';
      if (recovered) process.stdout.write(recovered);
      return recovered;
    }
    const stderr = typeof error?.stderr === 'string' ? error.stderr.trim() : '';
    const stdout = typeof error?.stdout === 'string' ? error.stdout.trim() : '';
    const detail = stderr || stdout || error?.message || 'dfx command failed';
    throw createError(detail);
  }
}

async function walkDir(dir) {
  const out = [];
  const entries = await fs.readdir(dir, { withFileTypes: true });

  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isSymbolicLink()) continue;
    if (entry.isDirectory()) {
      if (SKIP_DIRS.has(entry.name)) continue;
      out.push(...(await walkDir(full)));
    } else if (
      entry.isFile() &&
      SUPPORTED_EXTENSIONS.has(path.extname(entry.name).toLowerCase())
    ) {
      out.push(full);
    }
  }
  return out;
}

async function collectSourceFiles(sources) {
  const files = [];
  for (const source of sources) {
    const resolved = path.resolve(process.cwd(), source.path);
    if (!existsSync(resolved))
      throw createError(
        `Configured source "${source.name}" not found at ${source.path}.`
      );
    const stats = await fs.lstat(resolved);
    if (stats.isSymbolicLink()) continue;
    if (stats.isFile()) {
      if (SUPPORTED_EXTENSIONS.has(path.extname(resolved).toLowerCase())) {
        files.push({ sourceName: source.name, absolutePath: resolved });
      }
    } else if (stats.isDirectory()) {
      for (const file of await walkDir(resolved))
        files.push({ sourceName: source.name, absolutePath: file });
    } else {
      throw createError(
        `Configured source "${source.name}" must be a file or directory.`
      );
    }
  }
  return files;
}

async function buildFromConfig(core, { silent = false } = {}) {
  const start = Date.now();
  const config = readConfig();
  const files = await collectSourceFiles(config.sources);
  const leftOut = await describeLeftOut(config.sources.map((s) => s.path));
  if (files.length === 0) throw noSupportedFilesError(leftOut);

  const { docs, skipped } = buildDocsFromFiles(files, process.cwd());

  const bytes = await core.buildPack(docs);
  const outPath = path.resolve(process.cwd(), config.output.path);
  mkdirSync(path.dirname(outPath), { recursive: true });
  writeFileSync(outPath, Buffer.from(bytes));

  if (!silent) {
    for (const rel of skipped) console.log(`• skipped empty file ${rel}`);
    printLeftOut(leftOut);
    console.log(`✔ indexed ${docs.length} files`);
    console.log(`✔ wrote ${path.relative(process.cwd(), outPath)}`);
    console.log(`✔ build completed in ${Date.now() - start}ms`);
  }
  return { config, outPath };
}

async function cmdBuild(core) {
  await buildFromConfig(core);
}

/** Files that walkDir() passes over, as a map of path to kind. */
async function findLeftOut(dir, leftOut) {
  if (!(await fs.lstat(dir)).isDirectory()) return;
  for (const entry of await fs.readdir(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    const extension = path.extname(entry.name).toLowerCase();
    if (entry.isSymbolicLink()) leftOut.set(full, 'symbolic link');
    else if (entry.isDirectory()) {
      if (!SKIP_DIRS.has(entry.name)) await findLeftOut(full, leftOut);
    } else if (
      !SUPPORTED_EXTENSIONS.has(extension) &&
      !entry.name.startsWith('.')
    ) {
      leftOut.set(full, extension || 'without extension');
    }
  }
}

/** "4 left out: 3 .mdx, 1 .html", or an empty text when there are none. */
async function describeLeftOut(paths) {
  const leftOut = new Map();
  for (const item of paths)
    await findLeftOut(path.resolve(process.cwd(), item), leftOut);
  if (leftOut.size === 0) return '';
  const counts = new Map();
  for (const kind of leftOut.values())
    counts.set(kind, (counts.get(kind) ?? 0) + 1);
  const kinds = [...counts]
    .sort(([a, m], [b, n]) => n - m || (a < b ? -1 : 1))
    .map(([kind, count]) => `${count} ${kind}`);
  const shown = kinds.length > 5 ? [...kinds.slice(0, 5), '…'] : kinds;
  return `${leftOut.size} left out: ${shown.join(', ')}`;
}

function noSupportedFilesError(leftOut) {
  return createError(
    `No supported files found (.md, .txt, .json).${leftOut && ` ${leftOut}.`}`
  );
}

function printLeftOut(leftOut) {
  if (leftOut) console.log(`• ${leftOut} (Knolo reads .md, .txt, and .json)`);
}

async function collectNamedFiles(sourceName, inputPath) {
  const resolved = path.resolve(process.cwd(), inputPath);
  if (!existsSync(resolved))
    throw createError(`Source path not found: ${inputPath}`);

  const stats = await fs.lstat(resolved);
  if (stats.isSymbolicLink()) return [];
  if (stats.isFile()) {
    if (!SUPPORTED_EXTENSIONS.has(path.extname(resolved).toLowerCase())) {
      throw createError(
        `Unsupported file type for ${inputPath}. Expected .md, .txt, or .json.`
      );
    }
    return [{ sourceName, absolutePath: resolved }];
  }
  if (!stats.isDirectory())
    throw createError(`Source path must be a file or directory: ${inputPath}`);

  return (await walkDir(resolved)).map((absolutePath) => ({
    sourceName,
    absolutePath,
  }));
}

// buildPack rejects a doc whose text is empty or only whitespace, so an empty
// placeholder file must not reach it. Skip those files and name them.
function buildDocsFromFiles(files, rootDir) {
  const docs = [];
  const skipped = [];
  // Input order assigns block IDs and breaks ranking ties. Compare the
  // serialized relative paths once per build, independent of OS and locale.
  const ordered = files.map((file) => {
    const rel = path.relative(rootDir, file.absolutePath).replace(/\\/g, '/');
    return { file, rel, key: Buffer.from(rel, 'utf8') };
  });
  ordered.sort((a, b) => Buffer.compare(a.key, b.key));
  for (const { file, rel } of ordered) {
    const text = readFileSync(file.absolutePath, 'utf8');
    if (!text.trim()) {
      skipped.push(rel);
      continue;
    }
    docs.push({
      id: rel,
      heading: path.basename(rel),
      namespace: file.sourceName,
      text,
    });
  }
  if (docs.length === 0) {
    throw createError(
      `Every supported file is empty (${skipped.join(', ')}). Add text to at least one .md, .txt, or .json file.`
    );
  }
  return { docs, skipped };
}

async function cmdIcpInit(args) {
  const [targetDir] = args;
  if (!targetDir) throw createError('Usage: knolo icp init <dir>');

  const templateDir = resolveIcpTemplateDir();
  const resolvedTarget = path.resolve(process.cwd(), targetDir);
  ensureDirectoryMissingOrEmpty(resolvedTarget);
  mkdirSync(resolvedTarget, { recursive: true });
  copyDirectoryContents(templateDir, resolvedTarget);

  const relativeTarget = path.relative(process.cwd(), resolvedTarget) || '.';
  console.log(`✔ created ${relativeTarget}`);
  console.log('Next steps:');
  console.log(`  cd ${relativeTarget}`);
  console.log('  dfx start --background');
  console.log('  dfx deploy');
  console.log(
    '  knolo icp build-pack ./knowledge --out ./dist/knowledge.knolo'
  );
  console.log(
    '  knolo icp upload ./dist/knowledge.knolo --canister knolo_knowledge'
  );
  console.log('  knolo icp query "alpha beta" --canister knolo_knowledge');
}

async function cmdIcpBuildPack(core, args) {
  const { positional, flags } = parseFlagArgs(args);
  const docsDir = positional[0];
  if (!docsDir || !flags.out) {
    throw createError('Usage: knolo icp build-pack <docsDir> --out <file>');
  }

  const resolvedInput = path.resolve(process.cwd(), docsDir);
  const files = await collectNamedFiles('docs', docsDir);
  const leftOut = await describeLeftOut([docsDir]);
  if (!files.length) throw noSupportedFilesError(leftOut);

  const rootDir = statSync(resolvedInput).isDirectory()
    ? resolvedInput
    : path.dirname(resolvedInput);
  const { docs, skipped } = buildDocsFromFiles(files, rootDir);
  const bytes = await core.buildPack(docs, { format: 3 });
  const outPath = path.resolve(process.cwd(), flags.out);

  mkdirSync(path.dirname(outPath), { recursive: true });
  writeFileSync(outPath, Buffer.from(bytes));

  for (const rel of skipped) console.log(`• skipped empty file ${rel}`);
  printLeftOut(leftOut);
  console.log(`✔ indexed ${docs.length} files`);
  console.log(`✔ wrote ${path.relative(process.cwd(), outPath)}`);
  console.log('✔ lexical-only pack build completed');
}

function defaultPackLabel(packPath) {
  return path.basename(packPath, path.extname(packPath)) || 'knowledge-pack';
}

async function cmdIcpUpload(args) {
  const { positional, flags } = parseFlagArgs(args);
  const packFile = positional[0];
  if (!packFile || !flags.canister) {
    throw createError(
      'Usage: knolo icp upload <packFile> --canister <name-or-id> [--label <text>]'
    );
  }

  const packPath = path.resolve(process.cwd(), packFile);
  if (!existsSync(packPath))
    throw createError(
      `Pack file not found at ${path.relative(process.cwd(), packPath)}.`
    );

  const label = flags.label || defaultPackLabel(packPath);
  const bytes = readFileSync(packPath);
  const didArgs = `(vec {${renderDidNat8Vec(bytes)}}, ${JSON.stringify(label)})\n`;

  withArgumentFile('knolo-icp-upload-', didArgs, (argumentFile) =>
    runDfx(
      [
        'canister',
        'call',
        flags.canister,
        'set_pack',
        '--argument-file',
        argumentFile,
        '--output',
        'json',
      ],
      { cwd: process.cwd() }
    )
  );
}

async function cmdIcpQuery(args) {
  const { positional, flags } = parseFlagArgs(args);
  const question = positional.join(' ').trim();
  if (!question || !flags.canister) {
    throw createError(
      'Usage: knolo icp query <question> --canister <name-or-id> [--k <number>]'
    );
  }

  const topK = flags.k === undefined ? 5 : parseIcpTopK(flags.k);
  const didArgs = `(${JSON.stringify(question)}, ${topK} : nat32)\n`;

  withArgumentFile('knolo-icp-query-', didArgs, (argumentFile) =>
    runDfx(
      [
        'canister',
        'call',
        flags.canister,
        'search',
        '--query',
        '--argument-file',
        argumentFile,
        '--output',
        'json',
      ],
      { cwd: process.cwd() }
    )
  );
}

async function cmdIcpHealth(args) {
  const { flags } = parseFlagArgs(args);
  if (!flags.canister)
    throw createError('Usage: knolo icp health --canister <name-or-id>');
  runDfx(
    [
      'canister',
      'call',
      flags.canister,
      'health',
      '--query',
      '--output',
      'json',
    ],
    {
      cwd: process.cwd(),
    }
  );
}

async function cmdIcpInfo(args) {
  const { flags } = parseFlagArgs(args);
  if (!flags.canister)
    throw createError('Usage: knolo icp info --canister <name-or-id>');
  runDfx(
    [
      'canister',
      'call',
      flags.canister,
      'pack_info',
      '--query',
      '--output',
      'json',
    ],
    {
      cwd: process.cwd(),
    }
  );
}

async function cmdIcpClear(args) {
  const { flags } = parseFlagArgs(args);
  if (!flags.canister)
    throw createError('Usage: knolo icp clear --canister <name-or-id>');
  runDfx(
    ['canister', 'call', flags.canister, 'clear_pack', '--output', 'json'],
    {
      cwd: process.cwd(),
    }
  );
}

async function cmdIcp(args) {
  const [subcommand, ...rest] = args;
  if (!subcommand) return printIcpHelp();
  if (!ICP_SUBCOMMANDS.has(subcommand))
    throw createError(`Unknown ICP command: ${subcommand}`);
  if (rest.includes('--help') || rest.includes('-h'))
    return printIcpCommandHelp(subcommand);

  if (subcommand === 'init') return await cmdIcpInit(rest);
  if (subcommand === 'upload') return await cmdIcpUpload(rest);
  if (subcommand === 'query') return await cmdIcpQuery(rest);
  if (subcommand === 'health') return await cmdIcpHealth(rest);
  if (subcommand === 'info') return await cmdIcpInfo(rest);
  if (subcommand === 'clear') return await cmdIcpClear(rest);
  if (subcommand === 'build-pack') {
    const core = await loadCore();
    return await cmdIcpBuildPack(core, rest);
  }
}

function parseQueryArgs(args) {
  const opts = { json: false };
  const positional = [];
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === '--json') opts.json = true;
    else if (arg === '--pack' || arg === '--k' || arg === '--receipt') {
      const value = args[++i];
      if (!value || value.startsWith('--'))
        throw createError(`Missing value for ${arg}`);
      opts[arg.slice(2)] = value;
    } else if (arg.startsWith('--'))
      throw createError(`Unknown flag for query: ${arg}`);
    else positional.push(arg);
  }
  return { positional, opts };
}

function querySnippet(text) {
  const normalized = text.replace(/\s+/gu, ' ');
  const limit = 200;
  // Keep the UTF-16 budget without splitting a surrogate pair at the cutoff.
  const splitPair = normalized.codePointAt(limit - 1) > 0xffff;
  return normalized.slice(0, splitPair ? limit - 1 : limit);
}

async function cmdQuery(core, args) {
  const { positional, opts } = parseQueryArgs(args);
  const question = positional.join(' ').trim();
  if (!question)
    throw createError(
      'Usage: knolo query <question> [--pack <path>] [--k <number>] [--json]'
    );

  const config = existsSync(path.resolve(process.cwd(), CONFIG_FILE))
    ? readConfig()
    : DEFAULT_CONFIG;
  const packPath = path.resolve(process.cwd(), opts.pack || config.output.path);
  if (!existsSync(packPath))
    throw createError(
      `Pack file not found at ${path.relative(process.cwd(), packPath)}.`
    );

  const topK =
    opts.k !== undefined ? Number(opts.k) : (config.query?.topK ?? 5);
  if (!Number.isInteger(topK) || topK <= 0)
    throw createError('--k must be a positive integer.');

  const packBuffer = readFileSync(packPath);
  const bytes = Uint8Array.from(packBuffer);
  if (core.isKnowledgeImageV5?.(bytes)) {
    if (opts.k !== undefined)
      throw createError(
        'V5 queries use EQL LIMIT. Put LIMIT in the query instead of --k.'
      );
    return await cmdQueryV5(core, bytes, packPath, question, opts);
  }
  const kb = await mountPackFromBytes(core, bytes);
  const receiptResult =
    opts.receipt && core.queryWithReceipt
      ? core.queryWithReceipt(kb, question, { topK })
      : null;
  if (receiptResult && opts.receipt) {
    writeFileSync(
      path.resolve(process.cwd(), opts.receipt),
      `${JSON.stringify(receiptResult.receipt, null, 2)}\n`
    );
  }
  const rawHits = receiptResult?.hits ?? core.query(kb, question, { topK });
  const hits = rawHits.map((hit) => ({
    title: kb.headings?.[hit.blockId] || hit.source || `Block ${hit.blockId}`,
    source: hit.source || kb.docIds?.[hit.blockId] || 'unknown',
    score: Number(hit.score.toFixed(4)),
    snippet: querySnippet(hit.text),
  }));

  if (opts.json) {
    const patch = core.makeContextPatch(
      hits.map((h, i) => ({
        blockId: i,
        score: h.score,
        text: h.snippet,
        source: h.source,
      })),
      { budget: 'small' }
    );
    console.log(
      JSON.stringify(
        {
          question,
          packPath,
          topK,
          hits,
          receipt: receiptResult?.receipt,
          contextPatch: patch,
        },
        null,
        2
      )
    );
    return;
  }

  if (!hits.length) {
    console.log('No hits found.');
    return;
  }
  console.log(`Top ${hits.length} hit(s):`);
  hits.forEach((hit, i) => {
    console.log(`\n${i + 1}. ${hit.title}`);
    console.log(`   source: ${hit.source}`);
    console.log(`   score: ${hit.score}`);
    console.log(`   snippet: ${hit.snippet}`);
  });
}

async function cmdQueryV5(core, bytes, imagePath, expression, opts) {
  const image = core.mountKnowledgeImageV5(bytes);
  const result = core.queryKnowledgeImageV5(image, expression);
  if (opts.receipt) {
    writeFileSync(
      path.resolve(process.cwd(), opts.receipt),
      `${JSON.stringify(result, null, 2)}\n`
    );
  }
  const objects = new Map(image.objects.map((object) => [object.id, object]));
  const hits = result.hits.map((hit) => {
    const object = objects.get(hit.objectId);
    const text = object
      ? querySnippet(new TextDecoder().decode(object.bytes))
      : '';
    const metadata = object?.meta ?? {};
    const source =
      typeof metadata.source === 'string'
        ? metadata.source
        : typeof metadata.docId === 'string'
          ? metadata.docId
          : hit.objectId;
    return {
      objectId: hit.objectId,
      kind: hit.kind,
      source,
      snippet: text,
      joinedObjectIds: hit.joinedObjectIds,
    };
  });
  const payload = {
    contract: 'v5-knowledge-image',
    query: expression,
    imagePath,
    stateRoot: result.stateRoot,
    planRoot: result.planRoot,
    resultRoot: result.resultRoot,
    plan: result.plan,
    hits,
    queryResult: result,
  };
  if (opts.json) {
    console.log(JSON.stringify(payload, null, 2));
    return;
  }
  if (!hits.length) {
    console.log('No V5 hits found.');
    return;
  }
  console.log(`V5 query returned ${hits.length} hit(s):`);
  hits.forEach((hit, index) => {
    console.log(`\n${index + 1}. ${hit.kind} ${hit.objectId}`);
    console.log(`   source: ${hit.source}`);
    console.log(`   snippet: ${hit.snippet}`);
  });
}

function parsePackCommandArgs(args, command) {
  const positional = [];
  const flags = {};
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === '--out' || arg === '--to' || arg === '--pack')
      flags[arg.slice(2)] = args[++i];
    else if (arg.startsWith('--'))
      throw createError(`Unknown flag for ${command}: ${arg}`);
    else positional.push(arg);
  }
  return { positional, flags };
}

async function cmdInspect(core, args) {
  const { positional } = parsePackCommandArgs(args, 'inspect');
  const packPath = path.resolve(
    process.cwd(),
    positional[0] || 'dist/knowledge.knolo'
  );
  if (!existsSync(packPath))
    throw createError(
      `Pack file not found at ${path.relative(process.cwd(), packPath)}.`
    );
  const bytes = Uint8Array.from(readFileSync(packPath));
  if (core.isKnowledgeImageV5?.(bytes)) {
    const image = core.mountKnowledgeImageV5(bytes);
    console.log(
      JSON.stringify(
        {
          format: 'v5-knowledge-image',
          version: 5,
          stateRoot: image.stateRoot,
          commitDigest: image.commitDigest,
          objects: image.objects.length,
          events: image.events.length,
        },
        null,
        2
      )
    );
    return;
  }
  const pack = await mountPackFromBytes(core, bytes);
  const result = {
    format:
      pack.meta?.format ||
      (pack.meta?.version === 4 ? 'v4' : `v${pack.meta?.version ?? 'unknown'}`),
    version: pack.meta?.version,
    stats: pack.meta?.stats,
    blocks: pack.blocks.length,
    semantic: Boolean(pack.semantic),
    claims: Boolean(pack.claimGraph),
  };
  if (core.isPackV4?.(bytes.buffer))
    result.container = core.inspectPackV4(bytes.buffer);
  console.log(JSON.stringify(result, null, 2));
}

async function cmdVerify(core, args) {
  const { positional } = parsePackCommandArgs(args, 'verify');
  const packPath = path.resolve(
    process.cwd(),
    positional[0] || 'dist/knowledge.knolo'
  );
  if (!existsSync(packPath))
    throw createError(
      `Pack file not found at ${path.relative(process.cwd(), packPath)}.`
    );
  const bytes = Uint8Array.from(readFileSync(packPath));
  if (core.isKnowledgeImageV5?.(bytes)) {
    const verification = core.verifyKnowledgeImageV5(bytes);
    console.log(
      JSON.stringify(
        {
          verified: verification.valid,
          format: 'v5-knowledge-image',
          version: 5,
          stateRoot: verification.stateRoot,
          commitDigest: verification.commitDigest,
        },
        null,
        2
      )
    );
    return;
  }
  const pack = await mountPackFromBytes(core, bytes);
  console.log(
    JSON.stringify(
      {
        verified: true,
        format:
          pack.meta?.format ||
          (pack.meta?.version === 4 ? 'v4' : `v${pack.meta?.version}`),
        blocks: pack.blocks.length,
        terms: pack.meta?.stats?.terms ?? pack.lexicon.size,
      },
      null,
      2
    )
  );
}

async function cmdMigrate(core, args) {
  const { positional, flags } = parsePackCommandArgs(args, 'migrate');
  const input = positional[0];
  if (!input || !flags.out)
    throw createError(
      'Usage: knolo migrate <pack.knolo> --out <new-pack.knolo> --to 4'
    );
  if (String(flags.to || '4') !== '4')
    throw createError('Only migration to format 4 is currently supported.');
  const inputPath = path.resolve(process.cwd(), input);
  if (!existsSync(inputPath))
    throw createError(
      `Pack file not found at ${path.relative(process.cwd(), inputPath)}.`
    );
  const bytes = Uint8Array.from(readFileSync(inputPath));
  const pack = await mountPackFromBytes(core, bytes);
  if (core.isPackV4?.(bytes.buffer))
    throw createError('Input pack is already v4.');
  const docs = pack.blocks.map((text, i) => ({
    id: pack.docIds?.[i] ?? undefined,
    heading: pack.headings?.[i] ?? undefined,
    namespace: pack.namespaces?.[i] ?? undefined,
    text,
  }));
  const migrated = core.serializePackV4(pack, docs);
  const outPath = path.resolve(process.cwd(), flags.out);
  mkdirSync(path.dirname(outPath), { recursive: true });
  writeFileSync(outPath, Buffer.from(migrated));
  console.log(
    `✔ migrated ${path.relative(process.cwd(), inputPath)} to ${path.relative(process.cwd(), outPath)}`
  );
}

async function cmdExplain(core, args) {
  const { positional, flags } = parsePackCommandArgs(args, 'explain');
  const receiptPath = positional[0];
  if (!receiptPath || (!flags.out && !flags.pack))
    throw createError(
      'Usage: knolo explain <receipt.json> --pack <pack.knolo|image.v5>'
    );
  const packPath = path.resolve(process.cwd(), flags.pack);
  const receipt = JSON.parse(
    readFileSync(path.resolve(process.cwd(), receiptPath), 'utf8')
  );
  const bytes = Uint8Array.from(readFileSync(packPath));
  if (core.isKnowledgeImageV5?.(bytes)) {
    core.verifyKnowledgeQueryResultV5(bytes, receipt);
    const image = core.mountKnowledgeImageV5(bytes);
    const objects = new Map(image.objects.map((object) => [object.id, object]));
    console.log(
      JSON.stringify(
        {
          verified: true,
          contract: 'v5-knowledge-image',
          query: receipt.plan,
          stateRoot: receipt.stateRoot,
          planRoot: receipt.planRoot,
          resultRoot: receipt.resultRoot,
          hits: receipt.hits.map((hit) => {
            const object = objects.get(hit.objectId);
            return {
              objectId: hit.objectId,
              kind: hit.kind,
              source:
                typeof object?.meta?.source === 'string'
                  ? object.meta.source
                  : typeof object?.meta?.docId === 'string'
                    ? object.meta.docId
                    : undefined,
            };
          }),
        },
        null,
        2
      )
    );
    return;
  }
  const pack = await mountPackFromBytes(core, bytes);
  core.verifyReceipt(receipt, pack);
  console.log(
    JSON.stringify(
      {
        verified: true,
        decision: receipt.decision,
        answerability: receipt.answerability,
        reasons: receipt.reasons,
        query: receipt.normalizedQuery,
        hits: receipt.hits.map((hit) => ({
          blockId: hit.blockId,
          score: hit.score,
          source: hit.source,
          spans: hit.spans,
        })),
      },
      null,
      2
    )
  );
}

async function cmdDiff(core, args) {
  const { positional } = parsePackCommandArgs(args, 'diff');
  if (positional.length < 2)
    throw createError('Usage: knolo diff <pack-a.knolo> <pack-b.knolo>');
  const load = async (file) => {
    const bytes = Uint8Array.from(
      readFileSync(path.resolve(process.cwd(), file))
    );
    return { bytes, pack: await mountPackFromBytes(core, bytes) };
  };
  const a = await load(positional[0]);
  const b = await load(positional[1]);
  const aDigest = core.packDigest(a.pack);
  const bDigest = core.packDigest(b.pack);
  const aSources = new Set(a.pack.docIds?.filter(Boolean) ?? []);
  const bSources = new Set(b.pack.docIds?.filter(Boolean) ?? []);
  console.log(
    JSON.stringify(
      {
        equal: aDigest === bDigest,
        a: {
          packDigest: aDigest,
          blocks: a.pack.blocks.length,
          terms: a.pack.lexicon.size,
        },
        b: {
          packDigest: bDigest,
          blocks: b.pack.blocks.length,
          terms: b.pack.lexicon.size,
        },
        addedSources: [...bSources].filter((id) => !aSources.has(id)).sort(),
        removedSources: [...aSources].filter((id) => !bSources.has(id)).sort(),
      },
      null,
      2
    )
  );
}

function parseV5Args(args, subcommand) {
  const positional = [];
  const flags = {};
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === '--attach-index') flags.attachIndex = true;
    else if (arg === '--json') flags.json = true;
    else if (subcommand === 'compress' && arg === '--index')
      throw createError(
        'v5 compress does not take --index. Use --attach-index to attach a query index.'
      );
    else if (
      arg === '--receipt' ||
      arg === '--image' ||
      arg === '--index' ||
      arg === '--history' ||
      arg === '--run' ||
      arg === '--replay' ||
      arg === '--out' ||
      arg === '--mode'
    ) {
      const value = args[++i];
      if (!value || value.startsWith('--'))
        throw createError(`Missing value for ${arg}`);
      flags[arg.slice(2)] = value;
    } else if (arg.startsWith('--'))
      throw createError(`Unknown flag for v5: ${arg}`);
    else positional.push(arg);
  }
  return { positional, flags };
}

async function cmdV5(core, args) {
  const subcommand = args[0] || 'info';
  const subcommands = [
    'info',
    'health',
    'studio',
    'query',
    'compress',
    'decompress',
  ];
  if (!subcommands.includes(subcommand))
    throw createError(`Unknown V5 command: ${subcommand}`);
  const { positional, flags } = parseV5Args(
    args.slice(subcommands.includes(args[0]) ? 1 : 0),
    subcommand
  );
  if (subcommand === 'query') {
    const imagePath = path.resolve(
      process.cwd(),
      flags.image || positional[0] || 'dist/knowledge.v5'
    );
    if (!existsSync(imagePath))
      throw createError(
        `V5 image file not found at ${path.relative(process.cwd(), imagePath)}.`
      );
    const expression = (flags.image ? positional : positional.slice(1))
      .join(' ')
      .trim();
    if (!expression)
      throw createError(
        'Usage: knolo v5 query <image.v5> <EQL> [--json] [--receipt <file>]'
      );
    const bytes = Uint8Array.from(readFileSync(imagePath));
    if (!core.isKnowledgeImageV5?.(bytes))
      throw createError('V5 query requires a V5 Knowledge Image input.');
    return await cmdQueryV5(core, bytes, imagePath, expression, flags);
  }
  const imagePath = path.resolve(
    process.cwd(),
    flags.image || positional[0] || 'dist/knowledge.v5'
  );
  if (!existsSync(imagePath))
    throw createError(
      `V5 image file not found at ${path.relative(process.cwd(), imagePath)}.`
    );
  if (subcommand === 'compress' || subcommand === 'decompress') {
    if (subcommand === 'compress' && 'index' in flags)
      throw createError(
        'v5 compress does not take --index. Use --attach-index to attach a query index.'
      );
    if (!flags.out)
      throw createError(
        `Usage: knolo v5 ${subcommand} <image.v5> --out <file>${subcommand === 'compress' ? ' [--mode fast|balanced|max] [--attach-index]' : ''}`
      );
    const input = Uint8Array.from(readFileSync(imagePath));
    const result =
      subcommand === 'compress'
        ? core.compressKnowledgeImageV5(input, {
            mode: flags.mode,
            index: flags.attachIndex,
          })
        : core.compressKnowledgeImageV5(input, {
            objects: false,
            events: false,
          });
    const outPath = path.resolve(process.cwd(), flags.out);
    mkdirSync(path.dirname(outPath), { recursive: true });
    writeFileSync(outPath, Buffer.from(result.bytes));
    const before = input.length;
    console.log(
      JSON.stringify(
        {
          operation: subcommand,
          input: path.relative(process.cwd(), imagePath),
          output: path.relative(process.cwd(), outPath),
          inputBytes: before,
          outputBytes: result.bytes.length,
          reduction: before ? 1 - result.bytes.length / before : 0,
          stateRoot: result.stateRoot,
          commitDigest: result.commitDigest,
        },
        null,
        2
      )
    );
    return;
  }
  const readOptional = (file, decode) =>
    file
      ? decode(Uint8Array.from(readFileSync(path.resolve(process.cwd(), file))))
      : undefined;
  const input = {
    image: Uint8Array.from(readFileSync(imagePath)),
    ...(flags.index
      ? {
          queryIndex: readOptional(
            flags.index,
            core.deserializeKnowledgeQueryIndexV1
          ),
        }
      : {}),
    ...(flags.history
      ? {
          queryHistory: readOptional(
            flags.history,
            core.deserializeKnowledgeQueryHistoryV1
          ),
        }
      : {}),
    ...(flags.run
      ? { run: readOptional(flags.run, core.deserializeKnowledgeRunV1) }
      : {}),
    ...(flags.replay
      ? {
          replayState: readOptional(
            flags.replay,
            core.deserializeKnowledgeSyncReplayStateV1
          ),
        }
      : {}),
  };
  if (subcommand === 'studio') {
    console.log(
      JSON.stringify(core.inspectKnowledgeStudioManagementV5(input), null, 2)
    );
    return;
  }
  const diagnostics = core.inspectKnowledgeRuntimeV5(input);
  if (subcommand === 'health')
    console.log(JSON.stringify({ healthy: true, ...diagnostics }, null, 2));
  else console.log(JSON.stringify(diagnostics, null, 2));
}

function parseKeyValueArgs(args) {
  const out = {};
  for (let i = 0; i < args.length; i++) {
    const key = args[i];
    if (!key.startsWith('--')) throw createError(`Unexpected argument: ${key}`);
    out[key.slice(2)] = args[++i];
  }
  return out;
}

async function loadOllamaProvider() {
  const mod = await tryImport(
    path.resolve(__dirname, '../../semantic-ollama/dist/index.js')
  );
  if (mod?.OllamaEmbeddingProvider) return mod.OllamaEmbeddingProvider;
  const pkg = await tryImport('@knolo/semantic-ollama');
  if (pkg?.OllamaEmbeddingProvider) return pkg.OllamaEmbeddingProvider;
  throw createError(
    'Could not load @knolo/semantic-ollama. Build packages/semantic-ollama first.'
  );
}

async function cmdSemanticIndex(core, args) {
  const flags = parseKeyValueArgs(args);
  const packPath = path.resolve(
    process.cwd(),
    flags.pack || 'dist/knowledge.knolo'
  );
  const outPath = path.resolve(
    process.cwd(),
    flags.out || `${packPath}.semantic.json`
  );
  const modelId = flags.model || 'qwen3-embedding:4b';
  const endpoint = flags.endpoint || 'http://localhost:11434';
  if (!existsSync(packPath))
    throw createError(
      `Pack file not found at ${path.relative(process.cwd(), packPath)}.`
    );

  const bytes = Uint8Array.from(readFileSync(packPath));
  if (core.isKnowledgeImageV5?.(bytes))
    throw createError(
      'semantic:index targets V4 packs. Query V5 images with bounded EQL through knolo query.'
    );
  const pack = await mountPackFromBytes(core, bytes);
  const OllamaEmbeddingProvider = await loadOllamaProvider();
  const provider = new OllamaEmbeddingProvider({ modelId, endpoint });
  const vectors = await provider.embedTexts(pack.blocks);
  const sidecar = {
    version: 1,
    packFingerprint: core.createPackFingerprint(pack),
    modelId: provider.modelId,
    dimension: vectors[0]?.length ?? 0,
    metric: 'cosine',
    createdAt: new Date().toISOString(),
    blocks: vectors.map((vector, blockId) => ({
      blockId,
      vector: Array.from(core.normalizeVector(vector)),
    })),
  };
  writeFileSync(outPath, core.serializeSidecar(sidecar));
  console.log(`✔ wrote ${path.relative(process.cwd(), outPath)}`);
}

async function cmdSemanticInspect(core, args) {
  const flags = parseKeyValueArgs(args);
  if (!flags.sidecar)
    throw createError('Usage: knolo semantic:inspect --sidecar <path>');
  const sidecarPath = path.resolve(process.cwd(), flags.sidecar);
  const sidecar = core.parseSidecar(readFileSync(sidecarPath, 'utf8'));
  console.log(
    JSON.stringify(
      {
        version: sidecar.version,
        packFingerprint: sidecar.packFingerprint,
        modelId: sidecar.modelId,
        dimension: sidecar.dimension,
        metric: sidecar.metric,
        createdAt: sidecar.createdAt,
        blocks: sidecar.blocks.length,
      },
      null,
      2
    )
  );
}

async function cmdSemanticValidate(core, args) {
  const flags = parseKeyValueArgs(args);
  const packPath = path.resolve(
    process.cwd(),
    flags.pack || 'dist/knowledge.knolo'
  );
  if (!flags.sidecar)
    throw createError(
      'Usage: knolo semantic:validate --pack <path> --sidecar <path> --model <id>'
    );
  const sidecarPath = path.resolve(process.cwd(), flags.sidecar);
  const modelId = flags.model;
  if (!modelId) throw createError('semantic:validate requires --model <id>.');
  const packBytes = Uint8Array.from(readFileSync(packPath));
  if (core.isKnowledgeImageV5?.(packBytes))
    throw createError(
      'semantic:validate targets V4 packs. Query V5 images with bounded EQL through knolo query.'
    );
  const pack = await mountPackFromBytes(core, packBytes);
  const sidecar = core.parseSidecar(readFileSync(sidecarPath, 'utf8'));
  core.validateSidecarForPack({ sidecar, pack, modelId });
  if (sidecar.blocks.length !== pack.blocks.length)
    throw createError(
      `Semantic block count mismatch: sidecar=${sidecar.blocks.length}, pack=${pack.blocks.length}`
    );
  if (sidecar.dimension <= 0)
    throw createError('Semantic sidecar dimension must be > 0.');
  console.log('✔ semantic sidecar validation passed');
}

async function mountPackFromBytes(core, bytes) {
  try {
    return await core.mountPack({ bytes });
  } catch {
    return await core.mountPack({ src: bytes });
  }
}

function listDirectoriesRecursively(root) {
  const dirs = [root];
  for (let i = 0; i < dirs.length; i++) {
    let entries = [];
    try {
      entries = readdirSync(dirs[i], { withFileTypes: true });
    } catch {
      continue;
    }
    entries.sort((a, b) => a.name.localeCompare(b.name));
    for (const entry of entries) {
      if (!entry.isDirectory() || entry.isSymbolicLink()) continue;
      if (SKIP_DIRS.has(entry.name)) continue;
      dirs.push(path.join(dirs[i], entry.name));
    }
  }
  return dirs;
}

async function cmdDev(core) {
  await buildFromConfig(core);
  console.log('Watching for changes... (Ctrl+C to stop)');

  let timer;
  const schedule = () => {
    clearTimeout(timer);
    timer = setTimeout(async () => {
      try {
        console.log('\n↻ change detected, rebuilding...');
        await buildFromConfig(core);
      } catch (error) {
        console.error(`✖ rebuild failed: ${error.message}`);
      }
    }, 250);
  };

  const closers = [];
  const configWatcher = watch(
    path.resolve(process.cwd(), CONFIG_FILE),
    schedule
  );
  closers.push(() => configWatcher.close());

  const config = readConfig();
  for (const source of config.sources) {
    const resolved = path.resolve(process.cwd(), source.path);
    if (!existsSync(resolved)) continue;
    const stats = statSync(resolved);
    if (stats.isFile()) {
      const w = watch(resolved, schedule);
      closers.push(() => w.close());
    } else if (stats.isDirectory()) {
      for (const dir of listDirectoriesRecursively(resolved)) {
        const w = watch(dir, schedule);
        closers.push(() => w.close());
      }
    }
  }

  process.on('SIGINT', () => {
    for (const close of closers) close();
    process.exit(0);
  });

  await new Promise(() => {});
}

function parseScalar(value) {
  if (value === 'true') return true;
  if (value === 'false') return false;
  if (value === 'null') return null;
  if (/^-?\d+(?:\.\d+)?$/.test(value)) return Number(value);
  return value;
}

function parseSimpleYaml(content) {
  const rawLines = content
    .split(/\n/)
    .map((line) => line.replace(/\r$/, '').replace(/\t/g, '  '));
  const lines = rawLines.map((line) => line.replace(/\s+#.*$/, ''));

  const root = {};
  const stack = [{ indent: -1, value: root }];

  const nextMeaningfulLine = (from) => {
    for (let i = from + 1; i < lines.length; i++) {
      if (lines[i].trim()) return lines[i].trim();
    }
    return '';
  };

  // Reads the value after "key:". A "|" or ">" block scalar takes the more
  // indented lines that follow, without comment stripping. Returns the value
  // and the index of the last line it used.
  const readValue = (rhs, from, keyIndent) => {
    const block = rhs.match(/^([|>])([+-]?)$/);
    if (!block) return { value: parseScalar(rhs), last: from };
    const body = [];
    let blockIndent = null;
    let last = from;
    for (let i = from + 1; i < rawLines.length; i++) {
      const raw = rawLines[i];
      if (!raw.trim()) {
        body.push('');
        continue;
      }
      const lineIndent = raw.match(/^ */)[0].length;
      if (lineIndent <= keyIndent) break;
      blockIndent ??= lineIndent;
      if (lineIndent < blockIndent) break;
      body.push(raw.slice(blockIndent));
      last = i;
    }
    while (body.length && body[body.length - 1] === '') body.pop();
    let text = '';
    if (block[1] === '|') {
      text = body.join('\n');
    } else {
      body.forEach((line, index) => {
        if (index === 0) text = line;
        else if (line === '') text += '\n';
        else text += (body[index - 1] === '' ? '' : ' ') + line;
      });
    }
    if (body.length && block[2] !== '-') text += '\n';
    return { value: text, last };
  };

  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i];
    if (!raw.trim()) continue;

    const indent = raw.match(/^\s*/)[0].length;
    const line = raw.trim();

    while (stack.length > 1 && indent <= stack[stack.length - 1].indent) {
      stack.pop();
    }

    const parent = stack[stack.length - 1].value;

    if (line.startsWith('- ')) {
      if (!Array.isArray(parent)) {
        throw createError('YAML array item found under non-array parent.');
      }

      const body = line.slice(2).trim();
      const pair = body.match(/^([^:]+):(.*)$/);
      if (!pair) {
        parent.push(parseScalar(body));
        continue;
      }

      const obj = {};
      const key = pair[1].trim();
      const rhs = pair[2].trim();
      if (rhs) {
        const read = readValue(rhs, i, indent);
        obj[key] = read.value;
        i = read.last;
      } else {
        const next = nextMeaningfulLine(i);
        obj[key] = next.startsWith('- ') ? [] : {};
        stack.push({ indent, value: obj[key] });
      }
      parent.push(obj);
      continue;
    }

    const pair = line.match(/^([^:]+):(.*)$/);
    if (!pair) {
      throw createError(`Unsupported YAML line: ${line}`);
    }

    const key = pair[1].trim();
    const rhs = pair[2].trim();
    if (Array.isArray(parent)) {
      const obj = {};
      parent.push(obj);
      if (rhs) {
        const read = readValue(rhs, i, indent);
        obj[key] = read.value;
        i = read.last;
      } else {
        const next = nextMeaningfulLine(i);
        obj[key] = next.startsWith('- ') ? [] : {};
        stack.push({ indent, value: obj[key] });
      }
      continue;
    }

    if (rhs) {
      const read = readValue(rhs, i, indent);
      parent[key] = read.value;
      i = read.last;
    } else {
      const next = nextMeaningfulLine(i);
      parent[key] = next.startsWith('- ') ? [] : {};
      stack.push({ indent, value: parent[key] });
    }
  }

  return root;
}

function parseAgentFileContent(content, filePath) {
  const ext = path.extname(filePath).toLowerCase();
  if (ext === '.json') return JSON.parse(content);
  if (ext === '.yaml' || ext === '.yml') return parseSimpleYaml(content);
  throw createError(`Unsupported agent file extension: ${filePath}`);
}

function loadAgentsFromDir(agentsDir, core) {
  const entries = readdirSync(path.resolve(agentsDir), { withFileTypes: true })
    .filter((e) => e.isFile())
    .map((e) => e.name)
    .filter((name) =>
      ['.json', '.yaml', '.yml'].includes(path.extname(name).toLowerCase())
    )
    .sort((a, b) => a.localeCompare(b));

  const loaded = entries.map((file) => {
    const full = path.join(path.resolve(agentsDir), file);
    const parsed = parseAgentFileContent(readFileSync(full, 'utf8'), full);
    const agent =
      parsed?.agent && typeof parsed.agent === 'object' ? parsed.agent : parsed;
    if (typeof core.validateAgentDefinition === 'function')
      core.validateAgentDefinition(agent);
    return { file, agent };
  });

  const dupes = new Map();
  for (const item of loaded) {
    const id = String(item.agent?.id ?? '');
    if (!dupes.has(id)) dupes.set(id, []);
    dupes.get(id).push(item.file);
  }
  for (const [id, files] of dupes.entries()) {
    if (files.length > 1) {
      throw createError(
        `Duplicate agent id "${id}" found in files: ${files.sort((a, b) => a.localeCompare(b)).join(', ')}`
      );
    }
  }

  const agents = loaded
    .map((x) => x.agent)
    .sort((a, b) => String(a.id).localeCompare(String(b.id)));
  const registry = { version: 1, agents };
  if (typeof core.validateAgentRegistry === 'function')
    core.validateAgentRegistry(registry);
  return registry;
}

function loadEmbeddingsFromJson(filePath, expectedCount) {
  const parsed = JSON.parse(readFileSync(filePath, 'utf8'));
  const vectors = Array.isArray(parsed?.embeddings)
    ? parsed.embeddings
    : parsed;
  if (!Array.isArray(vectors))
    throw createError(
      'Embeddings JSON must be an array or { embeddings: [...] }.'
    );
  if (vectors.length !== expectedCount)
    throw createError(
      `Embeddings length mismatch: expected ${expectedCount}, got ${vectors.length}.`
    );
  return vectors.map((entry, i) => {
    if (!Array.isArray(entry))
      throw createError(`Embeddings[${i}] must be an array.`);
    const vec = new Float32Array(entry.length);
    for (let d = 0; d < entry.length; d++) {
      if (!Number.isFinite(entry[d]))
        throw createError(`Embeddings[${i}][${d}] must be numeric.`);
      vec[d] = entry[d];
    }
    return vec;
  });
}

function parseDirectModeArgs(args) {
  const positional = [];
  const flags = {};
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === '--embeddings') flags.embeddingsPath = args[++i];
    else if (arg === '--model-id') flags.modelId = args[++i];
    else if (arg === '--agents') flags.agentsDir = args[++i];
    else if (arg === '--help' || arg === '-h') flags.help = true;
    else if (arg.startsWith('--')) throw createError(`Unknown flag: ${arg}`);
    else positional.push(arg);
  }
  return { positional, flags };
}

async function runDirectMode(core, firstArg, restArgs) {
  const { positional, flags } = parseDirectModeArgs([firstArg, ...restArgs]);
  if (flags.help) {
    console.log(
      'Usage: knolo <input.json> [output.knolo] [--agents ./agents] [--embeddings embeddings.json --model-id model]'
    );
    return;
  }

  const inFile = positional[0];
  const outFile = positional[1] || 'knowledge.knolo';
  if (!inFile) throw createError('Usage: knolo <input.json> [output.knolo]');

  const docs = JSON.parse(
    readFileSync(path.resolve(process.cwd(), inFile), 'utf8')
  );
  if (!Array.isArray(docs))
    throw createError('Input JSON must be an array of docs.');

  const options = {};
  if (flags.embeddingsPath || flags.modelId) {
    if (!flags.embeddingsPath || !flags.modelId)
      throw createError(
        'Both --embeddings and --model-id are required together.'
      );
    options.semantic = {
      enabled: true,
      modelId: flags.modelId,
      embeddings: loadEmbeddingsFromJson(flags.embeddingsPath, docs.length),
      quantization: { type: 'int8_l2norm', perVectorScale: true },
    };
  }
  if (flags.agentsDir) {
    options.agents = loadAgentsFromDir(flags.agentsDir, core);
  }

  const bytes = await core.buildPack(docs, options);
  writeFileSync(path.resolve(process.cwd(), outFile), Buffer.from(bytes));
  console.log(`✔ wrote ${outFile}`);
}

async function main() {
  const { global, command, commandArgs } = parseArgv(process.argv.slice(2));
  try {
    if (command === 'help') return printRootHelp();
    if (command === 'version') return printVersion();
    if (command === 'icp') {
      if (
        commandArgs.length === 0 ||
        commandArgs[0] === '--help' ||
        commandArgs[0] === '-h'
      ) {
        return printIcpHelp();
      }
      return await cmdIcp(commandArgs);
    }

    if (SUBCOMMANDS.has(command)) {
      if (commandArgs.includes('--help') || commandArgs.includes('-h'))
        return printCommandHelp(command);
      if (command === 'kar') {
        const { runKarCli } = await import('./kar.mjs');
        return await runKarCli(commandArgs);
      }
      if (
        command === 'compose' ||
        command === 'attest' ||
        command === 'verify-attestation'
      ) {
        const { runComposeCli } = await import('./compose.mjs');
        return await runComposeCli(command, commandArgs);
      }
      if (command === 'cortex') {
        const { runCortexCli } = await import('./cortex.mjs');
        return await runCortexCli(commandArgs);
      }
      if (command === 'kite') {
        const { runKiteCli } = await import('./kite.mjs');
        return await runKiteCli(commandArgs);
      }
      if (command === 'flight') {
        const { runFlightCli } = await import('./flight.mjs');
        return await runFlightCli(commandArgs);
      }
      if (command === 'research') {
        const { runResearchCli } = await import('./research.mjs');
        return await runResearchCli(commandArgs);
      }
      if (command === 'skill') {
        const { runSkillCli } = await import('./skill.mjs');
        return await runSkillCli(commandArgs);
      }
      if (command === 'persona') {
        const { runPersonaCli } = await import('./persona.mjs');
        return await runPersonaCli(commandArgs);
      }
      if (command === 'exchange') {
        const { runExchangeCli } = await import('./exchange.mjs');
        return await runExchangeCli(commandArgs);
      }
      if (command === 'setup') {
        const { runKnoloSetup } = await import('./setup.mjs');
        return await runKnoloSetup(commandArgs);
      }
      if (command === 'init') return await cmdInit();
      if (command === 'add') return await cmdAdd(commandArgs);
      if (command === 'mount') {
        const core = await loadCore();
        const { runMountCli } = await import('./mount.mjs');
        return await runMountCli(commandArgs, { core });
      }
      if (command === 'receipt') {
        const core = await loadCore();
        const { runReceiptCli } = await import('./receipt.mjs');
        return await runReceiptCli(commandArgs, { core });
      }
      if (command === 'verify-run' || command === 'run') {
        const { runRunLogCli } = await import('./runlog.mjs');
        const result = await runRunLogCli(command, commandArgs);
        if (result?.exitCode) process.exit(result.exitCode);
        return;
      }
      if (command === 'lock') {
        const { runLockCli } = await import('./lock.mjs');
        return await runLockCli(commandArgs);
      }
      if (command === 'search') return await runHubSearch(commandArgs);
      if (command === 'ask') {
        const result = await runHubAsk(commandArgs);
        if (result.exitCode) process.exit(result.exitCode);
        return;
      }
      if (command === 'info') return await runHubInfo(commandArgs);
      if (command === 'outdated') {
        const result = await runHubOutdated(commandArgs);
        if (result.exitCode) process.exit(result.exitCode);
        return;
      }
      if (command === 'freshness') {
        const core = await loadCore();
        const { runFreshnessCli } = await import('./freshness.mjs');
        const result = await runFreshnessCli(commandArgs, { core });
        if (result?.exitCode) process.exit(result.exitCode);
        return;
      }
      if (command === 'drift') {
        const core = await loadCore();
        const { runDriftCli } = await import('./drift.mjs');
        const result = await runDriftCli(commandArgs, { core });
        if (result?.exitCode) process.exit(result.exitCode);
        return;
      }
      if (command === 'eval') {
        const core = await loadCore();
        const { runEvalCli } = await import('./eval.mjs');
        return await runEvalCli(commandArgs, { core });
      }
      if (command === 'login') return await runHubLogin(commandArgs);
      if (command === 'whoami') return await runHubWhoami(commandArgs);
      if (command === 'logout') return await runHubLogout(commandArgs);
      if (command === 'publish') return await runHubPublish(commandArgs);
      if (command === 'yank') return await runHubYank(commandArgs);

      const core = await loadCore();
      if (command === 'build') return await cmdBuild(core);
      if (command === 'query') return await cmdQuery(core, commandArgs);
      if (command === 'inspect') return await cmdInspect(core, commandArgs);
      if (command === 'migrate') return await cmdMigrate(core, commandArgs);
      if (command === 'verify') return await cmdVerify(core, commandArgs);
      if (command === 'explain') return await cmdExplain(core, commandArgs);
      if (command === 'diff') return await cmdDiff(core, commandArgs);
      if (command === 'dev') return await cmdDev(core);
      if (command === 'v5') return await cmdV5(core, commandArgs);
      if (command === 'semantic:index')
        return await cmdSemanticIndex(core, commandArgs);
      if (command === 'semantic:inspect')
        return await cmdSemanticInspect(core, commandArgs);
      if (command === 'semantic:validate')
        return await cmdSemanticValidate(core, commandArgs);
    }

    if (command.startsWith('-'))
      throw createError(`Unknown option: ${command}`);
    const unknownCommand = unknownCommandError(command);
    if (unknownCommand) throw unknownCommand;
    const core = await loadCore();
    return await runDirectMode(core, command, commandArgs);
  } catch (error) {
    console.error(
      `knolo: ${error instanceof Error ? error.message : String(error)}`
    );
    if (global.debug && error instanceof Error && error.stack)
      console.error(error.stack);
    process.exit(error?.exitCode ?? 1);
  }
}

await main();
