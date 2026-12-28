import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { runExchangeCli } from '../bin/exchange.mjs';

test('knolo exchange names the config file it cannot read', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'knolo-exchange-config-'));

  // Missing config file.
  const missingConfig = path.join(dir, 'missing.json');
  await assert.rejects(
    () => runExchangeCli(['serve', '--config', missingConfig]),
    (error) =>
      error.message === `EXCHANGE_CONFIG: ${missingConfig} is missing.`
  );

  // A directory where the config file is expected.
  const configDir = path.join(dir, 'config-dir');
  await import('node:fs/promises').then((fs) => fs.mkdir(configDir));
  await assert.rejects(
    () => runExchangeCli(['serve', '--config', configDir]),
    (error) =>
      error.message ===
      `EXCHANGE_CONFIG: ${configDir} is a directory, not a file.`
  );

  // A file that is not JSON.
  const notJson = path.join(dir, 'not-json.txt');
  writeFileSync(notJson, 'not json');
  await assert.rejects(
    () => runExchangeCli(['serve', '--config', notJson]),
    (error) => error.message === `EXCHANGE_CONFIG: ${notJson} is not JSON.`
  );

  // The relay config load uses the same naming.
  await assert.rejects(
    () => runExchangeCli(['relay', '--config', missingConfig]),
    (error) =>
      error.message === `EXCHANGE_CONFIG: ${missingConfig} is missing.`
  );
});
