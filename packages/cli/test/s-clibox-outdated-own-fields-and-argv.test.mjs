import assert from 'node:assert/strict';
import test from 'node:test';
import { classifyPin, runHubOutdated } from '../bin/registry/outdated.mjs';

const SHA_A = 'a'.repeat(64);
const SHA_B = 'b'.repeat(64);

test('classifyPin rejects prototype-stripped errors, spoofed toStringTag, inherited fields, and invalid yanked', () => {
  const strippedErr = Object.assign(Object.setPrototypeOf(new Error('x'), null), {
    version: '1.0.0',
    sha256: SHA_A,
  });
  assert.throws(
    () => classifyPin(strippedErr, { version: '1.0.0', sha256: SHA_A }),
    /plain objects/
  );

  const spoofedErr = Object.setPrototypeOf(new Error('y'), null);
  Object.defineProperty(spoofedErr, Symbol.toStringTag, { value: 'Object' });
  Object.assign(spoofedErr, { version: '1.0.0', sha256: SHA_A });
  assert.throws(
    () => classifyPin({ version: '1.0.0', sha256: SHA_A }, spoofedErr),
    /plain objects/
  );

  // Local prototype chain must not satisfy own-property checks
  const inheritedLatest = Object.create({
    version: '1.0.0',
    sha256: SHA_A,
    yanked: true,
  });
  assert.throws(
    () => classifyPin({ version: '1.0.0', sha256: SHA_A }, inheritedLatest),
    /plain objects|valid version/
  );

  // Single-read TOCTOU: getter must only be read once
  let reads = 0;
  const latestWithGetter = {
    get version() {
      reads += 1;
      return reads === 1 ? '2.0.0' : '1.0.0';
    },
    sha256: SHA_B,
    yanked: false,
  };
  assert.equal(
    classifyPin({ version: '1.0.0', sha256: SHA_A }, latestWithGetter),
    'newer'
  );
  assert.equal(reads, 1);

  assert.throws(
    () =>
      classifyPin(
        { version: '1.0.0', sha256: SHA_A },
        { version: '1.0.0', sha256: SHA_A, yanked: 'yes' }
      ),
    /valid version/
  );
});

test('runHubOutdated rejects non-array, sparse, non-string, and NUL-byte argv', async () => {
  await assert.rejects(() => runHubOutdated(null), /array of strings/);

  const sparse = ['--json'];
  delete sparse[0];
  await assert.rejects(() => runHubOutdated(sparse), /must be strings/);

  const proto = Object.create(Array.prototype);
  proto[0] = '--json';
  const sparseProto = Object.setPrototypeOf([, ], proto);
  await assert.rejects(() => runHubOutdated(sparseProto), /must be strings/);

  await assert.rejects(
    () => runHubOutdated(['--registry', 'https://hub.example\0/x']),
    /Missing value|NUL bytes/
  );
  await assert.rejects(
    () => runHubOutdated(['--registry', '-x']),
    /Missing value for --registry/
  );
});
