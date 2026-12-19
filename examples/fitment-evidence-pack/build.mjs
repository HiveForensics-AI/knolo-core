// Build and export only the authored skills in this example. Never read the
// operator's home, memory, transcripts, or other host directories.
import { spawnSync } from 'node:child_process';
import {
  copyFileSync,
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
const box = path.join(repo, 'packages/box/bin/knolo-box.mjs');
const temp = mkdtempSync(path.join(os.tmpdir(), 'knolo-fitment-build-'));
const output = path.join(temp, 'output');
const exportDir = path.join(temp, 'export');
const configPath = path.join(temp, 'box.json');
const verification = path.join(here, 'verification');

function run(args) {
  const result = spawnSync(process.execPath, [box, ...args], {
    cwd: repo,
    encoding: 'utf8',
  });
  if (result.status !== 0)
    throw new Error(
      `knolo-box ${args[0]} failed: ${result.stderr || result.stdout}`
    );
  return result.stdout;
}

try {
  mkdirSync(path.join(temp, 'empty'), { recursive: true });
  writeFileSync(
    configPath,
    JSON.stringify(
      {
        grokHome: path.join(temp, 'empty'),
        output,
        agents: ['publisher'],
        agentId: 'publisher',
        autoRebuild: false,
        scopes: {
          files: { roots: [] },
          skills: { roots: [path.join(here, 'skills')] },
          memory: { roots: [] },
          transcripts: { roots: [] },
        },
      },
      null,
      2
    )
  );
  run(['build', '--config', configPath]);
  run([
    'export',
    '--config',
    configPath,
    '--out',
    exportDir,
    '--license',
    'Apache-2.0',
  ]);
  mkdirSync(verification, { recursive: true });
  for (const file of ['skills.v5', 'export-report.json']) {
    copyFileSync(path.join(exportDir, file), path.join(verification, file));
  }
  for (const file of ['pins.json', 'policy.json']) {
    copyFileSync(path.join(output, file), path.join(verification, file));
  }
  const reportPath = path.join(verification, 'export-report.json');
  const report = JSON.parse(readFileSync(reportPath, 'utf8'));
  for (const image of report.images ?? []) {
    if (image.path) image.path = `verification/${image.scope}.v5`;
  }
  writeFileSync(reportPath, `${JSON.stringify(report, null, 2)}\n`);
  const pins = JSON.parse(
    readFileSync(path.join(verification, 'pins.json'), 'utf8')
  );
  console.log(
    JSON.stringify(
      {
        ok: true,
        sha256: pins.scopes.skills.sha256,
        stateRoot: pins.scopes.skills.stateRoot,
      },
      null,
      2
    )
  );
} finally {
  rmSync(temp, { recursive: true, force: true });
}
