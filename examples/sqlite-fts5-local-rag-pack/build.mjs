// Rebuild the SQLite FTS5 Local RAG Pack and regenerate all verification artifacts in one run.
// Usage: node examples/sqlite-fts5-local-rag-pack/build.mjs
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, '../..');
const boxBin = path.join(repo, 'packages/box/bin/knolo-box.mjs');
const cliBin = path.join(repo, 'packages/cli/bin/knolo.mjs');
const skills = path.join(here, 'skills');
const exportDir = path.join(here, 'verification');

function run(bin, args, env = {}, allowFail = false) {
  const result = spawnSync(process.execPath, [bin, ...args], {
    cwd: repo,
    encoding: 'utf8',
    env: { ...process.env, ...env },
  });
  if (!allowFail && result.status !== 0) {
    process.stdout.write(result.stdout || '');
    process.stderr.write(result.stderr || '');
    throw new Error(`${path.basename(bin)} ${args[0]} exited ${result.status}`);
  }
  return result;
}

function writeLF(filePath, content) {
  writeFileSync(filePath, content.replace(/\r\n/g, '\n'), 'utf8');
}

const tmpRoot = mkdtempSync(path.join(os.tmpdir(), 'knolo-pack-fts5-'));
try {
  const publisher = path.join(tmpRoot, 'publisher');
  const managed = path.join(publisher, 'managed-skills');
  const configPath = path.join(publisher, 'box.config.json');
  const auditDir = path.join(tmpRoot, 'audit');
  mkdirSync(managed, { recursive: true });
  mkdirSync(auditDir, { recursive: true });
  mkdirSync(exportDir, { recursive: true });

  const pubEnv = { HOME: publisher, USERPROFILE: publisher };
  run(boxBin, ['init', '--config', configPath, '--skills', skills, '--managed-skills', managed, '--agent', 'publisher', '--force'], pubEnv);
  run(boxBin, ['build', '--config', configPath], pubEnv);
  run(cliBin, ['verify', path.join(publisher, '.knolo/box/skills.v5')], pubEnv);
  const expRes = run(boxBin, ['export', '--config', configPath, '--out', exportDir, '--license', 'Apache-2.0'], pubEnv);
  const expJson = JSON.parse(expRes.stdout);

  // Normalize pins.json and export-report.json with LF endings and relative path (no host leaks).
  const pubPins = JSON.parse(readFileSync(path.join(publisher, '.knolo/box/pins.json'), 'utf8'));
  const packPath = path.join(exportDir, 'skills.v5');
  const packBytes = readFileSync(packPath);
  const sha = createHash('sha256').update(packBytes).digest('hex');
  if (sha !== pubPins.scopes.skills.sha256) {
    throw new Error(`Exported pack sha256 mismatch: ${sha} vs ${pubPins.scopes.skills.sha256}`);
  }
  expJson.images = expJson.images.map((img) => ({
    ...img,
    path: `verification/${path.basename(img.path)}`,
  }));
  writeLF(path.join(exportDir, 'pins.json'), `${JSON.stringify(pubPins, null, 2)}\n`);
  writeLF(path.join(exportDir, 'export-report.json'), `${JSON.stringify(expJson, null, 2)}\n`);

  // Write read-only policy and generate matching receipt, verify, tampered, and cite outputs.
  const policyPath = path.join(exportDir, 'policy.json');
  writeLF(
    policyPath,
    `${JSON.stringify(
      {
        version: 1,
        default: 'deny',
        rules: [
          { effect: 'allow', action: 'query', principal: 'box:reader', kind: 'chunk' },
          { effect: 'allow', action: 'read', principal: 'box:reader', kind: 'chunk' },
        ],
      },
      null,
      2
    )}\n`
  );

  const mcpConfig = path.join(tmpRoot, 'knolo-mcp.json');
  writeFileSync(
    mcpConfig,
    JSON.stringify(
      {
        agentId: 'pack-reader',
        auditDir,
        mounts: [
          {
            id: 'skills',
            path: packPath,
            sha256: sha,
            stateRoot: pubPins.scopes.skills.stateRoot,
            policyPath,
            agents: ['pack-reader'],
            principal: 'box:reader',
          },
        ],
      },
      null,
      2
    )
  );

  const qRes = run(path.join(here, 'query.mjs'), ['remove_diacritics wal_checkpoint bm25'], { KNOLO_MCP_CONFIG: mcpConfig });
  const qOut = JSON.parse(qRes.stdout);

  const receiptTmp = path.join(tmpRoot, 'search.receipt.json');
  const receiptPath = path.join(exportDir, 'search.receipt.json');
  run(cliBin, ['receipt', 'export', qOut.receiptId, '--config', mcpConfig, '--redact', '--out', receiptTmp]);
  writeLF(receiptPath, readFileSync(receiptTmp, 'utf8'));

  const verRes = run(cliBin, ['receipt', 'verify', receiptPath, '--pack', packPath]);
  writeLF(path.join(exportDir, 'search.verify.json'), `${verRes.stdout.trim()}\n`);

  const tampered = JSON.parse(readFileSync(receiptPath, 'utf8'));
  tampered.receipt.query = 'tampered-query-must-fail';
  const tamperedPath = path.join(tmpRoot, 'tampered.receipt.json');
  writeFileSync(tamperedPath, JSON.stringify(tampered, null, 2));
  const badRes = run(cliBin, ['receipt', 'verify', tamperedPath, '--pack', packPath], {}, true);
  if (badRes.status === 0) throw new Error('Tampered receipt unexpectedly passed verification.');
  writeLF(path.join(exportDir, 'search.verify-tampered.txt'), `${(badRes.stderr || badRes.stdout).trim()}\n`);

  const citeTmp = path.join(tmpRoot, 'search.cite.json');
  const citePath = path.join(exportDir, 'search.cite.json');
  run(cliBin, ['receipt', 'cite', receiptPath, '--pack', packPath, '--out', citeTmp]);
  writeLF(citePath, readFileSync(citeTmp, 'utf8'));

  console.log(
    JSON.stringify(
      {
        ok: true,
        sha256: sha,
        stateRoot: pubPins.scopes.skills.stateRoot,
        bytes: packBytes.length,
        receiptId: qOut.receiptId,
        tamperedExit: badRes.status,
      },
      null,
      2
    )
  );
} finally {
  rmSync(tmpRoot, { recursive: true, force: true });
}
