import assert from 'node:assert/strict';
import test from 'node:test';
import { runHubOutdated } from '../bin/registry/outdated.mjs';

test('runHubOutdated rejects non-array, sparse, non-string, NUL-byte, and single-dash registry values', async () => {
  await assert.rejects(
    () => runHubOutdated('--json'),
    /Outdated arguments must be an array/
  );
  const sparse = ['--json'];
  sparse.length = 2;
  await assert.rejects(
    () => runHubOutdated(sparse),
    /Outdated arguments must be strings/
  );
  await assert.rejects(
    () => runHubOutdated(['--registry', 'https://a.example\0bad']),
    /Missing value for --registry/
  );
  await assert.rejects(
    () => runHubOutdated(['--registry', '-v']),
    /Missing value for --registry/
  );
  await assert.rejects(
    () => runHubOutdated(['--json\0']),
    /must not contain NUL bytes/
  );
});
