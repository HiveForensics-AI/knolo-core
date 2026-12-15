import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import test from 'node:test';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '..'
);
const scriptPath = path.join(repoRoot, 'scripts/check-release-metadata.mjs');

test('check-release-metadata anchors Rust/Python versions by TOML section, escapes dots, and rejects unexpected CLI args', async () => {
  // Unexpected CLI args must fail closed instead of exiting 0.
  assert.throws(() => {
    execFileSync(process.execPath, [scriptPath, '--bogus'], {
      cwd: repoRoot,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    });
  });

  const mod = await import('../scripts/check-release-metadata.mjs');
  assert.equal(typeof mod.assertTomlSectionVersion, 'function');
  assert.equal(typeof mod.assertPythonInitVersion, 'function');

  // Mutated [package] version in icp-canister Cargo.toml must fail even when [dependencies] still has 5.5.1.
  const driftedIcpToml = `[package]
name = "knolo-icp-canister"
version = "9.9.9"

[dependencies]
knolo-core-rust = { path = "../core-rust", version = "5.5.1" }
`;
  assert.throws(() =>
    mod.assertTomlSectionVersion(driftedIcpToml, 'package', '5.5.1')
  );

  // Regex wildcard dots (5X5Y1) must not match 5.5.1.
  const wildcardToml = `[package]
name = "knolo-core-rust"
version = "5X5Y1"
`;
  assert.throws(() =>
    mod.assertTomlSectionVersion(wildcardToml, 'package', '5.5.1')
  );

  // Commented version must not satisfy active version check.
  const commentedToml = `[project]
name = "knolo"
# version = "5.6.0"
version = "9.9.9"
`;
  assert.throws(() =>
    mod.assertTomlSectionVersion(commentedToml, 'project', '5.6.0')
  );

  // Python __init__.py commented or dot-wildcard version must fail.
  assert.throws(() =>
    mod.assertPythonInitVersion(
      '# __version__ = "5.6.0"\n__version__ = "9.9.9"\n',
      '5.6.0'
    )
  );
  assert.throws(() =>
    mod.assertPythonInitVersion('__version__ = "5a6b0"\n', '5.6.0')
  );

  // Valid manifests pass cleanly.
  mod.assertTomlSectionVersion(
    '[package]\nname = "knolo-icp-canister"\nversion = "5.5.1"\n',
    'package',
    '5.5.1'
  );
  mod.assertPythonInitVersion('__version__ = "5.6.0"\n', '5.6.0');
});
