import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { v0_3 } from '@anthropic-ai/mcpb/schemas';
import { Client } from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';
import { createKnowledgeImageV5 } from '@knolo/core';
import { KnoloOpenClawService } from '@knolo/tools';
import { unzipSync } from 'fflate';
import { digestScopeSources } from '../../box/dist/sources.js';

const packageRoot = fileURLToPath(new URL('..', import.meta.url));
const repository = path.resolve(packageRoot, '../..');
const offlineHook = new URL(
  '../test/fixtures/mcpb-offline.mjs',
  import.meta.url
).href;
const expectedFiles = [
  'LICENSE',
  'THIRD_PARTY_NOTICES.txt',
  'bundle-info.json',
  'manifest.json',
  'node_modules/@knolo/box/package.json',
  'node_modules/@knolo/box/sources.mjs',
  'node_modules/@knolo/core/kite.mjs',
  'node_modules/@knolo/core/package.json',
  'server/knolo-mcp.mjs',
];
const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');
const encodeJson = (value) => `${JSON.stringify(value, null, 2)}\n`;

async function extractBundle(archivePath, directory) {
  const bytes = await readFile(archivePath);
  assert.ok(bytes.length <= 8 * 1024 * 1024, 'Unexpected MCPB archive size');
  const checksum = await readFile(`${archivePath}.sha256`, 'utf8');
  assert.equal(
    checksum,
    `${sha256(bytes)}  ${path.basename(archivePath)}\n`,
    'MCPB checksum mismatch'
  );
  let total = 0;
  const files = unzipSync(bytes, {
    filter(entry) {
      assert.ok(
        expectedFiles.includes(entry.name),
        `Unexpected MCPB file: ${entry.name}`
      );
      total += entry.originalSize;
      assert.ok(total <= 16 * 1024 * 1024, 'Unexpected MCPB unpacked size');
      return true;
    },
  });
  assert.deepEqual(Object.keys(files).sort(), [...expectedFiles].sort());
  const manifest = v0_3.McpbManifestSchema.parse(
    JSON.parse(Buffer.from(files['manifest.json']).toString('utf8'))
  );
  const pkg = JSON.parse(
    await readFile(path.join(packageRoot, 'package.json'), 'utf8')
  );
  assert.equal(manifest.version, pkg.version);
  assert.equal(manifest.server.type, 'node');
  assert.equal(manifest.server.entry_point, 'server/knolo-mcp.mjs');
  assert.equal(manifest.server.mcp_config.command, 'node');
  assert.deepEqual(manifest.server.mcp_config.args, [
    '${__dirname}/server/knolo-mcp.mjs',
  ]);
  assert.equal(
    manifest.server.mcp_config.env.KNOLO_MCP_CONFIG,
    '${user_config.config_path}'
  );
  for (const [name, content] of Object.entries(files)) {
    const target = path.join(directory, name);
    await mkdir(path.dirname(target), { recursive: true });
    await writeFile(target, content);
  }
  return manifest;
}

function childEnv(configPath) {
  const env = { ...process.env };
  for (const name of Object.keys(env)) {
    if (
      ['NODE_PATH', 'NODE_OPTIONS', 'KNOLO_MCP_CONFIG'].includes(
        name.toUpperCase()
      )
    )
      delete env[name];
  }
  if (configPath !== undefined) env.KNOLO_MCP_CONFIG = configPath;
  return env;
}

function expectStartupFailure(entry, cwd, configPath, pattern) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, ['--import', offlineHook, entry], {
      cwd,
      env: childEnv(configPath),
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let stdout = '';
    let stderr = '';
    const timer = setTimeout(() => {
      child.kill();
      reject(new Error('MCPB failed to exit on invalid configuration'));
    }, 15_000);
    child.stdout.setEncoding('utf8').on('data', (chunk) => {
      stdout += chunk;
    });
    child.stderr.setEncoding('utf8').on('data', (chunk) => {
      stderr += chunk;
    });
    child.on('error', (error) => {
      clearTimeout(timer);
      reject(error);
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      try {
        assert.notEqual(code, 0, stderr);
        assert.equal(stdout, '', 'Invalid configuration wrote to MCP stdout');
        assert.doesNotMatch(stderr, /serving stdio|network access is disabled/);
        assert.match(stderr, pattern);
        resolve();
      } catch (error) {
        reject(error);
      }
    });
  });
}

