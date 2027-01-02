import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { copyFile, mkdir, mkdtemp, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const repoRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../..'
);
const exampleRoot = path.join(repoRoot, 'examples/compose-packs/two-source');
const boxCli = path.join(repoRoot, 'packages/box/bin/knolo-box.mjs');
const cli = path.join(repoRoot, 'packages/cli/bin/knolo.mjs');

function run(executable, args, env) {
  const result = spawnSync(executable, args, {
    cwd: repoRoot,
    env,
    encoding: 'utf8',
  });
  assert.equal(
    result.status,
    0,
    `${args.join(' ')}\n${result.stdout}\n${result.stderr}`
  );
  return result.stdout;
}

function lastJson(output) {
  const starts = [];
  for (let i = 0; i < output.length; i += 1)
    if (output[i] === '{') starts.push(i);
  for (const start of starts) {
    try {
      return JSON.parse(output.slice(start));
    } catch {
      /* CLI text may precede JSON. */
    }
  }
  throw new Error(`No JSON object in output:\n${output}`);
}

function sha256(bytes) {
  return createHash('sha256').update(bytes).digest('hex');
}

async function buildImage(work, name, sourceRoot) {
  const home = path.join(work, `${name}-home`);
  const grokHome = path.join(home, 'grok');
  const config = path.join(home, 'box.config.json');
  const env = {
    ...process.env,
    HOME: home,
    USERPROFILE: home,
    GROK_HOME: grokHome,
    KNOLO_BOX_AUTO_REBUILD: '0',
  };
  for (const key of [
    'KNOLO_BOX_SKILLS',
    'KNOLO_BOX_MANAGED_SKILLS',
    'KNOLO_BOX_MEMORY',
    'KNOLO_BOX_TRANSCRIPTS',
    'KNOLO_BOX_FILES',
    'KNOLO_BOX_AGENT_ID',
    'KNOLO_BOX_SESSION_ID',
    'KNOLO_HUB_URL',
    'KNOLO_MCP_CONFIG',
  ])
    delete env[key];
  await mkdir(grokHome, { recursive: true });
  run(
    process.execPath,
    [boxCli, 'init', '--config', config, '--skills', sourceRoot, '--tolerant'],
    env
  );
  run(process.execPath, [boxCli, 'build', '--config', config], env);
  const image = path.join(work, `${name}.v5`);
  await copyFile(path.join(home, '.knolo/box/skills.v5'), image);
  const inspected = lastJson(
    run(process.execPath, [cli, 'inspect', image], env)
  );
  assert.equal(inspected.format, 'v5-knowledge-image');
  assert.match(inspected.stateRoot, /^sha256-[a-f0-9]{64}$/);
  return { image, stateRoot: inspected.stateRoot, env };
}

test('two-source composition cites both packs without changing image roots', async () => {
  const work = await mkdtemp(
    path.join(os.tmpdir(), 'knolo-compose-two-source-')
  );
  const env = {
    ...process.env,
    HOME: work,
    USERPROFILE: work,
    GROK_HOME: path.join(work, 'grok'),
  };
  try {
    const refund = await buildImage(
      work,
      'refund-policy',
      path.join(exampleRoot, 'packs/refund-policy/skills')
    );
    const exceptions = await buildImage(
      work,
      'exception-handling',
      path.join(exampleRoot, 'packs/exception-handling/skills')
    );
    const derived = await buildImage(
      work,
      'customer-support',
      path.join(exampleRoot, 'derived/skills')
    );
    const before = new Map();
    for (const [alias, image] of [
      ['refund-policy', refund.image],
      ['exception-handling', exceptions.image],
      ['customer-support', derived.image],
    ])
      before.set(alias, sha256(await readFile(image)));
    const membersFile = path.join(work, 'members.json');
    const composition = path.join(work, 'composition');
    const members = {
      format: 'composition-members-1',
      version: 1,
      members: [
        { alias: 'refund-policy', kind: 'v5-image', path: refund.image },
        {
          alias: 'exception-handling',
          kind: 'v5-image',
          path: exceptions.image,
        },
      ],
    };
    const { writeFile } = await import('node:fs/promises');
    await writeFile(membersFile, `${JSON.stringify(members, null, 2)}\n`);
    const created = run(
      process.execPath,
      [
        cli,
        'compose',
        'create',
        '--members',
        membersFile,
        '--host',
        derived.image,
        '--out',
        composition,
      ],
      env
    );
    const createdRoot = created.trim().split(/\s+/)[0];
    assert.match(createdRoot, /^sha256-[a-f0-9]{64}$/);
    console.log(
      JSON.stringify(
        {
          refundPolicyStateRoot: refund.stateRoot,
          exceptionHandlingStateRoot: exceptions.stateRoot,
          customerSupportStateRoot: derived.stateRoot,
          compositionRoot: createdRoot,
        },
        null,
        2
      )
    );
    assert.match(
      run(process.execPath, [cli, 'compose', 'verify', composition], env),
      /VERIFIED/
    );
    const record = JSON.parse(
      await readFile(path.join(composition, 'composition.json'), 'utf8')
    );
    assert.equal(record.host.stateRoot, derived.stateRoot);
    assert.deepEqual(
      record.members.map(({ alias, stateRoot }) => ({ alias, stateRoot })),
      [
        { alias: 'exception-handling', stateRoot: exceptions.stateRoot },
        { alias: 'refund-policy', stateRoot: refund.stateRoot },
      ]
    );
    assert.match(record.compositionRoot, /^sha256-[a-f0-9]{64}$/);
    assert.notEqual(record.compositionRoot, refund.stateRoot);
    assert.notEqual(record.compositionRoot, exceptions.stateRoot);
    assert.notEqual(record.compositionRoot, derived.stateRoot);
    const attestation = path.join(composition, 'attestation.json');
    run(
      process.execPath,
      [
        cli,
        'attest',
        'create',
        '--composition',
        composition,
        '--subject',
        'composition',
        '--statement',
        'cited',
        '--out',
        attestation,
      ],
      env
    );
    assert.match(
      run(
        process.execPath,
        [cli, 'attest', 'verify', attestation, '--composition', composition],
        env
      ),
      /VERIFIED/
    );
    const attestationRecord = JSON.parse(await readFile(attestation, 'utf8'));
    assert.equal(attestationRecord.statement, 'cited');
    assert.equal(attestationRecord.compositionRoot, record.compositionRoot);
    assert.equal(attestationRecord.signature, undefined);
    for (const [alias, image] of [
      ['refund-policy', refund.image],
      ['exception-handling', exceptions.image],
      ['customer-support', derived.image],
    ])
      assert.equal(
        sha256(await readFile(image)),
        before.get(alias),
        `${alias} bytes changed`
      );
    const after = await Promise.all(
      [refund, exceptions, derived].map(({ image, env: imageEnv }) =>
        run(process.execPath, [cli, 'inspect', image], imageEnv)
      )
    );
    assert.deepEqual(
      after.map((output) => lastJson(output).stateRoot),
      [refund.stateRoot, exceptions.stateRoot, derived.stateRoot]
    );
  } finally {
    await rm(work, { recursive: true, force: true });
  }
});
