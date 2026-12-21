import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { runMountCli } from '../bin/mount.mjs';

const stubCore = {
  verifyKnowledgeImageV5() {},
  mountKnowledgeImageV5() {
    return {
      stateRoot: `sha256-${'b'.repeat(64)}`,
      commit: { policyRoot: `sha256-${'c'.repeat(64)}` },
    };
  },
  knowledgePolicyRootV5() {
    return `sha256-${'c'.repeat(64)}`;
  },
};

test('mount rejects non-file or invalid UTF-8 policy/config files and non-object knolo.lock.json', async (t) => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'knolo-mount-json-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));

  const policyDir = path.join(dir, 'policy-dir');
  mkdirSync(policyDir);
  const configDir = path.join(dir, 'config-dir');
  mkdirSync(configDir);
  const dummyImage = path.join(dir, 'pack.v5');
  const dummyBytes = Buffer.from('stub-v5-image-bytes');
  writeFileSync(dummyImage, dummyBytes);
  const digestRef = `sha256:${createHash('sha256').update(dummyBytes).digest('hex')}`;

  // 1. Directory passed as --policy fails with regular-file diagnostic.
  await assert.rejects(
    () =>
      runMountCli(
        [
          'add',
          digestRef,
          '--path',
          dummyImage,
          '--audit-dir',
          'audit',
          '--config',
          path.join(dir, 'knolo-mcp.json'),
          '--policy',
          policyDir,
        ],
        { cwd: dir, core: stubCore }
      ),
    /Could not read policy: policy must be a regular file/
  );

  // 2. Invalid UTF-8 bytes in policy JSON fail closed instead of substituting U+FFFD.
  const badUtf8Policy = path.join(dir, 'bad-utf8-policy.json');
  writeFileSync(
    badUtf8Policy,
    Buffer.concat([
      Buffer.from('{"note":"'),
      Buffer.from([0xff, 0xfe]),
      Buffer.from('"}'),
    ])
  );
  await assert.rejects(
    () =>
      runMountCli(
        [
          'add',
          digestRef,
          '--path',
          dummyImage,
          '--audit-dir',
          'audit',
          '--config',
          path.join(dir, 'knolo-mcp.json'),
          '--policy',
          badUtf8Policy,
        ],
        { cwd: dir, core: stubCore }
      ),
    /Policy is not valid UTF-8/
  );

  // 3. Invalid UTF-8 bytes in knolo-mcp.json fail closed on mount list.
  const badUtf8Config = path.join(dir, 'bad-utf8-config.json');
  writeFileSync(
    badUtf8Config,
    Buffer.concat([
      Buffer.from('{"agentId":"'),
      Buffer.from([0xff, 0xfe]),
      Buffer.from('","mounts":[]}'),
    ])
  );
  await assert.rejects(
    () => runMountCli(['list', '--config', badUtf8Config], { cwd: dir, core: stubCore }),
    /knolo-mcp\.json is not valid UTF-8/
  );

  // 4. Directory passed as --config fails with regular-file diagnostic instead of EISDIR.
  await assert.rejects(
    () => runMountCli(['list', '--config', configDir], { cwd: dir, core: stubCore }),
    /knolo-mcp\.json must be a regular file/
  );

  // 5. Non-object knolo.lock.json (e.g. JSON array) fails closed instead of silently returning empty packs.
  const validPolicy = path.join(dir, 'policy.json');
  writeFileSync(validPolicy, JSON.stringify({ rules: [] }));
  writeFileSync(path.join(dir, 'knolo.lock.json'), '[]');
  await assert.rejects(
    () =>
      runMountCli(
        [
          'add',
          'acme/docs@1.0.0',
          '--config',
          path.join(dir, 'knolo-mcp.json'),
          '--policy',
          validPolicy,
        ],
        { cwd: dir, core: stubCore }
      ),
    /knolo\.lock\.json must be a JSON object/
  );
});
