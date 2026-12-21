import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import {
  access,
  chmod,
  readFile,
  readdir,
  rm,
  writeFile,
} from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';

const image = process.env.KNOLO_MCP_IMAGE ?? 'knolo-mcp:smoke';
const rootDir = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../../..'
);

export function capture(command, args, stdioIn = 'ignore') {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      stdio: [stdioIn, 'pipe', 'pipe'],
    });
    let stdout = '';
    let stderr = '';
    let settled = false;
    child.stdout.on('data', (chunk) => {
      stdout += chunk;
    });
    child.stderr.on('data', (chunk) => {
      stderr += chunk;
    });
    const timer = setTimeout(() => child.kill('SIGKILL'), 30000);
    child.on('error', (error) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      reject(error);
    });
    child.on('close', (code) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve({ code, stdout, stderr });
    });
  });
}

export function parseInspectOutput(result, imageName = image) {
  assert.equal(
    result.code,
    0,
    result.stderr || `docker image inspect failed for ${imageName}`
  );
  const inspected = JSON.parse(result.stdout);
  assert.equal(
    Array.isArray(inspected) &&
      inspected.length > 0 &&
      inspected[0]?.Config != null,
    true,
    `Unexpected docker image inspect output for ${imageName}`
  );
  return inspected[0].Config;
}

async function preparedFixture() {
  const core = path.join(rootDir, 'packages/core/dist/index.js');
  await access(core).catch(() => {
    throw new Error('Build @knolo/core before the Docker smoke.');
  });
  const prepared = await capture(process.execPath, [
    path.join(rootDir, 'examples/google_adk_python/prepare-fixture.mjs'),
  ]);
  assert.equal(prepared.code, 0, prepared.stderr);
  const configPath = prepared.stdout.trim();
  const config = JSON.parse(await readFile(configPath, 'utf8'));
  const root = path.dirname(configPath);
  await chmod(root, 0o755);
  await chmod(configPath, 0o644);
  for (const mount of config.mounts) {
    await chmod(mount.path, 0o644);
    await chmod(mount.policyPath, 0o644);
  }
  await chmod(config.auditDir, 0o777);
  return { configPath, config, root, auditDir: config.auditDir };
}

function mountArgs(configPath, root, auditDir, auditMode) {
  return [
    'run',
    '-i',
    '--rm',
    '-e',
    `KNOLO_MCP_CONFIG=${configPath}`,
    '-v',
    `${root}:${root}:ro`,
    '-v',
    `${auditDir}:${auditDir}${auditMode === 'ro' ? ':ro' : ''}`,
    image,
  ];
}

async function connect(configPath, root, auditDir, auditMode) {
  const transport = new StdioClientTransport({
    command: 'docker',
    args: mountArgs(configPath, root, auditDir, auditMode),
    stderr: 'pipe',
  });
  const client = new Client({ name: 'knolo-docker-smoke', version: '0.0.0' });
  await client.connect(transport);
  return client;
}

function textOf(result) {
  assert.equal(result.content[0].type, 'text');
  return result.content[0].text;
}

export async function writePinConfig(fixture, name, mutate) {
  const config = structuredClone(fixture.config);
  mutate(config);
  const configPath = path.join(fixture.root, `${name}.json`);
  await writeFile(configPath, `${JSON.stringify(config)}\n`);
  await chmod(configPath, 0o644);
  return configPath;
}

async function expectPinExit(fixture, name, mutate) {
  const configPath = await writePinConfig(fixture, name, mutate);
  const result = await capture(
    'docker',
    mountArgs(configPath, fixture.root, fixture.auditDir, 'rw'),
    'ignore'
  );
  assert.notEqual(result.code, 0, result.stderr);
  assert.equal(result.stderr.includes('serving stdio'), false, result.stderr);
  assert.match(result.stderr, /IMAGE_INVALID/);
}

async function runDockerSmoke() {
  const fixture = await preparedFixture();
  try {
    const inspectResult = await capture('docker', ['image', 'inspect', image]);
    const imageConfig = parseInspectOutput(inspectResult, image);
    assert.equal(imageConfig.ExposedPorts ?? null, null);
    assert.equal(imageConfig.User, 'knolo');
    assert.deepEqual(imageConfig.Entrypoint, [
      'node',
      'packages/mcp/bin/knolo-mcp.mjs',
    ]);

    const uid = await capture('docker', [
      'run',
      '--rm',
      '--entrypoint',
      'id',
      image,
      '-u',
    ]);
    assert.equal(uid.code, 0, uid.stderr);
    assert.notEqual(uid.stdout.trim(), '0');

    const client = await connect(
      fixture.configPath,
      fixture.root,
      fixture.auditDir,
      'rw'
    );
    try {
      const listed = await client.listTools();
      const names = listed.tools.map((tool) => tool.name).sort();
      for (const name of [
        'knolo_get',
        'knolo_search',
        'knolo_status',
        'knolo_verify',
      ]) {
        assert.equal(names.includes(name), true, names.join(','));
      }
      const search = await client.callTool({
        name: 'knolo_search',
        arguments: { query: 'enterprise refunds', limit: 4 },
      });
      assert.notEqual(search.isError, true, textOf(search));
      const body = search.structuredContent;
      assert.match(body.hits[0].excerpt, /Annual enterprise refunds/);
      assert.match(body.hits[0].receiptId, /^qr_/);
    } finally {
      await client.close();
    }

    await expectPinExit(fixture, 'bad-hash', (config) => {
      config.mounts[0].sha256 = 'ab'.repeat(32);
    });
    await expectPinExit(fixture, 'bad-state-root', (config) => {
      config.mounts[0].stateRoot = `sha256-${'0'.repeat(64)}`;
    });

    const before = (await readdir(fixture.auditDir)).filter((name) =>
      name.startsWith('qr_')
    ).length;
    const denied = await connect(
      fixture.configPath,
      fixture.root,
      fixture.auditDir,
      'ro'
    );
    try {
      const failed = await denied.callTool({
        name: 'knolo_search',
        arguments: { query: 'enterprise refunds' },
      });
      assert.equal(failed.isError, true);
      assert.match(textOf(failed), /^AUDIT_UNAVAILABLE: /);
      assert.equal(failed.structuredContent, undefined);
    } finally {
      await denied.close();
    }
    const after = (await readdir(fixture.auditDir)).filter((name) =>
      name.startsWith('qr_')
    ).length;
    assert.equal(after, before);
    console.log(
      JSON.stringify({
        image,
        user: uid.stdout.trim(),
        exposedPorts: null,
        modelCalled: false,
      })
    );
  } finally {
    await rm(fixture.root, { recursive: true, force: true });
  }
}

if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  await runDockerSmoke();
}
