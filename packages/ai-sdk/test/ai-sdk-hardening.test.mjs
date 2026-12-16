import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { createKnowledgeImageV5 } from '@knolo/core';
import { compileCegSource, parseCegSource } from '@knolo/core/kar/authoring';
import { knoloTools, loadKnoloAiSdkConfigFile } from '../dist/index.js';
import { MAX_CONFIG_BYTES } from '../dist/config.js';
import {
  MAX_CORTEX_ANSWER_BYTES,
  MAX_CORTEX_QUESTION_BYTES,
  MAX_KAR_PROPOSITION_BYTES,
  MAX_KAR_VERIFY_BYTES,
} from '../dist/evidence.js';

const encoder = new TextEncoder();
const executeOptions = { toolCallId: 't-hardening', messages: [] };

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

function hash(bytes) {
  return createHash('sha256').update(bytes).digest('hex');
}

function allowPolicy() {
  return {
    version: 1,
    default: 'deny',
    rules: [
      {
        effect: 'allow',
        action: 'query',
        principal: 'mcp:reader',
        kind: 'chunk',
      },
      {
        effect: 'allow',
        action: 'read',
        principal: 'mcp:reader',
        kind: 'chunk',
      },
    ],
  };
}

async function createHardeningFixture() {
  const root = await mkdtemp(path.join(os.tmpdir(), 'knolo-ai-sdk-hardening-'));
  const policy = allowPolicy();
  const image = createKnowledgeImageV5({
    actor: 'kar-v1-support',
    sequence: 1,
    policy,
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
  const parsed = parseCegSource(supportSource);
  if (!parsed.ok) throw new Error(JSON.stringify(parsed.diagnostics));
  const compiled = compileCegSource({
    source: parsed.source,
    image: image.bytes,
  });
  if (!compiled.ok) throw new Error(JSON.stringify(compiled.diagnostics));

  const imagePath = path.join(root, 'support.v5');
  const policyPath = path.join(root, 'policy.json');
  const graphPath = path.join(root, 'support.kar.json');
  const graphBytes = Buffer.from(`${JSON.stringify(compiled.sidecar)}\n`);
  await writeFile(imagePath, image.bytes);
  await writeFile(policyPath, JSON.stringify(policy));
  await writeFile(graphPath, graphBytes);

  const config = {
    agentId: 'mcp',
    auditDir: path.join(root, 'audit'),
    mounts: [
      {
        id: 'support-policy',
        path: imagePath,
        sha256: hash(image.bytes),
        stateRoot: image.stateRoot,
        policyPath,
        agents: ['mcp'],
        principal: 'mcp:reader',
        kar: {
          graphPath,
          graphSha256: hash(graphBytes),
        },
      },
    ],
  };

  return { root, config };
}

test('loadKnoloAiSdkConfigFile rejects non-regular files, oversized files, and invalid UTF-8, and accepts UTF-8 BOM', async () => {
  const { root, config } = await createHardeningFixture();
  try {
    const dirPath = path.join(root, 'config-dir');
    await mkdir(dirPath);
    await assert.rejects(
      () => loadKnoloAiSdkConfigFile(dirPath),
      /IMAGE_UNAVAILABLE: Could not read Knolo config: config path must be a regular file\./
    );

    const hugePath = path.join(root, 'huge.json');
    await writeFile(hugePath, ' '.repeat(MAX_CONFIG_BYTES + 1));
    await assert.rejects(
      () => loadKnoloAiSdkConfigFile(hugePath),
      /IMAGE_INVALID: Knolo config exceeds /
    );

    const badUtf8Path = path.join(root, 'bad-utf8.json');
    await writeFile(badUtf8Path, Buffer.from([0x7b, 0xff, 0xfe, 0x7d]));
    await assert.rejects(
      () => loadKnoloAiSdkConfigFile(badUtf8Path),
      /IMAGE_INVALID: Knolo config is not valid UTF-8\./
    );

    const bomPath = path.join(root, 'bom.json');
    await writeFile(
      bomPath,
      Buffer.concat([
        Buffer.from([0xef, 0xbb, 0xbf]),
        Buffer.from(JSON.stringify(config), 'utf8'),
      ])
    );
    const loaded = await loadKnoloAiSdkConfigFile(bomPath);
    assert.equal(loaded.agentId, 'mcp');
    assert.equal(loaded.mounts.length, 1);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('AI SDK KAR and Cortex tools enforce payload size bounds, depth limits, and prototype safety', async () => {
  const { root, config } = await createHardeningFixture();
  try {
    const tools = await knoloTools(config);

    await assert.rejects(
      () =>
        tools.knolo_kar_evaluate.execute(
          {
            mountId: 'support-policy',
            proposition: 'p'.repeat(MAX_KAR_PROPOSITION_BYTES + 1),
            plan: {},
          },
          executeOptions
        ),
      /QUERY_INVALID: KAR proposition exceeds /
    );

    const protoPlan = JSON.parse('{"__proto__":{"polluted":true}}');
    await assert.rejects(
      () =>
        tools.knolo_kar_evaluate.execute(
          {
            mountId: 'support-policy',
            proposition: 'cancel',
            plan: protoPlan,
          },
          executeOptions
        ),
      /QUERY_INVALID: KAR plan contains forbidden property __proto__\./
    );

    await assert.rejects(
      () =>
        tools.knolo_kar_evaluate.execute(
          {
            mountId: 'support-policy',
            proposition: 'cancel',
            plan: new Date(),
          },
          executeOptions
        ),
      /QUERY_INVALID: KAR plan must be a plain JSON object\./
    );

    let deep = { leaf: 1 };
    for (let i = 0; i < 70; i += 1) {
      deep = { next: deep };
    }
    await assert.rejects(
      () =>
        tools.knolo_kar_verify.execute(
          {
            mountId: 'support-policy',
            proposition: 'cancel',
            plan: {},
            result: deep,
          },
          executeOptions
        ),
      /QUERY_INVALID: KAR result exceeds maximum nesting depth/
    );

    await assert.rejects(
      () =>
        tools.knolo_kar_verify.execute(
          {
            mountId: 'support-policy',
            proposition: 'cancel',
            plan: {},
            result: { pad: 'x'.repeat(MAX_KAR_VERIFY_BYTES + 1) },
          },
          executeOptions
        ),
      /QUERY_INVALID: KAR result exceeds /
    );

    await assert.rejects(
      () =>
        tools.knolo_kar_verify.execute(
          {
            mountId: 'support-policy',
            proposition: 'cancel',
            plan: {},
            dossier: {
              manifest: {},
              certificate: {},
              evidenceMarkdown: 'm'.repeat(MAX_KAR_VERIFY_BYTES + 1),
            },
          },
          executeOptions
        ),
      /QUERY_INVALID: KAR dossier exceeds /
    );

    await assert.rejects(
      () =>
        tools.knolo_cortex_verify.execute(
          {
            mountId: 'support-policy',
            question: 'q'.repeat(MAX_CORTEX_QUESTION_BYTES + 1),
            answer: {},
          },
          executeOptions
        ),
      /QUERY_INVALID: Cortex question exceeds /
    );

    await assert.rejects(
      () =>
        tools.knolo_cortex_verify.execute(
          {
            mountId: 'support-policy',
            answer: { pad: 'a'.repeat(MAX_CORTEX_ANSWER_BYTES + 1) },
          },
          executeOptions
        ),
      /QUERY_INVALID: Cortex answer exceeds /
    );

    const protoAnswer = JSON.parse('{"constructor":{"bad":1}}');
    await assert.rejects(
      () =>
        tools.knolo_cortex_verify.execute(
          {
            mountId: 'support-policy',
            answer: protoAnswer,
          },
          executeOptions
        ),
      /QUERY_INVALID: Cortex answer contains forbidden property constructor\./
    );

    // Acyclic shared-subtree DAG (28 levels = 29 distinct objects, >2^28 expanded visits)
    // must fail fast on the cumulative byte budget without stalling the event loop.
    let dag = { leaf: 'x' };
    for (let i = 0; i < 28; i += 1) {
      dag = { left: dag, right: dag };
    }
    const dagStart = performance.now();
    await assert.rejects(
      () =>
        tools.knolo_cortex_verify.execute(
          {
            mountId: 'support-policy',
            answer: { pad: dag },
          },
          executeOptions
        ),
      /QUERY_INVALID: Cortex answer exceeds /
    );
    assert.ok(
      performance.now() - dagStart < 500,
      'shared-subtree DAG must be rejected promptly'
    );

    // Inferred answer.question (omitting explicit question) must enforce the same
    // 4 KiB UTF-8 byte cap as an explicit question (1500 CJK chars = 4500 bytes).
    const cjkQuestion = 'あ'.repeat(1500);
    await assert.rejects(
      () =>
        tools.knolo_cortex_verify.execute(
          {
            mountId: 'support-policy',
            answer: { question: cjkQuestion },
          },
          executeOptions
        ),
      /QUERY_INVALID: Cortex question exceeds 4096 UTF-8 bytes\./
    );
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
