import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { mkdir, mkdtemp, readdir, rm, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { createKnowledgeImageV5 } from '@knolo/core';
import { askCortex, createCortexSession } from '@knolo/core/cortex';
import {
  createKarDossier,
  createKarSession,
  evaluateKar,
  renderKarDossier,
} from '@knolo/core/kar';
import {
  cegNodeId,
  compileCegSource,
  parseCegSource,
} from '@knolo/core/kar/authoring';
import { digestScopeSources } from '@knolo/box';

const nodeRequire = createRequire(import.meta.url);
const { NodeOperationError } = nodeRequire('n8n-workflow');
const { Knolo, canRequireKnoloModules } = nodeRequire(
  '../dist/nodes/Knolo/Knolo.node.js'
);

const encoder = new TextEncoder();
const evidenceReceipts = /^er_[a-f0-9]{24}\.json$/u;

function hash(bytes) {
  return createHash('sha256').update(bytes).digest('hex');
}

function allowPolicy(principal = 'n8n:reader') {
  return {
    version: 1,
    default: 'deny',
    rules: [
      {
        effect: 'allow',
        action: 'query',
        principal,
        kind: 'chunk',
      },
      {
        effect: 'allow',
        action: 'read',
        principal,
        kind: 'chunk',
      },
    ],
  };
}

async function fixture(t, overrides = {}) {
  const root = await mkdtemp(path.join(os.tmpdir(), 'knolo-n8n-hardening-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const policy = overrides.policy ?? allowPolicy();
  const image = createKnowledgeImageV5({
    policy,
    objects: [
      {
        kind: 'chunk',
        bytes: encoder.encode(
          'Annual enterprise refunds are available within 30 days.'
        ),
        meta: { namespace: 'support' },
      },
      {
        kind: 'chunk',
        bytes: encoder.encode('Monthly plans are available within 14 days.'),
        meta: { namespace: 'support' },
      },
    ],
  });
  const refunds = image.objects.find((object) =>
    new TextDecoder().decode(object.bytes).includes('Annual enterprise refunds')
  );
  const imagePath = path.join(root, 'support.v5');
  const policyPath = path.join(root, 'policy.json');
  await writeFile(imagePath, image.bytes);
  await writeFile(policyPath, JSON.stringify(policy));
  const parameters = {
    operation: overrides.operation ?? 'search',
    agentId: overrides.agentId ?? 'n8n',
    mountId: overrides.mountId ?? 'image',
    imagePath: overrides.imagePath ?? imagePath,
    sha256: overrides.sha256 ?? hash(image.bytes),
    stateRoot: overrides.stateRoot ?? image.stateRoot,
    policyPath: overrides.policyPath ?? policyPath,
    auditDir: overrides.auditDir ?? path.join(root, 'audit'),
    principal: overrides.principal ?? 'n8n:reader',
    grokHome: overrides.grokHome ?? '',
    builtAt: overrides.builtAt ?? '',
    sourceDigest: overrides.sourceDigest ?? '',
    sourceRoots: overrides.sourceRoots ?? '',
    karGraphPath: overrides.karGraphPath ?? '',
    karGraphSha256: overrides.karGraphSha256 ?? '',
    query: overrides.query ?? 'available',
    limit: overrides.limit ?? 0,
    objectId: overrides.objectId ?? refunds.id,
    imageId: overrides.imageId ?? '',
    proposition: overrides.proposition ?? '',
    plan: overrides.plan ?? '',
    result: overrides.result ?? '',
    dossier: overrides.dossier ?? '',
    trace: overrides.trace ?? '',
    question: overrides.question ?? '',
  };
  return { root, image, parameters };
}

function execute(parameters, items, options = {}) {
  const node = new Knolo();
  const context = {
    getInputData() {
      return items;
    },
    getNode() {
      return {
        id: 'knolo',
        name: 'Knolo',
        type: 'n8n-nodes-knolo.knolo',
        typeVersion: 1,
        position: [0, 0],
        parameters,
      };
    },
    getNodeParameter(name) {
      if (!Object.hasOwn(parameters, name)) {
        throw new Error(`unexpected parameter ${name}`);
      }
      return parameters[name];
    },
    continueOnFail() {
      return options.continueOnFail === true;
    },
  };
  return node.execute.call(context);
}

async function receiptNames(auditDir, pattern = /^qr_[a-f0-9]{24}\.json$/u) {
  try {
    return (await readdir(auditDir)).filter((name) => pattern.test(name));
  } catch (error) {
    if (error && (error.code === 'ENOENT' || error.code === 'ENOTDIR')) {
      return [];
    }
    throw error;
  }
}

const karBounds = {
  maxAnchorNodes: 8,
  maxClosureNodes: 32,
  maxClosureEdges: 32,
  maxFrontierEvidence: 8,
  maxRequirementsPerFrontier: 4,
  maxEvidenceBindings: 8,
  maxCoverVisits: 1000,
};

const supportSource = `format: ceg-source-1
concepts:
  customer:
    label: Customer
  cancellation:
    label: Cancellation
evidence:
  policy:
    source: policy.txt
relations:
  - from: customer
    type: permits
    to: cancellation
bindings:
  - concept: cancellation
    evidence: policy
    requirements:
      - cancel-allowed
requirements:
  - cancel-allowed
`;

function supportPlan() {
  return {
    version: 1,
    anchor: {
      mode: 'supplied',
      witness: [{ nodeId: cegNodeId('customer'), queryTerm: 'evidence' }],
    },
    frontierMap: { permits: 'F_S' },
    depth: 2,
    cardinalityBound: 8,
    coverageMode: 'requirements',
    requirements: {
      F_S: ['cancel-allowed'],
      F_O: [],
      F_Q: [],
      F_T: [],
      F_A: [],
    },
    floors: { F_S: '1', F_O: '0', F_Q: '0', F_T: '0', F_A: '0' },
    profile: 'minimum-cover',
    asOf: '2026-06-01',
    minAuthority: null,
    bounds: { ...karBounds },
    lexical: null,
  };
}

async function karFixture(t, overrides = {}) {
  const loaded = await fixture(t, {
    operation: 'karEvaluate',
    policy: overrides.policy ?? allowPolicy(),
    ...overrides,
  });
  const image = createKnowledgeImageV5({
    actor: 'kar-v1-support',
    sequence: 1,
    policy: overrides.policy ?? allowPolicy(),
    objects: [
      {
        kind: 'chunk',
        bytes: encoder.encode(
          'The customer may cancel. This sentence is evidence for the plan.'
        ),
        meta: { source: 'policy.txt' },
      },
    ],
  });
  await writeFile(loaded.parameters.imagePath, image.bytes);
  loaded.parameters.sha256 = hash(image.bytes);
  loaded.parameters.stateRoot = image.stateRoot;
  const parsed = parseCegSource(supportSource);
  assert.equal(parsed.ok, true);
  const compiled = compileCegSource({
    source: parsed.source,
    image: image.bytes,
  });
  assert.equal(compiled.ok, true);
  const graphBytes = Buffer.from(`${JSON.stringify(compiled.sidecar)}\n`);
  const graphPath = path.join(loaded.root, 'support.kar.json');
  await writeFile(graphPath, graphBytes);
  loaded.parameters.karGraphPath = graphPath;
  loaded.parameters.karGraphSha256 = hash(graphBytes);
  loaded.image = image;
  loaded.graph = compiled.sidecar;
  loaded.graphBytes = graphBytes;
  loaded.plan = supportPlan();
  loaded.proposition = 'What evidence supports cancellation?';
  return loaded;
}

async function cortexFixture(t, overrides = {}) {
  const loaded = await fixture(t, { operation: 'cortexVerify', ...overrides });
  const image = createKnowledgeImageV5({
    actor: 'cortex-conformance',
    sequence: 1,
    policy: overrides.policy ?? allowPolicy(),
    objects: [
      {
        kind: 'chunk',
        bytes: encoder.encode('The valve inspection passed.'),
        meta: { source: 'a.txt' },
      },
      {
        kind: 'chunk',
        bytes: encoder.encode('The pump was replaced.'),
        meta: { source: 'b.txt' },
      },
    ],
  });
  await writeFile(loaded.parameters.imagePath, image.bytes);
  loaded.parameters.sha256 = hash(image.bytes);
  loaded.parameters.stateRoot = image.stateRoot;
  const session = await createCortexSession({ image: image.bytes });
  const found = await askCortex(session, {
    question: 'valve',
    mode: 'find_relevant',
  });
  loaded.image = image;
  loaded.found = found;
  return loaded;
}

test('search rejects invalid limit values instead of failing open to default', async (t) => {
  const loaded = await fixture(t, { query: 'available' });
  for (const badLimit of [
    -1,
    -50,
    Number.NaN,
    Number.POSITIVE_INFINITY,
    Number.NEGATIVE_INFINITY,
    1.5,
    'abc',
    '-1',
    '2',
    true,
    {},
    [],
  ]) {
    loaded.parameters.limit = badLimit;
    await assert.rejects(
      () => execute(loaded.parameters, [{ json: {} }]),
      (error) => {
        assert.ok(error instanceof NodeOperationError, String(badLimit));
        assert.match(error.message, /^QUERY_INVALID: /);
        return true;
      },
      `expected limit=${String(badLimit)} to reject`
    );
  }
  assert.deepEqual(await receiptNames(loaded.parameters.auditDir), []);

  for (const emptyLimit of [0, '', '   ', undefined, null]) {
    loaded.parameters.limit = emptyLimit;
    const [output] = await execute(loaded.parameters, [{ json: {} }]);
    assert.equal(output[0].json.hits.length, 2);
  }
});

test('config validation errors wrap as NodeOperationError and honor continueOnFail', async (t) => {
  const loaded = await fixture(t);
  loaded.parameters.imagePath = '';

  await assert.rejects(
    () => execute(loaded.parameters, [{ json: {} }]),
    (error) => {
      assert.ok(error instanceof NodeOperationError);
      assert.match(error.message, /^IMAGE_INVALID: /);
      return true;
    }
  );

  const [continued] = await execute(
    loaded.parameters,
    [{ json: {} }, { json: {} }],
    { continueOnFail: true }
  );
  assert.equal(continued.length, 2);
  assert.match(continued[0].json.error, /^IMAGE_INVALID: /);
  assert.equal(continued[1].json.error, continued[0].json.error);
  assert.equal(continued[0].pairedItem.item, 0);
  assert.equal(continued[1].pairedItem.item, 1);

  const [empty] = await execute(loaded.parameters, [], {
    continueOnFail: true,
  });
  assert.equal(empty.length, 1);
  assert.match(empty[0].json.error, /^IMAGE_INVALID: /);
  assert.deepEqual(await receiptNames(loaded.parameters.auditDir), []);
});

test('status rejects relative grokHome and non-string freshness fields instead of silently skipping staleness', async (t) => {
  const loaded = await fixture(t, { operation: 'status', mountId: 'skills' });
  const grok = path.join(loaded.root, 'grok');
  const skillDir = path.join(grok, 'skills', 'notes');
  await mkdir(skillDir, { recursive: true });
  await writeFile(path.join(skillDir, 'SKILL.md'), 'fresh skill note\n');
  const digest = await digestScopeSources({
    scope: 'skills',
    roots: [path.join(grok, 'skills')],
    grokHome: grok,
  });
  assert.equal(typeof digest.sourceDigest, 'string');

  loaded.parameters.builtAt = '2026-11-15T00:00:00.000Z';
  loaded.parameters.sourceDigest = 'a'.repeat(64);
  loaded.parameters.sourceRoots = path.join(grok, 'skills');
  loaded.parameters.grokHome = './relative-grok';

  await assert.rejects(
    () => execute(loaded.parameters, [{ json: {} }]),
    (error) => {
      assert.ok(error instanceof NodeOperationError);
      assert.match(error.message, /^IMAGE_INVALID: /);
      return true;
    }
  );

  loaded.parameters.grokHome = grok;
  loaded.parameters.sourceRoots = [path.join(grok, 'skills')];
  await assert.rejects(
    () => execute(loaded.parameters, [{ json: {} }]),
    (error) => {
      assert.ok(error instanceof NodeOperationError);
      assert.match(error.message, /^IMAGE_INVALID: /);
      return true;
    }
  );
});

test('config rejects relative paths, NUL bytes, and malformed KAR graph SHA-256 upfront', async (t) => {
  for (const field of ['imagePath', 'policyPath', 'auditDir']) {
    const loaded = await fixture(t);
    loaded.parameters[field] = `relative/${field}`;
    await assert.rejects(
      () => execute(loaded.parameters, [{ json: {} }]),
      (error) => {
        assert.ok(error instanceof NodeOperationError, field);
        assert.match(error.message, /^IMAGE_INVALID: /);
        return true;
      },
      `expected relative ${field} to reject`
    );
  }

  const nulCase = await fixture(t);
  nulCase.parameters.imagePath = `${nulCase.parameters.imagePath}\0.v5`;
  await assert.rejects(
    () => execute(nulCase.parameters, [{ json: {} }]),
    (error) => {
      assert.ok(error instanceof NodeOperationError);
      assert.match(error.message, /^IMAGE_INVALID: /);
      return true;
    }
  );

  const relativeGraph = await karFixture(t);
  relativeGraph.parameters.karGraphPath = 'relative/support.kar.json';
  await assert.rejects(
    () => execute(relativeGraph.parameters, [{ json: {} }]),
    (error) => {
      assert.ok(error instanceof NodeOperationError);
      assert.match(error.message, /^IMAGE_INVALID: /);
      return true;
    }
  );

  const badHexPin = await karFixture(t);
  badHexPin.parameters.karGraphPath = path.join(
    badHexPin.root,
    'does-not-exist.kar.json'
  );
  badHexPin.parameters.karGraphSha256 = 'A'.repeat(64);
  await assert.rejects(
    () => execute(badHexPin.parameters, [{ json: {} }]),
    (error) => {
      assert.ok(error instanceof NodeOperationError);
      assert.match(error.message, /^IMAGE_INVALID: .*SHA-256/i);
      return true;
    }
  );
});

test('pinKarGraph enforces fatal UTF-8, byte cap, regular files, and still accepts UTF-8 BOM', async (t) => {
  // 1. Invalid UTF-8 bytes inside a matching-SHA256 KAR graph must fail closed.
  const badUtf8 = await karFixture(t);
  const needle = Buffer.from('"knolo-ceg-compiler/source-v1"', 'utf8');
  const idx = badUtf8.graphBytes.indexOf(needle);
  assert.notEqual(idx, -1);
  const corrupted = Buffer.concat([
    badUtf8.graphBytes.subarray(0, idx),
    Buffer.from([0x22, 0x6b, 0xff, 0xfe, 0x76, 0x31, 0x22]),
    badUtf8.graphBytes.subarray(idx + needle.length),
  ]);
  await writeFile(badUtf8.parameters.karGraphPath, corrupted);
  badUtf8.parameters.karGraphSha256 = hash(corrupted);
  badUtf8.parameters.proposition = badUtf8.proposition;
  badUtf8.parameters.plan = JSON.stringify(badUtf8.plan);

  await assert.rejects(
    () => execute(badUtf8.parameters, [{ json: {} }]),
    (error) => {
      assert.ok(error instanceof NodeOperationError);
      assert.match(error.message, /^IMAGE_INVALID: /);
      return true;
    }
  );
  assert.deepEqual(
    await receiptNames(badUtf8.parameters.auditDir, evidenceReceipts),
    []
  );

  // 2. Oversized valid KAR graph (> 16 MiB) must reject before parsing.
  const huge = await karFixture(t);
  const padded = Buffer.concat([
    huge.graphBytes,
    Buffer.alloc(16 * 1024 * 1024, 0x20),
  ]);
  await writeFile(huge.parameters.karGraphPath, padded);
  huge.parameters.karGraphSha256 = hash(padded);
  huge.parameters.proposition = huge.proposition;
  huge.parameters.plan = JSON.stringify(huge.plan);

  await assert.rejects(
    () => execute(huge.parameters, [{ json: {} }]),
    (error) => {
      assert.ok(error instanceof NodeOperationError);
      assert.match(error.message, /^IMAGE_INVALID: /);
      return true;
    }
  );
  assert.deepEqual(
    await receiptNames(huge.parameters.auditDir, evidenceReceipts),
    []
  );

  // 3. Directory passed as karGraphPath rejects cleanly with IMAGE_INVALID.
  const dirGraph = await karFixture(t);
  const dirPath = path.join(dirGraph.root, 'graph-dir');
  await mkdir(dirPath);
  dirGraph.parameters.karGraphPath = dirPath;
  await assert.rejects(
    () => execute(dirGraph.parameters, [{ json: {} }]),
    (error) => {
      assert.ok(error instanceof NodeOperationError);
      assert.match(error.message, /^IMAGE_INVALID: /);
      return true;
    }
  );

  // 4. Valid UTF-8 BOM KAR graph still pins and evaluates cleanly.
  const bomGraph = await karFixture(t);
  const withBom = Buffer.concat([
    Buffer.from([0xef, 0xbb, 0xbf]),
    bomGraph.graphBytes,
  ]);
  await writeFile(bomGraph.parameters.karGraphPath, withBom);
  bomGraph.parameters.karGraphSha256 = hash(withBom);
  bomGraph.parameters.proposition = bomGraph.proposition;
  bomGraph.parameters.plan = JSON.stringify(bomGraph.plan);

  const [bomOut] = await execute(bomGraph.parameters, [{ json: {} }]);
  assert.equal(bomOut[0].json.ok, true);
  assert.equal(bomOut[0].json.status, 'SATISFIED');
});

test('get, verify, and operation reject non-string imageId and non-string operation', async (t) => {
  const getCase = await fixture(t, { operation: 'get', imageId: 123 });
  await assert.rejects(
    () => execute(getCase.parameters, [{ json: {} }]),
    (error) => {
      assert.ok(error instanceof NodeOperationError);
      assert.match(error.message, /^QUERY_INVALID: /);
      return true;
    }
  );

  const verifyCase = await fixture(t, {
    operation: 'verify',
    imageId: { id: 'other' },
  });
  await assert.rejects(
    () => execute(verifyCase.parameters, [{ json: {} }]),
    (error) => {
      assert.ok(error instanceof NodeOperationError);
      assert.match(error.message, /^QUERY_INVALID: /);
      return true;
    }
  );

  const opCase = await fixture(t, {
    operation: { toString: () => 'search' },
  });
  await assert.rejects(
    () => execute(opCase.parameters, [{ json: {} }]),
    (error) => {
      assert.ok(error instanceof NodeOperationError);
      assert.match(error.message, /^QUERY_INVALID: /);
      return true;
    }
  );
});

test('non-string question and proposition fail closed instead of falling back to self-attested trace or item', async (t) => {
  const cortex = await cortexFixture(t);
  cortex.parameters.question = 123;
  await assert.rejects(
    () => execute(cortex.parameters, [{ json: { answer: cortex.found } }]),
    (error) => {
      assert.ok(error instanceof NodeOperationError);
      assert.match(error.message, /^QUERY_INVALID: /);
      return true;
    }
  );
  assert.deepEqual(
    await receiptNames(cortex.parameters.auditDir, evidenceReceipts),
    []
  );

  cortex.parameters.question = '';
  await assert.rejects(
    () =>
      execute(cortex.parameters, [
        { json: { answer: cortex.found, question: { text: 'mismatch' } } },
      ]),
    (error) => {
      assert.ok(error instanceof NodeOperationError);
      assert.match(error.message, /^QUERY_INVALID: /);
      return true;
    }
  );
  assert.deepEqual(
    await receiptNames(cortex.parameters.auditDir, evidenceReceipts),
    []
  );

  const kar = await karFixture(t);
  kar.parameters.proposition = 42;
  await assert.rejects(
    () =>
      execute(kar.parameters, [
        { json: { proposition: kar.proposition, plan: kar.plan } },
      ]),
    (error) => {
      assert.ok(error instanceof NodeOperationError);
      assert.match(error.message, /^QUERY_INVALID: /);
      return true;
    }
  );
  assert.deepEqual(
    await receiptNames(kar.parameters.auditDir, evidenceReceipts),
    []
  );
});

test('KAR and Cortex operations enforce policy authorization before graph presence or input validation', async (t) => {
  const karDenied = await fixture(t, {
    operation: 'karEvaluate',
    policy: allowPolicy('n8n:other'),
    principal: 'n8n:reader',
    proposition: 'What evidence supports cancellation?',
    plan: JSON.stringify(supportPlan()),
  });
  await assert.rejects(
    () => execute(karDenied.parameters, [{ json: {} }]),
    (error) => {
      assert.ok(error instanceof NodeOperationError);
      assert.match(error.message, /^ACCESS_DENIED: /);
      return true;
    }
  );
  assert.deepEqual(
    await receiptNames(karDenied.parameters.auditDir, evidenceReceipts),
    []
  );

  const cortexDenied = await fixture(t, {
    operation: 'cortexVerify',
    policy: allowPolicy('n8n:other'),
    principal: 'n8n:reader',
    trace: 'not-valid-json',
  });
  await assert.rejects(
    () => execute(cortexDenied.parameters, [{ json: {} }]),
    (error) => {
      assert.ok(error instanceof NodeOperationError);
      assert.match(error.message, /^ACCESS_DENIED: /);
      return true;
    }
  );
  assert.deepEqual(
    await receiptNames(cortexDenied.parameters.auditDir, evidenceReceipts),
    []
  );
});

test('pre-parse JSON caps and text caps reject oversized plan, proposition, question, result, and trace', async (t) => {
  const kar = await karFixture(t);
  kar.parameters.proposition = kar.proposition;
  // Whitespace-padded valid plan exceeds 64 KiB raw UTF-8 bytes even though re-serialized JSON is tiny.
  kar.parameters.plan = `${' '.repeat(70_000)}${JSON.stringify(kar.plan)}`;
  await assert.rejects(
    () => execute(kar.parameters, [{ json: {} }]),
    (error) => {
      assert.ok(error instanceof NodeOperationError);
      assert.match(error.message, /^QUERY_INVALID: /);
      return true;
    }
  );

  kar.parameters.plan = JSON.stringify(kar.plan);
  kar.parameters.proposition = 'x'.repeat(20_000);
  await assert.rejects(
    () => execute(kar.parameters, [{ json: {} }]),
    (error) => {
      assert.ok(error instanceof NodeOperationError);
      assert.match(error.message, /^QUERY_INVALID: /);
      return true;
    }
  );
  assert.deepEqual(
    await receiptNames(kar.parameters.auditDir, evidenceReceipts),
    []
  );

  const session = createKarSession({ image: kar.image, graph: kar.graph });
  const evaluation = evaluateKar(session, {
    proposition: kar.proposition,
    plan: kar.plan,
  });
  kar.parameters.operation = 'karVerify';
  kar.parameters.proposition = kar.proposition;
  kar.parameters.plan = JSON.stringify(kar.plan);
  kar.parameters.result = `${' '.repeat(2 * 1024 * 1024 + 64)}${JSON.stringify(evaluation)}`;
  await assert.rejects(
    () => execute(kar.parameters, [{ json: {} }]),
    (error) => {
      assert.ok(error instanceof NodeOperationError);
      assert.match(error.message, /^QUERY_INVALID: /);
      return true;
    }
  );
  assert.deepEqual(
    await receiptNames(kar.parameters.auditDir, evidenceReceipts),
    []
  );

  const cortex = await cortexFixture(t);
  cortex.parameters.question = 'q'.repeat(20_000);
  await assert.rejects(
    () => execute(cortex.parameters, [{ json: { answer: cortex.found } }]),
    (error) => {
      assert.ok(error instanceof NodeOperationError);
      assert.match(error.message, /^QUERY_INVALID: /);
      return true;
    }
  );

  cortex.parameters.question = '';
  cortex.parameters.trace = `${' '.repeat(2 * 1024 * 1024 + 64)}${JSON.stringify(cortex.found)}`;
  await assert.rejects(
    () => execute(cortex.parameters, [{ json: {} }]),
    (error) => {
      assert.ok(error instanceof NodeOperationError);
      assert.match(error.message, /^QUERY_INVALID: /);
      return true;
    }
  );
  assert.deepEqual(
    await receiptNames(cortex.parameters.auditDir, evidenceReceipts),
    []
  );
});

test('KAR and Cortex reject non-plain objects, inherited prototype fields, null dossier fields, and circular objects', async (t) => {
  const kar = await karFixture(t);
  const dossier = createKarDossier({
    image: kar.image,
    graph: kar.graph,
    plan: kar.plan,
    proposition: kar.proposition,
  });

  kar.parameters.operation = 'karVerify';
  kar.parameters.proposition = kar.proposition;
  kar.parameters.plan = JSON.stringify(kar.plan);

  // Inherited manifest/certificate via prototype chain must not pass dossierInput.
  const inheritedDossier = Object.create({
    manifest: dossier.manifest,
    certificate: dossier.certificate,
  });
  await assert.rejects(
    () => execute(kar.parameters, [{ json: { dossier: inheritedDossier } }]),
    (error) => {
      assert.ok(error instanceof NodeOperationError);
      assert.match(error.message, /^QUERY_INVALID: /);
      return true;
    }
  );

  // Null manifest/certificate must reject before verification or receipt write.
  await assert.rejects(
    () =>
      execute(kar.parameters, [
        { json: { dossier: { manifest: null, certificate: null } } },
      ]),
    (error) => {
      assert.ok(error instanceof NodeOperationError);
      assert.match(error.message, /^QUERY_INVALID: /);
      return true;
    }
  );

  // Circular result object must reject cleanly as QUERY_INVALID instead of RangeError.
  const circular = {};
  circular.self = circular;
  await assert.rejects(
    () => execute(kar.parameters, [{ json: { result: circular } }]),
    (error) => {
      assert.ok(error instanceof NodeOperationError);
      assert.match(error.message, /^QUERY_INVALID: /);
      return true;
    }
  );

  // Non-plain object (Date / Map) passed as result or trace must reject with zero receipts.
  await assert.rejects(
    () => execute(kar.parameters, [{ json: { result: new Date() } }]),
    (error) => {
      assert.ok(error instanceof NodeOperationError);
      assert.match(error.message, /^QUERY_INVALID: /);
      return true;
    }
  );
  assert.deepEqual(
    await receiptNames(kar.parameters.auditDir, evidenceReceipts),
    []
  );

  const cortex = await cortexFixture(t);
  await assert.rejects(
    () => execute(cortex.parameters, [{ json: { answer: new Map() } }]),
    (error) => {
      assert.ok(error instanceof NodeOperationError);
      assert.match(error.message, /^QUERY_INVALID: /);
      return true;
    }
  );

  const inheritedTrace = Object.create(cortex.found);
  await assert.rejects(
    () => execute(cortex.parameters, [{ json: { answer: inheritedTrace } }]),
    (error) => {
      assert.ok(error instanceof NodeOperationError);
      assert.match(error.message, /^QUERY_INVALID: /);
      return true;
    }
  );
  assert.deepEqual(
    await receiptNames(cortex.parameters.auditDir, evidenceReceipts),
    []
  );
});

test('karVerify parameter choice is isolated from unrelated item result or dossier fields', async (t) => {
  const kar = await karFixture(t);
  const session = createKarSession({ image: kar.image, graph: kar.graph });
  const evaluation = evaluateKar(session, {
    proposition: kar.proposition,
    plan: kar.plan,
  });
  const dossier = createKarDossier({
    image: kar.image,
    graph: kar.graph,
    plan: kar.plan,
    proposition: kar.proposition,
  });
  const dossierPayload = {
    manifest: dossier.manifest,
    certificate: dossier.certificate,
    evaluation: dossier.evaluation,
    evidenceMarkdown: renderKarDossier(dossier),
  };

  kar.parameters.operation = 'karVerify';
  kar.parameters.proposition = kar.proposition;
  kar.parameters.plan = JSON.stringify(kar.plan);
  kar.parameters.result = JSON.stringify(evaluation);
  kar.parameters.dossier = '';

  const [resultOut] = await execute(kar.parameters, [
    { json: { dossier: dossierPayload } },
  ]);
  assert.equal(resultOut[0].json.ok, true);
  assert.equal(resultOut[0].json.code, 'VERIFIED');

  kar.parameters.result = '';
  kar.parameters.dossier = JSON.stringify(dossierPayload);
  const [dossierOut] = await execute(kar.parameters, [
    { json: { result: 'unrelated-upstream-string' } },
  ]);
  assert.equal(dossierOut[0].json.ok, true);
  assert.equal(dossierOut[0].json.code, 'VERIFIED');

  // Both parameters set must still reject.
  kar.parameters.result = JSON.stringify(evaluation);
  await assert.rejects(
    () => execute(kar.parameters, [{ json: {} }]),
    (error) => {
      assert.ok(error instanceof NodeOperationError);
      assert.match(error.message, /^QUERY_INVALID: Provide exactly one/);
      return true;
    }
  );

  // Neither parameter set and item provides both must still reject.
  kar.parameters.result = '';
  kar.parameters.dossier = '';
  await assert.rejects(
    () =>
      execute(kar.parameters, [
        { json: { result: evaluation, dossier: dossierPayload } },
      ]),
    (error) => {
      assert.ok(error instanceof NodeOperationError);
      assert.match(error.message, /^QUERY_INVALID: Provide exactly one/);
      return true;
    }
  );
});

test('canRequireKnoloModules rejects malformed version strings', () => {
  for (const malformed of [
    '',
    '24.',
    '22.0x10',
    '22.1e2',
    ' 24 . 0 ',
    '24.0.0.1',
    '22.12',
    'v22.12.0',
  ]) {
    assert.equal(canRequireKnoloModules(malformed), false, malformed);
  }
  assert.equal(canRequireKnoloModules('22.12.0-rc.1'), true);
  assert.equal(canRequireKnoloModules('20.19.0'), true);
  assert.equal(canRequireKnoloModules('24.11.0'), true);
});

test('status fails closed on partial freshness config or non-box mountId when grokHome is set', async (t) => {
  const grokSetup = async (overrides = {}) => {
    const loaded = await fixture(t, {
      operation: 'status',
      mountId: overrides.mountId ?? 'skills',
    });
    const grok = path.join(loaded.root, 'grok');
    const skillDir = path.join(grok, 'skills', 'notes');
    await mkdir(skillDir, { recursive: true });
    await writeFile(path.join(skillDir, 'SKILL.md'), 'fresh skill note\n');
    loaded.parameters.grokHome =
      overrides.grokHome !== undefined ? overrides.grokHome : grok;
    loaded.parameters.builtAt =
      overrides.builtAt !== undefined
        ? overrides.builtAt
        : '2026-11-15T00:00:00.000Z';
    loaded.parameters.sourceDigest =
      overrides.sourceDigest !== undefined
        ? overrides.sourceDigest
        : 'a'.repeat(64);
    loaded.parameters.sourceRoots =
      overrides.sourceRoots !== undefined
        ? overrides.sourceRoots
        : path.join(grok, 'skills');
    return loaded;
  };

  for (const [label, overrides] of [
    ['non-box mountId', { mountId: 'image' }],
    ['missing builtAt', { builtAt: '' }],
    ['missing sourceDigest', { sourceDigest: '' }],
    ['malformed sourceDigest', { sourceDigest: 'not-a-sha256' }],
    ['missing sourceRoots', { sourceRoots: '' }],
  ]) {
    const broken = await grokSetup(overrides);
    await assert.rejects(
      () => execute(broken.parameters, [{ json: {} }]),
      (error) => {
        assert.ok(error instanceof NodeOperationError, label);
        assert.match(error.message, /^IMAGE_INVALID: /, label);
        return true;
      },
      `expected ${label} to reject`
    );
  }

  // Empty grokHome still explicitly omits freshness per node documentation.
  const omitted = await grokSetup({ grokHome: '' });
  const [out] = await execute(omitted.parameters, [{ json: {} }]);
  assert.equal(out[0].json.ok, true);
  assert.equal(out[0].json.status, 'ready');
  assert.equal(Object.hasOwn(out[0].json.mounts[0], 'stale'), false);
});

test('KAR and Cortex reject toJSON size-cap bypass, getter TOCTOU, nested non-plain values, __proto__ keys, non-finite numbers, and excessive depth', async (t) => {
  const kar = await karFixture(t);
  kar.parameters.proposition = kar.proposition;

  // 1. Non-enumerable toJSON() returning {} must not bypass MAX_KAR_PLAN_BYTES.
  const hugeValidPlan = {
    ...kar.plan,
    anchor: {
      mode: 'supplied',
      witness: [
        { nodeId: cegNodeId('customer'), queryTerm: 'e'.repeat(80_000) },
      ],
    },
  };
  Object.defineProperty(hugeValidPlan, 'toJSON', {
    value: () => ({}),
    enumerable: false,
  });
  await assert.rejects(
    () => execute(kar.parameters, [{ json: { plan: hugeValidPlan } }]),
    (error) => {
      assert.ok(error instanceof NodeOperationError);
      assert.match(error.message, /^QUERY_INVALID: /);
      return true;
    }
  );

  // 2. Nested non-plain value (Date) and non-finite number (NaN) reject cleanly.
  await assert.rejects(
    () =>
      execute(kar.parameters, [
        { json: { plan: { ...kar.plan, extra: new Date() } } },
      ]),
    (error) => {
      assert.ok(error instanceof NodeOperationError);
      assert.match(error.message, /^QUERY_INVALID: /);
      return true;
    }
  );
  await assert.rejects(
    () =>
      execute(kar.parameters, [
        { json: { plan: { ...kar.plan, depth: Number.NaN } } },
      ]),
    (error) => {
      assert.ok(error instanceof NodeOperationError);
      assert.match(error.message, /^QUERY_INVALID: /);
      return true;
    }
  );

  // 3. __proto__ own property in JSON string rejects cleanly.
  kar.parameters.plan = `{"__proto__":{"polluted":true},${JSON.stringify(kar.plan).slice(1)}`;
  await assert.rejects(
    () => execute(kar.parameters, [{ json: {} }]),
    (error) => {
      assert.ok(error instanceof NodeOperationError);
      assert.match(error.message, /^QUERY_INVALID: /);
      return true;
    }
  );

  // 4. Excessive nesting depth (> 64 levels, under 64 KiB) rejects cleanly.
  kar.parameters.plan = `${'{"a":'.repeat(80)}1${'}'.repeat(80)}`;
  await assert.rejects(
    () => execute(kar.parameters, [{ json: {} }]),
    (error) => {
      assert.ok(error instanceof NodeOperationError);
      assert.match(error.message, /^QUERY_INVALID: .*depth/i);
      return true;
    }
  );

  // 5. Billion-laughs shared-reference DAG rejects fast without OOM.
  kar.parameters.plan = '';
  let dag = { leaf: 'x'.repeat(256) };
  for (let i = 0; i < 20; i += 1) {
    dag = { left: dag, right: dag };
  }
  await assert.rejects(
    () => execute(kar.parameters, [{ json: { plan: dag } }]),
    (error) => {
      assert.ok(error instanceof NodeOperationError);
      assert.match(error.message, /^QUERY_INVALID: /);
      return true;
    }
  );

  // 6. Getter TOCTOU on dossier.manifest must reject before any getter side-effect.
  const dossier = createKarDossier({
    image: kar.image,
    graph: kar.graph,
    plan: kar.plan,
    proposition: kar.proposition,
  });
  let manifestReads = 0;
  const getterDossier = { certificate: dossier.certificate };
  Object.defineProperty(getterDossier, 'manifest', {
    enumerable: true,
    get() {
      manifestReads += 1;
      return manifestReads <= 2 ? {} : dossier.manifest;
    },
  });
  kar.parameters.operation = 'karVerify';
  kar.parameters.plan = JSON.stringify(kar.plan);
  await assert.rejects(
    () => execute(kar.parameters, [{ json: { dossier: getterDossier } }]),
    (error) => {
      assert.ok(error instanceof NodeOperationError);
      assert.match(error.message, /^QUERY_INVALID: /);
      return true;
    }
  );
  assert.equal(manifestReads, 0);
  assert.deepEqual(
    await receiptNames(kar.parameters.auditDir, evidenceReceipts),
    []
  );

  // 7. Cortex trace with custom toJSON() or getter rejects cleanly with zero receipts.
  const cortex = await cortexFixture(t);
  let questionReads = 0;
  const getterTrace = structuredClone(cortex.found);
  Object.defineProperty(getterTrace, 'question', {
    enumerable: true,
    get() {
      questionReads += 1;
      return 'valve';
    },
  });
  await assert.rejects(
    () => execute(cortex.parameters, [{ json: { answer: getterTrace } }]),
    (error) => {
      assert.ok(error instanceof NodeOperationError);
      assert.match(error.message, /^QUERY_INVALID: /);
      return true;
    }
  );
  assert.equal(questionReads, 0);
  assert.deepEqual(
    await receiptNames(cortex.parameters.auditDir, evidenceReceipts),
    []
  );
});

test('oversized whitespace-only JSON params, oversized search query/objectId, Windows drive-relative paths, and POSIX FIFOs fail closed', async (t) => {
  // 1. Oversized whitespace-only plan param must reject instead of falling back to item.plan.
  const kar = await karFixture(t);
  kar.parameters.proposition = kar.proposition;
  kar.parameters.plan = ' '.repeat(70_000);
  await assert.rejects(
    () => execute(kar.parameters, [{ json: { plan: kar.plan } }]),
    (error) => {
      assert.ok(error instanceof NodeOperationError);
      assert.match(error.message, /^QUERY_INVALID: /);
      return true;
    }
  );
  assert.deepEqual(
    await receiptNames(kar.parameters.auditDir, evidenceReceipts),
    []
  );

  // 2. Oversized whitespace-padded search query and oversized get objectId reject cleanly.
  const searchCase = await fixture(t, {
    operation: 'search',
    query: `${' '.repeat(20_000)}available`,
  });
  await assert.rejects(
    () => execute(searchCase.parameters, [{ json: {} }]),
    (error) => {
      assert.ok(error instanceof NodeOperationError);
      assert.match(error.message, /^QUERY_INVALID: /);
      return true;
    }
  );
  assert.deepEqual(await receiptNames(searchCase.parameters.auditDir), []);

  const getCase = await fixture(t, {
    operation: 'get',
    objectId: 'x'.repeat(20_000),
  });
  await assert.rejects(
    () => execute(getCase.parameters, [{ json: {} }]),
    (error) => {
      assert.ok(error instanceof NodeOperationError);
      assert.match(error.message, /^QUERY_INVALID: /);
      return true;
    }
  );

  // 3. Windows drive-relative paths (/foo, \foo) reject upfront as IMAGE_INVALID.
  if (process.platform === 'win32') {
    for (const driveRelative of [
      '/drive-relative/support.v5',
      '\\drive-relative\\support.v5',
    ]) {
      const winCase = await fixture(t, { imagePath: driveRelative });
      await assert.rejects(
        () => execute(winCase.parameters, [{ json: {} }]),
        (error) => {
          assert.ok(error instanceof NodeOperationError, driveRelative);
          assert.match(
            error.message,
            /^IMAGE_INVALID: imagePath must be an absolute path\./
          );
          return true;
        }
      );
    }
  }

  // 4. POSIX named pipe (FIFO) passed as karGraphPath rejects immediately without blocking.
  if (process.platform !== 'win32') {
    const fifoCase = await karFixture(t);
    const fifoPath = path.join(fifoCase.root, 'graph.fifo');
    execFileSync('mkfifo', [fifoPath]);
    fifoCase.parameters.karGraphPath = fifoPath;
    await assert.rejects(
      () => execute(fifoCase.parameters, [{ json: {} }]),
      (error) => {
        assert.ok(error instanceof NodeOperationError);
        assert.match(error.message, /^IMAGE_INVALID: /);
        return true;
      }
    );
  }
});

test('JSON materialization rejects undefined-key DoS, Symbol/non-enumerable keys, Proxies, and exotic arrays', async (t) => {
  const kar = await karFixture(t);
  kar.parameters.proposition = kar.proposition;

  // 1. Shared undefined-key object CPU DoS rejects fast within budget.
  const undefinedHeavy = Object.fromEntries(
    Array.from({ length: 4000 }, (_, i) => [`k${i}`, undefined])
  );
  const repeatedUndefined = Array.from({ length: 500 }, () => undefinedHeavy);
  const startedAt = Date.now();
  await assert.rejects(
    () =>
      execute(kar.parameters, [
        { json: { plan: { ...kar.plan, poison: repeatedUndefined } } },
      ]),
    (error) => {
      assert.ok(error instanceof NodeOperationError);
      assert.match(error.message, /^QUERY_INVALID: /);
      return true;
    }
  );
  assert.ok(
    Date.now() - startedAt < 2000,
    'undefined-key DoS payload must fail fast'
  );

  // 2. Symbol keys and non-enumerable own properties on plain objects reject cleanly.
  const symbolObj = { ...kar.plan, [Symbol('hidden')]: 'secret' };
  const nonEnumObj = { ...kar.plan };
  Object.defineProperty(nonEnumObj, 'hidden', {
    value: 'secret',
    enumerable: false,
  });
  for (const [label, payload] of [
    ['symbol key', symbolObj],
    ['non-enumerable property', nonEnumObj],
  ]) {
    await assert.rejects(
      () => execute(kar.parameters, [{ json: { plan: payload } }]),
      (error) => {
        assert.ok(error instanceof NodeOperationError, label);
        assert.match(error.message, /^QUERY_INVALID: /, label);
        return true;
      }
    );
  }

  // 3. Plain-object Proxy, Array-Proxy length TOCTOU, and revoked object/array/function Proxies reject as QUERY_INVALID.
  const objectProxy = new Proxy(kar.plan, {});
  let lengthReads = 0;
  const toctouArrayProxy = new Proxy(['ok'], {
    get(target, prop, receiver) {
      if (prop === 'length') {
        lengthReads += 1;
        return lengthReads === 1 ? 1 : 2 ** 32;
      }
      return Reflect.get(target, prop, receiver);
    },
  });
  const revokedObj = Proxy.revocable({}, {});
  revokedObj.revoke();
  const revokedArr = Proxy.revocable([], {});
  revokedArr.revoke();
  const revokedFn = Proxy.revocable(() => {}, {});
  revokedFn.revoke();

  for (const [label, payload] of [
    ['object proxy', objectProxy],
    ['array proxy length TOCTOU', { ...kar.plan, items: toctouArrayProxy }],
    ['revoked object proxy (root)', revokedObj.proxy],
    ['revoked array proxy (root)', revokedArr.proxy],
    [
      'revoked object proxy (nested)',
      { ...kar.plan, nested: revokedObj.proxy },
    ],
    ['revoked array proxy (nested)', { ...kar.plan, nested: revokedArr.proxy }],
    [
      'revoked function proxy (nested)',
      { ...kar.plan, nested: revokedFn.proxy },
    ],
  ]) {
    await assert.rejects(
      () => execute(kar.parameters, [{ json: { plan: payload } }]),
      (error) => {
        assert.ok(error instanceof NodeOperationError, label);
        assert.match(error.message, /^QUERY_INVALID: /, label);
        return true;
      }
    );
  }
  assert.equal(lengthReads, 0);

  // 4. Array subclass, array own toJSON(), extra array property, Symbol key, and non-enumerable element reject cleanly.
  class SubArray extends Array {}
  const subArray = new SubArray('cancel-allowed');
  const toJsonArray = ['cancel-allowed'];
  Object.defineProperty(toJsonArray, 'toJSON', {
    value: () => [],
    enumerable: false,
  });
  const extraPropArray = ['cancel-allowed'];
  extraPropArray.extra = 'sneaky';
  const symbolArray = ['cancel-allowed'];
  symbolArray[Symbol('tag')] = 'sneaky';
  const nonEnumElemArray = [];
  Object.defineProperty(nonEnumElemArray, 0, {
    value: 'cancel-allowed',
    enumerable: false,
    configurable: true,
    writable: true,
  });

  for (const [label, badArr] of [
    ['Array subclass', subArray],
    ['array own toJSON()', toJsonArray],
    ['extra array property', extraPropArray],
    ['array Symbol key', symbolArray],
    ['non-enumerable array element', nonEnumElemArray],
  ]) {
    await assert.rejects(
      () =>
        execute(kar.parameters, [
          {
            json: {
              plan: {
                ...kar.plan,
                requirements: { ...kar.plan.requirements, F_S: badArr },
              },
            },
          },
        ]),
      (error) => {
        assert.ok(error instanceof NodeOperationError, label);
        assert.match(error.message, /^QUERY_INVALID: /, label);
        return true;
      }
    );
  }
  assert.deepEqual(
    await receiptNames(kar.parameters.auditDir, evidenceReceipts),
    []
  );
});

test('config rejects Windows UNC/device paths, control chars in paths, and oversized config values while splitting CR sourceRoots', async (t) => {
  // 1. On Windows, UNC network paths and Win32 device/named-pipe/extended paths must reject upfront.
  if (process.platform === 'win32') {
    for (const unsafeWinPath of [
      '\\\\127.0.0.1\\share\\a.v5',
      '//127.0.0.1/share/a.v5',
      '\\\\.\\NUL',
      '\\\\.\\pipe\\test',
      '\\\\.\\CON',
      '\\\\?\\C:\\a.v5',
      '//./NUL',
      '//?/C:/a.v5',
    ]) {
      const winCase = await fixture(t, { imagePath: unsafeWinPath });
      await assert.rejects(
        () => execute(winCase.parameters, [{ json: {} }]),
        (error) => {
          assert.ok(error instanceof NodeOperationError, unsafeWinPath);
          assert.match(
            error.message,
            /^IMAGE_INVALID: imagePath must be an absolute path\./
          );
          return true;
        }
      );
    }
  }

  // 2. ASCII control chars (\r, \n, \t, \x7f) in config paths reject on all platforms.
  for (const [label, suffix] of [
    ['CR in middle', '\rnext'],
    ['trailing CR', '\r'],
    ['LF in middle', '\nnext'],
    ['trailing LF', '\n'],
    ['DEL byte', '\x7f'],
  ]) {
    const ctrlCase = await fixture(t);
    ctrlCase.parameters.imagePath = `${ctrlCase.parameters.imagePath}${suffix}`;
    await assert.rejects(
      () => execute(ctrlCase.parameters, [{ json: {} }]),
      (error) => {
        assert.ok(error instanceof NodeOperationError, label);
        assert.match(error.message, /^IMAGE_INVALID: /, label);
        return true;
      }
    );
  }

  // 3. Oversized config strings reject upfront with IMAGE_INVALID.
  const hugeAgent = await fixture(t, { agentId: 'a'.repeat(20_000) });
  await assert.rejects(
    () => execute(hugeAgent.parameters, [{ json: {} }]),
    (error) => {
      assert.ok(error instanceof NodeOperationError);
      assert.match(error.message, /^IMAGE_INVALID: /);
      return true;
    }
  );

  const hugeRoots = await fixture(t, { sourceRoots: ' '.repeat(70_000) });
  await assert.rejects(
    () => execute(hugeRoots.parameters, [{ json: {} }]),
    (error) => {
      assert.ok(error instanceof NodeOperationError);
      assert.match(error.message, /^IMAGE_INVALID: /);
      return true;
    }
  );

  // 4. sourceRoots split on bare \r parses cleanly for freshness status.
  const crFresh = await fixture(t, { operation: 'status', mountId: 'skills' });
  const grok = path.join(crFresh.root, 'grok');
  const rootA = path.join(grok, 'skills');
  const rootB = path.join(grok, 'skills-extra');
  await mkdir(path.join(rootA, 'notes'), { recursive: true });
  await mkdir(path.join(rootB, 'more'), { recursive: true });
  await writeFile(path.join(rootA, 'notes', 'SKILL.md'), 'note a\n');
  await writeFile(path.join(rootB, 'more', 'SKILL.md'), 'note b\n');
  const digest = await digestScopeSources({
    scope: 'skills',
    roots: [rootA, rootB],
    grokHome: grok,
  });
  crFresh.parameters.grokHome = grok;
  crFresh.parameters.builtAt = '2026-11-15T00:00:00.000Z';
  crFresh.parameters.sourceDigest = digest.sourceDigest;
  crFresh.parameters.sourceRoots = `${rootA}\r${rootB}`;
  const [crOut] = await execute(crFresh.parameters, [{ json: {} }]);
  assert.equal(crOut[0].json.ok, true);
  assert.equal(crOut[0].json.status, 'ready');
  assert.equal(crOut[0].json.mounts[0].stale, false);
});

test('bounded operation errors, oversized limit whitespace, imageId validation, and UTF-16 surrogate checks', async (t) => {
  // 1. Oversized whitespace string in limit rejects in O(1) as QUERY_INVALID.
  const limitCase = await fixture(t, { limit: ' '.repeat(1_000_000) });
  await assert.rejects(
    () => execute(limitCase.parameters, [{ json: {} }]),
    (error) => {
      assert.ok(error instanceof NodeOperationError);
      assert.match(error.message, /^QUERY_INVALID: /);
      return true;
    }
  );

  // 2. Oversized or control-char rawOperation produces a bounded, sanitized error message (< 256 chars).
  for (const badOp of ['X'.repeat(50_000), 'bad\nop\r\n']) {
    const opCase = await fixture(t, { operation: badOp });
    await assert.rejects(
      () => execute(opCase.parameters, [{ json: {} }]),
      (error) => {
        assert.ok(error instanceof NodeOperationError);
        assert.match(error.message, /^QUERY_INVALID: Unknown operation /);
        assert.ok(error.message.length < 256, `length=${error.message.length}`);
        assert.equal(/[\r\n\0]/u.test(error.message), false);
        return true;
      }
    );
  }

  // 3. Oversized and control-char imageId reject on both get and verify.
  for (const op of ['get', 'verify']) {
    for (const badImageId of [
      'm'.repeat(300),
      'image\nid',
      'image\r',
      'image\0',
      'image\x7f',
    ]) {
      const idCase = await fixture(t, { operation: op, imageId: badImageId });
      await assert.rejects(
        () => execute(idCase.parameters, [{ json: {} }]),
        (error) => {
          assert.ok(error instanceof NodeOperationError, `${op}:${badImageId}`);
          assert.match(error.message, /^QUERY_INVALID: /);
          return true;
        }
      );
    }
  }

  // 4. Lone UTF-16 surrogates reject across text inputs, JSON strings, and JSON keys, while valid emoji surrogate pairs pass.
  const badQuery = await fixture(t, { query: 'refunds \uD800' });
  await assert.rejects(
    () => execute(badQuery.parameters, [{ json: {} }]),
    (error) => {
      assert.ok(error instanceof NodeOperationError);
      assert.match(error.message, /^QUERY_INVALID: /);
      return true;
    }
  );

  const emojiSearch = await fixture(t, { query: 'available \u{1F600}' });
  const [emojiSearchOut] = await execute(emojiSearch.parameters, [
    { json: {} },
  ]);
  assert.equal(Array.isArray(emojiSearchOut[0].json.hits), true);

  const kar = await karFixture(t);
  kar.parameters.proposition = 'Cancel \uDC00?';
  kar.parameters.plan = JSON.stringify(kar.plan);
  await assert.rejects(
    () => execute(kar.parameters, [{ json: {} }]),
    (error) => {
      assert.ok(error instanceof NodeOperationError);
      assert.match(error.message, /^QUERY_INVALID: /);
      return true;
    }
  );

  // Escaped lone surrogate inside valid ASCII JSON string also rejects after parse during materialization.
  kar.parameters.proposition = kar.proposition;
  kar.parameters.plan = JSON.stringify(kar.plan).replace(
    '"evidence"',
    '"ev\\uD800idence"'
  );
  await assert.rejects(
    () => execute(kar.parameters, [{ json: {} }]),
    (error) => {
      assert.ok(error instanceof NodeOperationError);
      assert.match(error.message, /^QUERY_INVALID: /);
      return true;
    }
  );

  // Lone surrogate in JSON object key rejects cleanly.
  kar.parameters.plan = '';
  await assert.rejects(
    () =>
      execute(kar.parameters, [
        { json: { plan: { ...kar.plan, ['bad\uD800key']: 1 } } },
      ]),
    (error) => {
      assert.ok(error instanceof NodeOperationError);
      assert.match(error.message, /^QUERY_INVALID: /);
      return true;
    }
  );

  // Valid emoji surrogate pair in KAR proposition evaluates cleanly.
  kar.parameters.proposition = `${kar.proposition} \u{1F600}`;
  kar.parameters.plan = JSON.stringify(kar.plan);
  const [emojiKarOut] = await execute(kar.parameters, [{ json: {} }]);
  assert.equal(emojiKarOut[0].json.ok, true);
  assert.equal(emojiKarOut[0].json.status, 'SATISFIED');
});

test('multi-item execute with continueOnFail isolates item failures with zero state leak', async (t) => {
  const kar = await karFixture(t);
  const revoked = Proxy.revocable({}, {});
  revoked.revoke();

  const [output] = await execute(
    kar.parameters,
    [
      { json: { proposition: kar.proposition, plan: revoked.proxy } },
      { json: { proposition: kar.proposition, plan: kar.plan } },
    ],
    { continueOnFail: true }
  );

  assert.equal(output.length, 2);
  assert.equal(output[0].pairedItem.item, 0);
  assert.match(output[0].json.error, /^QUERY_INVALID: /);
  assert.equal(output[1].pairedItem.item, 1);
  assert.equal(output[1].json.ok, true);
  assert.equal(output[1].json.status, 'SATISFIED');
  assert.match(output[1].json.receiptId, /^er_[a-f0-9]{24}$/u);
  const receipts = await receiptNames(
    kar.parameters.auditDir,
    evidenceReceipts
  );
  assert.deepEqual(receipts, [`${output[1].json.receiptId}.json`]);
});
