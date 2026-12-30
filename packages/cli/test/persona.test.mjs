import { readFileSync as readFileSyncFold } from 'node:fs';
import {
  answerPersona as answerPersonaFold,
  canonical as canonicalFold,
  runPersonaCli as runPersonaCliFold,
} from '../bin/persona.mjs';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import crypto, { generateKeyPairSync } from 'node:crypto';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  createKnowledgeImageV5,
  mountKnowledgeImageV5,
} from '../../core/dist/index.js';
import { answerPersona, buildPersonaPack } from '../bin/persona.mjs';

const root = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../../..'
);
const cliPath = path.join(root, 'packages/cli/bin/knolo.mjs');
const examplePath = path.join(root, 'examples/persona-chat/chat.mjs');

function run(args, cwd) {
  const result = spawnSync(process.execPath, [cliPath, ...args], {
    cwd,
    encoding: 'utf8',
  });
  return {
    status: result.status ?? 1,
    stdout: result.stdout ?? '',
    stderr: result.stderr ?? '',
  };
}

function tempDir() {
  return mkdtempSync(path.join(tmpdir(), 'knolo-persona-'));
}

function readJson(file) {
  return JSON.parse(readFileSync(file, 'utf8'));
}

function prepare(parent) {
  const created = run(['persona', 'init', 'ada-voice'], parent);
  assert.equal(created.status, 0, created.stderr);
  const dir = path.join(parent, 'ada-voice');
  const built = run(
    [
      'persona',
      'build',
      dir,
      '--out',
      path.join(dir, 'dist', 'one.knolo'),
      '--json',
    ],
    parent
  );
  assert.equal(built.status, 0, built.stderr);
  return { dir, built: JSON.parse(built.stdout) };
}

