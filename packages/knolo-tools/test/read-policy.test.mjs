import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

import { createKnowledgeImageV5 } from '@knolo/core';

import { KnoloOpenClawService, KnoloPluginError } from '../dist/index.js';

const enc = new TextEncoder();
const caller = { agentId: 'tools-agent' };
const principal = 'tools:reader';
const chunkObj = () => ({
  kind: 'chunk',
  bytes: enc.encode('The security policy forbids contractor access.\n'),
  meta: { source: 'policy.md' },
});
const sourceObj = () => ({
  kind: 'source',
  bytes: enc.encode('restricted source payload\n'),
  meta: { source: 'restricted.txt' },
});
const isDenied = (re) => (err) =>
  err instanceof KnoloPluginError &&
  err.code === 'ACCESS_DENIED' &&
  re.test(err.message);

async function kiteReq() {
  const base = new URL('../../../examples/kite-policy/', import.meta.url);
  const read = async (n) =>
    JSON.parse(await readFile(new URL(n, base), 'utf8'));
  return {
    mountId: 'm',
    contract: await read('contract.json'),
    rules: await read('rules.json'),
    completeness: await read('completeness.json'),
    asOf: '2026-11-10',
  };
}

async function withSvc(policy, objects, fn) {
  const root = await mkdtemp(path.join(os.tmpdir(), 'knolo-tools-read-'));
  try {
    const image = createKnowledgeImageV5({ actor: 'test', policy, objects });
    const imagePath = path.join(root, 'k.v5');
    const policyPath = path.join(root, 'policy.json');
    await writeFile(imagePath, image.bytes);
    await writeFile(policyPath, `${JSON.stringify(policy)}\n`);
    const service = await KnoloOpenClawService.create({
      auditDir: path.join(root, 'audit'),
      mounts: [
        {
          id: 'm',
          path: imagePath,
          sha256: createHash('sha256').update(image.bytes).digest('hex'),
          stateRoot: image.stateRoot,
          policyPath,
          agents: [caller.agentId],
          principal,
          kite: true,
        },
      ],
    });
    return await fn({ image, service });
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}

test('denies readAuthorizedMount and KITE when read is denied on mounted kinds', async () => {
  const req = await kiteReq();
  const cases = [
    [
      {
        version: 1,
        default: 'deny',
        rules: [
          { effect: 'allow', action: 'query', principal, kind: 'chunk' },
          { effect: 'deny', action: 'read', principal, kind: 'chunk' },
        ],
      },
      [chunkObj()],
    ],
    [
      {
        version: 1,
        default: 'deny',
        rules: [{ effect: 'allow', action: 'query', principal, kind: 'chunk' }],
      },
      [chunkObj()],
    ],
    [
      {
        version: 1,
        default: 'deny',
        rules: [
          { effect: 'allow', action: 'query', principal, kind: 'chunk' },
          { effect: 'allow', action: 'read', principal, kind: 'chunk' },
          { effect: 'deny', action: 'read', principal, kind: 'source' },
        ],
      },
      [chunkObj(), sourceObj()],
    ],
  ];

  for (const [policy, objects] of cases) {
    await withSvc(policy, objects, async ({ service }) => {
      assert.throws(
        () => service.readAuthorizedMount('m', caller),
        isDenied(/denies read access/)
      );
      await assert.rejects(
        () => service.evaluateKite(req, caller),
        isDenied(/denies read access/)
      );
      const res = await service.search({ query: 'contractor' }, caller);
      assert.equal(res.hits.length, 1);
    });
  }
});

test('preserves query denial message and allows fully authorized mounts', async () => {
  const req = await kiteReq();
  await withSvc(
    { version: 1, default: 'deny' },
    [chunkObj()],
    ({ service }) => {
      assert.throws(
        () => service.readAuthorizedMount('m', caller),
        isDenied(/denies query access/)
      );
    }
  );

  const policy = {
    version: 1,
    default: 'deny',
    rules: [
      { effect: 'allow', action: 'query', principal, kind: 'chunk' },
      { effect: 'allow', action: 'read', principal, kind: 'chunk' },
      { effect: 'allow', action: 'read', principal, kind: 'source' },
    ],
  };
  await withSvc(
    policy,
    [chunkObj(), sourceObj()],
    async ({ image, service }) => {
      const mount = service.readAuthorizedMount('m', caller);
      assert.equal(mount.stateRoot, image.stateRoot);
      const evaluated = await service.evaluateKite(req, caller);
      const verified = await service.verifyKite(
        { ...req, certificate: evaluated.certificate },
        caller
      );
      assert.equal(verified.ok, true);
    }
  );
});
