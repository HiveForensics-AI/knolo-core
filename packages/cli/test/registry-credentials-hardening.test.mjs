import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { credentialsPath, loadCredentials, saveCredentials } from '../bin/registry/credentials.mjs';

test('loadCredentials enforces regular file, 64 KiB cap, fatal UTF-8, and own properties', async (t) => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'knolo-creds-hardening-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const env = { XDG_CONFIG_HOME: dir };
  const credFile = credentialsPath({ env, homeDir: dir });
  await mkdir(path.dirname(credFile), { recursive: true });

  // Directory at credentials path must fail closed
  await mkdir(credFile);
  await assert.rejects(() => loadCredentials({ env, homeDir: dir }), /regular file/);
  await rm(credFile, { recursive: true, force: true });

  // Oversized credentials file must fail closed
  await writeFile(credFile, Buffer.alloc(64 * 1024 + 16, 0x20));
  await assert.rejects(() => loadCredentials({ env, homeDir: dir }), /size limit/);

  // Invalid UTF-8 bytes must fail closed
  await writeFile(credFile, Buffer.from([0x7b, 0xff, 0x7d]));
  await assert.rejects(() => loadCredentials({ env, homeDir: dir }), /UTF-8/);

  // Round-trip save and load still succeeds
  await saveCredentials({ registry: 'https://hub.knolo.ai', token: 'kno_test_token_123456', env, homeDir: dir });
  const loaded = await loadCredentials({ env, homeDir: dir });
  assert.equal(loaded.registry, 'https://hub.knolo.ai');
  assert.equal(loaded.prefix, 'kno_test_tok');
});