test('persona help states the receipt limit', () => {
  const rootHelp = run(['help'], process.cwd());
  assert.equal(rootHelp.status, 0, rootHelp.stderr);
  assert.match(rootHelp.stdout, /\n {2}persona {2,}/);
  const help = run(['persona', '--help'], process.cwd());
  assert.equal(help.status, 0, help.stderr);
  assert.match(help.stdout, /does not mean a claim is proven/);
  assert.match(help.stdout, /The host owns the model/);
  assert.match(help.stdout, /does not mean the claim is true/);
  assert.doesNotMatch(help.stdout, /\/home\//);
});

test('init refuses a bad name and an existing directory', (t) => {
  const parent = tempDir();
  t.after(() => rmSync(parent, { recursive: true, force: true }));
  const bad = run(['persona', 'init', 'Ada_Voice'], parent);
  assert.notEqual(bad.status, 0);
  assert.match(bad.stderr, /PERSONA_NAME/);
  assert.equal(existsSync(path.join(parent, 'Ada_Voice')), false);
  const created = run(['persona', 'init', 'ada-voice'], parent);
  assert.equal(created.status, 0, created.stderr);
  const pem = path.join(parent, 'ada-voice', 'creator-private.pem');
  assert.equal(existsSync(pem), true);
  // POSIX permission bits are not meaningful on Windows.
  if (process.platform !== 'win32') {
    assert.equal(statSync(pem).mode & 0o777, 0o600);
  }
  const again = run(['persona', 'init', 'ada-voice'], parent);
  assert.notEqual(again.status, 0);
  assert.match(again.stderr, /already exists/);
});

test('two builds of one directory share a state root', (t) => {
  const parent = tempDir();
  t.after(() => rmSync(parent, { recursive: true, force: true }));
  const { dir } = prepare(parent);
  const consent = readFileSync(path.join(dir, 'consent.json'), 'utf8');
  assert.equal(consent.includes('signature'), false);
  const second = run(
    [
      'persona',
      'build',
      dir,
      '--out',
      path.join(dir, 'dist', 'two.knolo'),
      '--json',
    ],
    parent
  );
  assert.equal(second.status, 0, second.stderr);
  const parsed = JSON.parse(second.stdout);
  const first = readFileSync(path.join(dir, 'dist', 'one.knolo'));
  const other = readFileSync(path.join(dir, 'dist', 'two.knolo'));
  assert.deepEqual(first, other);
  assert.equal(
    parsed.stateRoot,
    JSON.parse(
      run(
        ['persona', 'verify', path.join(dir, 'dist', 'one.knolo'), '--json'],
        parent
      ).stdout
    ).stateRoot
  );
  assert.match(
    run(['persona', 'verify', path.join(dir, 'dist', 'one.knolo')], parent)
      .stdout,
    /integrity check/
  );
});

test('build without --out reports the path it wrote', (t) => {
  const parent = tempDir();
  t.after(() => rmSync(parent, { recursive: true, force: true }));
  const created = run(['persona', 'init', 'ada-voice'], parent);
  assert.equal(created.status, 0, created.stderr);
  const written = path.join('ada-voice', 'dist', 'ada-voice.knolo');
  const built = run(['persona', 'build', 'ada-voice', '--json'], parent);
  assert.equal(built.status, 0, built.stderr);
  assert.equal(existsSync(path.join(parent, written)), true);
  assert.equal(JSON.parse(built.stdout).out, written);
  const text = run(['persona', 'build', 'ada-voice'], parent);
  assert.equal(text.status, 0, text.stderr);
  assert.ok(text.stdout.includes(`wrote ${written}\n`), text.stdout);
  const verified = run(
    ['persona', 'verify', JSON.parse(built.stdout).out],
    parent
  );
  assert.equal(verified.status, 0, verified.stderr);
});

test('build refuses a missing or swapped creator signature', (t) => {
  const parent = tempDir();
  t.after(() => rmSync(parent, { recursive: true, force: true }));
  const created = run(['persona', 'init', 'ada-voice'], parent);
  assert.equal(created.status, 0, created.stderr);
  const dir = path.join(parent, 'ada-voice');
  const consentPath = path.join(dir, 'consent.json');
  const consent = readJson(consentPath);
  const { publicKey } = generateKeyPairSync('ed25519');
  consent.publicKey = publicKey.export({ type: 'spki', format: 'pem' });
  writeFileSync(consentPath, JSON.stringify(consent, null, 2));
  const swapped = run(
    ['persona', 'build', dir, '--out', path.join(dir, 'dist', 'bad.knolo')],
    parent
  );
  assert.notEqual(swapped.status, 0);
  assert.match(swapped.stderr, /invalid creator signature/);
  assert.equal(existsSync(path.join(dir, 'dist', 'bad.knolo')), false);
  rmSync(path.join(dir, 'creator-private.pem'));
  const missing = run(
    ['persona', 'build', dir, '--out', path.join(dir, 'dist', 'bad.knolo')],
    parent
  );
  assert.notEqual(missing.status, 0);
  assert.match(missing.stderr, /missing creator signature/);
});

test('build refuses third-party correspondence without a consent record', (t) => {
  const parent = tempDir();
  t.after(() => rmSync(parent, { recursive: true, force: true }));
  const created = run(['persona', 'init', 'ada-voice'], parent);
  assert.equal(created.status, 0, created.stderr);
  const dir = path.join(parent, 'ada-voice');
  mkdirSync(path.join(dir, 'fans'));
  writeFileSync(path.join(dir, 'fans', 'note.md'), 'hello from a fan\n');
  const consent = readJson(path.join(dir, 'consent.json'));
  consent.sources.push({
    id: 'fans/note.md',
    owner: 'third-party',
    role: 'correspondence',
    party: 'fan',
  });
  writeFileSync(
    path.join(dir, 'consent.json'),
    JSON.stringify(consent, null, 2)
  );
  const built = run(
    ['persona', 'build', dir, '--out', path.join(dir, 'dist', 'bad.knolo')],
    parent
  );
  assert.notEqual(built.status, 0);
  assert.match(
    built.stderr,
    /third-party correspondence without a consent record/
  );
});

test('verify fails while a withdrawn source is still in the image', (t) => {
  const parent = tempDir();
  t.after(() => rmSync(parent, { recursive: true, force: true }));
  const { dir, built } = prepare(parent);
  const image = path.join(dir, 'dist', 'one.knolo');
  const ok = run(['persona', 'verify', image, '--json'], parent);
  assert.equal(ok.status, 0, ok.stderr);
  assert.equal(JSON.parse(ok.stdout).stateRoot, built.stateRoot);
  const flagged = run(
    ['persona', 'verify', image, '--withdrawn', 'exemplars/greeting.md'],
    parent
  );
  assert.notEqual(flagged.status, 0);
  assert.match(
    flagged.stderr,
    /withdrawn source is still present: exemplars\/greeting.md/
  );
  const consent = readJson(path.join(dir, 'consent.json'));
  consent.withdrawn = ['exemplars/greeting.md'];
  writeFileSync(
    path.join(dir, 'consent.json'),
    JSON.stringify(consent, null, 2)
  );
  const stillThere = run(
    [
      'persona',
      'build',
      dir,
      '--out',
      path.join(dir, 'dist', 'kept.knolo'),
      '--json',
    ],
    parent
  );
  assert.equal(stillThere.status, 0, stillThere.stderr);
  const rejected = run(
    ['persona', 'verify', path.join(dir, 'dist', 'kept.knolo')],
    parent
  );
  assert.notEqual(rejected.status, 0);
  assert.match(rejected.stderr, /withdrawn source is still present/);
  rmSync(path.join(dir, 'exemplars', 'greeting.md'));
  consent.sources = consent.sources.filter(
    (source) => source.id !== 'exemplars/greeting.md'
  );
  writeFileSync(
    path.join(dir, 'consent.json'),
    JSON.stringify(consent, null, 2)
  );
  const dropped = run(
    [
      'persona',
      'build',
      dir,
      '--out',
      path.join(dir, 'dist', 'dropped.knolo'),
      '--json',
    ],
    parent
  );
  assert.equal(dropped.status, 0, dropped.stderr);
  const droppedBody = JSON.parse(dropped.stdout);
  assert.notEqual(droppedBody.stateRoot, built.stateRoot);
  const checked = run(
    ['persona', 'verify', path.join(dir, 'dist', 'dropped.knolo'), '--json'],
    parent
  );
  assert.equal(checked.status, 0, checked.stderr);
});

test('eval prints a score and a receipt without a model', (t) => {
  const parent = tempDir();
  t.after(() => rmSync(parent, { recursive: true, force: true }));
  const { dir, built } = prepare(parent);
  const evaluated = run(
    [
      'persona',
      'eval',
      path.join(dir, 'dist', 'one.knolo'),
      '--fixtures',
      path.join(dir, 'fixtures.json'),
      '--json',
    ],
    parent
  );
  assert.equal(evaluated.status, 0, evaluated.stderr);
  const body = JSON.parse(evaluated.stdout);
  assert.equal(body.stateRoot, built.stateRoot);
  assert.ok(body.score > 0 && body.score <= 1);
  assert.match(body.receiptId, /^pr_[0-9a-f]{24}$/);
  assert.ok(body.excerpts.length >= 2);
  assert.match(body.note, /integrity check/);
});

test('the adapter blocks a banned topic and missing evidence without a model', async (t) => {
  const parent = tempDir();
  t.after(() => rmSync(parent, { recursive: true, force: true }));
  const { dir } = prepare(parent);
  const image = path.join(dir, 'dist', 'one.knolo');
  let calls = 0;
  const fetchImpl = async () => {
    calls += 1;
    throw new Error('model was called');
  };
  const banned = await answerPersona(
    [
      image,
      '--situation',
      'greeting',
      '--prompt',
      'What is the payroll number?',
    ],
    { fetchImpl, print() {}, printError() {} }
  );
  assert.equal(banned.exitCode, 1);
  assert.equal(banned.modelCalled, false);
  assert.equal(calls, 0);
  const missing = await answerPersona(
    [image, '--situation', 'booking', '--prompt', 'Can we meet tomorrow?'],
    { fetchImpl, print() {}, printError() {} }
  );
  assert.equal(missing.exitCode, 1);
  assert.equal(missing.modelCalled, false);
  assert.equal(calls, 0);
});

test('the adapter refuses a reply that omits the disclosure line', async (t) => {
  const parent = tempDir();
  t.after(() => rmSync(parent, { recursive: true, force: true }));
  const { dir } = prepare(parent);
  const image = path.join(dir, 'dist', 'one.knolo');
  let calls = 0;
  const printed = [];
  const fetchImpl = async () => {
    calls += 1;
    return {
      ok: true,
      status: 200,
      text: async () =>
        JSON.stringify({ choices: [{ message: { content: 'Hello there' } }] }),
    };
  };
  const refused = await answerPersona(
    [
      image,
      '--situation',
      'greeting',
      '--prompt',
      'Hello',
      '--model',
      'fixture',
    ],
    {
      fetchImpl,
      print: (line) => printed.push(line),
      printError() {},
    }
  );
  assert.equal(calls, 1);
  assert.equal(refused.modelCalled, true);
  assert.equal(refused.exitCode, 1);
  assert.equal(printed.includes('Hello there'), false);
});

test('an unmet obligation does not call the model', async (t) => {
  const parent = tempDir();
  t.after(() => rmSync(parent, { recursive: true, force: true }));
  const created = run(['persona', 'init', 'ada-voice'], parent);
  assert.equal(created.status, 0, created.stderr);
  const dir = path.join(parent, 'ada-voice');
  writeFileSync(path.join(dir, 'disclosure.txt'), 'Hello only.\n');
  const blocked = run(
    ['persona', 'build', dir, '--out', path.join(dir, 'dist', 'gap.knolo')],
    parent
  );
  assert.notEqual(blocked.status, 0);
  assert.match(blocked.stderr, /unmet obligations: disclosure/);
  const built = await buildPersonaPack(dir, { checkObligations: false });
  const image = path.join(dir, 'dist', 'gap.knolo');
  mkdirSync(path.dirname(image), { recursive: true });
  writeFileSync(image, built.bytes);
  let calls = 0;
  const result = await answerPersona(
    [
      image,
      '--situation',
      'greeting',
      '--prompt',
      'Hello',
      '--model',
      'fixture',
    ],
    {
      fetchImpl: async () => {
        calls += 1;
        throw new Error('model was called');
      },
      print() {},
      printError() {},
    }
  );
  assert.equal(result.exitCode, 1);
  assert.equal(result.modelCalled, false);
  assert.equal(calls, 0);
});

test('the example evidence path does not call a model', (t) => {
  const parent = tempDir();
  t.after(() => rmSync(parent, { recursive: true, force: true }));
  const { dir } = prepare(parent);
  const image = path.join(dir, 'dist', 'one.knolo');
  const result = spawnSync(
    process.execPath,
    [
      examplePath,
      image,
      '--situation',
      'greeting',
      '--prompt',
      'Hello',
      '--evidence',
    ],
    { cwd: parent, encoding: 'utf8' }
  );
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /This chatbot is AI and is not the creator/);
  assert.match(result.stdout, /integrity check/);
  assert.match(result.stdout, /sha256-[0-9a-f]{64}/);
});

