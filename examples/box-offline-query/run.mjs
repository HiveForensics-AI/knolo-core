#!/usr/bin/env node
/**
 * Query a pinned knolo-box image offline, from a second machine.
 *
 * The story this script tells in eight steps:
 *
 *   1. Machine A has some local notes and skills. It packs them into a V5
 *      Knowledge Image with `knolo-box`.
 *   2. Machine A exports the pinned bytes. The export is the only thing that
 *      moves between machines. There is no registry call and no network.
 *   3. Machine B copies those bytes, mounts them under the pin from
 *      `pins.json`, and serves them over a read-only MCP server on stdio.
 *   4. An agent on machine B searches the image, reads a hit, and verifies
 *      that the mounted state root still matches the pin.
 *
 * Everything runs under a temporary directory. The real `~/.grok` and
 * `~/.knolo` are never touched, so it is safe to run this on a working
 * machine.
 *
 * Prerequisites: `npm install && npm run build` in the repository root, then
 *
 *   node examples/box-offline-query/run.mjs
 *
 * Runs on macOS, Linux and Windows: it shells out to `node` only, so it
 * needs no `bash`.
 */

import { spawn } from 'node:child_process';
import {
  copyFile,
  mkdir,
  mkdtemp,
  readFile,
  readdir,
  rm,
  writeFile,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../..'
);

const NODE = process.execPath;
const boxBin = path.join(repoRoot, 'packages/box/bin/knolo-box.mjs');
const cliBin = path.join(repoRoot, 'packages/cli/bin/knolo.mjs');
const mcpBin = path.join(repoRoot, 'packages/mcp/bin/knolo-mcp.mjs');

/**
 * Every child process gets its own home directory. `knolo-box` reads
 * `os.homedir()`, which on Windows comes from `USERPROFILE` and elsewhere
 * from `HOME`, so both are set.
 */
function isolatedHome(home) {
  const env = { ...process.env, HOME: home, USERPROFILE: home };
  for (const name of Object.keys(env)) {
    if (name.startsWith('KNOLO_') || name === 'GROK_HOME') delete env[name];
  }
  return env;
}

