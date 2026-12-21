import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createKnowledgeImageV5 } from '../../core/dist/index.js';
import { loadCoreModule } from '../bin/load-core.mjs';

const root = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../../..'
);
const cliPath = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../bin/knolo.mjs'
);
const example = path.join(root, 'examples/kite-policy');

function run(args) {
  return spawnSync(process.execPath, [cliPath, ...args], {
    cwd: root,
    encoding: 'utf8',
  });
}

function loaderFixture(t, { permanent = false, installed = false } = {}) {
  const dir = mkdtempSync(path.join(tmpdir(), 'knolo-kite-loader-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const bin = path.join(dir, 'packages/cli/bin');
  const dist = path.join(dir, 'packages/core/dist');
  const packageRoot = path.join(dir, 'node_modules/@knolo/core');
  const kiteDist = installed
    ? path.join(packageRoot, 'dist/kite')
    : path.join(dist, 'kite');
  mkdirSync(bin, { recursive: true });
  mkdirSync(dist, { recursive: true });
  mkdirSync(kiteDist, { recursive: true });
  writeFileSync(path.join(dir, 'package.json'), '{"type":"module"}');
  if (installed) {
    writeFileSync(
      path.join(packageRoot, 'package.json'),
      JSON.stringify({
        name: '@knolo/core',
        type: 'module',
        exports: { './kite': './dist/kite/index.js' },
      })
    );
  }
  for (const name of [
    'kite.mjs',
    'persona.mjs',
    'kar-limits.mjs',
    'load-core.mjs',
    'core-load-hook.mjs',
  ]) {
    copyFileSync(
      path.join(root, 'packages/cli/bin', name),
      path.join(bin, name)
    );
  }
  const core = pathToFileURL(
    path.join(root, 'packages/core/dist/index.js')
  ).href;
  const kite = pathToFileURL(
    path.join(root, 'packages/core/dist/kite/index.js')
  ).href;
  const attempts = path.join(dir, 'attempts.txt');
  writeFileSync(
    path.join(dist, 'index.js'),
    `export * from ${JSON.stringify(core)};`
  );
  writeFileSync(
    path.join(kiteDist, 'index.js'),
    "export * from './dependency.js';"
  );
  writeFileSync(
    path.join(kiteDist, 'dependency.js'),
    `import { appendFileSync, existsSync } from 'node:fs';
const attempts = ${JSON.stringify(attempts)};
const first = !existsSync(attempts);
appendFileSync(attempts, 'attempt\\n');
if (first || ${permanent}) throw new Error('controlled KITE import failure');
export * from ${JSON.stringify(kite)};`
  );
  const launcher = path.join(bin, 'fixture.mjs');
  writeFileSync(
    launcher,
    `import { runKiteCli } from './kite.mjs';
import { runPersonaCli } from './persona.mjs';
try {
  const [command, ...args] = process.argv.slice(2);
  await (command === 'kite' ? runKiteCli(args) : runPersonaCli(args));
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}`
  );
  function runFixture(args) {
    return spawnSync(process.execPath, [launcher, ...args], {
      cwd: dir,
      encoding: 'utf8',
      timeout: 15000,
    });
  }
  function commandArgs(command) {
    if (command === 'persona') {
      const initialized = runFixture(['persona', 'init', 'test-voice']);
      assert.equal(initialized.status, 0, initialized.stderr);
      return ['persona', 'build', path.join(dir, 'test-voice'), '--json'];
    }
    const imagePath = path.join(dir, 'image.v5');
    writeFileSync(
      imagePath,
      createKnowledgeImageV5({ actor: 'loader', objects: [] }).bytes
    );
    return [
      'kite',
      'evaluate',
      '--image',
      imagePath,
      '--contract',
      path.join(example, 'contract.json'),
      '--rules',
      path.join(example, 'rules.json'),
      '--json',
    ];
  }
  return { attempts, runFixture, commandArgs };
}

test('KITE and persona recover a transient dependency import failure', async (t) => {
  for (const installed of [false, true]) {
    for (const command of ['kite', 'persona']) {
      await t.test(
        `${command} from ${installed ? 'package' : 'checkout'}`,
        (t) => {
          const fixture = loaderFixture(t, { installed });
          const result = fixture.runFixture(fixture.commandArgs(command));
          assert.equal(result.status, 0, result.stderr);
          assert.doesNotThrow(() => JSON.parse(result.stdout));
          assert.equal(
            readFileSync(fixture.attempts, 'utf8'),
            'attempt\nattempt\n'
          );
        }
      );
    }
  }
});

test('KITE and persona report a permanent import failure after bounded retries', async (t) => {
  for (const command of ['kite', 'persona']) {
    await t.test(command, (t) => {
      const fixture = loaderFixture(t, { permanent: true });
      const result = fixture.runFixture(fixture.commandArgs(command));
      assert.equal(result.status, 1);
      assert.equal(result.stdout, '');
      assert.match(result.stderr, /Could not load @knolo\/core\/kite/);
      assert.match(result.stderr, /controlled KITE import failure/);
      assert.equal(
        readFileSync(fixture.attempts, 'utf8'),
        'attempt\nattempt\nattempt\n'
      );
    });
  }
});

test('knolo kite evaluates and verifies the policy example', () => {
  const help = run(['kite', '--help']);
  assert.equal(help.status, 0);
  assert.match(help.stdout, /kite evaluate/);
  const dir = mkdtempSync(path.join(tmpdir(), 'knolo-kite-'));
  try {
    const image = createKnowledgeImageV5({
      actor: 'kite-cli',
      sequence: 1,
      objects: [
        {
          kind: 'chunk',
          bytes: Buffer.from(
            'The security policy forbids contractor access.\n'
          ),
          meta: { source: 'policy.md' },
        },
        {
          kind: 'chunk',
          bytes: Buffer.from(
            'The contractor exception allows restricted access.\n'
          ),
          meta: { source: 'exception.md' },
        },
      ],
    });
    const imagePath = path.join(dir, 'policy.knolo');
    const outPath = path.join(dir, 'result.json');
    writeFileSync(imagePath, Buffer.from(image.bytes));
    const evaluated = run([
      'kite',
      'evaluate',
      '--image',
      imagePath,
      '--contract',
      path.join(example, 'contract.json'),
      '--rules',
      path.join(example, 'rules.json'),
      '--completeness',
      path.join(example, 'completeness.json'),
      '--as-of',
      '2026-11-10',
      '--out',
      outPath,
      '--json',
    ]);
    assert.equal(evaluated.status, 0, evaluated.stderr);
    const result = JSON.parse(readFileSync(outPath, 'utf8'));
    assert.equal(result.verdict, 'UNDERDETERMINED');
    assert.equal(result.retrievals[0].obligationId, 'approval');
    const certificatePath = path.join(dir, 'certificate.json');
    writeFileSync(certificatePath, JSON.stringify(result.certificate));
    const verified = run([
      'kite',
      'verify',
      '--image',
      imagePath,
      '--contract',
      path.join(example, 'contract.json'),
      '--rules',
      path.join(example, 'rules.json'),
      '--completeness',
      path.join(example, 'completeness.json'),
      '--as-of',
      '2026-11-10',
      '--certificate',
      certificatePath,
    ]);
    assert.equal(verified.status, 0, verified.stderr);
    assert.match(verified.stdout, /^ok sha256-/);
    result.certificate.verdict = 'WARRANTED_IN_SCOPE';
    writeFileSync(certificatePath, JSON.stringify(result.certificate));
    const rejected = run([
      'kite',
      'verify',
      '--image',
      imagePath,
      '--contract',
      path.join(example, 'contract.json'),
      '--rules',
      path.join(example, 'rules.json'),
      '--completeness',
      path.join(example, 'completeness.json'),
      '--as-of',
      '2026-11-10',
      '--certificate',
      certificatePath,
    ]);
    assert.equal(rejected.status, 1);
    assert.match(rejected.stderr, /KITE_CERTIFICATE_MISMATCH/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('knolo kite rejects a value flag with a missing value', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'knolo-kite-flags-'));
  const runIn = (args) =>
    spawnSync(process.execPath, [cliPath, 'kite', ...args], {
      cwd: dir,
      encoding: 'utf8',
    });
  try {
    const imagePath = path.join(dir, 'policy.knolo');
    writeFileSync(
      imagePath,
      Buffer.from(
        createKnowledgeImageV5({
          actor: 'kite-cli',
          sequence: 1,
          objects: [
            {
              kind: 'chunk',
              bytes: Buffer.from(
                'The security policy forbids contractor access.\n'
              ),
              meta: { source: 'policy.md' },
            },
          ],
        }).bytes
      )
    );
    const base = [
      '--image',
      imagePath,
      '--contract',
      path.join(example, 'contract.json'),
      '--rules',
      path.join(example, 'rules.json'),
    ];
    const ok = runIn(['evaluate', ...base, '--as-of', '2026-11-10']);
    assert.equal(ok.status, 0, ok.stderr);

    // --out followed by --json used to write the result to a file named --json.
    const out = runIn(['evaluate', ...base, '--out', '--json']);
    assert.equal(out.status, 1);
    assert.match(out.stderr, /Missing value for --out\./);
    assert.equal(out.stdout, '');
    assert.equal(existsSync(path.join(dir, '--json')), false);

    for (const flag of [
      '--image',
      '--contract',
      '--rules',
      '--completeness',
      '--changes',
      '--bounds',
      '--graph',
      '--certificate',
      '--as-of',
      '--question',
      '--out',
    ]) {
      for (const tail of [[], [''], ['--json']]) {
        const command = flag === '--certificate' ? 'verify' : 'evaluate';
        const result = runIn([command, ...base, flag, ...tail]);
        assert.equal(result.status, 1, `${flag} ${JSON.stringify(tail)}`);
        assert.match(
          result.stderr,
          new RegExp(`Missing value for ${flag}\\.`),
          `${flag} ${JSON.stringify(tail)}`
        );
        assert.equal(result.stdout, '');
      }
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('knolo kite rejects cross-subcommand flags, duplicate flags, and invalid UTF-8 JSON', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'knolo-kite-harden-'));
  const runIn = (args) =>
    spawnSync(process.execPath, [cliPath, 'kite', ...args], {
      cwd: dir,
      encoding: 'utf8',
    });
  try {
    const imagePath = path.join(dir, 'policy.knolo');
    writeFileSync(
      imagePath,
      Buffer.from(
        createKnowledgeImageV5({
          actor: 'kite-cli',
          sequence: 1,
          objects: [
            {
              kind: 'chunk',
              bytes: Buffer.from(
                'The security policy forbids contractor access.\n'
              ),
              meta: { source: 'policy.md' },
            },
          ],
        }).bytes
      )
    );
    const base = [
      '--image',
      imagePath,
      '--contract',
      path.join(example, 'contract.json'),
      '--rules',
      path.join(example, 'rules.json'),
    ];

    const evalWithCert = runIn([
      'evaluate',
      ...base,
      '--certificate',
      path.join(dir, 'cert.json'),
    ]);
    assert.equal(evalWithCert.status, 1);
    assert.match(
      evalWithCert.stderr,
      /Option "--certificate" is not supported by kite evaluate\./
    );

    const verifyWithOut = runIn([
      'verify',
      ...base,
      '--certificate',
      path.join(dir, 'cert.json'),
      '--out',
      path.join(dir, 'result.json'),
    ]);
    assert.equal(verifyWithOut.status, 1);
    assert.match(
      verifyWithOut.stderr,
      /Option "--out" is not supported by kite verify\./
    );

    const verifyWithJson = runIn([
      'verify',
      ...base,
      '--certificate',
      path.join(dir, 'cert.json'),
      '--json',
    ]);
    assert.equal(verifyWithJson.status, 1);
    assert.match(
      verifyWithJson.stderr,
      /Option "--json" is not supported by kite verify\./
    );

    const dupFlag = runIn([
      'evaluate',
      ...base,
      '--as-of',
      '2026-11-10',
      '--as-of',
      '2026-11-11',
    ]);
    assert.equal(dupFlag.status, 1);
    assert.match(dupFlag.stderr, /Duplicate kite option "--as-of"\./);

    const badUtf8Contract = path.join(dir, 'bad-utf8.json');
    const rawContract = readFileSync(
      path.join(example, 'contract.json'),
      'utf8'
    );
    // Inject an invalid UTF-8 byte (0xff) inside a JSON string value.
    const rawBuf = Buffer.from(rawContract, 'utf8');
    const idx = rawBuf.indexOf(Buffer.from('contractor'));
    assert.ok(idx > 0);
    const corrupted = Buffer.concat([
      rawBuf.subarray(0, idx),
      Buffer.from([0xff]),
      rawBuf.subarray(idx + 1),
    ]);
    writeFileSync(badUtf8Contract, corrupted);
    const badUtf8 = runIn([
      'evaluate',
      '--image',
      imagePath,
      '--contract',
      badUtf8Contract,
      '--rules',
      path.join(example, 'rules.json'),
    ]);
    assert.equal(badUtf8.status, 1);
    assert.match(badUtf8.stderr, /KITE_CONTRACT_INVALID: .*not valid UTF-8\./);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('loadCoreModule falls back on missing node: builtin, fails closed on transitive export errors, and rejects malformed specifiers', async () => {
  // Missing node: builtin triggers ERR_UNKNOWN_BUILTIN_MODULE and should fall through cleanly.
  const loaded = await loadCoreModule(
    ['node:does_not_exist_xyz_knolo', 'node:path'],
    (mod) => typeof mod.join === 'function'
  );
  assert.equal(typeof loaded.join, 'function');

  // Boxed String wrapper must be rejected instead of iterated character-by-character.
  await assert.rejects(
    () => loadCoreModule(new String('ab'), () => true),
    { name: 'TypeError', message: /must be an iterable/ }
  );

  // Malformed specifiers (NUL bytes, percent-encoded NUL, surrounding whitespace, bad URLs, https:) fail fast.
  for (const bad of [
    '/tmp/bad\0file.mjs',
    'file:///tmp/a%00b.mjs',
    '  node:path  ',
    'file://[::1/bad',
    'https://evil.example/core.mjs',
  ]) {
    await assert.rejects(
      () => loadCoreModule([bad, 'node:path'], (mod) => typeof mod.join === 'function'),
      { name: 'TypeError' }
    );
  }

  // Existing file: candidate whose transitive import hits ERR_PACKAGE_PATH_NOT_EXPORTED must not silently fall through.
  const dir = mkdtempSync(path.join(tmpdir(), 'knolo-load-core-export-'));
  try {
    const pkgDir = path.join(dir, 'node_modules', 'knolo-test-private-pkg');
    mkdirSync(pkgDir, { recursive: true });
    writeFileSync(
      path.join(pkgDir, 'package.json'),
      JSON.stringify({
        name: 'knolo-test-private-pkg',
        type: 'module',
        exports: { '.': './index.mjs' },
      })
    );
    writeFileSync(path.join(pkgDir, 'index.mjs'), 'export const ok = true;\n');
    const entry = path.join(dir, 'broken-entry.mjs');
    writeFileSync(
      entry,
      "import 'knolo-test-private-pkg/private';\nexport const ok = true;\n"
    );
    await assert.rejects(
      () =>
        loadCoreModule(
          [pathToFileURL(entry).href, 'node:path'],
          (mod) => typeof mod.join === 'function' || mod.ok === true
        ),
      (err) => err?.code === 'ERR_PACKAGE_PATH_NOT_EXPORTED'
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
