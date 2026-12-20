// Build and export the macOS Unified Log Triage Pack as a pinned V5 image.
// Usage: node examples/macos-unified-log-triage-pack/build.mjs
import { randomUUID } from 'node:crypto';
import {
  copyFileSync,
  closeSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  openSync,
  readFileSync,
  readdirSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, '../..');
const boxBin = path.join(repo, 'packages/box/bin/knolo-box.mjs');
const cliBin = path.join(repo, 'packages/cli/bin/knolo.mjs');
const skills = path.join(here, 'skills');
const verificationDir = path.join(here, 'verification');
const generatedArtifacts = [
  'skills.v5',
  'pins.json',
  'policy.json',
  'export-report.json',
];
const generatedArtifactSet = new Set(generatedArtifacts);

function ensureVerificationDirectory() {
  try {
    const info = lstatSync(verificationDir);
    if (info.isSymbolicLink() || !info.isDirectory()) {
      throw new Error(`Refusing non-directory verification path: ${verificationDir}`);
    }
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    mkdirSync(verificationDir);
  }
}

function assertReplaceableArtifact(name) {
  if (!generatedArtifactSet.has(name)) {
    throw new Error(`Undeclared generated artifact: ${name}`);
  }

  const target = path.join(verificationDir, name);
  try {
    const info = lstatSync(target);
    if (info.isSymbolicLink() || !info.isFile()) {
      throw new Error(`Refusing unexpected artifact path: ${target}`);
    }
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
}

function replaceGeneratedArtifact(name, contents) {
  assertReplaceableArtifact(name);
  const target = path.join(verificationDir, name);
  try {
    if (readFileSync(target).equals(contents)) return;
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }

  const temporary = path.join(
    verificationDir,
    `.${name}.${process.pid}.${randomUUID()}.tmp`
  );
  let descriptor;
  let temporaryCreated = false;
  try {
    descriptor = openSync(temporary, 'wx', 0o644);
    temporaryCreated = true;
    writeFileSync(descriptor, contents);
    const openedDescriptor = descriptor;
    descriptor = undefined;
    closeSync(openedDescriptor);
    renameSync(temporary, target);
  } finally {
    try {
      if (descriptor !== undefined) closeSync(descriptor);
    } finally {
      if (temporaryCreated) rmSync(temporary, { force: true });
    }
  }
}

function run(bin, args, publisher) {
  const env = {
    ...process.env,
    HOME: publisher,
    USERPROFILE: publisher,
  };
  // The caller's KNOLO_PACK_PUBLISHER is intentionally not used by this script.
  delete env.KNOLO_PACK_PUBLISHER;

  const result = spawnSync(process.execPath, [bin, ...args], {
    cwd: repo,
    encoding: 'utf8',
    env,
  });
  process.stdout.write(result.stdout || '');
  process.stderr.write(result.stderr || '');
  if (result.error) throw result.error;
  if (result.status !== 0) {
    throw new Error(`${path.basename(bin)} ${args[0]} exited ${result.status}`);
  }
  return result.stdout;
}

// mkdtemp creates a fresh run-owned root; only this exact root is removed below.
const runDir = mkdtempSync(path.join(os.tmpdir(), 'knolo-macos-unified-log-build-'));
const publisher = path.join(runDir, 'publisher');
const configPath = path.join(publisher, 'box.config.json');
const managed = path.join(publisher, 'managed-skills');
const stagedExportDir = path.join(runDir, 'export');

try {
  mkdirSync(publisher);
  mkdirSync(managed);
  mkdirSync(stagedExportDir);

  run(
    boxBin,
    [
      'init',
      '--config',
      configPath,
      '--skills',
      skills,
      '--managed-skills',
      managed,
      '--agent',
      'publisher',
      '--force',
    ],
    publisher
  );
  run(boxBin, ['build', '--config', configPath], publisher);
  run(boxBin, ['status', '--config', configPath], publisher);
  run(
    cliBin,
    ['verify', path.join(publisher, '.knolo/box/skills.v5')],
    publisher
  );
  run(
    boxBin,
    [
      'export',
      '--config',
      configPath,
      '--out',
      stagedExportDir,
      '--license',
      'Apache-2.0',
    ],
    publisher
  );

  copyFileSync(
    path.join(publisher, '.knolo/box/pins.json'),
    path.join(stagedExportDir, 'pins.json')
  );
  copyFileSync(
    path.join(publisher, '.knolo/box/policy.json'),
    path.join(stagedExportDir, 'policy.json')
  );

  // Normalize the image path so the export report is portable across machines.
  const reportPath = path.join(stagedExportDir, 'export-report.json');
  const report = JSON.parse(readFileSync(reportPath, 'utf8'));
  for (const image of report.images ?? []) {
    if (image.path) image.path = `verification/${image.scope}.v5`;
  }
  writeFileSync(reportPath, `${JSON.stringify(report, null, 2)}\n`);

  const stagedNames = readdirSync(stagedExportDir).sort();
  const expectedNames = [...generatedArtifacts].sort();
  if (JSON.stringify(stagedNames) !== JSON.stringify(expectedNames)) {
    throw new Error(
      `Unexpected staged export files: ${stagedNames.join(', ') || '(none)'}`
    );
  }

  const outputs = new Map(
    generatedArtifacts.map((name) => [
      name,
      readFileSync(path.join(stagedExportDir, name)),
    ])
  );
  ensureVerificationDirectory();
  for (const name of generatedArtifacts) assertReplaceableArtifact(name);
  for (const [name, contents] of outputs) {
    replaceGeneratedArtifact(name, contents);
  }

  console.log(`\nExported: ${path.join(verificationDir, 'skills.v5')}`);
} finally {
  rmSync(runDir, { recursive: true, force: true });
}
