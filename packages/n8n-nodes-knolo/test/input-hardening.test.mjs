import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtemp, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { createKnowledgeImageV5 } from '@knolo/core';

const nodeRequire = createRequire(import.meta.url);
const { NodeOperationError } = nodeRequire('n8n-workflow');
const { Knolo } = nodeRequire('../dist/nodes/Knolo/Knolo.node.js');

const encoder = new TextEncoder();

function hash(bytes) {
  return createHash('sha256').update(bytes).digest('hex');
}

function allowPolicy(principal = 'n8n:reader') {
  return {
    version: 1,
    default: 'deny',
    rules: [
      { effect: 'allow', action: 'query', principal, kind: 'chunk' },
      { effect: 'allow', action: 'read', principal, kind: 'chunk' },
    ],
  };
}

async function baseFixture(overrides = {}) {
  const root = await mkdtemp(path.join(os.tmpdir(), 'knolo-n8n-harden-'));
  const policy = allowPolicy();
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
    ],
  });
  const imagePath = path.join(root, 'support.v5');
  const policyPath = path.join(root, 'policy.json');
  await writeFile(imagePath, image.bytes);
  await writeFile(policyPath, JSON.stringify(policy));

  const parameters = {
    operation: overrides.operation ?? 'karEvaluate',
    agentId: 'n8n',
    mountId: 'image',
    imagePath,
    sha256: hash(image.bytes),
    stateRoot: image.stateRoot,
    policyPath,
    auditDir: path.join(root, 'audit'),
    principal: 'n8n:reader',
    grokHome: '',
    builtAt: '',
    sourceDigest: '',
    sourceRoots: '',
    karGraphPath: '',
    karGraphSha256: '',
    query: '',
    limit: 0,
    objectId: image.objects[0].id,
    imageId: '',
    proposition:
      overrides.proposition ?? 'Annual enterprise refunds apply within 30 days',
    plan: overrides.plan ?? '',
    result: overrides.result ?? '',
    dossier: overrides.dossier ?? '',
    trace: overrides.trace ?? '',
    question: overrides.question ?? '',
  };
  return { root, image, parameters };
}

function execute(parameters, items) {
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
      return parameters[name];
    },
    continueOnFail() {
      return false;
    },
  };
  return node.execute.call(context);
}

test('rejects own __proto__ keys in JSON string and object inputs for KAR and Cortex', async () => {
  const loaded = await baseFixture();
  loaded.parameters.plan = '{"__proto__":{"polluted":true},"version":1}';
  await assert.rejects(
    () => execute(loaded.parameters, [{ json: {} }]),
    (error) => {
      assert.ok(error instanceof NodeOperationError);
      assert.match(
        error.message,
        /^QUERY_INVALID: plan must not contain __proto__ keys./
      );
      return true;
    }
  );

  // Nested __proto__ inside an item JSON object
  loaded.parameters.plan = '';
  const nested = { version: 1, meta: JSON.parse('{"__proto__":{"evil":1}}') };
  await assert.rejects(
    () => execute(loaded.parameters, [{ json: { plan: nested } }]),
    (error) => {
      assert.ok(error instanceof NodeOperationError);
      assert.match(
        error.message,
        /^QUERY_INVALID: plan must not contain __proto__ keys./
      );
      return true;
    }
  );

  // Cortex trace string with nested __proto__
  loaded.parameters.operation = 'cortexVerify';
  loaded.parameters.trace = '{"question":"q","nested":{"__proto__":{"x":1}}}';
  await assert.rejects(
    () => execute(loaded.parameters, [{ json: {} }]),
    (error) => {
      assert.ok(error instanceof NodeOperationError);
      assert.match(
        error.message,
        /^QUERY_INVALID: trace must not contain __proto__ keys./
      );
      return true;
    }
  );

  // Cortex answer fallback on item with own __proto__
  loaded.parameters.trace = '';
  await assert.rejects(
    () =>
      execute(loaded.parameters, [
        { json: { answer: '{"__proto__":{"polluted":1}}' } },
      ]),
    (error) => {
      assert.ok(error instanceof NodeOperationError);
      assert.match(
        error.message,
        /^QUERY_INVALID: answer must not contain __proto__ keys./
      );
      return true;
    }
  );
});

