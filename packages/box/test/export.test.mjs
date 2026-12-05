import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { buildBox } from '../dist/index.js';
import { main } from '../dist/cli.js';

const CLEAN =
  'The packguide refund note says annual enterprise refunds stay within 30 days.\n';

function quietEnv() {
  const env = { ...process.env };
  for (const name of [
    'GROK_HOME',
    'KNOLO_BOX_SKILLS',
    'KNOLO_BOX_MANAGED_SKILLS',
    'KNOLO_BOX_MEMORY',
    'KNOLO_BOX_TRANSCRIPTS',
    'KNOLO_BOX_FILES',
    'KNOLO_BOX_AGENT_ID',
    'KNOLO_BOX_SESSION_ID',
    'KNOLO_BOX_AUTO_REBUILD',
  ]) {
    delete env[name];
  }
  return env;
}

async function builtBox({ skill = CLEAN, memory } = {}) {
  const home = await mkdtemp(path.join(os.tmpdir(), 'knolo-box-export-'));
  const skills = path.join(home, 'skills', 'refund-notes');
  await mkdir(skills, { recursive: true });
  await writeFile(path.join(skills, 'SKILL.md'), skill);
  const memoryRoot = path.join(home, 'memory');
  if (memory) {
    await mkdir(path.join(memoryRoot, 'topics'), { recursive: true });
    await writeFile(path.join(memoryRoot, 'topics', 'note.md'), memory);
  }
  const output = path.join(home, 'box');
  const config = {
    output,
    grokHome: path.join(home, 'grok'),
    agents: ['publisher', 'box'],
    agentId: 'publisher',
    scopes: {
      files: { roots: [] },
      skills: { roots: [path.join(home, 'skills')] },
      memory: { roots: memory ? [memoryRoot] : [] },
      transcripts: { roots: [] },
    },
  };
  await buildBox(config);
  const configPath = path.join(home, 'box.config.json');
  await writeFile(configPath, `${JSON.stringify(config, null, 2)}\n`);
  return { home, output, configPath };
}

async function runExport(home, args) {
  const lines = [];
  const errors = [];
  const log = console.log;
  const error = console.error;
  console.log = (value) => lines.push(String(value));
  console.error = (value) => errors.push(String(value));
  try {
    const code = await main(args, quietEnv(), home);
    return { code, stdout: lines.join('\n'), stderr: errors.join('\n') };
  } finally {
    console.log = log;
    console.error = error;
  }
}

test('export copies the pinned skills bytes and leaves memory behind', async () => {
  const { home, output, configPath } = await builtBox({
    memory: 'A private memory note.\n',
  });
  const out = path.join(home, 'export');
  try {
    const result = await runExport(home, [
      'export',
      '--config',
      configPath,
      '--out',
      out,
      '--license',
      'Apache-2.0',
    ]);
    assert.equal(result.code, 0, result.stderr);
    const report = JSON.parse(result.stdout);
    assert.equal(report.ok, true);
    assert.deepEqual(
      report.images.map((item) => item.scope),
      ['skills']
    );
    const source = await readFile(path.join(output, 'skills.v5'));
    const copy = await readFile(path.join(out, 'skills.v5'));
    assert.deepEqual(copy, source);
    const pins = JSON.parse(
      await readFile(path.join(output, 'pins.json'), 'utf8')
    );
    assert.equal(report.images[0].sha256, pins.scopes.skills.sha256);
    assert.equal(report.images[0].stateRoot, pins.scopes.skills.stateRoot);
    await assert.rejects(readFile(path.join(out, 'memory.v5')));
    const saved = JSON.parse(
      await readFile(path.join(out, 'export-report.json'), 'utf8')
    );
    assert.equal(saved.ok, true);
  } finally {
    await rm(home, { recursive: true, force: true });
  }
});

