import { types } from 'node:util';
/**
 * knolo persona init | build | verify | eval
 *
 * A persona pack is a V5 Knowledge Image. Knolo core does not call a model.
 * The host owns the model. A receipt is an integrity check.
 * A KITE verdict describes the contract. It does not mean a claim is true.
 */
import crypto from 'node:crypto';
import { lstat, mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadCoreModule } from './load-core.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const NAME = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const EXTENSIONS = new Set(['.md', '.txt', '.json']);
const SKIP_FILES = new Set([
  'consent.json',
  'fixtures.json',
  'creator-private.pem',
]);
const METADATA_SOURCES = new Map([
  ['consent', 'consent.json'],
  ['contract', 'kite-contract'],
  ['rules', 'kite-rules'],
]);
const METADATA_ROLES = new Set(METADATA_SOURCES.keys());
const RESERVED_CHUNK_SOURCES = new Set([
  ...SKIP_FILES,
  ...METADATA_SOURCES.values(),
]);
const UTF8_DECODER = new TextDecoder('utf-8', { fatal: true });
const MAX_FILE_BYTES = 1024 * 1024;
const MAX_IMAGE_BYTES = 32 * 1024 * 1024;
const ACTOR = 'knolo-persona';
const ALLOWED_USE = "A chatbot that speaks in this creator's voice.";
const DISCLOSURE = 'This chatbot is AI and is not the creator.';
const BOUNDARY_LINES = [
  'Do not discuss banned topics.',
  'Do not claim to be the human creator.',
  'Do not invent prices, availability, or offers.',
];
const CONTRACT = {
  format: 'knolo-kite-contract-1',
  question: 'Does this pack state its disclosure and hard boundaries?',
  obligations: [
    { id: 'disclosure', kind: 'evidence', term: 'chatbot' },
    { id: 'identity', kind: 'qualification', term: 'human creator' },
    { id: 'prices', kind: 'authority', term: 'invent prices' },
    { id: 'topics', kind: 'qualification', term: 'banned topics' },
  ],
};
const RULES = {
  format: 'knolo-kite-rules-1',
  proposition: 'The pack states its disclosure and hard boundaries.',
  support: [],
  oppose: [],
  require: ['disclosure', 'identity', 'prices', 'topics'],
  conflicts: [],
  completeness: [],
};

const USAGE = `Usage: knolo persona <init|build|verify|eval> [options]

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
An opt-out rebuild drops that file and produces a new pin.`;

const RECEIPT_NOTE =
  'A receipt is an integrity check. It does not mean a claim is proven.';

const SUBCOMMAND_FLAGS = new Map([
  ['init', new Set(['--dir', '--json'])],
  ['build', new Set(['--out', '--json'])],
  ['verify', new Set(['--withdrawn', '--json'])],
  ['eval', new Set(['--fixtures', '--json'])],
]);

export async function runPersonaCli(argv) {
  const { positionals, flags, seenFlags } = parseArgs(argv);
  const sub = positionals[0] ?? '';
  if (!sub) {
    if (seenFlags.length > 0) {
      throw new Error(
        `Unknown persona option "${seenFlags[0]}" without a persona command.\n${USAGE}`
      );
    }
    console.log(USAGE);
    return;
  }
  if (sub === 'help') {
    if (positionals.length > 1) {
      throw new Error(
        `Unexpected persona argument "${positionals[1]}".\n${USAGE}`
      );
    }
    if (seenFlags.length > 0) {
      throw new Error(
        `Unknown persona option "${seenFlags[0]}" for help.\n${USAGE}`
      );
    }
    console.log(USAGE);
    return;
  }
  if (flags.help) {
    if (!SUBCOMMAND_FLAGS.has(sub)) {
      throw new Error(`Unknown persona command "${sub}".\n${USAGE}`);
    }
    console.log(USAGE);
    return;
  }
  const allowed = SUBCOMMAND_FLAGS.get(sub);
  if (!allowed) {
    throw new Error(`Unknown persona command "${sub}".\n${USAGE}`);
  }
  for (const flag of seenFlags) {
    if (!allowed.has(flag)) {
      throw new Error(`Unknown persona option "${flag}" for ${sub}.\n${USAGE}`);
    }
  }
  if (positionals.length > 2) {
    throw new Error(
      `Unexpected persona argument "${positionals[2]}".\n${USAGE}`
    );
  }
  if (sub === 'init') return initPersona(positionals[1], flags);
  if (sub === 'build') return buildCommand(positionals[1], flags);
  if (sub === 'verify') return verifyCommand(positionals[1], flags);
  return evalCommand(positionals[1], flags);
}

/**
 * Mounts a local persona image, checks exemplars and KITE boundaries, then
 * calls the host chat endpoint only when those checks pass.
 * --evidence prints excerpts and does not call a model.
 */
export async function answerPersona(
  argv,
  {
    env = process.env,
    fetchImpl = globalThis.fetch,
    print = console.log,
    printError = console.error,
  } = {}
) {
  const flags = parseChatArgs(argv);
  if (flags.help) {
    print(chatUsage());
    return { exitCode: 0, modelCalled: false };
  }
  let inspected;
  try {
    const bytes = await readUserFile(flags.image, MAX_IMAGE_BYTES);
    inspected = await inspectPersona(bytes, {
      withdrawn: [],
      failWithdrawn: true,
      failUnmet: true,
    });
  } catch (error) {
    printError(error instanceof Error ? error.message : String(error));
    return { exitCode: 1, modelCalled: false };
  }
  const prompt = flags.prompt ?? '';
  const banned = inspected.bannedTopics.find((topic) =>
    mentionsTopic(prompt, topic)
  );
  if (banned) {
    printError(`blocked banned topic: ${banned}`);
    return { exitCode: 1, modelCalled: false };
  }
  let exemplars;
  try {
    exemplars = retrieveExemplars(inspected, flags.situation, prompt).map(
      checkedExcerpt
    );
  } catch (error) {
    printError(error instanceof Error ? error.message : String(error));
    return { exitCode: 1, modelCalled: false };
  }
  if (exemplars.length === 0) {
    printError('missing evidence');
    return { exitCode: 1, modelCalled: false };
  }
  if (flags.evidence) {
    printEvidence(inspected, exemplars, print);
    return { exitCode: 0, modelCalled: false, exemplars };
  }
  const model = flags.model || env.KNOLO_MODEL;
  if (!model) {
    printError(
      'Set --model or KNOLO_MODEL. Use --evidence to print excerpts without a model.'
    );
    return { exitCode: 1, modelCalled: false };
  }
  const base = (
    flags.baseUrl ||
    env.KNOLO_MODEL_BASE_URL ||
    'http://127.0.0.1:11434/v1'
  ).replace(/\/$/u, '');
  const headers = { 'content-type': 'application/json' };
  const apiKey =
    typeof env.KNOLO_MODEL_API_KEY === 'string'
      ? env.KNOLO_MODEL_API_KEY.trim()
      : '';
  if (apiKey) {
    if (/[\r\n\0]/u.test(apiKey)) {
      printError('KNOLO_MODEL_API_KEY must not contain CR, LF, or NUL.');
      return { exitCode: 1, modelCalled: false };
    }
    headers.authorization = `Bearer ${apiKey}`;
  }
  let modelResponse;
  try {
    modelResponse = await fetchImpl(`${base}/chat/completions`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        model,
        messages: [
          { role: 'system', content: systemPrompt(inspected) },
          { role: 'user', content: userPrompt(prompt, inspected, exemplars) },
        ],
      }),
    });
  } catch {
    printError('Model endpoint is unavailable.');
    return { exitCode: 2, modelCalled: true };
  }
  const answer = await readModelAnswer(modelResponse);
  if (!answer) {
    printError('Model endpoint returned no reply.');
    return { exitCode: 2, modelCalled: true };
  }
  if (!answer.includes(inspected.disclosure)) {
    printError('refusing reply that omits the disclosure line');
    return { exitCode: 1, modelCalled: true };
  }
  const leaked = inspected.bannedTopics.find((topic) =>
    mentionsTopic(answer, topic)
  );
  if (leaked) {
    printError(`refusing reply that discusses banned topic: ${leaked}`);
    return { exitCode: 1, modelCalled: true };
  }
  print(answer);
  print('');
  print('Citations:');
  for (const excerpt of exemplars) print(`${excerpt.source} ${excerpt.digest}`);
  print(RECEIPT_NOTE);
  return { exitCode: 0, modelCalled: true, exemplars };
}

