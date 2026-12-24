import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { createKnowledgeImageV5 } from '@knolo/core';
import { compileCegSource, parseCegSource } from '@knolo/core/kar/authoring';
import { asSchema } from 'ai';
import { knoloTools } from '../dist/index.js';

function hash(bytes) {
  return createHash('sha256').update(bytes).digest('hex');
}

async function createToolsFixture() {
  const root = await mkdtemp(path.join(os.tmpdir(), 'knolo-ai-sdk-proto-'));
  const policy = {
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
  const image = createKnowledgeImageV5({
    actor: 'test',
    sequence: 1,
    policy,
    objects: [
      {
        kind: 'chunk',
        bytes: new TextEncoder().encode('Alpha policy clause'),
        meta: { source: 'policy.md' },
      },
    ],
  });
  const imagePath = path.join(root, 'image.v5');
  await writeFile(imagePath, image.bytes);

  const policyPath = path.join(root, 'policy.json');
  await writeFile(policyPath, JSON.stringify(policy));

  const parsed = parseCegSource(`format: ceg-source-1
concepts:
  customer:
    label: Customer
  cancellation:
    label: Cancellation
evidence:
  e1:
    source: policy.md
relations:
  - from: customer
    type: permits
    to: cancellation
bindings:
  - concept: cancellation
    evidence: e1
    requirements:
      - r1
requirements:
  - r1
`);
  assert.equal(parsed.ok, true);
  const compiled = compileCegSource({
    source: parsed.source,
    image: image.bytes,
  });
  assert.equal(compiled.ok, true);
  const graphPath = path.join(root, 'graph.kar.json');
  const graphBytes = Buffer.from(`${JSON.stringify(compiled.sidecar)}\n`);
  await writeFile(graphPath, graphBytes);

  const config = {
    agentId: 'mcp',
    auditDir: path.join(root, 'audit'),
    mounts: [
      {
        id: 'policy',
        path: imagePath,
        sha256: hash(image.bytes),
        stateRoot: image.stateRoot,
        policyPath,
        agents: ['mcp'],
        principal: 'mcp:reader',
        kite: {},
        kar: { graphPath, graphSha256: hash(graphBytes) },
      },
    ],
  };
  return { root, tools: await knoloTools(config) };
}

test('AI SDK KITE, KAR, and Cortex input schemas preserve JSON Schema export and reject top-level and nested own __proto__ keys', async () => {
  const { root, tools } = await createToolsFixture();
  try {
    for (const [name, prop] of [
      ['knolo_kite_evaluate', 'contract'],
      ['knolo_kite_verify', 'certificate'],
      ['knolo_kar_evaluate', 'plan'],
      ['knolo_kar_verify', 'dossier'],
      ['knolo_cortex_verify', 'answer'],
    ]) {
      const schema = asSchema(tools[name].inputSchema).jsonSchema;
      assert.equal(schema.type, 'object');
      assert.equal(schema.properties[prop].type, 'object');
    }

    const poisoned = JSON.parse('{"__proto__":{"tampered":true},"ok":1}');
    const nestedObj = { inner: poisoned };
    const nestedArr = { items: [poisoned] };
    const sparseArr = { items: [, poisoned] };

    for (const bad of [poisoned, nestedObj, nestedArr, sparseArr]) {
      for (const field of [
        'contract',
        'rules',
        'completeness',
        'changes',
        'bounds',
        'graph',
      ]) {
        assert.equal(
          tools.knolo_kite_evaluate.inputSchema.safeParse({
            mountId: 'policy',
            contract: { ok: 1 },
            rules: { ok: 1 },
            [field]: bad,
          }).success,
          false,
          `knolo_kite_evaluate:${field}`
        );
      }
      assert.equal(
        tools.knolo_kite_verify.inputSchema.safeParse({
          mountId: 'policy',
          contract: { ok: 1 },
          rules: { ok: 1 },
          certificate: bad,
        }).success,
        false
      );
      assert.equal(
        tools.knolo_kar_evaluate.inputSchema.safeParse({
          mountId: 'policy',
          proposition: 'alpha',
          plan: bad,
        }).success,
        false
      );
      assert.equal(
        tools.knolo_kar_verify.inputSchema.safeParse({
          mountId: 'policy',
          proposition: 'alpha',
          plan: bad,
          result: { ok: 1 },
        }).success,
        false
      );
      assert.equal(
        tools.knolo_kar_verify.inputSchema.safeParse({
          mountId: 'policy',
          proposition: 'alpha',
          plan: { ok: 1 },
          result: bad,
        }).success,
        false
      );
      for (const field of ['manifest', 'certificate', 'evaluation']) {
        assert.equal(
          tools.knolo_kar_verify.inputSchema.safeParse({
            mountId: 'policy',
            proposition: 'alpha',
            plan: { ok: 1 },
            dossier: {
              manifest: { ok: 1 },
              certificate: { ok: 1 },
              [field]: bad,
            },
          }).success,
          false,
          `knolo_kar_verify:dossier.${field}`
        );
      }
      assert.equal(
        tools.knolo_cortex_verify.inputSchema.safeParse({
          mountId: 'policy',
          answer: bad,
        }).success,
        false
      );
    }

    const topLevelDossier = JSON.parse(
      '{"manifest":{"ok":1},"certificate":{"ok":1},"__proto__":{"tampered":true}}'
    );
    assert.equal(
      tools.knolo_kar_verify.inputSchema.safeParse({
        mountId: 'policy',
        proposition: 'alpha',
        plan: { ok: 1 },
        dossier: topLevelDossier,
      }).success,
      false
    );

    assert.equal(
      tools.knolo_kite_verify.inputSchema.safeParse({
        mountId: 'policy',
        contract: { ok: 1 },
        rules: { ok: 1 },
        certificate: { ok: 1 },
      }).success,
      true
    );
    assert.equal(
      tools.knolo_kar_verify.inputSchema.safeParse({
        mountId: 'policy',
        proposition: 'alpha',
        plan: { ok: 1 },
        dossier: { manifest: { ok: 1 }, certificate: { ok: 1 } },
      }).success,
      true
    );
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('AI SDK KITE, KAR, and Cortex input schemas fail closed on top-level and nested revoked Proxies', async () => {
  const { root, tools } = await createToolsFixture();
  try {
    const { proxy: revokedObj, revoke: revokeObj } = Proxy.revocable({}, {});
    revokeObj();
    const { proxy: revokedArr, revoke: revokeArr } = Proxy.revocable([], {});
    revokeArr();
    const nestedObj = { inner: revokedObj };
    const nestedArr = { items: [revokedObj] };
    const throwingGetter = Object.defineProperty({}, 'boom', {
      enumerable: true,
      get() {
        throw new TypeError('getter failed');
      },
    });

    for (const bad of [
      revokedObj,
      revokedArr,
      nestedObj,
      nestedArr,
      throwingGetter,
    ]) {
      const kiteRes = tools.knolo_kite_evaluate.inputSchema.safeParse({
        mountId: 'policy',
        contract: bad,
        rules: { ok: 1 },
      });
      assert.equal(kiteRes.success, false);

      const karRes = tools.knolo_kar_evaluate.inputSchema.safeParse({
        mountId: 'policy',
        proposition: 'alpha',
        plan: bad,
      });
      assert.equal(karRes.success, false);

      const dossierTopRes = tools.knolo_kar_verify.inputSchema.safeParse({
        mountId: 'policy',
        proposition: 'alpha',
        plan: { ok: 1 },
        dossier: bad,
      });
      assert.equal(dossierTopRes.success, false);

      const dossierNestedRes = tools.knolo_kar_verify.inputSchema.safeParse({
        mountId: 'policy',
        proposition: 'alpha',
        plan: { ok: 1 },
        dossier: { manifest: bad, certificate: { ok: 1 } },
      });
      assert.equal(dossierNestedRes.success, false);

      const cortexRes = tools.knolo_cortex_verify.inputSchema.safeParse({
        mountId: 'policy',
        answer: bad,
      });
      assert.equal(cortexRes.success, false);
    }
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