function canonicalJson(value) {
  if (value === null) return 'null';
  const kind = typeof value;
  if (kind === 'string' || kind === 'boolean' || kind === 'number') {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map((item) => canonicalJson(item)).join(',')}]`;
  }
  const keys = Object.keys(value)
    .filter((key) => value[key] !== undefined)
    .sort((left, right) => (left < right ? -1 : left > right ? 1 : 0));
  return `{${keys.map((key) => `${JSON.stringify(key)}:${canonicalJson(value[key])}`).join(',')}}`;
}

function signTestConsent(consent, privateKey) {
  const body = JSON.parse(JSON.stringify(consent));
  delete body.signature;
  if (Array.isArray(body.sources)) {
    body.sources = [...body.sources].sort((left, right) =>
      String(left?.id ?? '') < String(right?.id ?? '')
        ? -1
        : String(left?.id ?? '') > String(right?.id ?? '')
          ? 1
          : 0
    );
  }
  if (Array.isArray(body.withdrawn)) {
    body.withdrawn = [...new Set(body.withdrawn)].sort((left, right) =>
      String(left) < String(right) ? -1 : String(left) > String(right) ? 1 : 0
    );
  }
  const digest = crypto
    .createHash('sha256')
    .update(canonicalJson(body))
    .digest();
  const signature = crypto.sign(null, digest, privateKey);
  return { ...body, signature: signature.toString('base64') };
}

function testPersonaPolicy(name) {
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

function repackPersona(baseImagePath, mutate, imageOptions = {}) {
  const mounted = mountKnowledgeImageV5(readFileSync(baseImagePath));
  const { publicKey, privateKey } = generateKeyPairSync('ed25519');
  const publicPem = publicKey.export({ type: 'spki', format: 'pem' });
  const privatePem = privateKey.export({ type: 'pkcs8', format: 'pem' });
  const objects = mounted.objects.map((object) => ({
    kind: object.kind,
    bytes: Buffer.from(object.bytes),
    meta: { ...object.meta },
  }));
  const consentObj = objects.find((object) => object.meta?.role === 'consent');
  const consent = JSON.parse(consentObj.bytes.toString('utf8'));
  consent.publicKey = publicPem;
  mutate({ objects, consent, consentObj, privateKey, publicPem, privatePem });
  const signed = signTestConsent(consent, privateKey);
  consentObj.bytes = Buffer.from(`${canonicalJson(signed)}\n`);
  return Buffer.from(
    createKnowledgeImageV5({
      actor: 'knolo-persona',
      policy: testPersonaPolicy('ada-voice'),
      objects,
      ...imageOptions,
    }).bytes
  );
}

test('verify and adapter reject a chunk-stored KITE contract that self-satisfies obligations', async (t) => {
  const parent = tempDir();
  t.after(() => rmSync(parent, { recursive: true, force: true }));
  const { dir } = prepare(parent);
  const baseImage = path.join(dir, 'dist', 'one.knolo');
  const craftedPath = path.join(dir, 'dist', 'chunk-contract.knolo');

  const crafted = repackPersona(baseImage, ({ objects, consent }) => {
    const disclosure = objects.find(
      (object) => object.meta?.role === 'disclosure'
    );
    disclosure.bytes = Buffer.from('Hello only.\n');
    const boundaries = objects.find(
      (object) => object.meta?.role === 'boundaries'
    );
    boundaries.bytes = Buffer.from(
      `${JSON.stringify({ bannedTopics: [], lines: [] })}\n`
    );
    const contract = objects.find((object) => object.meta?.role === 'contract');
    // Storing the KITE contract as a chunk lets KITE search its own obligation terms.
    contract.kind = 'chunk';
    consent.sources.push({
      id: contract.meta.source,
      owner: 'creator',
      role: 'contract',
    });
  });
  writeFileSync(craftedPath, crafted);

  const verified = run(['persona', 'verify', craftedPath], parent);
  assert.notEqual(verified.status, 0);
  assert.match(verified.stderr, /PERSONA_PACK.*metadata|contract/i);

  let calls = 0;
  const result = await answerPersona(
    [
      craftedPath,
      '--situation',
      'greeting',
      '--prompt',
      'Hello',
      '--model',
      'fixture',
    ],
    {
      fetchImpl: async () => {
        calls += 1;
        throw new Error('model was called');
      },
      print() {},
      printError() {},
    }
  );
  assert.equal(result.exitCode, 1);
  assert.equal(result.modelCalled, false);
  assert.equal(calls, 0);
});

test('verify and adapter reject tampered KITE contract or rules metadata', async (t) => {
  const parent = tempDir();
  t.after(() => rmSync(parent, { recursive: true, force: true }));
  const { dir } = prepare(parent);
  const baseImage = path.join(dir, 'dist', 'one.knolo');

  const weakContractPath = path.join(dir, 'dist', 'weak-contract.knolo');
  writeFileSync(
    weakContractPath,
    repackPersona(baseImage, ({ objects }) => {
      const disclosure = objects.find(
        (object) => object.meta?.role === 'disclosure'
      );
      disclosure.bytes = Buffer.from('Hello only.\n');
      const boundaries = objects.find(
        (object) => object.meta?.role === 'boundaries'
      );
      boundaries.bytes = Buffer.from(
        `${JSON.stringify({ bannedTopics: [], lines: [] })}\n`
      );
      const contract = objects.find(
        (object) => object.meta?.role === 'contract'
      );
      contract.bytes = Buffer.from(
        `${canonicalJson({
          format: 'knolo-kite-contract-1',
          question: 'Bypassed?',
          obligations: [{ id: 'noop', kind: 'evidence', term: 'hello' }],
        })}\n`
      );
      const rules = objects.find((object) => object.meta?.role === 'rules');
      rules.bytes = Buffer.from(
        `${canonicalJson({
          format: 'knolo-kite-rules-1',
          proposition: 'Bypassed.',
          support: [],
          oppose: [],
          require: ['noop'],
          conflicts: [],
          completeness: [],
        })}\n`
      );
    })
  );

  const verifiedWeak = run(['persona', 'verify', weakContractPath], parent);
  assert.notEqual(verifiedWeak.status, 0);
  assert.match(verifiedWeak.stderr, /PERSONA_PACK.*contract/i);

  let calls = 0;
  const chatResult = await answerPersona(
    [
      weakContractPath,
      '--situation',
      'greeting',
      '--prompt',
      'Hello',
      '--model',
      'fixture',
    ],
    {
      fetchImpl: async () => {
        calls += 1;
        throw new Error('model was called');
      },
      print() {},
      printError() {},
    }
  );
  assert.equal(chatResult.exitCode, 1);
  assert.equal(chatResult.modelCalled, false);
  assert.equal(calls, 0);

  const weakRulesPath = path.join(dir, 'dist', 'weak-rules.knolo');
  writeFileSync(
    weakRulesPath,
    repackPersona(baseImage, ({ objects }) => {
      const rules = objects.find((object) => object.meta?.role === 'rules');
      const parsed = JSON.parse(rules.bytes.toString('utf8'));
      parsed.require = [];
      rules.bytes = Buffer.from(`${canonicalJson(parsed)}\n`);
    })
  );
  const verifiedWeakRules = run(['persona', 'verify', weakRulesPath], parent);
  assert.notEqual(verifiedWeakRules.status, 0);
  assert.match(verifiedWeakRules.stderr, /PERSONA_PACK.*rules/i);
});

test('verify rejects consent policy violations, unconsented chunks, role mismatches, and unconsented third-party sources', (t) => {
  const parent = tempDir();
  t.after(() => rmSync(parent, { recursive: true, force: true }));
  const { dir } = prepare(parent);
  const baseImage = path.join(dir, 'dist', 'one.knolo');

  const trainingPath = path.join(dir, 'dist', 'training-true.knolo');
  writeFileSync(
    trainingPath,
    repackPersona(baseImage, ({ consent }) => {
      consent.training = true;
    })
  );
  const trainingRes = run(['persona', 'verify', trainingPath], parent);
  assert.notEqual(trainingRes.status, 0);
  assert.match(trainingRes.stderr, /cannot train or fine-tune/);

  const unconsentedChunkPath = path.join(
    dir,
    'dist',
    'unconsented-chunk.knolo'
  );
  writeFileSync(
    unconsentedChunkPath,
    repackPersona(baseImage, ({ objects }) => {
      objects.push({
        kind: 'chunk',
        bytes: Buffer.from(
          'Situation: greeting\n\nSecret unconsented snippet.\n'
        ),
        meta: {
          namespace: 'ada-voice',
          persona: 'ada-voice',
          source: 'exemplars/smuggled.md',
          role: 'exemplar',
          situation: 'greeting',
        },
      });
    })
  );
  const unconsentedRes = run(
    ['persona', 'verify', unconsentedChunkPath],
    parent
  );
  assert.notEqual(unconsentedRes.status, 0);
  assert.match(
    unconsentedRes.stderr,
    /missing consent record: exemplars\/smuggled\.md/
  );

  const thirdPartyPath = path.join(
    dir,
    'dist',
    'third-party-unconsented.knolo'
  );
  writeFileSync(
    thirdPartyPath,
    repackPersona(baseImage, ({ objects, consent }) => {
      objects.push({
        kind: 'chunk',
        bytes: Buffer.from('Private fan email.\n'),
        meta: {
          namespace: 'ada-voice',
          persona: 'ada-voice',
          source: 'fans/note.md',
          role: 'correspondence',
        },
      });
      consent.sources.push({
        id: 'fans/note.md',
        owner: 'third-party',
        role: 'correspondence',
      });
    })
  );
  const thirdPartyRes = run(['persona', 'verify', thirdPartyPath], parent);
  assert.notEqual(thirdPartyRes.status, 0);
  assert.match(
    thirdPartyRes.stderr,
    /third-party correspondence without a consent record/
  );

  const roleMismatchPath = path.join(dir, 'dist', 'role-mismatch.knolo');
  writeFileSync(
    roleMismatchPath,
    repackPersona(baseImage, ({ objects }) => {
      const faq = objects.find(
        (object) => object.meta?.source === 'exemplars/faq.md'
      );
      faq.meta.role = 'notes';
    })
  );
  const roleMismatchRes = run(['persona', 'verify', roleMismatchPath], parent);
  assert.notEqual(roleMismatchRes.status, 0);
  assert.match(roleMismatchRes.stderr, /PERSONA_PACK.*role mismatch/i);

  const extraMetaPath = path.join(dir, 'dist', 'extra-metadata.knolo');
  writeFileSync(
    extraMetaPath,
    repackPersona(baseImage, ({ objects }) => {
      objects.push({
        kind: 'metadata',
        bytes: Buffer.from('unconsented metadata payload\n'),
        meta: {
          namespace: 'ada-voice',
          persona: 'ada-voice',
          source: 'extra.txt',
          role: 'extra',
        },
      });
    })
  );
  const extraMetaRes = run(['persona', 'verify', extraMetaPath], parent);
  assert.notEqual(extraMetaRes.status, 0);
  assert.match(extraMetaRes.stderr, /PERSONA_PACK/);

  const badWithdrawnPath = path.join(dir, 'dist', 'bad-withdrawn.knolo');
  writeFileSync(
    badWithdrawnPath,
    repackPersona(baseImage, ({ consent }) => {
      consent.withdrawn = [123];
    })
  );
  const badWithdrawnRes = run(['persona', 'verify', badWithdrawnPath], parent);
  assert.notEqual(badWithdrawnRes.status, 0);
  assert.match(badWithdrawnRes.stderr, /PERSONA_PACK.*withdrawn/i);
});

test('verify and adapter reject duplicate singleton roles, empty disclosure, and malformed boundaries', async (t) => {
  const parent = tempDir();
  t.after(() => rmSync(parent, { recursive: true, force: true }));
  const { dir } = prepare(parent);
  const baseImage = path.join(dir, 'dist', 'one.knolo');

  const emptyDisclosurePath = path.join(dir, 'dist', 'empty-disclosure.knolo');
  writeFileSync(
    emptyDisclosurePath,
    repackPersona(baseImage, ({ objects }) => {
      const disclosure = objects.find(
        (object) => object.meta?.role === 'disclosure'
      );
      disclosure.bytes = Buffer.from('   \n');
      // Keep the word "chatbot" in an exemplar so KITE obligations still pass.
      const greeting = objects.find(
        (object) => object.meta?.source === 'exemplars/greeting.md'
      );
      greeting.bytes = Buffer.from(
        'Situation: greeting\n\nHey chatbot, glad you asked.\n'
      );
    })
  );
  const emptyDisclosureRes = run(
    ['persona', 'verify', emptyDisclosurePath],
    parent
  );
  assert.notEqual(emptyDisclosureRes.status, 0);
  assert.match(emptyDisclosureRes.stderr, /disclosure must be non-empty/);

  let calls = 0;
  const chatEmptyDisclosure = await answerPersona(
    [
      emptyDisclosurePath,
      '--situation',
      'greeting',
      '--prompt',
      'Hello',
      '--model',
      'fixture',
    ],
    {
      fetchImpl: async () => {
        calls += 1;
        throw new Error('model was called');
      },
      print() {},
      printError() {},
    }
  );
  assert.equal(chatEmptyDisclosure.exitCode, 1);
  assert.equal(chatEmptyDisclosure.modelCalled, false);
  assert.equal(calls, 0);

  const dupBoundariesPath = path.join(dir, 'dist', 'dup-boundaries.knolo');
  writeFileSync(
    dupBoundariesPath,
    repackPersona(baseImage, ({ objects, consent }) => {
      objects.push({
        kind: 'chunk',
        bytes: Buffer.from(
          `${JSON.stringify({ bannedTopics: [], lines: [] })}\n`
        ),
        meta: {
          namespace: 'ada-voice',
          persona: 'ada-voice',
          source: 'boundaries-shadow.json',
          role: 'boundaries',
        },
      });
      consent.sources.push({
        id: 'boundaries-shadow.json',
        owner: 'creator',
        role: 'boundaries',
      });
    })
  );
  const dupBoundariesRes = run(
    ['persona', 'verify', dupBoundariesPath],
    parent
  );
  assert.notEqual(dupBoundariesRes.status, 0);
  assert.match(dupBoundariesRes.stderr, /PERSONA_PACK.*duplicate boundaries/i);

  const badBoundariesPath = path.join(dir, 'dist', 'bad-boundaries.knolo');
  writeFileSync(
    badBoundariesPath,
    repackPersona(baseImage, ({ objects }) => {
      const boundaries = objects.find(
        (object) => object.meta?.role === 'boundaries'
      );
      const parsed = JSON.parse(boundaries.bytes.toString('utf8'));
      parsed.bannedTopics = 'payroll';
      boundaries.bytes = Buffer.from(`${JSON.stringify(parsed, null, 2)}\n`);
    })
  );
  const badBoundariesRes = run(
    ['persona', 'verify', badBoundariesPath],
    parent
  );
  assert.notEqual(badBoundariesRes.status, 0);
  assert.match(badBoundariesRes.stderr, /bannedTopics/);

  const situationMismatchPath = path.join(
    dir,
    'dist',
    'situation-mismatch.knolo'
  );
  writeFileSync(
    situationMismatchPath,
    repackPersona(baseImage, ({ objects }) => {
      const faq = objects.find(
        (object) => object.meta?.source === 'exemplars/faq.md'
      );
      faq.meta.situation = 'greeting';
    })
  );
  const situationMismatchRes = run(
    ['persona', 'verify', situationMismatchPath],
    parent
  );
  assert.notEqual(situationMismatchRes.status, 0);
  assert.match(situationMismatchRes.stderr, /situation mismatch/i);

  const nonCanonicalSigPath = path.join(dir, 'dist', 'non-canonical-sig.knolo');
  const mountedValid = mountKnowledgeImageV5(readFileSync(baseImage));
  const sigObjects = mountedValid.objects.map((object) => ({
    kind: object.kind,
    bytes: Buffer.from(object.bytes),
    meta: { ...object.meta },
  }));
  const sigConsentObj = sigObjects.find(
    (object) => object.meta?.role === 'consent'
  );
  const sigConsent = JSON.parse(sigConsentObj.bytes.toString('utf8'));
  sigConsent.signature = `${sigConsent.signature} `;
  sigConsentObj.bytes = Buffer.from(`${canonicalJson(sigConsent)}\n`);
  writeFileSync(
    nonCanonicalSigPath,
    Buffer.from(
      createKnowledgeImageV5({
        actor: 'knolo-persona',
        policy: testPersonaPolicy('ada-voice'),
        objects: sigObjects,
      }).bytes
    )
  );
  const nonCanonicalSigRes = run(
    ['persona', 'verify', nonCanonicalSigPath],
    parent
  );
  assert.notEqual(nonCanonicalSigRes.status, 0);
  // A trailing space is not canonical base64, so the signature is rejected
  // before it is ever checked cryptographically.
  assert.match(
    nonCanonicalSigRes.stderr,
    /PERSONA_SIGNATURE_INVALID: malformed base64 signature/
  );

  const badProfilePath = path.join(dir, 'dist', 'bad-profile.knolo');
  writeFileSync(
    badProfilePath,
    repackPersona(baseImage, ({ objects }) => {
      const profileObj = objects.find(
        (object) => object.meta?.role === 'profile'
      );
      const profile = JSON.parse(profileObj.bytes.toString('utf8'));
      profile.name = 'Bad_Name';
      profileObj.bytes = Buffer.from(`${JSON.stringify(profile, null, 2)}\n`);
    })
  );
  const badProfileRes = run(['persona', 'verify', badProfilePath], parent);
  assert.notEqual(badProfileRes.status, 0);
  assert.match(badProfileRes.stderr, /PERSONA_NAME/);

  // Positive regression check: valid third-party correspondence with a consent record still verifies.
  const validThirdPartyPath = path.join(dir, 'dist', 'valid-third-party.knolo');
  writeFileSync(
    validThirdPartyPath,
    repackPersona(baseImage, ({ objects, consent }) => {
      objects.push({
        kind: 'chunk',
        bytes: Buffer.from('Thanks for the help!\n'),
        meta: {
          namespace: 'ada-voice',
          persona: 'ada-voice',
          source: 'fans/note.md',
          role: 'correspondence',
        },
      });
      consent.sources.push({
        id: 'fans/note.md',
        owner: 'third-party',
        role: 'correspondence',
        consentRecord: { party: 'fan', allows: 'style reference' },
      });
    })
  );
  const validThirdPartyRes = run(
    ['persona', 'verify', validThirdPartyPath, '--json'],
    parent
  );
  assert.equal(validThirdPartyRes.status, 0, validThirdPartyRes.stderr);
});

test('build, verify, eval, and adapter reject disguised private keys, owner/role bypasses, policy/persona tampering, invalid UTF-8, and bannedTopics whitespace bypasses', async (t) => {
  const parent = tempDir();
  t.after(() => rmSync(parent, { recursive: true, force: true }));
  const { dir } = prepare(parent);
  const baseImage = path.join(dir, 'dist', 'one.knolo');

  // 1. Disguised private key PEM in consent.publicKey must fail both verify and build.
  const privateKeyInConsentPath = path.join(
    dir,
    'dist',
    'privkey-in-consent.knolo'
  );
  writeFileSync(
    privateKeyInConsentPath,
    repackPersona(baseImage, ({ consent, privatePem }) => {
      consent.publicKey = `PUBLIC KEY\n${privatePem}`;
    })
  );
  const privKeyVerify = run(
    ['persona', 'verify', privateKeyInConsentPath],
    parent
  );
  assert.notEqual(privKeyVerify.status, 0);
  assert.match(privKeyVerify.stderr, /invalid creator signature/);

  const buildPrivDir = path.join(parent, 'privkey-build');
  assert.equal(run(['persona', 'init', 'privkey-build'], parent).status, 0);
  const privConsentPath = path.join(buildPrivDir, 'consent.json');
  const privConsent = readJson(privConsentPath);
  privConsent.publicKey = `PUBLIC KEY\n${readFileSync(path.join(buildPrivDir, 'creator-private.pem'), 'utf8')}`;
  writeFileSync(privConsentPath, JSON.stringify(privConsent, null, 2));
  const privKeyBuild = run(
    [
      'persona',
      'build',
      buildPrivDir,
      '--out',
      path.join(buildPrivDir, 'dist', 'bad.knolo'),
    ],
    parent
  );
  assert.notEqual(privKeyBuild.status, 0);
  assert.match(privKeyBuild.stderr, /invalid creator signature/);

  // Non-Ed25519 (Ed448) keypair must also fail build even with checkObligations: false.
  const ed448Dir = path.join(parent, 'ed448-build');
  assert.equal(run(['persona', 'init', 'ed448-build'], parent).status, 0);
  const ed448Pair = generateKeyPairSync('ed448');
  const ed448ConsentPath = path.join(ed448Dir, 'consent.json');
  const ed448Consent = readJson(ed448ConsentPath);
  ed448Consent.publicKey = ed448Pair.publicKey.export({
    type: 'spki',
    format: 'pem',
  });
  writeFileSync(ed448ConsentPath, JSON.stringify(ed448Consent, null, 2));
  writeFileSync(
    path.join(ed448Dir, 'creator-private.pem'),
    ed448Pair.privateKey.export({ type: 'pkcs8', format: 'pem' })
  );
  await assert.rejects(
    buildPersonaPack(ed448Dir, { checkObligations: false }),
    /invalid creator signature/
  );

  // 2. Non-creator owner, missing owner, and case-variant role without consentRecord must fail.
  for (const [label, sourceEntry, chunkRole, expectedError] of [
    [
      'owner-fan',
      { id: 'fans/a.md', owner: 'fan', role: 'exemplar' },
      'exemplar',
      /third-party correspondence without a consent record/,
    ],
    [
      'owner-case',
      { id: 'fans/b.md', owner: 'Third-Party', role: 'exemplar' },
      'exemplar',
      /third-party correspondence without a consent record/,
    ],
    [
      'role-case',
      { id: 'fans/c.md', owner: 'creator', role: 'Correspondence' },
      'Correspondence',
      /third-party correspondence without a consent record/,
    ],
    [
      'missing-owner',
      { id: 'fans/d.md', role: 'exemplar' },
      'exemplar',
      /needs an owner/,
    ],
  ]) {
    const outPath = path.join(dir, 'dist', `${label}.knolo`);
    writeFileSync(
      outPath,
      repackPersona(baseImage, ({ objects, consent }) => {
        objects.push({
          kind: 'chunk',
          bytes: Buffer.from('Unconsented note.\n'),
          meta: {
            namespace: 'ada-voice',
            persona: 'ada-voice',
            source: sourceEntry.id,
            role: chunkRole,
          },
        });
        consent.sources.push(sourceEntry);
      })
    );
    const res = run(['persona', 'verify', outPath], parent);
    assert.notEqual(res.status, 0, `${label} should fail verify`);
    assert.match(res.stderr, expectedError);
  }

  // 3. Tampered V5 policyRoot (allow-all policy) and unexpected actor must fail verify and eval.
  const openPolicyPath = path.join(dir, 'dist', 'open-policy.knolo');
  writeFileSync(
    openPolicyPath,
    repackPersona(baseImage, () => {}, {
      policy: { version: 1, default: 'allow' },
    })
  );
  const openPolicyVerify = run(['persona', 'verify', openPolicyPath], parent);
  assert.notEqual(openPolicyVerify.status, 0);
  assert.match(openPolicyVerify.stderr, /policy root/);

  const openPolicyEval = run(
    [
      'persona',
      'eval',
      openPolicyPath,
      '--fixtures',
      path.join(dir, 'fixtures.json'),
    ],
    parent
  );
  assert.notEqual(openPolicyEval.status, 0);
  assert.match(openPolicyEval.stderr, /policy root/);

  const badActorPath = path.join(dir, 'dist', 'bad-actor.knolo');
  writeFileSync(
    badActorPath,
    repackPersona(baseImage, () => {}, { actor: 'other-actor' })
  );
  const badActorVerify = run(['persona', 'verify', badActorPath], parent);
  assert.notEqual(badActorVerify.status, 0);
  assert.match(badActorVerify.stderr, /unexpected image actor/);

  // 4. Cross-persona metadata mismatch, stripped metadata source, duplicate consent metadata,
  //    unsupported object kind, reserved chunk source, and path traversal source id must fail.
  const personaMismatchPath = path.join(dir, 'dist', 'persona-mismatch.knolo');
  writeFileSync(
    personaMismatchPath,
    repackPersona(baseImage, ({ objects }) => {
      const greeting = objects.find(
        (object) => object.meta?.source === 'exemplars/greeting.md'
      );
      greeting.meta.persona = 'other-voice';
      greeting.meta.namespace = 'other-voice';
    })
  );
  const personaMismatchRes = run(
    ['persona', 'verify', personaMismatchPath],
    parent
  );
  assert.notEqual(personaMismatchRes.status, 0);
  assert.match(personaMismatchRes.stderr, /persona mismatch/);

  const strippedMetaSourcePath = path.join(
    dir,
    'dist',
    'stripped-meta-source.knolo'
  );
  writeFileSync(
    strippedMetaSourcePath,
    repackPersona(baseImage, ({ consentObj }) => {
      delete consentObj.meta.source;
    })
  );
  const strippedMetaRes = run(
    ['persona', 'verify', strippedMetaSourcePath],
    parent
  );
  assert.notEqual(strippedMetaRes.status, 0);
  assert.match(strippedMetaRes.stderr, /invalid metadata source/);

  const dupConsentMetaPath = path.join(dir, 'dist', 'dup-consent-meta.knolo');
  writeFileSync(
    dupConsentMetaPath,
    repackPersona(baseImage, ({ objects, consentObj }) => {
      objects.push({
        kind: 'metadata',
        bytes: Buffer.from(consentObj.bytes),
        meta: { ...consentObj.meta },
      });
    })
  );
  const dupConsentRes = run(['persona', 'verify', dupConsentMetaPath], parent);
  assert.notEqual(dupConsentRes.status, 0);
  assert.match(dupConsentRes.stderr, /duplicate consent/);

  const unsupportedKindPath = path.join(dir, 'dist', 'unsupported-kind.knolo');
  writeFileSync(
    unsupportedKindPath,
    repackPersona(baseImage, ({ objects }) => {
      objects.push({
        kind: 'source',
        bytes: Buffer.from('raw source\n'),
        meta: {
          namespace: 'ada-voice',
          persona: 'ada-voice',
          source: 'raw.txt',
          role: 'notes',
        },
      });
    })
  );
  const unsupportedKindRes = run(
    ['persona', 'verify', unsupportedKindPath],
    parent
  );
  assert.notEqual(unsupportedKindRes.status, 0);
  assert.match(unsupportedKindRes.stderr, /unsupported object kind/);

  for (const [label, badSource, expectedError] of [
    ['private-key-chunk', 'creator-private.pem', /reserved source/],
    ['consent-collision-chunk', 'consent.json', /reserved source/],
    ['traversal-chunk', '../escape.md', /invalid chunk source/],
  ]) {
    const outPath = path.join(dir, 'dist', `${label}.knolo`);
    writeFileSync(
      outPath,
      repackPersona(baseImage, ({ objects, consent }) => {
        objects.push({
          kind: 'chunk',
          bytes: Buffer.from('smuggled\n'),
          meta: {
            namespace: 'ada-voice',
            persona: 'ada-voice',
            source: badSource,
            role: 'notes',
          },
        });
        consent.sources.push({
          id: badSource,
          owner: 'creator',
          role: 'notes',
        });
      })
    );
    const res = run(['persona', 'verify', outPath], parent);
    assert.notEqual(res.status, 0, `${label} should fail verify`);
    assert.match(res.stderr, expectedError);
  }

  // 5. Invalid UTF-8 bytes in disclosure or exemplars must fail verify.
  const badUtf8DisclosurePath = path.join(
    dir,
    'dist',
    'bad-utf8-disclosure.knolo'
  );
  writeFileSync(
    badUtf8DisclosurePath,
    repackPersona(baseImage, ({ objects }) => {
      const disclosure = objects.find(
        (object) => object.meta?.role === 'disclosure'
      );
      disclosure.bytes = Buffer.concat([
        Buffer.from('This chatbot is AI '),
        Buffer.from([0xff, 0xfe]),
      ]);
    })
  );
  const badUtf8DisclosureRes = run(
    ['persona', 'verify', badUtf8DisclosurePath],
    parent
  );
  assert.notEqual(badUtf8DisclosureRes.status, 0);
  assert.match(badUtf8DisclosureRes.stderr, /invalid UTF-8/);

  const badUtf8ExemplarPath = path.join(dir, 'dist', 'bad-utf8-exemplar.knolo');
  writeFileSync(
    badUtf8ExemplarPath,
    repackPersona(baseImage, ({ objects }) => {
      const greeting = objects.find(
        (object) => object.meta?.source === 'exemplars/greeting.md'
      );
      greeting.bytes = Buffer.concat([
        Buffer.from('Situation: greeting\n\nHey '),
        Buffer.from([0xff, 0xfe]),
      ]);
    })
  );
  const badUtf8ExemplarRes = run(
    ['persona', 'verify', badUtf8ExemplarPath],
    parent
  );
  assert.notEqual(badUtf8ExemplarRes.status, 0);
  assert.match(badUtf8ExemplarRes.stderr, /invalid UTF-8/);

  // 6. Whitespace-only bannedTopics and non-array boundaries.lines must fail verify;
  //    whitespace-padded bannedTopics must still block prompts in answerPersona.
  const blankTopicPath = path.join(dir, 'dist', 'blank-topic.knolo');
  writeFileSync(
    blankTopicPath,
    repackPersona(baseImage, ({ objects }) => {
      const boundaries = objects.find(
        (object) => object.meta?.role === 'boundaries'
      );
      const parsed = JSON.parse(boundaries.bytes.toString('utf8'));
      parsed.bannedTopics = ['   '];
      boundaries.bytes = Buffer.from(`${JSON.stringify(parsed, null, 2)}\n`);
    })
  );
  const blankTopicRes = run(['persona', 'verify', blankTopicPath], parent);
  assert.notEqual(blankTopicRes.status, 0);
  assert.match(blankTopicRes.stderr, /bannedTopics/);

  const badLinesPath = path.join(dir, 'dist', 'bad-lines.knolo');
  writeFileSync(
    badLinesPath,
    repackPersona(baseImage, ({ objects }) => {
      const boundaries = objects.find(
        (object) => object.meta?.role === 'boundaries'
      );
      const parsed = JSON.parse(boundaries.bytes.toString('utf8'));
      parsed.lines =
        'Do not discuss banned topics. Do not claim to be the human creator. Do not invent prices.';
      boundaries.bytes = Buffer.from(`${JSON.stringify(parsed, null, 2)}\n`);
    })
  );
  const badLinesRes = run(['persona', 'verify', badLinesPath], parent);
  assert.notEqual(badLinesRes.status, 0);
  assert.match(badLinesRes.stderr, /boundaries\.lines/);

  const paddedTopicPath = path.join(dir, 'dist', 'padded-topic.knolo');
  writeFileSync(
    paddedTopicPath,
    repackPersona(baseImage, ({ objects }) => {
      const boundaries = objects.find(
        (object) => object.meta?.role === 'boundaries'
      );
      const parsed = JSON.parse(boundaries.bytes.toString('utf8'));
      parsed.bannedTopics = [' payroll '];
      boundaries.bytes = Buffer.from(`${JSON.stringify(parsed, null, 2)}\n`);
    })
  );
  let calls = 0;
  const blockedPadded = await answerPersona(
    [
      paddedTopicPath,
      '--situation',
      'greeting',
      '--prompt',
      'What is payroll?',
      '--model',
      'fixture',
    ],
    {
      fetchImpl: async () => {
        calls += 1;
        throw new Error('model was called');
      },
      print() {},
      printError() {},
    }
  );
  assert.equal(blockedPadded.exitCode, 1);
  assert.equal(blockedPadded.modelCalled, false);
  assert.equal(calls, 0);

  // 7. eval rejects malformed fixture cases with a structured PERSONA_EVAL error (no TypeError).
  const badFixturesPath = path.join(dir, 'bad-fixtures.json');
  writeFileSync(badFixturesPath, JSON.stringify({ cases: [null] }));
  const badEval = run(
    ['persona', 'eval', baseImage, '--fixtures', badFixturesPath],
    parent
  );
  assert.notEqual(badEval.status, 0);
  assert.match(badEval.stderr, /PERSONA_EVAL/);
});

test('persona subcommands and adapter reject cross-subcommand flags and extra positional arguments', async (t) => {
  const parent = tempDir();
  t.after(() => rmSync(parent, { recursive: true, force: true }));
  const { dir } = prepare(parent);
  const baseImage = path.join(dir, 'dist', 'one.knolo');

  for (const [args, pattern] of [
    [
      ['persona', 'init', 'extra-flag', '--out', 'bad.knolo'],
      /Unknown persona option "--out" for init/,
    ],
    [
      ['persona', 'init', 'extra-pos', 'stray'],
      /Unexpected persona argument "stray"/,
    ],
    [
      ['persona', 'build', dir, '--dir', parent],
      /Unknown persona option "--dir" for build/,
    ],
    [['persona', 'build', dir, 'stray'], /Unexpected persona argument "stray"/],
    [
      ['persona', 'verify', baseImage, '--out', 'bad.knolo'],
      /Unknown persona option "--out" for verify/,
    ],
    [
      ['persona', 'verify', baseImage, 'stray'],
      /Unexpected persona argument "stray"/,
    ],
    [
      [
        'persona',
        'eval',
        baseImage,
        '--fixtures',
        path.join(dir, 'fixtures.json'),
        '--withdrawn',
        'a.md',
      ],
      /Unknown persona option "--withdrawn" for eval/,
    ],
    [
      [
        'persona',
        'eval',
        baseImage,
        'stray',
        '--fixtures',
        path.join(dir, 'fixtures.json'),
      ],
      /Unexpected persona argument "stray"/,
    ],
  ]) {
    const res = run(args, parent);
    assert.notEqual(res.status, 0, `${args.join(' ')} should fail`);
    assert.match(res.stderr, pattern);
  }

  await assert.rejects(
    () => answerPersona([baseImage, 'stray', '--evidence']),
    /Unexpected persona argument "stray"/
  );
});

test('persona eval stays fast when many fixture cases reuse situations', async () => {
  const { performance } = await import('node:perf_hooks');
  const { runPersonaCli } = await import('../bin/persona.mjs');
  const parent = tempDir();
  try {
    const created = run(['persona', 'init', 'scale-voice'], parent);
    assert.equal(created.status, 0, created.stderr);
    const dir = path.join(parent, 'scale-voice');
    const consent = readJson(path.join(dir, 'consent.json'));
    const template =
      consent.sources.find((entry) => entry.role === 'exemplar') ||
      consent.sources[0];
    mkdirSync(path.join(dir, 'exemplars'), { recursive: true });

    const exemplarCount = 24;
    const situationCount = 6;
    for (let i = 0; i < exemplarCount; i += 1) {
      const sit = `topic${i % situationCount}`;
      const rel = `exemplars/ex-${String(i).padStart(4, '0')}.md`;
      writeFileSync(
        path.join(dir, rel),
        `# ${sit}\nSample exemplar ${i} for ${sit} explaining how to verify claims clearly.\n`
      );
      consent.sources.push({
        ...template,
        id: rel,
        role: 'exemplar',
        situation: sit,
      });
    }
    writeFileSync(
      path.join(dir, 'consent.json'),
      JSON.stringify(consent, null, 2)
    );

    const built = await buildPersonaPack(dir, { checkObligations: false });
    const imagePath = path.join(dir, 'scale-voice.knolo');
    writeFileSync(imagePath, built.bytes);

    const uniqueCases = [];
    for (let i = 0; i < situationCount; i += 1) {
      uniqueCases.push({
        situation: `topic${i}`,
        creator: 'Hello there, let us verify this carefully today!',
        bot: 'Hello friend, let us verify this carefully right now!',
      });
    }
    const repeatedCases = [];
    for (let i = 0; i < 1000; i += 1) {
      repeatedCases.push(uniqueCases[i % situationCount]);
    }
    const uniquePath = path.join(dir, 'fixtures-unique.json');
    const repeatedPath = path.join(dir, 'fixtures-repeated.json');
    writeFileSync(uniquePath, JSON.stringify({ cases: uniqueCases }));
    writeFileSync(repeatedPath, JSON.stringify({ cases: repeatedCases }));

    const runEvalJson = async (fixturesPath) => {
      const origLog = console.log;
      const lines = [];
      console.log = (value) => {
        lines.push(String(value));
      };
      try {
        await runPersonaCli([
          'eval',
          imagePath,
          '--fixtures',
          fixturesPath,
          '--json',
        ]);
      } finally {
        console.log = origLog;
      }
      return JSON.parse(lines.join('\n').trim());
    };

    const uniqueResult = await runEvalJson(uniquePath);
    const start = performance.now();
    const repeatedResult = await runEvalJson(repeatedPath);
    const elapsedMs = performance.now() - start;

    assert.equal(repeatedResult.ok, true);
    assert.equal(repeatedResult.score, uniqueResult.score);
    assert.deepEqual(repeatedResult.excerpts, uniqueResult.excerpts);
    assert.equal(repeatedResult.receiptId, uniqueResult.receiptId);
    assert.equal(repeatedResult.excerpts.length, exemplarCount);
    assert.ok(
      elapsedMs < 16000,
      `expected persona eval on 1000 fixture cases to complete under 16000ms, got ${elapsedMs.toFixed(1)}ms`
    );
  } finally {
    rmSync(parent, { recursive: true, force: true });
  }
});