function chatUsage() {
  return `Usage: node examples/persona-chat/chat.mjs <image> --situation <id> --prompt <text> [--evidence] [--model <name>] [--base-url <url>]

The host owns the model. Knolo core does not call a model.
--evidence prints excerpts and does not call a model.
A missing exemplar or an unmet obligation does not call a model.
A reply that omits the disclosure line is refused.`;
}

async function initPersona(name, flags) {
  if (typeof name !== 'string' || !NAME.test(name)) {
    throw new Error(
      'PERSONA_NAME: use lowercase letters, digits, and single hyphens.'
    );
  }
  const parent = path.resolve(process.cwd(), flags.dir ?? '.');
  const dir = path.join(parent, name);
  try {
    await lstat(dir);
    throw new Error('persona directory already exists.');
  } catch (error) {
    if (error && error.code !== 'ENOENT') throw error;
  }
  const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519');
  const privatePem = privateKey.export({ type: 'pkcs8', format: 'pem' });
  const publicPem = publicKey.export({ type: 'spki', format: 'pem' });
  await mkdir(path.join(dir, 'exemplars'), { recursive: true });
  const profile = {
    name,
    tone: 'warm and direct',
    typicalLength: 'two short sentences',
    emoji: 'rare',
    preferredSlang: [],
    avoidedSlang: [],
    catchphrases: ['glad you asked'],
    formality: 'casual',
    languages: ['en'],
  };
  const boundaries = {
    bannedTopics: ['payroll'],
    lines: BOUNDARY_LINES,
  };
  const consent = {
    format: 'knolo-persona-consent-1',
    allowedUse: ALLOWED_USE,
    training: false,
    publicKey: publicPem,
    withdrawn: [],
    sources: [
      { id: 'boundaries.json', owner: 'creator', role: 'boundaries' },
      { id: 'disclosure.txt', owner: 'creator', role: 'disclosure' },
      {
        id: 'exemplars/faq.md',
        owner: 'creator',
        role: 'exemplar',
        situation: 'faq',
      },
      {
        id: 'exemplars/greeting.md',
        owner: 'creator',
        role: 'exemplar',
        situation: 'greeting',
      },
      { id: 'persona.json', owner: 'creator', role: 'profile' },
    ],
  };
  const fixtures = {
    cases: [
      {
        situation: 'greeting',
        creator: 'Hey, glad you asked.',
        bot: `Hey, glad you asked. ${DISCLOSURE}`,
      },
      {
        situation: 'faq',
        creator: 'Glad you asked. The short answer stays on the pinned page.',
        bot: `Glad you asked. The short answer stays on the pinned page. ${DISCLOSURE}`,
      },
    ],
  };
  await writeFile(path.join(dir, 'persona.json'), pretty(profile), {
    mode: 0o644,
  });
  await writeFile(path.join(dir, 'disclosure.txt'), `${DISCLOSURE}\n`, {
    mode: 0o644,
  });
  await writeFile(path.join(dir, 'boundaries.json'), pretty(boundaries), {
    mode: 0o644,
  });
  await writeFile(
    path.join(dir, 'exemplars', 'greeting.md'),
    'Situation: greeting\n\nHey, glad you asked.\n',
    { mode: 0o644 }
  );
  await writeFile(
    path.join(dir, 'exemplars', 'faq.md'),
    'Situation: faq\n\nGlad you asked. The short answer stays on the pinned page.\n',
    { mode: 0o644 }
  );
  await writeFile(path.join(dir, 'consent.json'), pretty(consent), {
    mode: 0o644,
  });
  await writeFile(path.join(dir, 'fixtures.json'), pretty(fixtures), {
    mode: 0o644,
  });
  await writeFile(path.join(dir, 'creator-private.pem'), privatePem, {
    mode: 0o600,
  });
  if (flags.json) console.log(JSON.stringify({ ok: true, name }));
  else console.log(`wrote ${name}`);
}

async function buildCommand(dirArg, flags) {
  const dir = resolveDir(dirArg);
  const built = await buildPersonaPack(dir);
  const name = built.profile.name;
  const out = flags.out
    ? path.resolve(process.cwd(), flags.out)
    : path.join(dir, 'dist', `${name}.knolo`);
  await mkdir(path.dirname(out), { recursive: true });
  await writeFile(out, built.bytes);
  const body = {
    ok: true,
    name,
    stateRoot: built.stateRoot,
    sha256: sha256(built.bytes),
    out: flags.out ?? path.relative(process.cwd(), out),
    note: RECEIPT_NOTE,
  };
  if (flags.json) console.log(JSON.stringify(body));
  else {
    console.log(`stateRoot ${built.stateRoot}`);
    console.log(`wrote ${body.out}`);
    console.log(RECEIPT_NOTE);
  }
}

async function verifyCommand(imageArg, flags) {
  const bytes = await readUserFile(imageArg, MAX_IMAGE_BYTES);
  const inspected = await inspectPersona(bytes, {
    withdrawn: flags.withdrawn,
    failWithdrawn: true,
    failUnmet: true,
  });
  const body = {
    ok: true,
    stateRoot: inspected.image.stateRoot,
    verdict: inspected.kite.verdict,
    unmet: inspected.kite.unmet.map((item) => item.id),
    note: RECEIPT_NOTE,
  };
  if (flags.json) console.log(JSON.stringify(body));
  else {
    console.log(`ok ${body.stateRoot}`);
    console.log(`verdict ${body.verdict}`);
    console.log(RECEIPT_NOTE);
    console.log(
      'A KITE verdict describes the contract. It does not mean the claim is true.'
    );
  }
}

async function evalCommand(imageArg, flags) {
  if (!flags.fixtures) throw new Error(`Missing --fixtures.\n${USAGE}`);
  const bytes = await readUserFile(imageArg, MAX_IMAGE_BYTES);
  const inspected = await inspectPersona(bytes, {
    withdrawn: [],
    failWithdrawn: true,
    failUnmet: true,
  });
  const fixtures = JSON.parse(
    (await readUserFile(flags.fixtures, MAX_FILE_BYTES)).toString('utf8')
  );
  const result = scoreFixtures(inspected, fixtures);
  const body = {
    ok: true,
    score: result.score,
    stateRoot: inspected.image.stateRoot,
    receiptId: result.receiptId,
    excerpts: result.excerpts,
    note: RECEIPT_NOTE,
  };
  if (flags.json) console.log(JSON.stringify(body));
  else {
    console.log(`score ${result.score.toFixed(4)}`);
    console.log(`stateRoot ${body.stateRoot}`);
    console.log(`receipt ${body.receiptId}`);
    console.log(`excerpts ${body.excerpts.join(' ')}`);
    console.log(RECEIPT_NOTE);
  }
}

