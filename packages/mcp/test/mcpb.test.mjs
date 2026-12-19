import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { unzipSync } from 'fflate';
import {
  createManifest,
  createMcpb,
  writeMcpb,
} from '../scripts/build-mcpb.mjs';
import { smokeMcpb } from '../scripts/smoke-mcpb.mjs';

const run = promisify(execFile);
const packageRoot = fileURLToPath(new URL('..', import.meta.url));
const buildScript = path.join(packageRoot, 'scripts/build-mcpb.mjs');
const pkg = JSON.parse(
  await readFile(path.join(packageRoot, 'package.json'), 'utf8')
);
const registry = JSON.parse(
  await readFile(path.join(packageRoot, 'server.json'), 'utf8')
);

test('MCPB manifest follows the official schema and the package version', () => {
  const manifest = createManifest(pkg, registry);
  assert.equal(manifest.version, pkg.version);
  assert.equal(manifest.compatibility.runtimes.node, pkg.engines.node);
  assert.equal(manifest.user_config.config_path.required, true);
  assert.equal(manifest.user_config.config_path.type, 'file');
  assert.equal(manifest.tools_generated, true);
  for (const changed of [
    { ...registry, version: '0.0.0' },
    { ...registry, packages: [] },
    { ...registry, packages: [{ identifier: pkg.name, version: '0.0.0' }] },
  ]) {
    assert.throws(() => createManifest(pkg, changed), /versions must match/);
  }
});

test('MCPB contains only runtime files, inventory, and redistribution notices', async () => {
  const bundle = await createMcpb();
  const files = unzipSync(bundle.bytes);
  assert.deepEqual(Object.keys(files).sort(), [
    'LICENSE',
    'THIRD_PARTY_NOTICES.txt',
    'bundle-info.json',
    'manifest.json',
    'node_modules/@knolo/box/package.json',
    'node_modules/@knolo/box/sources.mjs',
    'node_modules/@knolo/core/kite.mjs',
    'node_modules/@knolo/core/package.json',
    'server/knolo-mcp.mjs',
  ]);
  assert.equal(
    bundle.sha256,
    createHash('sha256').update(bundle.bytes).digest('hex')
  );
  const inventory = JSON.parse(
    Buffer.from(files['bundle-info.json']).toString('utf8')
  );
  assert.equal(inventory.version, pkg.version);
  const names = inventory.dependencies.map((item) => item.name);
  for (const name of [
    '@knolo/core',
    '@knolo/mcp',
    '@knolo/tools',
    '@knolo/box',
    '@modelcontextprotocol/server',
    'zod',
  ])
    assert.ok(names.includes(name), name);
  for (const name of [
    'esbuild',
    'fflate',
    '@anthropic-ai/mcpb',
    '@modelcontextprotocol/client',
  ])
    assert.ok(!names.includes(name), name);
  const notices = Buffer.from(files['THIRD_PARTY_NOTICES.txt']).toString(
    'utf8'
  );
  for (const dependency of inventory.dependencies)
    assert.ok(notices.includes(`${dependency.name}@${dependency.version}`));
  const runtime = Buffer.from(files['server/knolo-mcp.mjs']).toString('utf8');
  assert.ok(
    !runtime.includes(packageRoot),
    'Bundle embeds an absolute checkout path'
  );
});

test(
  'MCPB archive and checksum reproduce across output paths and timezones',
  { timeout: 60_000 },
  async (t) => {
    const root = await mkdtemp(path.join(tmpdir(), 'knolo-mcpb-repro-'));
    t.after(() => rm(root, { recursive: true, force: true }));
    const first = await writeMcpb(path.join(root, 'one'));
    const second = JSON.parse(
      (
        await run(
          process.execPath,
          [buildScript, '--out-dir', path.join(root, 'two')],
          {
            cwd: root,
            env: { ...process.env, TZ: 'Pacific/Auckland' },
            timeout: 45_000,
          }
        )
      ).stdout
    );
    assert.equal(first.sha256, second.sha256);
    assert.deepEqual(
      await readFile(first.archivePath),
      await readFile(second.archivePath)
    );
    assert.equal(
      await readFile(`${first.archivePath}.sha256`, 'utf8'),
      await readFile(`${second.archivePath}.sha256`, 'utf8')
    );
  }
);

test(
  'extracted MCPB serves and verifies a pinned image without network access',
  { timeout: 60_000 },
  async (t) => {
    const root = await mkdtemp(path.join(tmpdir(), 'knolo-mcpb-smoke-'));
    t.after(() => rm(root, { recursive: true, force: true }));
    const { archivePath } = await writeMcpb(root);
    const result = await smokeMcpb(archivePath);
    assert.equal(result.receiptVerified, true);
    assert.equal(result.lazyImportsVerified, true);
    assert.equal(result.startupFailuresChecked, 5);
    assert.equal(result.version, pkg.version);
    const bytes = await readFile(archivePath);
    bytes[bytes.length - 1] ^= 1;
    await writeFile(archivePath, bytes);
    await assert.rejects(smokeMcpb(archivePath), /checksum mismatch/);
  }
);