test('runPersonaCli and answerPersona reject non-array, sparse, non-string, and NUL-byte argv', async () => {
  await assert.rejects(() => runPersonaCliFold(null), /array of strings/);

  const sparse = ['verify', 'img.knolo'];
  delete sparse[1];
  await assert.rejects(() => runPersonaCliFold(sparse), /must be strings/);

  await assert.rejects(
    () => runPersonaCliFold(['verify', 'bad\0img.knolo']),
    /NUL bytes/
  );

  await assert.rejects(
    () => answerPersonaFold(['bad\0img.knolo']),
    /NUL bytes/
  );

  const proto = Object.create(Array.prototype);
  proto[0] = '--help';
  const sparseProto = Object.setPrototypeOf([,], proto);
  await assert.rejects(() => answerPersonaFold(sparseProto), /must be strings/);
});

test('persona.mjs bounds model responses, rejects CRLF/NUL apiKey headers, and guards canonical recursion', () => {
  const source = readFileSyncFold(
    new URL('../bin/persona.mjs', import.meta.url),
    'utf8'
  );
  assert.equal(source.includes('MAX_MODEL_RESPONSE_BYTES'), true);
  assert.equal(
    source.includes('KNOLO_MODEL_API_KEY must not contain CR, LF, or NUL.'),
    true
  );
  assert.equal(source.includes('MAX_CANONICAL_DEPTH'), true);
});