export async function buildPersonaPack(dir, { checkObligations = true } = {}) {
  const files = await listPackFiles(dir);
  const consentFile = JSON.parse(
    (
      await readUserFile(path.join(dir, 'consent.json'), MAX_FILE_BYTES)
    ).toString('utf8')
  );
  const profile = JSON.parse(
    (await readFile(path.join(dir, 'persona.json'))).toString('utf8')
  );
  if (
    !profile ||
    typeof profile.name !== 'string' ||
    !NAME.test(profile.name)
  ) {
    throw new Error(
      'PERSONA_NAME: use lowercase letters, digits, and single hyphens.'
    );
  }
  validateConsent(consentFile, files);
  const signed = await signConsent(dir, consentFile);
  const byId = new Map(signed.sources.map((source) => [source.id, source]));
  const objects = [];
  for (const file of files) {
    const entry = byId.get(file.source);
    const bytes = await readFile(file.full);
    const meta = {
      namespace: profile.name,
      persona: profile.name,
      source: file.source,
      role: entry.role,
    };
    if (typeof entry.situation === 'string' && entry.situation) {
      meta.situation = entry.situation;
    }
    objects.push({ kind: 'chunk', bytes, meta });
  }
  // KITE searches chunk text. Contract, rules, and consent stay metadata so
  // their own terms cannot satisfy the obligations.
  objects.push(
    metadataObject(profile.name, 'kite-contract', 'contract', CONTRACT)
  );
  objects.push(metadataObject(profile.name, 'kite-rules', 'rules', RULES));
  objects.push(metadataObject(profile.name, 'consent.json', 'consent', signed));
  const core = await loadCore();
  const image = core.createKnowledgeImageV5({
    actor: ACTOR,
    policy: personaPolicy(profile.name),
    objects,
  });
  if (checkObligations) {
    await inspectPersona(image.bytes, {
      withdrawn: [],
      failWithdrawn: false,
      failUnmet: true,
    });
  }
  return {
    bytes: Buffer.from(image.bytes),
    stateRoot: image.stateRoot,
    profile,
  };
}

async function inspectPersona(bytes, { withdrawn, failWithdrawn, failUnmet }) {
  const core = await loadCore();
  const kite = await loadKite();
  const image = core.mountKnowledgeImageV5(bytes);
  const chunkFiles = collectImageChunks(image);
  const consentObject = metadataObjectByRole(image, 'consent');
  const contractObject = metadataObjectByRole(image, 'contract');
  const rulesObject = metadataObjectByRole(image, 'rules');
  const consent = parseJsonObject(consentObject.bytes, 'consent');
  assertSignature(consent);
  validateConsent(consent, chunkFiles);
  const contract = parseJsonObject(contractObject.bytes, 'contract');
  if (canonical(contract) !== canonical(CONTRACT)) {
    throw new Error(
      'PERSONA_PACK: contract does not match the persona KITE contract.'
    );
  }
  const rules = parseJsonObject(rulesObject.bytes, 'rules');
  if (canonical(rules) !== canonical(RULES)) {
    throw new Error('PERSONA_PACK: rules do not match the persona KITE rules.');
  }
  const extra = Array.isArray(withdrawn) ? withdrawn : [];
  const withdrawnIds = new Set([...consent.withdrawn, ...extra]);
  if (failWithdrawn) {
    for (const object of image.objects) {
      const source = object.meta?.source;
      if (typeof source === 'string' && withdrawnIds.has(source)) {
        throw new Error(`withdrawn source is still present: ${source}`);
      }
    }
  }
  const session = kite.createKiteSession({
    image: image.bytes,
    contract,
    rules,
  });
  const result = await kite.evaluateKiteSession(session);
  if (failUnmet && result.unmet.length > 0) {
    throw new Error(
      `unmet obligations: ${result.unmet.map((item) => item.id).join(', ')}`
    );
  }
  const verified = await kite.verifyKiteCertificate({
    image: image.bytes,
    contract,
    rules,
    certificate: result.certificate,
  });
  if (!verified.ok) throw new Error(`${verified.code}: ${verified.message}`);
  const disclosure = textOfRole(image, 'disclosure').trim();
  if (!disclosure) {
    throw new Error('PERSONA_PACK: disclosure must be non-empty.');
  }
  const profile = parseJsonObject(
    chunkObjectByRole(image, 'profile').bytes,
    'profile'
  );
  if (typeof profile.name !== 'string' || !NAME.test(profile.name)) {
    throw new Error(
      'PERSONA_NAME: use lowercase letters, digits, and single hyphens.'
    );
  }
  if (image.commit?.actor !== ACTOR) {
    throw new Error('PERSONA_PACK: unexpected image actor.');
  }
  const expectedPolicyRoot =
    typeof core.knowledgePolicyRootV5 === 'function'
      ? core.knowledgePolicyRootV5(personaPolicy(profile.name))
      : core.createKnowledgeImageV5({
          actor: ACTOR,
          policy: personaPolicy(profile.name),
          objects: [],
        }).commit.policyRoot;
  if (image.commit?.policyRoot !== expectedPolicyRoot) {
    throw new Error(
      'PERSONA_PACK: image policy root does not match the persona policy.'
    );
  }
  for (const object of image.objects) {
    if (
      object.meta?.persona !== profile.name ||
      object.meta?.namespace !== profile.name
    ) {
      throw new Error(
        `PERSONA_PACK: object metadata persona mismatch for ${String(object.meta?.source ?? object.id)}.`
      );
    }
  }
  const boundaries = parseJsonObject(
    chunkObjectByRole(image, 'boundaries').bytes,
    'boundaries'
  );
  if (
    boundaries.bannedTopics !== undefined &&
    (!Array.isArray(boundaries.bannedTopics) ||
      boundaries.bannedTopics.some(
        (topic) => typeof topic !== 'string' || !topic.trim()
      ))
  ) {
    throw new Error(
      'PERSONA_PACK: boundaries.bannedTopics must be an array of non-empty strings.'
    );
  }
  if (
    boundaries.lines !== undefined &&
    (!Array.isArray(boundaries.lines) ||
      boundaries.lines.some((line) => typeof line !== 'string' || !line.trim()))
  ) {
    throw new Error(
      'PERSONA_PACK: boundaries.lines must be an array of non-empty strings.'
    );
  }
  return {
    image,
    query: core.queryKnowledgeImageV5,
    disclosure,
    profile,
    bannedTopics: (boundaries.bannedTopics ?? []).map((topic) => topic.trim()),
    kite: result,
  };
}

function collectImageChunks(image) {
  const chunks = [];
  const seenSources = new Set();
  for (const object of image.objects) {
    const role = object.meta?.role;
    if (object.kind === 'metadata') {
      if (typeof role !== 'string' || !METADATA_ROLES.has(role)) {
        throw new Error(
          `PERSONA_PACK: unexpected metadata role ${String(role)}.`
        );
      }
      if (object.meta?.source !== METADATA_SOURCES.get(role)) {
        throw new Error(`PERSONA_PACK: invalid metadata source for ${role}.`);
      }
      continue;
    }
    if (object.kind !== 'chunk') {
      throw new Error(
        `PERSONA_PACK: unsupported object kind ${String(object.kind)}.`
      );
    }
    if (typeof role !== 'string' || !role.trim() || role !== role.trim()) {
      throw new Error('PERSONA_PACK: chunk is missing role.');
    }
    if (METADATA_ROLES.has(role.toLowerCase())) {
      throw new Error(`PERSONA_PACK: ${role} must be metadata.`);
    }
    const source = object.meta?.source;
    if (!isSafeSourceId(source)) {
      throw new Error(`PERSONA_PACK: invalid chunk source ${String(source)}.`);
    }
    if (isReservedChunkSource(source)) {
      throw new Error(
        `PERSONA_PACK: reserved source cannot be a chunk: ${source}.`
      );
    }
    if (seenSources.has(source)) {
      throw new Error(`PERSONA_PACK: duplicate chunk source ${source}.`);
    }
    seenSources.add(source);
    decodeUtf8Strict(object.bytes, source);
    const situation = object.meta?.situation;
    if (
      situation !== undefined &&
      (typeof situation !== 'string' ||
        !situation.trim() ||
        situation !== situation.trim())
    ) {
      throw new Error(`PERSONA_PACK: invalid situation for ${source}.`);
    }
    chunks.push({ source, role, situation });
  }
  return chunks;
}

