#!/usr/bin/env node
/**
 * Build, verify, mount, query, export, verify-bundle, and cite an Apache-2.0
 * PCB Layout, Assembly & Bring-Up DFM Knowledge Pack completely offline.
 *
 * Uses zero network calls and an isolated temp HOME/USERPROFILE so your real
 * ~/.knolo and ~/.grok directories are never touched.
 *
 * Prerequisites: `npm ci && npm run build` in the repository root, then:
 *
 *   node examples/pcb-dfm-bringup-pack/run.mjs
 */

import { spawn } from 'node:child_process';
import {
  copyFile,
  cp,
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

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, '../..');
const sourcesDir = path.join(here, 'sources');
const NODE = process.execPath;
const boxBin = path.join(repoRoot, 'packages/box/bin/knolo-box.mjs');
const cliBin = path.join(repoRoot, 'packages/cli/bin/knolo.mjs');
const mcpBin = path.join(repoRoot, 'packages/mcp/bin/knolo-mcp.mjs');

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
    child.on('exit', (code) => resolve({ code, stdout, stderr }));
  });
}

async function mustRun(label, script, args, env) {
  const result = await runNode(script, args, env);
  if (result.code !== 0) {
    throw new Error(
      `${label} failed (exit ${result.code})\n${result.stderr || result.stdout}`
    );
  }
  return result;
}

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
    let nl;
    while ((nl = buffer.indexOf('\n')) !== -1) {
      const line = buffer.slice(0, nl).trim();
      buffer = buffer.slice(nl + 1);
      if (line) messages.push(JSON.parse(line));
    }
  });
  return {
    child,
    messages,
    send: (msg) => child.stdin.write(`${JSON.stringify(msg)}\n`),
  };
}

async function waitForId(session, id, timeoutMs = 90_000) {
  const started = Date.now();
  for (;;) {
    const found = session.messages.find((m) => m.id === id);
    if (found) return found;
    if (session.child.exitCode !== null) {
      throw new Error(`MCP server exited early (${session.child.exitCode})`);
    }
    if (Date.now() - started > timeoutMs) {
      throw new Error(`Timed out waiting for MCP id ${id}`);
    }
    await new Promise((r) => setTimeout(r, 25));
  }
}

async function callTool(session, id, name, args) {
  session.send({
    jsonrpc: '2.0',
    id,
    method: 'tools/call',
    params: { name, arguments: args },
  });
  const res = await waitForId(session, id);
  if (res.error) throw new Error(`${name} error: ${JSON.stringify(res.error)}`);
  const payload = res.result?.structuredContent ?? res.result;
  if (res.result?.isError) {
    throw new Error(`${name} returned isError: ${JSON.stringify(payload)}`);
  }
  return payload;
}

function step(n, label) {
  console.log(`\n[${n}] ${label}`);
}