test('rejects sparse arrays, non-plain objects, non-finite numbers, and circular refs', async () => {
  const loaded = await baseFixture();

  // Sparse array
  const sparse = new Array(2);
  sparse[0] = 'a';
  await assert.rejects(
    () =>
      execute(loaded.parameters, [
        { json: { plan: { version: 1, items: sparse } } },
      ]),
    (error) => {
      assert.ok(error instanceof NodeOperationError);
      assert.match(
        error.message,
        /^QUERY_INVALID: plan must not contain sparse arrays./
      );
      return true;
    }
  );

  // Non-plain object (Date)
  await assert.rejects(
    () =>
      execute(loaded.parameters, [
        { json: { plan: { version: 1, at: new Date() } } },
      ]),
    (error) => {
      assert.ok(error instanceof NodeOperationError);
      assert.match(
        error.message,
        /^QUERY_INVALID: plan must contain only plain JSON values./
      );
      return true;
    }
  );

  // Non-finite number
  await assert.rejects(
    () =>
      execute(loaded.parameters, [
        { json: { plan: { version: Number.POSITIVE_INFINITY } } },
      ]),
    (error) => {
      assert.ok(error instanceof NodeOperationError);
      assert.match(
        error.message,
        /^QUERY_INVALID: plan must contain only finite JSON numbers./
      );
      return true;
    }
  );

  // Circular reference
  const circular = { version: 1 };
  circular.self = circular;
  await assert.rejects(
    () => execute(loaded.parameters, [{ json: { plan: circular } }]),
    (error) => {
      assert.ok(error instanceof NodeOperationError);
      assert.match(
        error.message,
        /^QUERY_INVALID: plan must not contain circular references./
      );
      return true;
    }
  );
});

test('rejects oversized raw JSON payloads before parsing and deeply nested JSON', async () => {
  const loaded = await baseFixture();
  loaded.parameters.plan = ' '.repeat(65537) + '{}';
  await assert.rejects(
    () => execute(loaded.parameters, [{ json: {} }]),
    (error) => {
      assert.ok(error instanceof NodeOperationError);
      assert.match(
        error.message,
        /^QUERY_INVALID: KAR plan exceeds 65536 UTF-8 bytes./
      );
      return true;
    }
  );

  // Oversized Cortex trace string (> 4 MiB)
  loaded.parameters.operation = 'cortexVerify';
  loaded.parameters.trace = '{"a":"' + 'x'.repeat(4 * 1024 * 1024) + '"}';
  await assert.rejects(
    () => execute(loaded.parameters, [{ json: {} }]),
    (error) => {
      assert.ok(error instanceof NodeOperationError);
      assert.match(
        error.message,
        /^QUERY_INVALID: trace exceeds 4194304 UTF-8 bytes./
      );
      return true;
    }
  );

  // Deeply nested object (> 64 levels)
  loaded.parameters.operation = 'karEvaluate';
  loaded.parameters.plan = '';
  let deep = { leaf: true };
  for (let i = 0; i < 70; i += 1) deep = { next: deep };
  await assert.rejects(
    () => execute(loaded.parameters, [{ json: { plan: deep } }]),
    (error) => {
      assert.ok(error instanceof NodeOperationError);
      assert.match(
        error.message,
        /^QUERY_INVALID: plan exceeds maximum JSON nesting depth of 64./
      );
      return true;
    }
  );
});

test('snapshots item JSON inputs in a single read to prevent getter TOCTOU', async () => {
  const loaded = await baseFixture();
  let reads = 0;
  const planWithGetter = {
    version: 1,
    get tag() {
      reads += 1;
      return reads === 1 ? 'safe' : 'mutated';
    },
  };
  // Fails at requirePinned after plan is snapshotted once
  await assert.rejects(
    () => execute(loaded.parameters, [{ json: { plan: planWithGetter } }]),
    (error) => {
      assert.ok(error instanceof NodeOperationError);
      assert.match(
        error.message,
        /^IMAGE_UNAVAILABLE: Mount image has no pinned KAR graph./
      );
      return true;
    }
  );
  assert.equal(reads, 1);
});

test('rejects non-string proposition and question parameters instead of silently ignoring them', async () => {
  const loaded = await baseFixture({ proposition: 12345 });
  loaded.parameters.plan = '{"version":1}';
  await assert.rejects(
    () => execute(loaded.parameters, [{ json: { proposition: 'fallback' } }]),
    (error) => {
      assert.ok(error instanceof NodeOperationError);
      assert.match(
        error.message,
        /^QUERY_INVALID: proposition must be a string./
      );
      return true;
    }
  );

  // Non-string item fallback
  loaded.parameters.proposition = '';
  await assert.rejects(
    () =>
      execute(loaded.parameters, [{ json: { proposition: { bad: true } } }]),
    (error) => {
      assert.ok(error instanceof NodeOperationError);
      assert.match(
        error.message,
        /^QUERY_INVALID: proposition must be a string./
      );
      return true;
    }
  );

  // Non-string question parameter on cortexVerify
  loaded.parameters.operation = 'cortexVerify';
  loaded.parameters.trace = '{"question":"ok"}';
  loaded.parameters.question = 99;
  await assert.rejects(
    () => execute(loaded.parameters, [{ json: {} }]),
    (error) => {
      assert.ok(error instanceof NodeOperationError);
      assert.match(error.message, /^QUERY_INVALID: question must be a string./);
      return true;
    }
  );
});