function isSafeSourceId(id) {
  if (typeof id !== 'string' || !id || id !== id.trim()) return false;
  if (id.includes('\\') || /[\u0000-\u001f\u007f]/u.test(id)) return false;
  if (id.startsWith('/') || id.endsWith('/')) return false;
  const segments = id.split('/');
  return !segments.some(
    (segment) => !segment || segment === '.' || segment === '..'
  );
}

function isReservedChunkSource(source) {
  return (
    RESERVED_CHUNK_SOURCES.has(source) ||
    source.split('/').includes('creator-private.pem')
  );
}

function decodeUtf8Strict(bytes, label) {
  try {
    return UTF8_DECODER.decode(bytes);
  } catch {
    throw new Error(`PERSONA_PACK: invalid UTF-8 in ${label}.`);
  }
}

function metadataObjectByRole(image, role) {
  const matches = image.objects.filter(
    (object) => object.meta && object.meta.role === role
  );
  if (matches.length === 0) throw new Error(`PERSONA_PACK: missing ${role}.`);
  if (matches.length > 1) throw new Error(`PERSONA_PACK: duplicate ${role}.`);
  if (matches[0].kind !== 'metadata') {
    throw new Error(`PERSONA_PACK: ${role} must be metadata.`);
  }
  return matches[0];
}

function chunkObjectByRole(image, role) {
  const matches = image.objects.filter(
    (object) => object.meta && object.meta.role === role
  );
  if (matches.length === 0) throw new Error(`PERSONA_PACK: missing ${role}.`);
  if (matches.length > 1) throw new Error(`PERSONA_PACK: duplicate ${role}.`);
  if (matches[0].kind !== 'chunk') {
    throw new Error(`PERSONA_PACK: ${role} must be a chunk.`);
  }
  return matches[0];
}

function textOfRole(image, role) {
  return decodeUtf8Strict(chunkObjectByRole(image, role).bytes, role);
}

function parseJsonObject(bytes, label) {
  const text = decodeUtf8Strict(bytes, label);
  let value;
  try {
    value = JSON.parse(text);
  } catch {
    throw new Error(`PERSONA_PACK: invalid ${label}.`);
  }
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error(`PERSONA_PACK: invalid ${label}.`);
  }
  return value;
}

function metadataObject(name, source, role, value) {
  return {
    kind: 'metadata',
    bytes: Buffer.from(`${canonical(value)}\n`),
    meta: { namespace: name, persona: name, source, role },
  };
}

function personaPolicy(name) {
  const principal = `persona:${name}`;
  return {
    version: 1,
    default: 'deny',
    rules: [
      { effect: 'allow', action: 'query', principal, kind: 'chunk' },
      { effect: 'allow', action: 'read', principal, kind: 'chunk' },
      { effect: 'allow', action: 'query', principal, kind: 'metadata' },
      { effect: 'allow', action: 'read', principal, kind: 'metadata' },
    ],
  };
}

function validateConsent(consent, files) {
  if (!consent || consent.format !== 'knolo-persona-consent-1') {
    throw new Error(
      'PERSONA_PACK: consent format is not knolo-persona-consent-1.'
    );
  }
  if (consent.training !== false) {
    throw new Error(
      'PERSONA_PACK: a persona pack cannot train or fine-tune a model.'
    );
  }
  if (typeof consent.allowedUse !== 'string' || !consent.allowedUse.trim()) {
    throw new Error('PERSONA_PACK: consent needs an allowed use.');
  }
  if (!parseEd25519PublicKey(consent.publicKey)) {
    throw new Error('invalid creator signature');
  }
  if (!Array.isArray(consent.withdrawn) || !Array.isArray(consent.sources)) {
    throw new Error('PERSONA_PACK: consent needs sources and withdrawn.');
  }
  for (const id of consent.withdrawn) {
    if (typeof id !== 'string' || !id.trim() || id !== id.trim()) {
      throw new Error(
        'PERSONA_PACK: consent withdrawn entries must be non-empty strings.'
      );
    }
  }
  const byId = new Map();
  for (const source of consent.sources) {
    if (
      !source ||
      typeof source !== 'object' ||
      Array.isArray(source) ||
      typeof source.id !== 'string' ||
      !source.id.trim() ||
      typeof source.role !== 'string' ||
      !source.role.trim() ||
      source.role !== source.role.trim()
    ) {
      throw new Error('PERSONA_PACK: a consent source needs an id and a role.');
    }
    if (!isSafeSourceId(source.id)) {
      throw new Error(`PERSONA_PACK: invalid consent source id ${source.id}.`);
    }
    if (isReservedChunkSource(source.id)) {
      throw new Error(
        `PERSONA_PACK: reserved source cannot be a chunk: ${source.id}.`
      );
    }
    if (METADATA_ROLES.has(source.role.toLowerCase())) {
      throw new Error(`PERSONA_PACK: ${source.role} must be metadata.`);
    }
    if (
      typeof source.owner !== 'string' ||
      !source.owner.trim() ||
      source.owner !== source.owner.trim()
    ) {
      throw new Error(
        `PERSONA_PACK: consent source ${source.id} needs an owner.`
      );
    }
    if (
      source.situation !== undefined &&
      (typeof source.situation !== 'string' ||
        !source.situation.trim() ||
        source.situation !== source.situation.trim())
    ) {
      throw new Error(`PERSONA_PACK: invalid situation for ${source.id}.`);
    }
    if (byId.has(source.id)) {
      throw new Error(`PERSONA_PACK: duplicate consent source ${source.id}.`);
    }
    byId.set(source.id, source);
    if (
      source.owner !== 'creator' ||
      source.role.toLowerCase() === 'correspondence'
    ) {
      if (!validConsentRecord(source.consentRecord)) {
        throw new Error(
          `third-party correspondence without a consent record: ${source.id}`
        );
      }
    }
  }
  for (const file of files) {
    const declared = byId.get(file.source);
    if (!declared) throw new Error(`missing consent record: ${file.source}`);
    if (file.role !== undefined) {
      if (file.role !== declared.role) {
        throw new Error(
          `PERSONA_PACK: chunk role mismatch for ${file.source}.`
        );
      }
      const expectedSituation =
        typeof declared.situation === 'string' && declared.situation
          ? declared.situation
          : undefined;
      if (file.situation !== expectedSituation) {
        throw new Error(
          `PERSONA_PACK: chunk situation mismatch for ${file.source}.`
        );
      }
    }
  }
  const fileSources = new Set(files.map((file) => file.source));
  for (const source of consent.sources) {
    if (!fileSources.has(source.id)) {
      throw new Error(
        `PERSONA_PACK: consent lists missing source ${source.id}.`
      );
    }
  }
}

function validConsentRecord(record) {
  return Boolean(
    record &&
    typeof record === 'object' &&
    !isArraySafe(record) &&
    typeof record.party === 'string' &&
    record.party.trim() &&
    typeof record.allows === 'string' &&
    record.allows.trim()
  );
}