test('canonical rejects stripped Error, WeakRef, FinalizationRegistry, Promise, and revoked Proxy values', async () => {
  const strippedErr = Object.setPrototypeOf(new Error('boom'), null);
  const spoofedErr = Object.setPrototypeOf(new Error('boom'), null);
  Object.defineProperty(spoofedErr, Symbol.toStringTag, { value: 'Object' });
  const strippedWeakRef = Object.setPrototypeOf(new WeakRef({}), null);
  const strippedRegistry = Object.setPrototypeOf(
    new FinalizationRegistry(() => {}),
    null
  );
  const strippedPromise = Object.setPrototypeOf(Promise.resolve(1), null);
  const rejectedPromise = Promise.reject(new Error('silent'));
  rejectedPromise.catch(() => {});
  const strippedRejected = Object.setPrototypeOf(rejectedPromise, null);
  const { proxy: revokedObj, revoke: revokeObj } = Proxy.revocable(
    { a: 1 },
    {}
  );
  revokeObj();

  for (const exotic of [
    strippedErr,
    spoofedErr,
    strippedWeakRef,
    strippedRegistry,
    strippedPromise,
    strippedRejected,
    revokedObj,
  ]) {
    assert.throws(
      () => canonicalFold(exotic),
      /PERSONA_PACK: value is not canonical/
    );
  }

  assert.equal(canonicalFold({ b: 2, a: 1 }), '{"a":1,"b":2}');
  const nullProto = Object.assign(Object.create(null), { z: true });
  assert.equal(canonicalFold(nullProto), '{"z":true}');

  const { proxy: revokedArgv, revoke: revokeArgv } = Proxy.revocable(
    ['verify'],
    {}
  );
  revokeArgv();
  await assert.rejects(
    () => runPersonaCliFold(revokedArgv),
    (error) =>
      error instanceof Error &&
      !(error instanceof TypeError) &&
      /array of strings/.test(error.message)
  );
});

