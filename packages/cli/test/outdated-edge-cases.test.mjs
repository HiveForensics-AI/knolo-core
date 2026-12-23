import assert from 'node:assert/strict';
import test from 'node:test';
import { runHubOutdated } from '../bin/registry/outdated.mjs';

test('runHubOutdated rejects duplicate --registry, empty/whitespace --registry, and unknown single-dash flags', async () => {
  await assert.rejects(
    () =>
      runHubOutdated([
        '--registry',
        'https://a.example',
        '--registry',
        'https://b.example',
      ]),
    /Duplicate flag for outdated: --registry/
  );
  await assert.rejects(
    () => runHubOutdated(['--registry', '   ']),
    /Missing value for --registry/
  );
  await assert.rejects(
    () => runHubOutdated(['-x']),
    /Unknown flag for outdated: -x/
  );
});