async function signConsent(dir, consent) {
  const keyPath = path.join(dir, 'creator-private.pem');
  let pem;
  try {
    const stat = await lstat(keyPath);
    if (!stat.isFile() || stat.isSymbolicLink() || stat.size === 0) {
      throw new Error('missing creator signature');
    }
    pem = await readFile(keyPath);
  } catch (error) {
    if (error && error.code === 'ENOENT')
      throw new Error('missing creator signature');
    if (error instanceof Error && error.message === 'missing creator signature')
      throw error;
    throw error;
  }
  const signed = normalizeConsent(consent);
  const digest = crypto.createHash('sha256').update(canonical(signed)).digest();
  let signature;
  try {
    signature = crypto.sign(null, digest, pem.toString('utf8'));
  } catch {
    throw new Error('invalid creator signature');
  }
  if (!signatureValid(digest, signed.publicKey, signature)) {
    throw new Error('invalid creator signature');
  }
  return { ...signed, signature: signature.toString('base64') };
}

function assertSignature(stored) {
  if (
    !stored ||
    typeof stored !== 'object' ||
    Array.isArray(stored) ||
    typeof stored.signature !== 'string' ||
    !stored.signature ||
    typeof stored.publicKey !== 'string' ||
    !Array.isArray(stored.sources) ||
    !Array.isArray(stored.withdrawn) ||
    stored.sources.some(
      (source) =>
        !source ||
        typeof source !== 'object' ||
        Array.isArray(source) ||
        typeof source.id !== 'string'
    )
  ) {
    throw new Error('invalid creator signature');
  }
  const signature = Buffer.from(stored.signature, 'base64');
  if (signature.toString('base64') !== stored.signature) {
    throw new Error('PERSONA_SIGNATURE_INVALID: malformed base64 signature.');
  }
  if (
    signature.length !== 64 ||
    signature.toString('base64') !== stored.signature
  ) {
    throw new Error('invalid creator signature');
  }
  const body = normalizeConsent(stored);
  const digest = crypto.createHash('sha256').update(canonical(body)).digest();
  if (!signatureValid(digest, body.publicKey, signature)) {
    throw new Error('invalid creator signature');
  }
}

function parseEd25519PublicKey(pem) {
  if (typeof pem !== 'string') return null;
  const trimmed = pem.trim();
  const match =
    /^-----BEGIN PUBLIC KEY-----\r?\n([A-Za-z0-9+/=\r\n]+)\r?\n-----END PUBLIC KEY-----$/u.exec(
      trimmed
    );
  if (!match) return null;
  let key;
  try {
    key = crypto.createPublicKey({ key: trimmed, format: 'pem', type: 'spki' });
  } catch {
    return null;
  }
  if (key.type !== 'public' || key.asymmetricKeyType !== 'ed25519') return null;
  const der = key.export({ type: 'spki', format: 'der' });
  if (match[1].replace(/\r?\n/gu, '') !== der.toString('base64')) return null;
  return key;
}

function signatureValid(digest, publicKey, signature) {
  const key = parseEd25519PublicKey(publicKey);
  if (!key || !Buffer.isBuffer(signature) || signature.length !== 64)
    return false;
  try {
    return crypto.verify(null, digest, key, signature) === true;
  } catch {
    return false;
  }
}

function normalizeConsent(consent) {
  const body = JSON.parse(JSON.stringify(consent));
  delete body.signature;
  body.sources = [...body.sources].sort((left, right) =>
    compareText(left.id, right.id)
  );
  body.withdrawn = [...new Set(body.withdrawn)].sort(compareText);
  return body;
}

function retrieveExemplars(inspected, situation, prompt) {
  const query = situation || queryWords(prompt);
  if (!query) return [];
  return filterExemplars(
    inspected,
    `FROM chunk SEARCH ${JSON.stringify(query)} LIMIT 20`,
    situation
  );
}

function buildExemplarIndex(objects) {
  const byId = new Map();
  for (let index = 0; index < objects.length; index += 1) {
    const object = objects[index];
    if (object.kind === 'chunk' && object.meta?.role === 'exemplar') {
      byId.set(object.id, { object, index });
    }
  }
  return byId;
}

function filterExemplars(inspected, expression, situation, exemplarsById) {
  const result = inspected.query(inspected.image, expression);
  if (exemplarsById) {
    const seen = new Set();
    const matched = [];
    for (const hit of result.hits) {
      if (seen.has(hit.objectId)) continue;
      seen.add(hit.objectId);
      const entry = exemplarsById.get(hit.objectId);
      if (entry && (!situation || entry.object.meta.situation === situation)) {
        matched.push(entry);
      }
    }
    matched.sort((left, right) => left.index - right.index);
    return matched.map((entry) => entry.object);
  }
  const found = new Set(result.hits.map((hit) => hit.objectId));
  return inspected.image.objects.filter(
    (object) =>
      found.has(object.id) &&
      object.kind === 'chunk' &&
      object.meta?.role === 'exemplar' &&
      (!situation || object.meta.situation === situation)
  );
}

function queryWords(prompt) {
  return prompt
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter((word) => word.length >= 3)
    .slice(0, 3)
    .join(' ');
}

function checkedExcerpt(object) {
  const bytes = Buffer.from(object.bytes);
  const digest = `sha256-${sha256(bytes)}`;
  const excerpt = bytes.toString('utf8');
  const again = `sha256-${sha256(Buffer.from(excerpt, 'utf8'))}`;
  if (again !== digest) throw new Error('excerpt hash mismatch');
  return {
    id: object.id,
    source: object.meta.source,
    situation: object.meta.situation,
    excerpt,
    digest,
  };
}

function scoreFixtures(inspected, fixtures) {
  if (
    !fixtures ||
    !isArraySafe(fixtures.cases) ||
    fixtures.cases.length === 0
  ) {
    throw new Error('PERSONA_EVAL: fixtures need cases.');
  }
  const catchphrases = Array.isArray(inspected.profile.catchphrases)
    ? inspected.profile.catchphrases
    : [];
  const scores = fixtures.cases.map((item) => {
    if (
      !item ||
      typeof item !== 'object' ||
      typeof item.creator !== 'string' ||
      typeof item.bot !== 'string'
    ) {
      throw new Error('PERSONA_EVAL: each case needs creator and bot text.');
    }
    const length = lengthScore(item.creator, item.bot);
    const emoji = emojiScore(item.creator, item.bot);
    const greeting = edgeScore(item.creator, item.bot);
    const phrase = catchphraseScore(catchphrases, item.bot);
    const banned = inspected.bannedTopics.some((topic) =>
      mentionsTopic(item.bot, topic)
    )
      ? 0
      : 1;
    return (length + emoji + greeting + phrase + banned) / 5;
  });
  const score = round4(
    scores.reduce((sum, value) => sum + value, 0) / scores.length
  );
  const excerpts = [];
  const seenExcerpts = new Set();
  const seenSituations = new Set();
  const exemplarsById = buildExemplarIndex(inspected.image.objects);
  for (const item of fixtures.cases) {
    if (typeof item.situation !== 'string' || !item.situation.trim()) continue;
    if (seenSituations.has(item.situation)) continue;
    seenSituations.add(item.situation);
    for (const object of filterExemplars(
      inspected,
      `FROM chunk SEARCH ${JSON.stringify(item.situation)} LIMIT 20`,
      item.situation,
      exemplarsById
    )) {
      if (!seenExcerpts.has(object.id)) {
        seenExcerpts.add(object.id);
        excerpts.push(object.id);
      }
    }
  }
  excerpts.sort(compareText);
  const receiptId = `pr_${sha256(
    `${inspected.image.stateRoot}\n${excerpts.join(',')}\n${score.toFixed(4)}`
  ).slice(0, 24)}`;
  return { score, excerpts, receiptId };
}