export async function smokeMcpb(archivePath) {
  const root = await mkdtemp(path.join(tmpdir(), 'knolo mcpb café-'));
  try {
    const extracted = path.join(root, 'extracted bundle');
    const manifest = await extractBundle(archivePath, extracted);
    const entry = path.join(extracted, manifest.server.entry_point);
    const policy = {
      version: 1,
      default: 'deny',
      rules: [
        {
          effect: 'allow',
          action: 'query',
          principal: 'mcp:reader',
          kind: 'chunk',
        },
        {
          effect: 'allow',
          action: 'read',
          principal: 'mcp:reader',
          kind: 'chunk',
        },
      ],
    };
    const image = createKnowledgeImageV5({
      policy,
      objects: [
        {
          kind: 'chunk',
          bytes: new TextEncoder().encode(
            'Enterprise refunds are available within 30 days.'
          ),
          meta: {},
        },
      ],
    });
    const imagePath = path.join(root, 'support.v5');
    const policyPath = path.join(root, 'policy.json');
    const configPath = path.join(root, 'knolo-mcp.json');
    const sourceRoot = path.join(root, 'notes');
    const sourcePath = path.join(sourceRoot, 'support.md');
    await mkdir(sourceRoot);
    await writeFile(
      sourcePath,
      'Enterprise refunds are available within 30 days.'
    );
    const digest = await digestScopeSources({
      scope: 'files',
      roots: [sourceRoot],
      grokHome: root,
    });
    assert.ok(digest.sourceDigest);
    const builtAt = '2026-12-01T00:00:00.000Z';
    const config = {
      agentId: 'mcp',
      grokHome: root,
      auditDir: path.join(root, 'audit'),
      mounts: [
        {
          id: 'files',
          path: imagePath,
          sha256: sha256(image.bytes),
          stateRoot: image.stateRoot,
          policyPath,
          agents: ['mcp'],
          principal: 'mcp:reader',
          kite: {},
          builtAt,
          sourceDigest: digest.sourceDigest,
          sourceRoots: [sourceRoot],
        },
      ],
    };
    await writeFile(imagePath, image.bytes);
    await writeFile(policyPath, encodeJson(policy));
    await writeFile(configPath, encodeJson(config));
    const transport = new StdioClientTransport({
      command: process.execPath,
      args: ['--import', offlineHook, entry],
      cwd: root,
      env: childEnv(configPath),
      stderr: 'pipe',
    });
    let stderr = '';
    transport.stderr?.setEncoding('utf8').on('data', (chunk) => {
      stderr += chunk;
    });
    const client = new Client({ name: 'knolo-mcpb-smoke', version: '1.0.0' });
    const protocolErrors = [];
    client.onerror = (error) => {
      protocolErrors.push(error);
    };
    let tools;
    try {
      await client.connect(transport, { timeout: 15_000 });
      tools = (await client.listTools()).tools.map((tool) => tool.name).sort();
      assert.deepEqual(tools, [
        'knolo_get',
        'knolo_kite_evaluate',
        'knolo_kite_verify',
        'knolo_search',
        'knolo_status',
        'knolo_verify',
      ]);
      async function call(name, args) {
        const result = await client.callTool({ name, arguments: args });
        assert.notEqual(result.isError, true, JSON.stringify(result));
        return result.structuredContent;
      }
      const search = await call('knolo_search', {
        query: 'enterprise refunds',
      });
      assert.equal(search.hits.length, 1);
      assert.match(search.hits[0].excerpt, /30 days/);
      const receiptId = search.receipts[0].receiptId;
      const verifier = await KnoloOpenClawService.create({
        ...config,
        mounts: config.mounts.map((mount) => ({ ...mount, kite: true })),
      });
      await verifier.verifyReceipt(receiptId);
      const got = await call('knolo_get', {
        imageId: 'files',
        objectId: search.hits[0].objectId,
        stateRoot: image.stateRoot,
      });
      assert.equal(got.content, search.hits[0].excerpt);
      assert.equal((await call('knolo_verify', {})).results[0].valid, true);
      const status = (await call('knolo_status', {})).mounts[0];
      assert.equal(status.stateRoot, image.stateRoot);
      assert.equal(status.builtAt, builtAt);
      assert.equal(status.stale, false);
      await writeFile(sourcePath, 'Enterprise refunds now require approval.');
      assert.equal((await call('knolo_status', {})).mounts[0].stale, true);
      const kiteFixture = path.join(repository, 'examples/kite-policy');
      const docs = await Promise.all(
        ['contract', 'rules', 'completeness'].map(async (name) => [
          name,
          JSON.parse(
            await readFile(path.join(kiteFixture, `${name}.json`), 'utf8')
          ),
        ])
      );
      const kiteArgs = {
        mountId: 'files',
        ...Object.fromEntries(docs),
        asOf: '2026-11-10',
      };
      const evaluated = await call('knolo_kite_evaluate', kiteArgs);
      assert.equal(evaluated.certificate.format, 'knolo-kite-certificate-1');
      const verified = await call('knolo_kite_verify', {
        ...kiteArgs,
        certificate: evaluated.certificate,
      });
      assert.equal(verified.ok, true);
      assert.deepEqual(protocolErrors, []);
      assert.doesNotMatch(stderr, /network access is disabled/);
    } catch (error) {
      throw new Error(
        `Extracted MCPB stdio check failed: ${error.message}. Server stderr: ${stderr}`,
        { cause: error }
      );
    } finally {
      await client.close();
      await transport.close();
    }
    await expectStartupFailure(
      entry,
      root,
      undefined,
      /KNOLO_MCP_CONFIG|--config/
    );
    await expectStartupFailure(
      entry,
      root,
      '${user_config.config_path}',
      /absolute/
    );
    await expectStartupFailure(
      entry,
      root,
      path.join(root, 'missing.json'),
      /IMAGE_UNAVAILABLE/
    );
    const badConfig = path.join(root, 'bad-config.json');
    await writeFile(badConfig, '{');
    await expectStartupFailure(entry, root, badConfig, /IMAGE_INVALID/);
    const badPin = path.join(root, 'bad-pin.json');
    const changed = structuredClone(config);
    changed.mounts[0].sha256 = '0'.repeat(64);
    await writeFile(badPin, encodeJson(changed));
    await expectStartupFailure(entry, root, badPin, /IMAGE_INVALID/);
    return {
      version: manifest.version,
      tools,
      receiptVerified: true,
      lazyImportsVerified: true,
      startupFailuresChecked: 5,
    };
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href
) {
  if (process.argv.length > 3)
    throw new Error('Usage: node smoke-mcpb.mjs [archive.mcpb]');
  const pkg = JSON.parse(
    await readFile(path.join(packageRoot, 'package.json'), 'utf8')
  );
  const archive = process.argv[2]
    ? path.resolve(process.argv[2])
    : path.join(repository, `build/mcpb/knolo-mcp-${pkg.version}.mcpb`);
  console.log(JSON.stringify(await smokeMcpb(archive)));
}
