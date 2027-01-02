// Shared paths and small helpers for the build, lab, proof and smoke scripts.
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';

export const root = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '..'
);
export const repo = path.resolve(root, '../..');
export const bins = {
  box: path.join(repo, 'packages/box/bin/knolo-box.mjs'),
  cli: path.join(repo, 'packages/cli/bin/knolo.mjs'),
  mcp: path.join(repo, 'packages/mcp/bin/knolo-mcp.mjs'),
};
export const packDir = path.join(root, 'pack');
export const proofDir = path.join(root, 'proof');
export const imagePath = path.join(packDir, 'files.v5');
export const policyPath = path.join(packDir, 'policy.json');
export const pinPath = path.join(packDir, 'pin.json');

export const AGENT_ID = 'transport-triage';
export const PRINCIPAL = 'box:reader';

export const readJson = (file) => JSON.parse(readFileSync(file, 'utf8'));
export const writeJson = (file, value) =>
  writeFileSync(file, `${JSON.stringify(value, null, 2)}\n`);
export const sha256 = (bytes) =>
  createHash('sha256').update(bytes).digest('hex');

/** Run a script with this Node.js. */
export const runNode = (script, args = [], options = {}) =>
  run(process.execPath, [script, ...args], options);

/** Run a program without a shell. Resolves with the exit code and output. */
export function run(command, args, options = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      cwd: repo,
      stdio: ['ignore', 'pipe', 'pipe'],
      ...options,
    });
    let stdout = '';
    let stderr = '';
    child.stdout.setEncoding('utf8').on('data', (chunk) => (stdout += chunk));
    child.stderr.setEncoding('utf8').on('data', (chunk) => (stderr += chunk));
    child.on('error', reject);
    child.on('close', (code) => resolve({ code, stdout, stderr }));
  });
}

/** Write a read-only MCP config that mounts one pinned image. */
export function writeMcpConfig(file, { auditDir, mount = {}, ...top }) {
  const pin = readJson(pinPath);
  writeJson(file, {
    agentId: AGENT_ID,
    auditDir,
    ...top,
    mounts: [
      {
        id: 'mcp-transport-diagnostics',
        path: imagePath,
        sha256: pin.sha256,
        stateRoot: pin.stateRoot,
        policyPath,
        agents: [AGENT_ID],
        principal: PRINCIPAL,
        ...mount,
      },
    ],
  });
  return file;
}

/** Start a stdio server, hand a connected client to `use`, then shut it down. */
export async function withStdioClient(params, use, options = {}) {
  const { clientOptions = {}, timeout = 20_000 } = options;
  const transport = new StdioClientTransport({
    command: process.execPath,
    stderr: 'pipe',
    ...params,
  });
  let stderr = '';
  transport.stderr.on('data', (chunk) => (stderr += chunk));
  const client = new Client(
    { name: 'mcp-transport-diagnostics', version: '1.0.0' },
    clientOptions
  );
  try {
    await client.connect(transport, { timeout });
    return await use(client, () => stderr);
  } catch (error) {
    error.serverStderr = stderr;
    throw error;
  } finally {
    await client.close().catch(() => {});
  }
}

export const withKnolo = (configPath, use) =>
  withStdioClient({ args: [bins.mcp, '--config', configPath] }, use);

export const firstText = (result) =>
  result.content?.find((part) => part.type === 'text')?.text ?? '';