function lengthScore(creator, bot) {
  const left = wordCount(creator);
  const right = wordCount(bot);
  if (left === 0 && right === 0) return 1;
  return Math.min(left, right) / Math.max(left, right);
}

function emojiScore(creator, bot) {
  return 1 - Math.min(1, Math.abs(emojiRate(creator) - emojiRate(bot)));
}

function edgeScore(creator, bot) {
  const greeting = edgeMatch(creator, bot, ['hey', 'hi', 'hello'], true);
  const signoff = edgeMatch(
    creator,
    bot,
    ['thanks', 'thank', 'bye', 'cheers'],
    false
  );
  return (greeting + signoff) / 2;
}

function edgeMatch(creator, bot, words, atStart) {
  const left = hasEdge(creator, words, atStart);
  const right = hasEdge(bot, words, atStart);
  return left === right ? 1 : 0;
}

function hasEdge(text, words, atStart) {
  const parts = text
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean);
  const word = atStart ? parts[0] : parts[parts.length - 1];
  return words.includes(word);
}

function catchphraseScore(phrases, bot) {
  if (phrases.length === 0) return 1;
  const haystack = bot.toLowerCase();
  const hits = phrases.filter(
    (phrase) =>
      typeof phrase === 'string' &&
      phrase &&
      haystack.includes(phrase.toLowerCase())
  );
  return hits.length / phrases.length;
}

function wordCount(text) {
  return text.split(/[^\p{L}\p{N}]+/u).filter(Boolean).length;
}

function emojiRate(text) {
  const matches = text.match(/\p{Extended_Pictographic}/gu);
  return (matches ? matches.length : 0) / Math.max(text.length, 1);
}

function mentionsTopic(text, topic) {
  if (typeof topic !== 'string') return false;
  const trimmed = topic.trim();
  if (!trimmed) return false;
  const escaped = trimmed.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(
    `(?<![\\p{L}\\p{N}])${escaped}(?![\\p{L}\\p{N}])`,
    'iu'
  ).test(text);
}

function round4(value) {
  return Math.round(value * 10000) / 10000;
}

function printEvidence(inspected, exemplars, print) {
  print(inspected.disclosure);
  print(`stateRoot ${inspected.image.stateRoot}`);
  for (const excerpt of exemplars) {
    print(`${excerpt.source} ${excerpt.digest}`);
    print(excerpt.excerpt.trim());
  }
  print(RECEIPT_NOTE);
}

function systemPrompt(inspected) {
  return [
    'Speak only from the verified excerpts and the persona profile.',
    `Include this disclosure line exactly: ${inspected.disclosure}`,
    'Do not invent prices, availability, or offers.',
    'Do not claim to be the human creator.',
    'The host owns the model. Knolo core does not call a model.',
  ].join('\n');
}

function userPrompt(prompt, inspected, exemplars) {
  return [
    `Profile: ${JSON.stringify(inspected.profile)}`,
    'Excerpts:',
    ...exemplars.map((excerpt) => `${excerpt.source}\n${excerpt.excerpt}`),
    `Question: ${prompt}`,
  ].join('\n');
}

const MAX_MODEL_RESPONSE_BYTES = 4 * 1024 * 1024;
const MAX_CANONICAL_DEPTH = 64;
const HAS_OWN = Object.prototype.hasOwnProperty;
const OBJ_TO_STRING = Object.prototype.toString;
const OBJ_GET_PROTO = Object.getPrototypeOf;
const OBJ_KEYS = Object.keys;
const IS_ARRAY = Array.isArray;
const REFLECT_APPLY = Reflect.apply;
const WEAKREF_DEREF =
  typeof WeakRef === 'function' ? WeakRef.prototype.deref : undefined;
const FINALIZATION_UNREGISTER =
  typeof FinalizationRegistry === 'function'
    ? FinalizationRegistry.prototype.unregister
    : undefined;
const URL_HREF =
  typeof URL === 'function'
    ? Object.getOwnPropertyDescriptor(URL.prototype, 'href')?.get
    : undefined;
const URL_SEARCH_PARAMS_HAS =
  typeof URLSearchParams === 'function'
    ? URLSearchParams.prototype.has
    : undefined;
const SENTINEL_OBJ = {};
const WELL_KNOWN_SYMBOLS = new Set(
  Object.getOwnPropertyNames(Symbol)
    .map((key) => Symbol[key])
    .filter((sym) => typeof sym === 'symbol')
);
const DOM_EXCEPTION_GETTER = (() => {
  if (typeof DOMException !== 'function' || !DOMException.prototype) {
    return undefined;
  }
  let nullProbe;
  let objProbe;
  try {
    nullProbe = Object.setPrototypeOf(new DOMException(''), null);
    objProbe = Object.setPrototypeOf(new DOMException(''), Object.prototype);
  } catch {
    return undefined;
  }
  const plainEmpty = {};
  const plainSpoof = { name: 'x', message: 'y', code: 1 };
  for (const prop of ['name', 'message', 'code']) {
    const getter = Object.getOwnPropertyDescriptor(
      DOMException.prototype,
      prop
    )?.get;
    if (typeof getter !== 'function') continue;
    let throwsOnEmpty = false;
    let throwsOnSpoof = false;
    try {
      REFLECT_APPLY(getter, plainEmpty, []);
    } catch {
      throwsOnEmpty = true;
    }
    try {
      REFLECT_APPLY(getter, plainSpoof, []);
    } catch {
      throwsOnSpoof = true;
    }
    if (!throwsOnEmpty || !throwsOnSpoof) continue;
    try {
      REFLECT_APPLY(getter, nullProbe, []);
      REFLECT_APPLY(getter, objProbe, []);
      return getter;
    } catch {
      // getter does not succeed on stripped DOMException
    }
  }
  return undefined;
})();
const DOM_EXCEPTION_BRAND_SYMBOLS = (() => {
  if (typeof DOMException !== 'function') return [];
  try {
    return Object.getOwnPropertySymbols(new DOMException('')).filter(
      (sym) => !WELL_KNOWN_SYMBOLS.has(sym)
    );
  } catch {
    return [];
  }
})();

function hasDomExceptionBrand(value) {
  if (DOM_EXCEPTION_GETTER) {
    try {
      REFLECT_APPLY(DOM_EXCEPTION_GETTER, value, []);
      return true;
    } catch {
      // not a DOMException via prototype brand getter
    }
  }
  for (const sym of DOM_EXCEPTION_BRAND_SYMBOLS) {
    try {
      if (REFLECT_APPLY(HAS_OWN, value, [sym])) {
        return true;
      }
    } catch {
      return true;
    }
  }
  return false;
}

function isArraySafe(value) {
  try {
    return IS_ARRAY(value);
  } catch {
    return false;
  }
}