function runNode(script, args, env) {
  return new Promise((resolve, reject) => {
    const child = spawn(NODE, [script, ...args], {
      cwd: repoRoot,
      env,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let stdout = '';
    let stderr = '';
    child.stdout.setEncoding('utf8');
    child.stderr.setEncoding('utf8');
    child.stdout.on('data', (chunk) => {
      stdout += chunk;
    });
    child.stderr.on('data', (chunk) => {
      stderr += chunk;
    });
    child.on('error', reject);
    child.on('exit', (code, signal) => resolve({ code, signal, stdout, stderr }));
  });
}

/** Run a CLI command and fail loudly with its stderr when it exits non-zero. */
async function mustRun(label, script, args, env) {
  const result = await runNode(script, args, env);
  if (result.code !== 0) {
    const detail =
      result.code === null && result.signal
        ? `signal ${result.signal}`
        : `exit ${result.code}`;
    throw new Error(
      `${label} failed with ${detail}\n${result.stderr || result.stdout}`
    );
  }
  return result;
}

/**
 * A deliberately small MCP stdio client. A real agent would use an SDK, but
 * seeing the four frames of the handshake is the point of this example.
 */
function startMcpServer(configPath, env) {
  const child = spawn(NODE, [mcpBin, '--config', configPath], {
    cwd: repoRoot,
    env,
    stdio: ['pipe', 'pipe', 'inherit'],
  });

  const messages = [];
  let buffer = '';
  child.stdout.setEncoding('utf8');
  child.stdout.on('data', (chunk) => {
    buffer += chunk;
    let newline;
    while ((newline = buffer.indexOf('\n')) !== -1) {
      const line = buffer.slice(0, newline).trim();
      buffer = buffer.slice(newline + 1);
      if (line) {
        try {
          messages.push(JSON.parse(line));
        } catch {
          // Ignore non-JSON log lines on stdout
        }
      }
    }
  });

  const send = (message) => {
    child.stdin.write(`${JSON.stringify(message)}\n`);
  };

  return { child, messages, send };
}

async function waitForId(session, id, timeoutMs = 90_000) {
  const started = Date.now();
  for (;;) {
    const found = session.messages.find((message) => message.id === id);
    if (found) return found;
    if (session.child.exitCode !== null) {
      throw new Error(`MCP server exited with ${session.child.exitCode}`);
    }
    if (Date.now() - started > timeoutMs) {
      throw new Error(`timed out waiting for MCP response id ${id}`);
    }
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
}

async function callTool(session, id, name, args) {
  session.send({
    jsonrpc: '2.0',
    id,
    method: 'tools/call',
    params: { name, arguments: args },
  });
  const response = await waitForId(session, id);
  if (response.error) {
    throw new Error(`${name} failed: ${JSON.stringify(response.error)}`);
  }
  const payload = response.result?.structuredContent ?? response.result;
  if (response.result?.isError) {
    throw new Error(`${name} returned an error: ${JSON.stringify(payload)}`);
  }
  return payload;
}

function step(number, text) {
  console.log(`\n[${number}/8] ${text}`);
}

function ok(text) {
  console.log(`       ok  ${text}`);
}

async function main() {
  const work = await mkdtemp(path.join(tmpdir(), 'knolo-box-offline-'));
  const machineA = path.join(work, 'machine-a');
  const machineB = path.join(work, 'machine-b');
  const envA = isolatedHome(machineA);
  const envB = isolatedHome(machineB);

  console.log(`Working directory: ${work}`);

  try {
    // ---------------------------------------------------------------- step 1
    step(1, 'Write a tiny skill tree on machine A');
    const skillsRoot = path.join(machineA, 'skills');
    await mkdir(path.join(skillsRoot, 'refund-notes'), { recursive: true });
    await mkdir(path.join(machineA, 'managed-skills'), { recursive: true });
    await writeFile(
      path.join(skillsRoot, 'refund-notes', 'SKILL.md'),
      [
        '# Refund notes',
        '',
        'Annual enterprise refunds stay within 30 days.',
        'Monthly plans refund prorated from the billing date.',
        '',
      ].join('\n'),
      'utf8'
    );
    ok('machine-a/skills/refund-notes/SKILL.md');

    // ---------------------------------------------------------------- step 2
    step(2, 'Point knolo-box at that tree and build the V5 image');
    const configPath = path.join(machineA, 'box.config.json');
    await mustRun(
      'knolo-box init',
      boxBin,
      [
        'init',
        '--config',
        configPath,
        '--skills',
        skillsRoot,
        '--managed-skills',
        path.join(machineA, 'managed-skills'),
        '--agent',
        'publisher',
      ],
      envA
    );
    const built = await mustRun(
      'knolo-box build',
      boxBin,
      ['build', '--config', configPath],
      envA
    );
    const builtScopes = JSON.parse(built.stdout);
    ok(`built ${builtScopes.map((scope) => scope.id).join(', ')}`);

    // ---------------------------------------------------------------- step 3
    step(3, 'Read the pin: the digest that identifies this image');
    const pins = JSON.parse(
      await readFile(path.join(machineA, '.knolo/box/pins.json'), 'utf8')
    );
    const pin = pins.scopes.skills;
    ok(`sha256   ${pin.sha256}`);
    ok(`stateRoot ${pin.stateRoot}`);

    // ---------------------------------------------------------------- step 4
    step(4, 'Export the shareable bytes (skills and files only)');
    const exportDir = path.join(machineA, 'export');
    await mustRun(
      'knolo-box export',
      boxBin,
      [
        'export',
        '--config',
        configPath,
        '--out',
        exportDir,
        '--license',
        'Apache-2.0',
      ],
      envA
    );
    const exported = await readFile(path.join(exportDir, 'skills.v5'));
    const builtBytes = await readFile(
      path.join(machineA, '.knolo/box/skills.v5')
    );
    if (!exported.equals(builtBytes)) {
      throw new Error('exported bytes differ from the built image');
    }
    ok(`export/skills.v5 (${exported.length} bytes, byte-identical)`);

    // ---------------------------------------------------------------- step 5
    step(5, 'Hand only those bytes to machine B');
    const imageDir = path.join(machineB, 'image');
    const auditDir = path.join(machineB, 'audit');
    await mkdir(imageDir, { recursive: true });
    await mkdir(auditDir, { recursive: true });
    await copyFile(
      path.join(exportDir, 'skills.v5'),
      path.join(imageDir, 'skills.v5')
    );
    // The policy is not part of the export; a receiver copies it beside the
    // image. It grants query and read to principal `box:reader`.
    await copyFile(
      path.join(machineA, '.knolo/box/policy.json'),
      path.join(imageDir, 'policy.json')
    );
    ok('machine-b/image/{skills.v5, policy.json}');

    // ---------------------------------------------------------------- step 6
    step(6, 'Verify the copy, then mount it under the pin');
    const verifiedCopy = await mustRun(
      'knolo verify',
      cliBin,
      ['verify', path.join(imageDir, 'skills.v5')],
      envB
    );
    const verifyResult = JSON.parse(verifiedCopy.stdout);
    if (verifyResult.stateRoot !== pin.stateRoot) {
      throw new Error(
        `copy stateRoot ${verifyResult.stateRoot} != pin ${pin.stateRoot}`
      );
    }
    ok(`copy verifies and matches the pin`);

    const mcpConfigPath = path.join(machineB, 'knolo-mcp.json');
    await mustRun(
      'knolo mount add',
      cliBin,
      [
        'mount',
        'add',
        `sha256:${pin.sha256}`,
        '--path',
        path.join(imageDir, 'skills.v5'),
        '--policy',
        path.join(imageDir, 'policy.json'),
        '--config',
        mcpConfigPath,
        '--id',
        'skills',
        '--agent',
        'receiver',
        '--audit-dir',
        auditDir,
      ],
      envB
    );
    ok('machine-b/knolo-mcp.json');

    // ---------------------------------------------------------------- step 7
    step(7, 'Serve the mount over MCP and run the handshake');
    const session = startMcpServer(mcpConfigPath, envB);
    try {
      session.send({
        jsonrpc: '2.0',
        id: 1,
        method: 'initialize',
        params: {
          protocolVersion: '2025-11-25',
          capabilities: {},
          clientInfo: { name: 'box-offline-query', version: '0.0.0' },
        },
      });
      const initialized = await waitForId(session, 1);
      ok(
        `server ${initialized.result.serverInfo.name} ${initialized.result.serverInfo.version}`
      );

      session.send({ jsonrpc: '2.0', method: 'notifications/initialized' });
      session.send({ jsonrpc: '2.0', id: 2, method: 'tools/list' });
      const listed = await waitForId(session, 2);
      ok(`tools ${listed.result.tools.map((tool) => tool.name).join(', ')}`);

      // ------------------------------------------------------------- step 8
      step(8, 'Query like an agent would, then re-check the pin');
      const search = await callTool(session, 3, 'knolo_search', {
        query: 'refund window enterprise',
      });
      const hits = search.hits ?? search.results ?? [];
      if (hits.length === 0) {
        throw new Error(
          `no hits for the seeded skill: ${JSON.stringify(search)}`
        );
      }
      const first = hits[0];
      console.log(`       hit ${first.objectId ?? first.id ?? '(unnamed)'}`);
      console.log(
        `       ${(first.excerpt ?? first.text ?? '').trim().split('\n').join(' / ')}`
      );

      const read = await callTool(session, 4, 'knolo_get', {
        imageId: first.imageId ?? 'skills',
        objectId: first.objectId,
        stateRoot: first.stateRoot ?? pin.stateRoot,
      });
      ok(`get returned ${Object.keys(read).length} field(s)`);

      const verify = await callTool(session, 5, 'knolo_verify', {});
      ok(
        `verify valid: ${JSON.stringify(verify.results?.[0]?.valid ?? verify.valid)}`
      );

      const status = await callTool(session, 6, 'knolo_status', {});
      const mount = status.mounts?.[0];
      if (mount?.stateRoot !== pin.stateRoot) {
        throw new Error(
          `served stateRoot ${mount?.stateRoot} != pin ${pin.stateRoot}`
        );
      }
      ok(`served stateRoot matches the pin`);

      const receipts = await readdir(auditDir).catch(() => []);
      ok(
        receipts.length
          ? `receipt ${receipts[0]} written to machine-b/audit/`
          : 'no audit file was written'
      );
    } finally {
      session.child.kill();
    }

    console.log(
      '\nDone. Machine B queried the copied image locally, and no network was used.'
    );
  } finally {
    await rm(work, { recursive: true, force: true });
  }
}

main().catch((error) => {
  console.error(`\nExample failed: ${error.message}`);
  process.exit(1);
});