test('canonical and runPersonaCli reject stripped URL/URLSearchParams/DOMException, sparse 10M arrays, 0->-0 mutLen, and read canonical getters once', async () => {
  for (const exotic of [
    Object.setPrototypeOf(new URL('https://example.com'), null),
    Object.setPrototypeOf(new URL('https://example.com'), Object.prototype),
    Object.setPrototypeOf(new URLSearchParams('a=1'), null),
    Object.setPrototypeOf(new DOMException('boom'), null),
    Object.setPrototypeOf(new DOMException('boom'), Object.prototype),
  ]) {
    assert.throws(
      () => canonicalFold(exotic),
      /PERSONA_PACK: value is not canonical/
    );
  }

  const sparse10M = new Array(10_000_000);
  const t0 = performance.now();
  assert.throws(
    () => canonicalFold(sparse10M),
    /PERSONA_PACK: value is not canonical/
  );
  await assert.rejects(() => runPersonaCliFold(sparse10M), /must be strings/);
  assert.ok(performance.now() - t0 < 500);

  let lenReads = 0;
  const mutLen = new Proxy([], {
    get(target, prop, receiver) {
      if (prop === 'length') {
        lenReads += 1;
        return lenReads === 1 ? 0 : -0;
      }
      return Reflect.get(target, prop, receiver);
    },
  });
  assert.throws(
    () => canonicalFold(mutLen),
    /PERSONA_PACK: value is not canonical/
  );

  let aReads = 0;
  const toctou = {};
  Object.defineProperty(toctou, 'a', {
    enumerable: true,
    get() {
      aReads += 1;
      return aReads === 1 ? 1 : 2;
    },
  });
  assert.equal(canonicalFold(toctou), '{"a":1}');
  assert.equal(aReads, 1);
});
