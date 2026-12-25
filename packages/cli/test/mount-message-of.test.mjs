import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { access } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { runInNewContext } from 'node:vm';
import { runMountCli } from '../bin/mount.mjs';

function setupFixture(t) {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'knolo-mount-msg-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));

  const imagePath = path.join(dir, 'pack.v5');
  const bytes = Buffer.from('stub-v5-image');
  writeFileSync(imagePath, bytes);
  const digestRef = `sha256:${createHash('sha256').update(bytes).digest('hex')}`;

  const policyPath = path.join(dir, 'policy.json');
  writeFileSync(
    policyPath,
    JSON.stringify({
      version: 1,
      default: 'deny',
      rules: [
        {
          effect: 'allow',
          action: 'query',
          principal: 'box:reader',
          kind: 'chunk',
        },
        {
          effect: 'allow',
          action: 'read',
          principal: 'box:reader',
          kind: 'chunk',
        },
      ],
    })
  );

  const configPath = path.join(dir, 'knolo-mcp.json');
  const auditDir = path.join(dir, 'audit');
  return { dir, imagePath, digestRef, policyPath, configPath, auditDir };
}

test('mount handles prototype-stripped, cross-realm, null-prototype, throwing-getter, and revoked-proxy errors in messageOf', async (t) => {
  const { dir, imagePath, digestRef, policyPath, configPath, auditDir } =
    setupFixture(t);

  const runAdd = (core) =>
    runMountCli(
      [
        'add',
        digestRef,
        '--path',
        imagePath,
        '--policy',
        policyPath,
        '--config',
        configPath,
        '--audit-dir',
        auditDir,
      ],
      { cwd: dir, core }
    );

  // 1. Prototype-stripped Error must not crash String(error) and must preserve message.
  const strippedError = new Error('corrupt v5 image');
  Object.setPrototypeOf(strippedError, null);
  await assert.rejects(
    () =>
      runAdd({
        verifyKnowledgeImageV5() {
          throw strippedError;
        },
        mountKnowledgeImageV5() {},
        knowledgePolicyRootV5() {},
      }),
    /Image failed V5 verification: corrupt v5 image Nothing was written\./
  );

  // 2. Cross-realm Error extracts .message cleanly.
  const crossRealmError = runInNewContext(
    'new Error("cross-realm policy bad")'
  );
  await assert.rejects(
    () =>
      runAdd({
        verifyKnowledgeImageV5() {},
        mountKnowledgeImageV5() {
          return {
            stateRoot: `sha256-${'a'.repeat(64)}`,
            commit: { policyRoot: `sha256-${'b'.repeat(64)}` },
          };
        },
        knowledgePolicyRootV5() {
          throw crossRealmError;
        },
      }),
    /Policy is invalid: cross-realm policy bad Nothing was written\./
  );

  // 3. Null-prototype thrown object with and without own message property.
  const nullProtoWithMessage = Object.assign(Object.create(null), {
    message: 'null-proto failure',
  });
  await assert.rejects(
    () =>
      runAdd({
        verifyKnowledgeImageV5() {
          throw nullProtoWithMessage;
        },
        mountKnowledgeImageV5() {},
        knowledgePolicyRootV5() {},
      }),
    /Image failed V5 verification: null-proto failure Nothing was written\./
  );

  const bareNullProto = Object.create(null);
  await assert.rejects(
    () =>
      runAdd({
        verifyKnowledgeImageV5() {
          throw bareNullProto;
        },
        mountKnowledgeImageV5() {},
        knowledgePolicyRootV5() {},
      }),
    /Image failed V5 verification: \[object Object\] Nothing was written\./
  );

  // 4. Error with throwing message getter and throwing Symbol.toStringTag getter.
  const throwingMessageError = new Error('hidden');
  Object.defineProperty(throwingMessageError, 'message', {
    get() {
      throw new Error('getter trap');
    },
  });
  await assert.rejects(
    () =>
      runAdd({
        verifyKnowledgeImageV5() {
          throw throwingMessageError;
        },
        mountKnowledgeImageV5() {},
        knowledgePolicyRootV5() {},
      }),
    /Image failed V5 verification: \[object Error\] Nothing was written\./
  );

  const throwingTagObject = Object.create(null);
  Object.defineProperty(throwingTagObject, Symbol.toStringTag, {
    get() {
      throw new Error('tag trap');
    },
  });
  await assert.rejects(
    () =>
      runAdd({
        verifyKnowledgeImageV5() {
          throw throwingTagObject;
        },
        mountKnowledgeImageV5() {},
        knowledgePolicyRootV5() {},
      }),
    /Image failed V5 verification: Unknown error Nothing was written\./
  );

  // 5. Revoked Proxy thrown as an error.
  const revocable = Proxy.revocable(new Error('revoked'), {});
  revocable.revoke();
  await assert.rejects(
    () =>
      runAdd({
        verifyKnowledgeImageV5() {
          throw revocable.proxy;
        },
        mountKnowledgeImageV5() {},
        knowledgePolicyRootV5() {},
      }),
    /Image failed V5 verification: Unknown error Nothing was written\./
  );

  await assert.rejects(access(configPath));
});
