import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  existsSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { createKnowledgeImageV5 } from '../../core/dist/index.js';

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