test('a private scope is refused unless the flag records it', async () => {
  const { home, output, configPath } = await builtBox({
    memory: 'A private memory note.\n',
  });
  const out = path.join(home, 'export');
  try {
    const refused = await runExport(home, [
      'export',
      '--config',
      configPath,
      '--out',
      out,
      '--license',
      'Apache-2.0',
      '--scope',
      'memory',
    ]);
    assert.equal(refused.code, 1);
    const refusedReport = JSON.parse(refused.stdout);
    assert.equal(refusedReport.ok, false);
    assert.equal(
      refusedReport.findings.some(
        (finding) => finding.code === 'private-scope'
      ),
      true
    );
    await assert.rejects(readFile(path.join(out, 'memory.v5')));

    const allowed = await runExport(home, [
      'export',
      '--config',
      configPath,
      '--out',
      out,
      '--license',
      'Apache-2.0',
      '--scope',
      'memory',
      '--allow-private',
    ]);
    assert.equal(allowed.code, 0, allowed.stderr);
    const report = JSON.parse(allowed.stdout);
    assert.equal(report.ok, true);
    assert.match(report.confirmations.join('\n'), /memory/);
    assert.deepEqual(report.overrides, ['allow-private']);
    const source = await readFile(path.join(output, 'memory.v5'));
    const copy = await readFile(path.join(out, 'memory.v5'));
    assert.deepEqual(copy, source);
  } finally {
    await rm(home, { recursive: true, force: true });
  }
});

test('a hub token survives build and stops export before a copy is written', async () => {
  const token = 'kno_PublishToken012345678901234567890';
  const { home, output, configPath } = await builtBox({
    skill: `The note keeps ${token} in the skill text.\n`,
  });
  const out = path.join(home, 'export');
  try {
    const pins = JSON.parse(
      await readFile(path.join(output, 'pins.json'), 'utf8')
    );
    assert.equal(typeof pins.scopes.skills.sha256, 'string');
    const result = await runExport(home, [
      'export',
      '--config',
      configPath,
      '--out',
      out,
      '--license',
      'Apache-2.0',
    ]);
    assert.equal(result.code, 1);
    const report = JSON.parse(result.stdout);
    assert.equal(report.ok, false);
    assert.equal(
      report.findings.some((finding) => finding.detail === 'matched hub-token'),
      true
    );
    assert.equal(result.stdout.includes(token), false);
    await assert.rejects(readFile(path.join(out, 'skills.v5')));
    await assert.rejects(readFile(path.join(out, 'export-report.json')));
  } finally {
    await rm(home, { recursive: true, force: true });
  }
});

test('a pin mismatch writes nothing', async () => {
  const { home, output, configPath } = await builtBox();
  const out = path.join(home, 'export');
  try {
    const pinsPath = path.join(output, 'pins.json');
    const pins = JSON.parse(await readFile(pinsPath, 'utf8'));
    pins.scopes.skills.sha256 = '0'.repeat(64);
    await writeFile(pinsPath, `${JSON.stringify(pins, null, 2)}\n`);
    const result = await runExport(home, [
      'export',
      '--config',
      configPath,
      '--out',
      out,
      '--license',
      'Apache-2.0',
    ]);
    assert.equal(result.code, 1);
    const report = JSON.parse(result.stdout);
    assert.equal(
      report.findings.some((finding) => finding.code === 'pin'),
      true
    );
    await assert.rejects(readFile(path.join(out, 'skills.v5')));
  } finally {
    await rm(home, { recursive: true, force: true });
  }
});

test('export next steps name the fix for pin and license findings', async () => {
  const { exportNextSteps } = await import('../dist/export.js');
  const base = {
    ok: false,
    license: 'Apache-2.0',
    overrides: [],
    confirmations: [],
    images: [],
    findings: [],
  };
  assert.deepEqual(exportNextSteps({ ...base, ok: true }, {}), []);
  const pinSteps = exportNextSteps(
    {
      ...base,
      findings: [
        { code: 'pin', scope: 'skills', detail: 'file sha256 does not match pins.json' },
      ],
    },
    {}
  );
  assert.equal(pinSteps.length, 1);
  assert.match(pinSteps[0], /knolo-box build/);
  const licenseSteps = exportNextSteps(
    {
      ...base,
      findings: [{ code: 'license', detail: 'no license recorded' }],
    },
    {}
  );
  assert.equal(licenseSteps.length, 1);
  assert.match(licenseSteps[0], /--license/);
  const privateSteps = exportNextSteps(
    {
      ...base,
      findings: [{ code: 'private-scope', detail: 'memory is private' }],
    },
    {}
  );
  assert.equal(privateSteps.length, 1);
  assert.match(privateSteps[0], /--allow-private/);
  assert.deepEqual(
    exportNextSteps(
      {
        ...base,
        findings: [{ code: 'private-scope', detail: 'memory is private' }],
      },
      { allowPrivate: true }
    ),
    ['See the findings in the export report above.']
  );
});
