import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

import {
  canonicalCbor,
  createKnowledgeImageV5,
  digestDomain,
} from '@knolo/core';

import {
  KNOLO_KITE_ARGUMENT_BYTES,
  KnoloOpenClawService,
  KnoloPluginError,
} from '../dist/index.js';

const encoder = new TextEncoder();
const principal = 'openclaw:kite-agent';
const policy = {
  version: 1,
  default: 'deny',
  rules: [
    { effect: 'allow', action: 'query', principal, kind: 'chunk' },
    { effect: 'allow', action: 'read', principal, kind: 'chunk' },
  ],
};
const caller = { agentId: 'kite-agent', sessionId: 's1' };

async function kiteFixture() {
  const image = createKnowledgeImageV5({
    policy,
    objects: [
      {
        kind: 'chunk',
        bytes: encoder.encode('KITE hardening fixture content.'),
        meta: {},
      },
    ],
  });
  const root = await mkdtemp(path.join(os.tmpdir(), 'knolo-tools-kite-'));
  const imagePath = path.join(root, 'kite.v5');
  const policyPath = path.join(root, 'policy.json');
  await writeFile(imagePath, image.bytes);
  await writeFile(policyPath, JSON.stringify(policy));
  const byteSha256 = createHash('sha256').update(image.bytes).digest('hex');
  const service = await KnoloOpenClawService.create({
    mounts: [
      {
        id: 'kite',
        path: imagePath,
        sha256: byteSha256,
        stateRoot: image.stateRoot,
        policyPath,
        agents: ['kite-agent'],
        principal,
        kite: true,
      },
    ],
    auditDir: path.join(root, 'audit'),
  });
  return { root, service, image, byteSha256 };
}