async function main() {
  const saveDir = process.env.PCB_DFM_SAVE_ARTIFACTS
    ? path.resolve(process.env.PCB_DFM_SAVE_ARTIFACTS)
    : null;
  const work = await mkdtemp(path.join(tmpdir(), 'knolo-pcb-dfm-'));
  try {
    const publisher = path.join(work, 'publisher');
    const receiver = path.join(work, 'receiver');
    const skillsDir = path.join(publisher, 'skills', 'pcb-dfm-bringup');
    const managedDir = path.join(publisher, 'managed-skills');
    const exportDir = path.join(publisher, 'export');
    const imgDir = path.join(receiver, 'image');
    const auditDir = path.join(receiver, 'audit');
    await mkdir(skillsDir, { recursive: true });
    await mkdir(managedDir, { recursive: true });
    await mkdir(exportDir, { recursive: true });
    await mkdir(imgDir, { recursive: true });
    await mkdir(auditDir, { recursive: true });

    const envA = isolatedHome(publisher);
    const envB = isolatedHome(receiver);

    // 1. Stage all domain guides into a clean skill directory
    step(1, 'Stage PCB DFM & Bring-Up Markdown guides');
    const files = (await readdir(sourcesDir)).filter((f) => f.endsWith('.md')).sort();
    for (const file of files) {
      const sub = path.join(skillsDir, file.replace(/\.md$/, ''));
      await mkdir(sub, { recursive: true });
      await copyFile(path.join(sourcesDir, file), path.join(sub, 'SKILL.md'));
    }
    console.log(`    staged ${files.length} guide(s): ${files.join(', ')}`);

    // 2. Build Knowledge Image with knolo-box
    step(2, 'Build pinned V5 Knowledge Image via knolo-box');
    const boxConfig = path.join(publisher, 'box.config.json');
    await mustRun(
      'knolo-box init',
      boxBin,
      [
        'init',
        '--config',
        boxConfig,
        '--skills',
        path.join(publisher, 'skills'),
        '--managed-skills',
        managedDir,
        '--agent',
        'pcb-dfm-publisher',
      ],
      envA
    );
    await mustRun('knolo-box build', boxBin, ['build', '--config', boxConfig], envA);
    const pinsPath = path.join(publisher, '.knolo/box/pins.json');
    const pins = JSON.parse(await readFile(pinsPath, 'utf8'));
    const pin = pins.scopes?.skills;
    if (!pin?.sha256 || !pin?.stateRoot) {
      throw new Error(`Missing skills pin in ${pinsPath}`);
    }
    console.log(`    sha256:    ${pin.sha256}`);
    console.log(`    stateRoot: ${pin.stateRoot}`);

    // 3. Export shareable Apache-2.0 scope (no --allow-private)
    step(3, 'Export Apache-2.0 image (secrets refused, private scopes omitted)');
    await mustRun(
      'knolo-box export',
      boxBin,
      ['export', '--config', boxConfig, '--out', exportDir, '--license', 'Apache-2.0'],
      envA
    );
    const builtBytes = await readFile(path.join(publisher, '.knolo/box/skills.v5'));
    const exportedBytes = await readFile(path.join(exportDir, 'skills.v5'));
    if (!builtBytes.equals(exportedBytes)) {
      throw new Error('Exported bytes differ from built image');
    }
    console.log(`    exported skills.v5: ${exportedBytes.length} bytes (byte-identical)`);

    // 4. Verify copied image on receiver machine
    step(4, 'Verify image integrity on receiver');
    const imgPath = path.join(imgDir, 'skills.v5');
    const policyPath = path.join(imgDir, 'policy.json');
    await copyFile(path.join(exportDir, 'skills.v5'), imgPath);
    await copyFile(path.join(publisher, '.knolo/box/policy.json'), policyPath);

    const verified = await mustRun('knolo verify', cliBin, ['verify', imgPath], envB);
    const verifyObj = JSON.parse(verified.stdout);
    if (verifyObj.stateRoot !== pin.stateRoot) {
      throw new Error(`stateRoot mismatch: ${verifyObj.stateRoot} != ${pin.stateRoot}`);
    }
    console.log(
      `    knolo verify OK (ok=${verifyObj.ok ?? verifyObj.valid ?? true}, stateRoot matches pin)`
    );

    // 5. Mount & query over stdio MCP
    step(5, 'Mount pinned image & run read-only MCP queries');
    const mcpConfig = path.join(receiver, 'knolo-mcp.json');
    await mustRun(
      'knolo mount add',
      cliBin,
      [
        'mount',
        'add',
        `sha256:${pin.sha256}`,
        '--path',
        imgPath,
        '--policy',
        policyPath,
        '--config',
        mcpConfig,
        '--id',
        'pcb-dfm',
        '--agent',
        'pcb-dfm-reviewer',
        '--audit-dir',
        auditDir,
      ],
      envB
    );

    const session = startMcpServer(mcpConfig, envB);
    try {
      session.send({
        jsonrpc: '2.0',
        id: 1,
        method: 'initialize',
        params: {
          protocolVersion: '2025-11-25',
          capabilities: {},
          clientInfo: { name: 'pcb-dfm-bringup-pack', version: '1.0.0' },
        },
      });
      await waitForId(session, 1);
      session.send({ jsonrpc: '2.0', method: 'notifications/initialized' });

      const queries = [
        'thermal vias solder wicking QFN',
        'TVS ESD diode placement connector',
        'current limit first power up smoke test',
      ];
      let nextId = 2;
      for (const q of queries) {
        const search = await callTool(session, nextId++, 'knolo_search', { query: q });
        const hits = search.hits ?? search.results ?? [];
        if (hits.length === 0) {
          throw new Error(`Expected hit for query "${q}"`);
        }
        console.log(`    query "${q}" -> ${hits.length} hit(s), top=${hits[0].objectId}`);
      }
    } finally {
      session.child.kill();
    }

    // 6. Export, verify, and cite a portable receipt bundle
    step(6, 'Export, verify, and cite portable receipt bundle (knolo-receipt-bundle-v1)');
    const receiptFiles = (await readdir(auditDir)).filter((f) => f.endsWith('.json')).sort();
    if (receiptFiles.length === 0) {
      throw new Error('No audit receipt JSON was written');
    }
    const receiptId = receiptFiles[0].replace(/\.json$/, '');
    const bundlePath = path.join(receiver, 'pcb-dfm.receipt.json');
    const citePath = path.join(receiver, 'pcb-dfm.verified-answer.json');

    await mustRun(
      'knolo receipt export',
      cliBin,
      [
        'receipt',
        'export',
        receiptId,
        '--config',
        mcpConfig,
        '--pack-ref',
        'community/pcb-dfm-bringup-pack@1.0.0',
        '--out',
        bundlePath,
        '--redact',
      ],
      envB
    );
    const rv = await mustRun(
      'knolo receipt verify',
      cliBin,
      ['receipt', 'verify', bundlePath, '--pack', imgPath],
      envB
    );
    console.log('    knolo receipt verify:');
    console.log(rv.stdout.trim());

    const rc = await mustRun(
      'knolo receipt cite',
      cliBin,
      ['receipt', 'cite', bundlePath, '--pack', imgPath, '--out', citePath],
      envB
    );
    console.log('    knolo receipt cite:');
    console.log(rc.stdout.trim());

    if (saveDir) {
      await mkdir(saveDir, { recursive: true });
      await cp(bundlePath, path.join(saveDir, 'pcb-dfm.receipt.json'));
      await cp(citePath, path.join(saveDir, 'pcb-dfm.verified-answer.json'));
      await writeFile(
        path.join(saveDir, 'pins.summary.json'),
        JSON.stringify(
          {
            pack: 'pcb-dfm-bringup-pack',
            license: 'Apache-2.0',
            bytes: exportedBytes.length,
            guides: files.length,
            sha256: pin.sha256,
            stateRoot: pin.stateRoot,
            receiptVerify: JSON.parse(rv.stdout),
            receiptCite: JSON.parse(rc.stdout),
          },
          null,
          2
        ) + '\n'
      );
      console.log(`\nSaved verification artifacts to ${saveDir}`);
    }

    console.log('\nPASS: PCB DFM & Bring-Up Knowledge Pack verified end-to-end offline.');
  } finally {
    await rm(work, { recursive: true, force: true });
  }
}

main().catch((err) => {
  console.error(`\nFailed: ${err.message}`);
  process.exit(1);
});
