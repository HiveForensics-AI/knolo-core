import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { runMountCli } from '../bin/mount.mjs';

test('runMountCli rejects duplicate single-value flags, whitespace/NUL values, unknown short flags, and unprintable thrown values', async () => {
  await assert.rejects(
    () => runMountCli(['list', '--config', 'a.json', '--config', 'b.json']),
    /Duplicate option --config/
  );
  await assert.rejects(
    () => runMountCli(['list', '--config', '   ']),
    /--config requires a value/
  );
  await assert.rejects(
    () => runMountCli(['list', '--config', 'a\0b.json']),
    /--config requires a value/
  );
  await assert.rejects(() => runMountCli(['list', '-x']), /Unknown option -x/);
  const sparse = ['list'];
  sparse.length = 2;
  await assert.rejects(
    () => runMountCli(sparse),
    /Mount arguments must be strings/
  );

  const stubCore = {
    verifyKnowledgeImageV5() {
      throw Object.create(null);
    },
    mountKnowledgeImageV5() {
      return {};
    },
    knowledgePolicyRootV5() {
      return '';
    },
  };
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'knolo-mount-flag-'));
  try {
    const img = path.join(dir, 'a.v5');
    const bytes = Buffer.from('abc');
    fs.writeFileSync(img, bytes);
    const sha = crypto.createHash('sha256').update(bytes).digest('hex');
    const pol = path.join(dir, 'policy.json');
    fs.writeFileSync(pol, '{}');
    await assert.rejects(
      () =>
        runMountCli(
          ['add', `sha256:${sha}`, '--path', img, '--config', path.join(dir, 'mcp.json'), '--policy', pol],
          { cwd: dir, core: stubCore }
        ),
      /Image failed V5 verification: \[unprintable\]/
    );
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