test('evaluateKite and verifyKite reject custom toJSON, exotics, own __proto__, sparse arrays, huge sparse arrays, and revoked proxies', async () => {
  const { root, service } = await kiteFixture();
  try {
    const circular = {};
    circular.self = circular;

    const strippedError = new Error('boom');
    Object.setPrototypeOf(strippedError, null);

    const spoofedTag = {};
    Object.defineProperty(spoofedTag, Symbol.toStringTag, { value: 'Error' });

    const sparse = [1];
    sparse.length = 3;

    const hugeSparse = [];
    hugeSparse[10_000_000] = { ok: true };

    const evilArr = [];
    Object.defineProperty(evilArr, '__proto__', {
      value: { polluted: true },
      enumerable: true,
      configurable: true,
    });

    const { proxy: revokedProxy, revoke } = Proxy.revocable({ ok: 1 }, {});
    revoke();

    const poisoned = JSON.parse('{"__proto__":{"tampered":true},"ok":1}');

    const badPayloads = [
      circular,
      { id: 1n },
      undefined,
      new Error('err'),
      strippedError,
      spoofedTag,
      new Date(),
      new RegExp('a'),
      new Map(),
      new Set(),
      new Uint8Array([1, 2]),
      { nested: sparse },
      { list: evilArr },
      { toJSON: () => ({ tiny: true }) },
      revokedProxy,
      poisoned,
      { nested: poisoned },
    ];

    for (const bad of badPayloads) {
      await assert.rejects(
        () =>
          service.evaluateKite(
            { mountId: 'kite', contract: bad, rules: {} },
            caller
          ),
        (err) => err instanceof KnoloPluginError && err.code === 'QUERY_INVALID'
      );
      await assert.rejects(
        () =>
          service.verifyKite(
            {
              mountId: 'kite',
              contract: {},
              rules: {},
              certificate: bad,
            },
            caller
          ),
        (err) => err instanceof KnoloPluginError && err.code === 'QUERY_INVALID'
      );
    }

    const started = performance.now();
    await assert.rejects(
      () =>
        service.evaluateKite(
          { mountId: 'kite', contract: { list: hugeSparse }, rules: {} },
          caller
        ),
      (err) => err instanceof KnoloPluginError && err.code === 'QUERY_INVALID'
    );
    assert.ok(performance.now() - started < 500);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('evaluateKite and verifyKite snapshot getter inputs once to block TOCTOU size/graph bypasses', async () => {
  const { root, service } = await kiteFixture();
  try {
    let contractReads = 0;
    const toctouContract = {
      get payload() {
        contractReads += 1;
        return contractReads === 1
          ? 'small'
          : 'x'.repeat(KNOLO_KITE_ARGUMENT_BYTES + 10);
      },
    };
    const evalOut = await service.evaluateKite(
      { mountId: 'kite', contract: toctouContract, rules: {} },
      caller
    );
    assert.equal(contractReads, 1);
    assert.ok(evalOut.receiptId.startsWith('er_'));

    let certReads = 0;
    const toctouCert = {
      get payload() {
        certReads += 1;
        return certReads === 1
          ? 'small'
          : 'x'.repeat(KNOLO_KITE_ARGUMENT_BYTES + 10);
      },
    };
    const verifyOut = await service.verifyKite(
      {
        mountId: 'kite',
        contract: { ok: 1 },
        rules: {},
        certificate: toctouCert,
      },
      caller
    );
    assert.equal(certReads, 1);
    assert.equal(verifyOut.ok, false);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('writeEvidenceReceipt rejects own __proto__, exotics, and custom toJSON in outcome and snapshots caller once', async () => {
  const { root, service, image, byteSha256 } = await kiteFixture();
  try {
    const poisoned = JSON.parse('{"__proto__":{"tampered":true},"ok":true}');
    for (const badOutcome of [
      poisoned,
      { roots: poisoned },
      { toJSON: () => ({ ok: true }) },
      new Date(),
    ]) {
      await assert.rejects(
        () =>
          service.writeEvidenceReceipt({
            imageId: 'kite',
            byteSha256,
            stateRoot: image.stateRoot,
            caller,
            tool: 'knolo_kite_evaluate',
            graphSha256: null,
            outcome: badOutcome,
          }),
        (err) => err instanceof KnoloPluginError && err.code === 'QUERY_INVALID'
      );
    }

    let agentReads = 0;
    const getterCaller = {
      get agentId() {
        agentReads += 1;
        return agentReads === 1 ? 'kite-agent' : 'forged-agent';
      },
    };
    const receipt = await service.writeEvidenceReceipt({
      imageId: 'kite',
      byteSha256,
      stateRoot: image.stateRoot,
      caller: getterCaller,
      tool: 'knolo_kite_evaluate',
      graphSha256: null,
      outcome: { status: 'MET', roots: { b: '2', a: '1' } },
    });
    assert.equal(agentReads, 1);
    assert.equal(receipt.caller.agentId, 'kite-agent');
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('verifyReceipt rejects receipts with own __proto__ keys or array/inherited returned entries', async () => {
  const { root, service } = await kiteFixture();
  try {
    const result = await service.search({ query: 'hardening' }, caller);
    const receiptId = result.receipts[0].receiptId;
    const receiptPath = path.join(root, 'audit', `${receiptId}.json`);
    const receipt = JSON.parse(await readFile(receiptPath, 'utf8'));

    const { recordDigest: _ignored, ...body } = receipt;
    const withProtoBody = {
      ...body,
      extra: JSON.parse('{"__proto__":{"polluted":true}}'),
    };
    const withProtoReceipt = {
      ...withProtoBody,
      recordDigest: digestDomain(
        'openclaw-query-receipt',
        canonicalCbor(withProtoBody)
      ),
    };
    await writeFile(
      receiptPath,
      JSON.stringify(withProtoReceipt).replace(
        '"extra":{}',
        '"extra":{"__proto__":{"polluted":true}}'
      )
    );
    await assert.rejects(
      () => service.verifyReceipt(receiptId),
      (err) => err instanceof KnoloPluginError && err.code === 'IMAGE_INVALID'
    );

    // Prototype-stripped Promise / Map / Error and revoked proxies must fail closed.
    const strippedPromise = Promise.resolve(1);
    Object.setPrototypeOf(strippedPromise, null);
    const strippedMap = new Map([['a', 1]]);
    Object.setPrototypeOf(strippedMap, null);
    const strippedError = new Error('stripped');
    Object.setPrototypeOf(strippedError, null);
    const revoked = Proxy.revocable({}, {});
    revoked.revoke();
    for (const badVal of [
      strippedPromise,
      strippedMap,
      strippedError,
      revoked.proxy,
    ]) {
      await assert.rejects(
        () =>
          service.evaluateKite(
            { mountId: 'kite', contract: { badVal }, rules: {} },
            caller
          ),
        (err) => err instanceof KnoloPluginError && err.code === 'QUERY_INVALID'
      );
    }
    await assert.rejects(
      () => service.evaluateKite(revoked.proxy, caller),
      (err) => err instanceof KnoloPluginError && err.code === 'QUERY_INVALID'
    );
    await assert.rejects(
      () =>
        service.evaluateKite(
          { mountId: 'kite', contract: {}, rules: {} },
          revoked.proxy
        ),
      (err) => err instanceof KnoloPluginError && err.code === 'ACCESS_DENIED'
    );
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
