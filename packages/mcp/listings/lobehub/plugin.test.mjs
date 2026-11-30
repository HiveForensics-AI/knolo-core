import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const repoRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../../../..'
);

test('the LobeHub manifest pins the published stdio server', () => {
  const pkg = JSON.parse(
    readFileSync(path.join(repoRoot, 'packages/mcp/package.json'), 'utf8')
  );
  const manifest = JSON.parse(
    readFileSync(path.join(repoRoot, 'lhm.plugin.json'), 'utf8')
  );
  for (const field of ['identifier', 'name', 'version', 'description']) {
    assert.equal(typeof manifest[field], 'string');
    assert.equal(manifest[field].trim().length > 0, true, field);
  }
  assert.match(manifest.identifier, /^[\da-z][\d_a-z-]*$/);
  assert.equal(manifest.identifier, 'io-github-hiveforensics-ai-knolo');
  assert.equal(manifest.version, pkg.version);
  assert.equal(manifest.connection.type, 'stdio');
  assert.deepEqual(manifest.connection.args, [
    '-y',
    `@knolo/mcp@${pkg.version}`,
    '--config',
    '${KNOLO_MCP_CONFIG}',
  ]);
  assert.equal(manifest.connection.env.KNOLO_MCP_CONFIG.required, true);
  assert.match(manifest.description, new RegExp(`@knolo/mcp@${pkg.version}`));
  assert.match(manifest.description, /\$\{KNOLO_MCP_CONFIG\}/);
  assert.equal(Object.hasOwn(manifest, 'cloudEndpoint'), false);
  const readme = readFileSync(
    path.join(repoRoot, 'packages/mcp/README.md'),
    'utf8'
  );
  assert.match(readme, /lhm\.plugin\.json/);
  const listing = readFileSync(
    path.join(repoRoot, 'packages/mcp/listings/lobehub/README.md'),
    'utf8'
  );
  assert.match(listing, /Live listing:\n\nnot submitted/);
  assert.match(listing, /market-cli github connect/);
  assert.match(listing, /Do not run\n`plugin publish`/);
});
