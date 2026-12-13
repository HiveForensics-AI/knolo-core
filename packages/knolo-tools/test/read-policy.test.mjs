import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

import { createKnowledgeImageV5 } from '@knolo/core';

import { KnoloOpenClawService, KnoloPluginError } from '../dist/index.js';

const encoder = new TextEncoder();
const caller = { agentId: 'tools-agent' };
const principal = 'tools:reader';

function sha256(bytes) {
  return createHash('sha256').update(bytes).digest('hex');
}

function defaultObjects() {
  return [
    {
      kind: 'chunk',
      bytes: encoder.encode('The security policy forbids contractor access.\n'),
      meta: { source: 'policy.md' },
    },
    {
      kind: 'chunk',
      bytes: encoder.encode(
        'The contractor exception allows restricted access.\n'
      ),
      meta: { source: 'exception.md' },
    },
  ];
}

async function kiteDocs() {
  const base = new URL('../../../examples/kite-policy/', import.meta.url);
  const read = async (name) =>
    JSON.parse(await readFile(new URL(name, base), 'utf8'));
  return {
    contract: await read('contract.json'),
    rules: await read('rules.json'),
    completeness: await read('completeness.json'),
  };
}

async function createServiceFixture({
  policy,
  objects = defaultObjects(),
  kite = true,
}) {
  const root = await mkdtemp(
    path.join(os.tmpdir(), 'knolo-tools-read-policy-')
  );
  const image = createKnowledgeImageV5({
    actor: 'tools-read-policy-test',
    policy,
    objects,
  });
  const imagePath = path.join(root, 'knowledge.v5');
  const policyPath = path.join(root, 'policy.json');
  const auditDir = path.join(root, 'audit');
  await writeFile(imagePath, image.bytes);
  await writeFile(policyPath, `${JSON.stringify(policy)}\n`);
  const service = await KnoloOpenClawService.create({
    auditDir,
    mounts: [
      {
        id: 'policy-mount',
        path: imagePath,
        sha256: sha256(image.bytes),
        stateRoot: image.stateRoot,
        policyPath,
        agents: [caller.agentId],
        principal,
        ...(kite ? { kite: true } : {}),
      },
    ],
  });
  return {
    root,
    image,
    service,
    cleanup: () => rm(root, { recursive: true, force: true }),
  };
}

test('denies readAuthorizedMount and KITE when query is allowed but read chunk is denied', async () => {
  const docs = await kiteDocs();
  const policies = [
    {
      version: 1,
      default: 'deny',
      rules: [
        { effect: 'allow', action: 'query', principal, kind: 'chunk' },
        { effect: 'deny', action: 'read', principal, kind: 'chunk' },
      ],
    },
    {
      version: 1,
      default: 'deny',
      rules: [{ effect: 'allow', action: 'query', principal, kind: 'chunk' }],
    },
    {
      version: 1,
      default: 'allow',
      rules: [{ effect: 'deny', action: 'read', principal, kind: 'chunk' }],
    },
  ];

  for (const policy of policies) {
    const fixture = await createServiceFixture({ policy });
    try {
      assert.throws(
        () => fixture.service.readAuthorizedMount('policy-mount', caller),
        (error) =>
          error instanceof KnoloPluginError &&
          error.code === 'ACCESS_DENIED' &&
          /denies read access/.test(error.message)
      );

      const kiteRequest = {
        mountId: 'policy-mount',
        contract: docs.contract,
        rules: docs.rules,
        completeness: docs.completeness,
        asOf: '2026-11-10',
      };
      await assert.rejects(
        () => fixture.service.evaluateKite(kiteRequest, caller),
        (error) =>
          error instanceof KnoloPluginError &&
          error.code === 'ACCESS_DENIED' &&
          /denies read access/.test(error.message)
      );
      await assert.rejects(
        () =>
          fixture.service.verifyKite(
            {
              ...kiteRequest,
              certificate: { format: 'knolo-kite-certificate-1' },
            },
            caller
          ),
        (error) =>
          error instanceof KnoloPluginError &&
          error.code === 'ACCESS_DENIED' &&
          /denies read access/.test(error.message)
      );

      const searched = await fixture.service.search(
        { query: 'contractor' },
        caller
      );
      assert.equal(searched.hits.length, 2);
    } finally {
      await fixture.cleanup();
    }
  }
});

