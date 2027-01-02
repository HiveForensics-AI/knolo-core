import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {
  createKnowledgeExchangeOfferV1,
  createKnowledgeExchangeReceiptV1,
  createKnowledgeImageV5,
  describeKnowledgeExchangeArtifactV1,
  encodeKnowledgeExchangeReceiptV1,
  signKnowledgeExchangeOfferWithEd25519,
  signKnowledgeExchangeReceiptWithEd25519,
} from '@knolo/core';
import { adoptExchangeReceipt } from '../dist/adopt.js';
import { contentCachePath, receiptPath } from '../dist/paths.js';

const NOW = 1_700_000_000_000;
const encoder = new TextEncoder();

async function withAdoptFixture(fn) {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'knolo-adopt-reason-'));
  try {
    const homeDir = path.join(dir, 'home');
    const storePath = path.join(dir, 'store.knolo');
    const senderKeys = await crypto.subtle.generateKey(
      { name: 'Ed25519' },
      true,
      ['sign', 'verify']
    );
    const recipientKeys = await crypto.subtle.generateKey(
      { name: 'Ed25519' },
      true,
      ['sign', 'verify']
    );
    const pkcs8 = Buffer.from(
      await crypto.subtle.exportKey('pkcs8', recipientKeys.privateKey)
    );
    const privateKeyPath = path.join(dir, 'recipient.pem');
    await writeFile(
      privateKeyPath,
      `-----BEGIN PRIVATE KEY-----\n${pkcs8.toString('base64')}\n-----END PRIVATE KEY-----\n`
    );
    const keyringPath = path.join(dir, 'keyring.json');
    await writeFile(
      keyringPath,
      JSON.stringify({
        keys: [
          {
            principal: 'recipient-agent',
            keyId: 'recipient-1',
            publicKey: Buffer.from(
              await crypto.subtle.exportKey('raw', recipientKeys.publicKey)
            ).toString('base64'),
          },
        ],
      })
    );

    const built = createKnowledgeImageV5({
      objects: [
        { kind: 'chunk', bytes: encoder.encode('hello world\n'), meta: {} },
      ],
    });
    const image = built.bytes;
    const described = describeKnowledgeExchangeArtifactV1(image);

    const config = {
      identity: {
        principal: 'recipient-agent',
        keyId: 'recipient-1',
        privateKeyPath,
        keyringPath,
      },
      policy: {
        adopt: 'allow',
        receive: {
          senders: ['allowed-sender'],
          kinds: ['knowledge-image'],
          maxBytes: 1024 * 1024,
          namespaces: [],
        },
      },
    };

    let nonceCounter = 1;
    async function writeSignedReceipt(fileReceiptId, overrides = {}) {
      const n = nonceCounter++;
      const offer = await signKnowledgeExchangeOfferWithEd25519(
        createKnowledgeExchangeOfferV1({
          sender: overrides.sender ?? 'allowed-sender',
          recipient: overrides.recipient ?? 'recipient-agent',
          artifactKind: 'knowledge-image',
          sha256: overrides.sha256 ?? described.sha256,
          stateRoot: overrides.stateRoot ?? described.stateRoot,
          sizeBytes: overrides.sizeBytes ?? described.sizeBytes,
          algorithm: 'Ed25519',
          keyId: 'sender-1',
          nonce: new Uint8Array([1, 2, 3, n]),
          issuedAt: NOW - 1000,
          expiresAt: NOW + 300_000,
        }),
        senderKeys.privateKey,
        crypto
      );
      const role = overrides.role ?? 'recipient';
      const signed = await signKnowledgeExchangeReceiptWithEd25519(
        createKnowledgeExchangeReceiptV1({
          offer,
          role,
          decision: overrides.decision ?? 'accept',
          verification: overrides.verification ?? 'verified',
          policy: overrides.policy ?? (role === 'sender' ? 'send' : 'receive'),
          algorithm: 'Ed25519',
          keyId: 'recipient-1',
          nonce: new Uint8Array([5, 6, 7, n]),
          issuedAt: NOW - 500,
          expiresAt: offer.expiresAt,
        }),
        recipientKeys.privateKey,
        crypto
      );
      const targetId = fileReceiptId ?? signed.receiptId;
      const rPath = receiptPath(homeDir, targetId);
      await mkdir(path.dirname(rPath), { recursive: true });
      await writeFile(rPath, encodeKnowledgeExchangeReceiptV1(signed));
      return signed;
    }

    async function writeCache(sha, bytes) {
      const cPath = contentCachePath(homeDir, sha);
      await mkdir(path.dirname(cPath), { recursive: true });
      await writeFile(cPath, bytes);
    }

    return await fn({
      dir,
      homeDir,
      storePath,
      config,
      image,
      described,
      writeSignedReceipt,
      writeCache,
    });
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

test('adoptExchangeReceipt reports exact field types and reasons for config and input validation', async () => {
  await assert.rejects(
    () => adoptExchangeReceipt(null, {}),
    /V5 exchange adopt config must be an object\. Got null\./
  );
  await assert.rejects(
    () => adoptExchangeReceipt({ policy: 'bad' }, {}),
    /V5 exchange adopt is deny\. config\.policy must be an object, got string\./
  );
  await assert.rejects(
    () => adoptExchangeReceipt({ policy: { adopt: 'deny' } }, {}),
    /V5 exchange adopt is deny\. config\.policy\.adopt must be "allow", got "deny"\./
  );
  const allowCfg = { policy: { adopt: 'allow' } };
  await assert.rejects(
    () => adoptExchangeReceipt(allowCfg, []),
    /V5 exchange adopt input must be an object\. Got array\./
  );
  await assert.rejects(
    () => adoptExchangeReceipt(allowCfg, { storePath: '   ' }),
    /V5 exchange adopt storePath must be a non-empty string\. Must not be blank\./
  );
  await assert.rejects(
    () => adoptExchangeReceipt(allowCfg, { storePath: 'a\0b' }),
    /V5 exchange adopt storePath must be a non-empty string\. Must not contain NUL bytes\./
  );
  await assert.rejects(
    () => adoptExchangeReceipt(allowCfg, { storePath: '/tmp/s', now: -1 }),
    /V5 exchange adopt now must be a non-negative safe integer\. Got -1\./
  );
  await assert.rejects(
    () => adoptExchangeReceipt(allowCfg, { storePath: '/tmp/s', now: -0 }),
    /V5 exchange adopt now must be a non-negative safe integer\. Got -0\./
  );
  await assert.rejects(
    () =>
      adoptExchangeReceipt(allowCfg, {
        storePath: '/tmp/s',
        homeDir: 42,
        receiptId: 'r1',
      }),
    /V5 exchange adopt homeDir must be a non-empty string\. Got number\./
  );
  await assert.rejects(
    () =>
      adoptExchangeReceipt(allowCfg, {
        storePath: '/tmp/s',
        receiptId: '  ',
      }),
    /V5 exchange adopt receiptId must be a non-empty string\. Must not be blank\./
  );
});

test('adoptExchangeReceipt reports expected vs actual values on receipt, policy, and artifact mismatches', async () => {
  await withAdoptFixture(
    async ({
      homeDir,
      storePath,
      config,
      image,
      described,
      writeSignedReceipt,
      writeCache,
    }) => {
      const otherReceiptId = `sha256-${'2'.repeat(64)}`;
      const r1 = await writeSignedReceipt(otherReceiptId);
      await assert.rejects(
        () =>
          adoptExchangeReceipt(config, {
            receiptId: otherReceiptId,
            storePath,
            homeDir,
            now: NOW,
          }),
        new RegExp(
          `V5 exchange receipt id mismatch\\. Expected "${otherReceiptId}", got "${r1.receiptId}"\\.`
        )
      );

      const senderRole = await writeSignedReceipt(null, { role: 'sender' });
      await assert.rejects(
        () =>
          adoptExchangeReceipt(config, {
            receiptId: senderRole.receiptId,
            storePath,
            homeDir,
            now: NOW,
          }),
        /V5 exchange adopt requires a recipient receipt\. Got receipt\.role="sender"\./
      );

      const rejectedRec = await writeSignedReceipt(null, {
        decision: 'reject',
        verification: 'policy-denied',
      });
      await assert.rejects(
        () =>
          adoptExchangeReceipt(config, {
            receiptId: rejectedRec.receiptId,
            storePath,
            homeDir,
            now: NOW,
          }),
        /V5 exchange adopt requires an accepted receipt\. Got receipt\.decision="reject"\./
      );

      const wrongRecip = await writeSignedReceipt(null, {
        recipient: 'other-agent',
      });
      await assert.rejects(
        () =>
          adoptExchangeReceipt(config, {
            receiptId: wrongRecip.receiptId,
            storePath,
            homeDir,
            now: NOW,
          }),
        /V5 exchange adopt receipt recipient mismatch\. Expected "recipient-agent", got "other-agent"\./
      );

      const rogueSender = await writeSignedReceipt(null, {
        sender: 'unknown-sender',
      });
      await assert.rejects(
        () =>
          adoptExchangeReceipt(config, {
            receiptId: rogueSender.receiptId,
            storePath,
            homeDir,
            now: NOW,
          }),
        /V5 exchange adopt sender is not allowed by policy\. Sender "unknown-sender" is not in policy\.receive\.senders\./
      );

      const bigRec = await writeSignedReceipt(null, {
        sizeBytes: 2 * 1024 * 1024,
      });
      await assert.rejects(
        () =>
          adoptExchangeReceipt(config, {
            receiptId: bigRec.receiptId,
            storePath,
            homeDir,
            now: NOW,
          }),
        /V5 exchange adopt artifact exceeds receive maxBytes\. receipt\.sizeBytes \(2097152\) exceeds policy\.receive\.maxBytes \(1048576\)\./
      );

      // Cached artifact shorter than receipt.sizeBytes
      const shortRec = await writeSignedReceipt(null);
      await writeCache(described.sha256, image.subarray(0, 10));
      await assert.rejects(
        () =>
          adoptExchangeReceipt(config, {
            receiptId: shortRec.receiptId,
            storePath,
            homeDir,
            now: NOW,
          }),
        new RegExp(
          `V5 exchange artifact size mismatch\\. Expected ${image.byteLength} bytes, got 10 bytes\\.`
        )
      );

      // Cached artifact same length, flipped byte -> digest mismatch with expected & actual sha256
      const tampered = Uint8Array.from(image);
      tampered[tampered.length - 1] ^= 0xff;
      const tamperedSha = createHash('sha256').update(tampered).digest('hex');
      await writeCache(described.sha256, tampered);
      await assert.rejects(
        () =>
          adoptExchangeReceipt(config, {
            receiptId: shortRec.receiptId,
            storePath,
            homeDir,
            now: NOW,
          }),
        new RegExp(
          `V5 exchange artifact digest mismatch\\. Expected ${described.sha256}, got ${tamperedSha}\\.`
        )
      );

      // Wrong stateRoot in receipt with valid cached image
      const fakeRoot = `sha256-${'f'.repeat(64)}`;
      const badRootRec = await writeSignedReceipt(null, {
        stateRoot: fakeRoot,
      });
      await writeCache(described.sha256, image);
      await assert.rejects(
        () =>
          adoptExchangeReceipt(config, {
            receiptId: badRootRec.receiptId,
            storePath,
            homeDir,
            now: NOW,
          }),
        new RegExp(
          `V5 exchange image state root mismatch\\. Expected ${fakeRoot}, got ${described.stateRoot}\\.`
        )
      );

      // Hostile policy.adopt value is sanitized (no newlines, ANSI escapes, or unbounded output)
      const hostile = `\n\x1b[31mEVIL\x1b[0m${'x'.repeat(50000)}`;
      await assert.rejects(
        () => adoptExchangeReceipt({ policy: { adopt: hostile } }, {}),
        (err) => {
          assert.ok(err instanceof Error);
          assert.match(err.message, /V5 exchange adopt is deny\./);
          assert.equal(err.message.includes('\n'), false);
          assert.equal(err.message.includes('\x1b'), false);
          assert.ok(err.message.length < 300);
          return true;
        }
      );
    }
  );
});

test('adoptExchangeReceipt fails closed on revoked Proxy inputs without throwing TypeError', async () => {
  const { proxy: revoked, revoke } = Proxy.revocable({}, {});
  revoke();

  const nonTypeError = (pattern) => (err) =>
    err instanceof Error &&
    !(err instanceof TypeError) &&
    pattern.test(err.message);

  await assert.rejects(
    () => adoptExchangeReceipt(revoked, {}),
    nonTypeError(/V5 exchange adopt config must be an object\. Got object\./)
  );
  await assert.rejects(
    () => adoptExchangeReceipt({ policy: revoked }, {}),
    nonTypeError(
      /V5 exchange adopt is deny\. config\.policy must be an object, got object\./
    )
  );
  await assert.rejects(
    () => adoptExchangeReceipt({ policy: { adopt: revoked } }, {}),
    nonTypeError(
      /V5 exchange adopt is deny\. config\.policy\.adopt must be "allow", got object\./
    )
  );
  const okCfg = { policy: { adopt: 'allow' } };
  await assert.rejects(
    () => adoptExchangeReceipt(okCfg, revoked),
    nonTypeError(/V5 exchange adopt input must be an object\. Got object\./)
  );
  await assert.rejects(
    () => adoptExchangeReceipt(okCfg, { storePath: revoked, receiptId: 'r1' }),
    nonTypeError(
      /V5 exchange adopt storePath must be a non-empty string\. Got object\./
    )
  );
  await assert.rejects(
    () =>
      adoptExchangeReceipt(okCfg, {
        storePath: '/tmp/store.v5',
        now: revoked,
        receiptId: 'r1',
      }),
    nonTypeError(
      /V5 exchange adopt now must be a non-negative safe integer\. Got object\./
    )
  );
  await assert.rejects(
    () =>
      adoptExchangeReceipt(okCfg, {
        storePath: '/tmp/store.v5',
        homeDir: revoked,
        receiptId: 'r1',
      }),
    nonTypeError(
      /V5 exchange adopt homeDir must be a non-empty string\. Got object\./
    )
  );
  await assert.rejects(
    () =>
      adoptExchangeReceipt(okCfg, {
        storePath: '/tmp/store.v5',
        receiptId: revoked,
      }),
    nonTypeError(
      /V5 exchange adopt receiptId must be a non-empty string\. Got object\./
    )
  );
});
