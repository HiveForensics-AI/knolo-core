// SPDX-License-Identifier: Apache-2.0
// Optional integration test. Use only a trusted local npm prefix.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { pathToFileURL } from 'node:url';
import { workspace, probe, checkEntry, checkPair } from './workspace.mjs';

if (process.argv.length !== 3) throw new Error('Usage: node live.mjs NPM_PREFIX');
const modules = resolve(process.argv[2], 'node_modules', '@knolo');
const pkg = join(modules, 'mcp');
const { createKnowledgeImageV5 } = await import(pathToFileURL(join(modules, 'core', 'dist', 'index.js')).href);

function makeClub(root, club) {
  const dir = join(root, club);
  const auditDir = join(dir, 'receipts');
  mkdirSync(auditDir, { recursive: true });
  const principal = 'mcp:fixture';
  const policy = {
    version: 1,
    default: 'deny',
    rules: ['query', 'read'].map(action => ({ effect: 'allow', action, principal, kind: 'chunk' })),
  };
  const bytes = new TextEncoder().encode(club + ' books the pitch on Monday.');
  const image = createKnowledgeImageV5({
    policy, objects: [{ kind: 'chunk', bytes, meta: { namespace: 'schedule' } }],
  });
  const mount = {
    id: 'schedule', path: join(dir, 'schedule.knolo'), policyPath: join(dir, 'policy.json'),
    agents: ['mcp'], principal, stateRoot: image.stateRoot,
    sha256: createHash('sha256').update(image.bytes).digest('hex'),
  };
  const config = join(dir, 'config.json');
  writeFileSync(mount.path, image.bytes);
  writeFileSync(mount.policyPath, JSON.stringify(policy));
  writeFileSync(config, JSON.stringify({ auditDir, mounts: [mount] }));
  return { entry: workspace(pkg, config), mount, config };
}

const root = mkdtempSync(join(tmpdir(), 'knolo-nvim-'));
try {
  const a = makeClub(root, 'Club A');
  const b = makeClub(root, 'Club B');
  assert.notEqual(a.mount.stateRoot, b.mount.stateRoot);
  assert.throws(() => checkEntry(a.entry.settings, b.entry), /differs/);
  checkPair(a.entry, b.entry);
  await probe(a.entry);
  await probe(b.entry);
  // Change only the file contents. The command, config path and image ID still match.
  const original = readFileSync(a.config);
  writeFileSync(a.config, readFileSync(b.config));
  assert.throws(() => checkPair(workspace(pkg, a.config), b.entry), /share an image root/);
  await assert.rejects(probe(a.entry), /identity/);
  writeFileSync(a.config, original);
  writeFileSync(a.mount.path, 'invalid fixture');
  await assert.rejects(probe(a.entry), /stopped/);
  await probe(b.entry);
  console.log('Both workspaces responded. Crossed paths, shared roots, swapped config contents and damaged A rejected. B still responds.');
} finally {
  rmSync(root, { recursive: true, force: true });
}