test('denies readAuthorizedMount when image contains objects of a kind denied for read', async () => {
  const docs = await kiteDocs();
  for (const restrictedKind of ['source', 'metadata']) {
    const fixture = await createServiceFixture({
      policy: {
        version: 1,
        default: 'deny',
        rules: [
          { effect: 'allow', action: 'query', principal, kind: 'chunk' },
          { effect: 'allow', action: 'read', principal, kind: 'chunk' },
          { effect: 'deny', action: 'read', principal, kind: restrictedKind },
        ],
      },
      objects: [
        ...defaultObjects(),
        {
          kind: restrictedKind,
          bytes: encoder.encode('restricted secret payload\n'),
          meta: { source: 'restricted.txt' },
        },
      ],
    });
    try {
      assert.throws(
        () => fixture.service.readAuthorizedMount('policy-mount', caller),
        (error) =>
          error instanceof KnoloPluginError &&
          error.code === 'ACCESS_DENIED' &&
          /denies read access/.test(error.message)
      );
      await assert.rejects(
        () =>
          fixture.service.evaluateKite(
            {
              mountId: 'policy-mount',
              contract: docs.contract,
              rules: docs.rules,
              completeness: docs.completeness,
              asOf: '2026-11-10',
            },
            caller
          ),
        (error) =>
          error instanceof KnoloPluginError &&
          error.code === 'ACCESS_DENIED' &&
          /denies read access/.test(error.message)
      );
    } finally {
      await fixture.cleanup();
    }
  }
});

test('preserves query denial message and allows fully authorized mounts', async () => {
  const docs = await kiteDocs();
  const queryDenied = await createServiceFixture({
    policy: { version: 1, default: 'deny' },
  });
  try {
    assert.throws(
      () => queryDenied.service.readAuthorizedMount('policy-mount', caller),
      (error) =>
        error instanceof KnoloPluginError &&
        error.code === 'ACCESS_DENIED' &&
        /denies query access/.test(error.message)
    );
  } finally {
    await queryDenied.cleanup();
  }

  const authorized = await createServiceFixture({
    policy: {
      version: 1,
      default: 'deny',
      rules: [
        { effect: 'allow', action: 'query', principal, kind: 'chunk' },
        { effect: 'allow', action: 'read', principal, kind: 'chunk' },
        { effect: 'allow', action: 'read', principal, kind: 'source' },
      ],
    },
    objects: [
      ...defaultObjects(),
      {
        kind: 'source',
        bytes: encoder.encode('authorized source content\n'),
        meta: { source: 'policy-full.md' },
      },
    ],
  });
  try {
    const mount = authorized.service.readAuthorizedMount(
      'policy-mount',
      caller
    );
    assert.equal(mount.id, 'policy-mount');
    assert.equal(mount.stateRoot, authorized.image.stateRoot);

    const kiteRequest = {
      mountId: 'policy-mount',
      contract: docs.contract,
      rules: docs.rules,
      completeness: docs.completeness,
      asOf: '2026-11-10',
    };
    const evaluated = await authorized.service.evaluateKite(
      kiteRequest,
      caller
    );
    assert.equal(evaluated.verdict, 'UNDERDETERMINED');
    const verified = await authorized.service.verifyKite(
      { ...kiteRequest, certificate: evaluated.certificate },
      caller
    );
    assert.equal(verified.ok, true);
  } finally {
    await authorized.cleanup();
  }

  const sourceOnly = await createServiceFixture({
    policy: {
      version: 1,
      default: 'deny',
      rules: [
        { effect: 'allow', action: 'query', principal, kind: 'chunk' },
        { effect: 'allow', action: 'read', principal, kind: 'source' },
      ],
    },
    objects: [
      {
        kind: 'source',
        bytes: encoder.encode('source-only authorized payload\n'),
        meta: { source: 'only-source.md' },
      },
    ],
    kite: false,
  });
  try {
    const mount = sourceOnly.service.readAuthorizedMount(
      'policy-mount',
      caller
    );
    assert.equal(mount.id, 'policy-mount');
    assert.equal(mount.stateRoot, sourceOnly.image.stateRoot);
  } finally {
    await sourceOnly.cleanup();
  }
});