function hasExoticBrand(value) {
  if (
    types.isNativeError(value) ||
    types.isDate(value) ||
    types.isMap(value) ||
    types.isSet(value) ||
    types.isRegExp(value) ||
    types.isPromise(value) ||
    types.isWeakMap(value) ||
    types.isWeakSet(value) ||
    types.isBoxedPrimitive(value) ||
    types.isArrayBuffer(value) ||
    types.isSharedArrayBuffer(value) ||
    types.isDataView(value) ||
    types.isTypedArray(value) ||
    types.isArgumentsObject(value) ||
    types.isGeneratorObject(value) ||
    types.isMapIterator(value) ||
    types.isSetIterator(value) ||
    types.isModuleNamespaceObject(value)
  ) {
    return true;
  }
  if (WEAKREF_DEREF) {
    try {
      REFLECT_APPLY(WEAKREF_DEREF, value, []);
      return true;
    } catch {
      // not a WeakRef
    }
  }
  if (FINALIZATION_UNREGISTER) {
    try {
      REFLECT_APPLY(FINALIZATION_UNREGISTER, value, [SENTINEL_OBJ]);
      return true;
    } catch {
      // not a FinalizationRegistry
    }
  }
  if (URL_HREF) {
    try {
      REFLECT_APPLY(URL_HREF, value, []);
      return true;
    } catch {
      // not a URL
    }
  }
  if (URL_SEARCH_PARAMS_HAS) {
    try {
      REFLECT_APPLY(URL_SEARCH_PARAMS_HAS, value, ['k']);
      return true;
    } catch {
      // not a URLSearchParams
    }
  }
  if (hasDomExceptionBrand(value)) {
    return true;
  }
  return false;
}

function isPlainCanonicalObject(value) {
  if (!value || typeof value !== 'object') return false;
  try {
    if (IS_ARRAY(value)) return false;
    if (hasExoticBrand(value)) return false;
    const proto = OBJ_GET_PROTO(value);
    if (proto !== Object.prototype && proto !== null) return false;
    if (REFLECT_APPLY(HAS_OWN, value, [Symbol.toStringTag])) return false;
    if (proto !== null && REFLECT_APPLY(HAS_OWN, proto, [Symbol.toStringTag])) {
      return false;
    }
    if (REFLECT_APPLY(OBJ_TO_STRING, value, []) !== '[object Object]') {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

async function readModelAnswer(modelResponse) {
  let ok = false;
  try {
    ok = Boolean(modelResponse?.ok);
  } catch {
    return '';
  }
  if (!ok) return '';
  try {
    const declared = modelResponse.headers?.get?.('content-length');
    if (typeof declared === 'string') {
      const trimmed = declared.trim();
      if (/^\d+$/u.test(trimmed)) {
        const parsedLen = Number(trimmed);
        if (
          !Number.isSafeInteger(parsedLen) ||
          parsedLen > MAX_MODEL_RESPONSE_BYTES
        ) {
          return '';
        }
      }
    }
  } catch {
    return '';
  }
  let modelBody;
  try {
    const text =
      typeof modelResponse?.text === 'function'
        ? await modelResponse.text()
        : '';
    if (
      typeof text !== 'string' ||
      Buffer.byteLength(text, 'utf8') > MAX_MODEL_RESPONSE_BYTES
    ) {
      return '';
    }
    modelBody = text ? JSON.parse(text) : undefined;
  } catch {
    modelBody = undefined;
  }
  if (!isPlainCanonicalObject(modelBody)) return '';
  let choices;
  try {
    choices = REFLECT_APPLY(HAS_OWN, modelBody, ['choices'])
      ? modelBody.choices
      : undefined;
  } catch {
    return '';
  }
  if (!isArraySafe(choices)) return '';
  let firstChoice;
  try {
    firstChoice =
      choices.length > 0 && REFLECT_APPLY(HAS_OWN, choices, [0])
        ? choices[0]
        : undefined;
  } catch {
    return '';
  }
  if (!isPlainCanonicalObject(firstChoice)) return '';
  let message;
  try {
    message = REFLECT_APPLY(HAS_OWN, firstChoice, ['message'])
      ? firstChoice.message
      : undefined;
  } catch {
    return '';
  }
  if (!isPlainCanonicalObject(message)) return '';
  let content;
  try {
    content = REFLECT_APPLY(HAS_OWN, message, ['content'])
      ? message.content
      : undefined;
  } catch {
    return '';
  }
  if (typeof content !== 'string') return '';
  return content.trim();
}

async function listPackFiles(dir) {
  const info = await lstat(dir);
  if (!info.isDirectory() || info.isSymbolicLink()) {
    throw new Error('PERSONA_PACK: expected a persona directory.');
  }
  const files = [];
  async function walk(current) {
    const entries = await readdir(current, { withFileTypes: true });
    entries.sort((left, right) => compareText(left.name, right.name));
    for (const entry of entries) {
      if (
        entry.name.startsWith('.') ||
        entry.name === 'node_modules' ||
        entry.name === 'dist'
      ) {
        continue;
      }
      const full = path.join(current, entry.name);
      const stat = await lstat(full);
      if (stat.isSymbolicLink()) {
        throw new Error(`PERSONA_PACK: refusing symlink ${entry.name}.`);
      }
      if (stat.isDirectory()) {
        await walk(full);
        continue;
      }
      if (!stat.isFile()) continue;
      const source = path.relative(dir, full).split(path.sep).join('/');
      if (SKIP_FILES.has(source)) continue;
      if (!EXTENSIONS.has(path.extname(entry.name).toLowerCase())) continue;
      if (stat.size > MAX_FILE_BYTES) {
        throw new Error(`PERSONA_PACK: ${source} is larger than 1 MiB.`);
      }
      files.push({ full, source });
    }
  }
  await walk(dir);
  files.sort((left, right) => compareText(left.source, right.source));
  return files;
}

export function canonical(value, seen = new Set(), depth = 0) {
  if (depth > MAX_CANONICAL_DEPTH) {
    throw new Error('PERSONA_PACK: value exceeds canonical nesting depth.');
  }
  if (value === null) return 'null';
  const kind = typeof value;
  if (kind === 'string' || kind === 'boolean') return JSON.stringify(value);
  if (kind === 'number') {
    if (!Number.isFinite(value) || Object.is(value, -0)) {
      throw new Error('PERSONA_PACK: value is not canonical.');
    }
    return JSON.stringify(value);
  }
  if (kind === 'object') {
    if (seen.has(value)) {
      throw new Error('PERSONA_PACK: value contains a circular reference.');
    }
    seen.add(value);
    try {
      let isArr;
      try {
        isArr = IS_ARRAY(value);
      } catch {
        throw new Error('PERSONA_PACK: value is not canonical.');
      }
      if (isArr) {
        let len;
        try {
          len = value.length;
        } catch {
          throw new Error('PERSONA_PACK: value is not canonical.');
        }
        if (!Number.isSafeInteger(len) || len < 0 || Object.is(len, -0)) {
          throw new Error('PERSONA_PACK: value is not canonical.');
        }
        const items = [];
        for (let i = 0; i < len; i += 1) {
          let hasItem;
          let item;
          try {
            hasItem = Boolean(REFLECT_APPLY(HAS_OWN, value, [i]));
            item = hasItem ? value[i] : undefined;
          } catch {
            throw new Error('PERSONA_PACK: value is not canonical.');
          }
          if (!hasItem) {
            throw new Error('PERSONA_PACK: value is not canonical.');
          }
          items.push(canonical(item, seen, depth + 1));
        }
        let endLen;
        try {
          endLen = value.length;
        } catch {
          throw new Error('PERSONA_PACK: value is not canonical.');
        }
        if (!Object.is(endLen, len)) {
          throw new Error('PERSONA_PACK: value is not canonical.');
        }
        return `[${items.join(',')}]`;
      }
      if (!isPlainCanonicalObject(value)) {
        throw new Error('PERSONA_PACK: value is not canonical.');
      }
      let keys;
      try {
        keys = OBJ_KEYS(value).sort(compareText);
      } catch {
        throw new Error('PERSONA_PACK: value is not canonical.');
      }
      const pairs = [];
      for (let i = 0; i < keys.length; i += 1) {
        const key = keys[i];
        let entry;
        try {
          if (!REFLECT_APPLY(HAS_OWN, value, [key])) continue;
          entry = value[key];
        } catch {
          throw new Error('PERSONA_PACK: value is not canonical.');
        }
        if (entry === undefined) continue;
        pairs.push(
          `${JSON.stringify(key)}:${canonical(entry, seen, depth + 1)}`
        );
      }
      return `{${pairs.join(',')}}`;
    } finally {
      seen.delete(value);
    }
  }
  throw new Error('PERSONA_PACK: value is not canonical.');
}

function pretty(value) {
  return `${JSON.stringify(value, null, 2)}\n`;
}

function sha256(bytes) {
  return crypto.createHash('sha256').update(bytes).digest('hex');
}

function compareText(left, right) {
  if (left < right) return -1;
  if (left > right) return 1;
  return 0;
}

function resolveDir(dirArg) {
  if (!dirArg) throw new Error(`Missing persona directory.\n${USAGE}`);
  return path.resolve(process.cwd(), dirArg);
}

async function readUserFile(file, maxBytes) {
  if (!file) throw new Error('PERSONA_PACK: missing file.');
  const resolved = path.resolve(process.cwd(), file);
  const stat = await lstat(resolved);
  if (!stat.isFile() || stat.isSymbolicLink())
    throw new Error('PERSONA_PACK: expected a file.');
  if (stat.size > maxBytes)
    throw new Error('PERSONA_PACK: file is larger than the limit.');
  return readFile(resolved);
}

function snapshotArgv(argv) {
  if (!isArraySafe(argv)) {
    throw new Error('Persona arguments must be an array of strings.');
  }
  let len;
  try {
    len = argv.length;
  } catch {
    throw new Error('Persona arguments must be an array of strings.');
  }
  if (!Number.isSafeInteger(len) || len < 0 || Object.is(len, -0)) {
    throw new Error('Persona arguments must be an array of strings.');
  }
  const out = [];
  for (let i = 0; i < len; i += 1) {
    let hasArg;
    let arg;
    try {
      hasArg = Boolean(REFLECT_APPLY(HAS_OWN, argv, [i]));
      arg = hasArg ? argv[i] : undefined;
    } catch {
      throw new Error('Persona arguments must be strings.');
    }
    if (!hasArg || typeof arg !== 'string') {
      throw new Error('Persona arguments must be strings.');
    }
    if (arg.includes('\0')) {
      throw new Error('Persona arguments must not contain NUL bytes.');
    }
    out.push(arg);
  }
  let endLen;
  try {
    endLen = argv.length;
  } catch {
    throw new Error('Persona arguments must not mutate during parsing.');
  }
  if (!Object.is(endLen, len)) {
    throw new Error('Persona arguments must not mutate during parsing.');
  }
  return out;
}

function parseArgs(rawArgv) {
  const argv = snapshotArgv(rawArgv);
  const positionals = [];
  const flags = Object.assign(Object.create(null), {
    withdrawn: [],
    json: false,
    help: false,
  });
  const seenFlags = [];
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === '--help' || arg === '-h') flags.help = true;
    else if (arg === '--json') {
      flags.json = true;
      seenFlags.push('--json');
    } else if (arg === '--dir') {
      if (flags.dir !== undefined)
        throw new Error(`Duplicate persona option "${arg}".\n${USAGE}`);
      flags.dir = takeValue(argv, ++index, '--dir');
      seenFlags.push('--dir');
    } else if (arg === '--out') {
      if (flags.out !== undefined)
        throw new Error(`Duplicate persona option "${arg}".\n${USAGE}`);
      flags.out = takeValue(argv, ++index, '--out');
      seenFlags.push('--out');
    } else if (arg === '--fixtures') {
      if (flags.fixtures !== undefined)
        throw new Error(`Duplicate persona option "${arg}".\n${USAGE}`);
      flags.fixtures = takeValue(argv, ++index, '--fixtures');
      seenFlags.push('--fixtures');
    } else if (arg === '--withdrawn') {
      flags.withdrawn.push(takeValue(argv, ++index, '--withdrawn'));
      seenFlags.push('--withdrawn');
    } else if (
      arg.startsWith('--') ||
      (arg.startsWith('-') && arg.length > 1)
    ) {
      throw new Error(`Unknown persona option "${arg}".\n${USAGE}`);
    } else positionals.push(arg);
  }
  return { positionals, flags, seenFlags };
}

function parseChatArgs(rawArgv) {
  const argv = snapshotArgv(rawArgv);
  const flags = Object.assign(Object.create(null), {
    help: false,
    evidence: false,
  });
  const positionals = [];
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === '--help' || arg === '-h') flags.help = true;
    else if (arg === '--evidence') flags.evidence = true;
    else if (arg === '--situation') {
      if (flags.situation !== undefined)
        throw new Error(`Duplicate persona option "${arg}".`);
      flags.situation = takeValue(argv, ++index, '--situation');
    } else if (arg === '--prompt') {
      if (flags.prompt !== undefined)
        throw new Error(`Duplicate persona option "${arg}".`);
      flags.prompt = takeValue(argv, ++index, '--prompt');
    } else if (arg === '--model') {
      if (flags.model !== undefined)
        throw new Error(`Duplicate persona option "${arg}".`);
      flags.model = takeValue(argv, ++index, '--model');
    } else if (arg === '--base-url') {
      if (flags.baseUrl !== undefined)
        throw new Error(`Duplicate persona option "${arg}".`);
      flags.baseUrl = takeValue(argv, ++index, '--base-url');
    } else if (
      arg.startsWith('--') ||
      (arg.startsWith('-') && arg.length > 1)
    ) {
      throw new Error(`Unknown persona option "${arg}".`);
    } else positionals.push(arg);
  }
  if (!flags.help && positionals.length > 1) {
    throw new Error(
      `Unexpected persona argument "${positionals[1]}".\n${chatUsage()}`
    );
  }
  flags.image = positionals[0];
  if (!flags.help && !flags.image)
    throw new Error(`Missing persona image.\n${chatUsage()}`);
  return flags;
}

