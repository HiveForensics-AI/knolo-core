import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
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

test('knolo kite rejects non-object JSON, own __proto__ keys, duplicate --json, and strips UTF-8 BOM', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'knolo-kite-harden-'));
  try {
    const image = createKnowledgeImageV5({
      actor: 'kite-cli',
      sequence: 1,
      objects: [
        {
          kind: 'chunk',
          bytes: Buffer.from('The security policy forbids contractor access.\n'),
          meta: { source: 'policy.md' },
        },
      ],
    });
    const imagePath = path.join(dir, 'policy.knolo');
    writeFileSync(imagePath, Buffer.from(image.bytes));

    const dupJson = run([
      'kite',
      'evaluate',
      '--image',
      imagePath,
      '--contract',
      path.join(example, 'contract.json'),
      '--rules',
      path.join(example, 'rules.json'),
      '--json',
      '--json',
    ]);
    assert.notEqual(dupJson.status, 0);
    assert.match(dupJson.stderr, /Duplicate kite option "--json"/);

    const arrayContract = path.join(dir, 'array-contract.json');
    writeFileSync(arrayContract, '[]');
    const badArr = run([
      'kite',
      'evaluate',
      '--image',
      imagePath,
      '--contract',
      arrayContract,
      '--rules',
      path.join(example, 'rules.json'),
    ]);
    assert.notEqual(badArr.status, 0);
    assert.match(badArr.stderr, /must be a JSON object/);

    const protoContract = path.join(dir, 'proto-contract.json');
    writeFileSync(
      protoContract,
      '{"__proto__":{"tampered":true},"format":"knolo-kite-contract-1","question":"q","obligations":[]}'
    );
    const badProto = run([
      'kite',
      'evaluate',
      '--image',
      imagePath,
      '--contract',
      protoContract,
      '--rules',
      path.join(example, 'rules.json'),
    ]);
    assert.notEqual(badProto.status, 0);
    assert.match(badProto.stderr, /must not contain an own __proto__ property/);

    const bomContract = path.join(dir, 'bom-contract.json');
    writeFileSync(
      bomContract,
      Buffer.concat([
        Buffer.from([0xef, 0xbb, 0xbf]),
        readFileSync(path.join(example, 'contract.json')),
      ])
    );
    const bomOk = run([
      'kite',
      'evaluate',
      '--image',
      imagePath,
      '--contract',
      bomContract,
      '--rules',
      path.join(example, 'rules.json'),
      '--completeness',
      path.join(example, 'completeness.json'),
      '--as-of',
      '2026-11-10',
      '--json',
    ]);
    assert.equal(bomOk.status, 0, bomOk.stderr);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