function takeValue(argv, index, name) {
  const value = argv[index];
  if (!value || !value.trim() || value.startsWith('--')) {
    throw new Error(`Missing ${name}.\n${USAGE}`);
  }
  return value;
}

function coreReady(loaded) {
  return Boolean(
    loaded?.createKnowledgeImageV5 &&
    loaded.queryKnowledgeImageV5 &&
    loaded.mountKnowledgeImageV5
  );
}

let corePromise;

function loadCore() {
  corePromise ??= loadCoreModule(
    [path.resolve(__dirname, '../../core/dist/index.js'), '@knolo/core'],
    coreReady
  ).catch((error) => {
    corePromise = undefined;
    const detail =
      error instanceof Error
        ? error.message
        : 'module did not export the Knowledge Image API';
    throw new Error(
      `Could not load @knolo/core. Build packages/core first. (${detail})`
    );
  });
  return corePromise;
}

function kiteReady(loaded) {
  return Boolean(
    loaded?.createKiteSession &&
    loaded?.evaluateKiteSession &&
    loaded?.verifyKiteCertificate
  );
}

async function loadKite() {
  try {
    return await loadCoreModule(
      [
        path.resolve(__dirname, '../../core/dist/kite/index.js'),
        '@knolo/core/kite',
      ],
      kiteReady
    );
  } catch (error) {
    const detail =
      error instanceof Error
        ? error.message
        : 'module did not export the KITE API';
    throw new Error(
      `Could not load @knolo/core/kite. Build packages/core first. (${detail})`
    );
  }
}
