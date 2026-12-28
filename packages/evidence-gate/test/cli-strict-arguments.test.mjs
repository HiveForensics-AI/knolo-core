import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { createKnowledgeImageV5 } from '@knolo/core';
import { evidenceSourceDigestV1 } from '../dist/index.js';

const binFile = fileURLToPath(
  new URL('../bin/evidence-gate.mjs', import.meta.url)
);

function fixture(t) {
  const directory = mkdtempSync(
    path.join(tmpdir(), 'knolo-evidence-gate-args-')
  );
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const policy = {
    version: 1,
    default: 'deny',
    rules: [{ effect: 'allow', action: 'read', principal: 'support-agent' }],
  };
  const image = createKnowledgeImageV5({
    policy,
    objects: [
      {
        kind: 'chunk',
        bytes: new TextEncoder().encode('Refunds are available.'),
        meta: {},
      },
    ],
  });
  const object = image.objects[0];
  writeFileSync(path.join(directory, 'knowledge.v5'), image.bytes);
  writeFileSync(
    path.join(directory, 'request.json'),
    JSON.stringify({
      principal: 'support-agent',
      policy: {
        knowledge: policy,
        onConflict: 'contested',
        requireEvidenceFor: ['fact'],
      },
      claims: [
        {
          id: 'refunds',
          text: 'Refunds are available.',
          modality: 'fact',
          evidence: [
            {
              objectId: object.id,
              sourceDigest: evidenceSourceDigestV1(image, object.id),
              start: 0,
              end: object.bytes.length,
              relation: 'supports',
            },
          ],
        },
      ],
    })
  );
  return directory;
}

function run(directory, args) {
  return spawnSync(process.execPath, [binFile, ...args], {
    cwd: directory,
    encoding: 'utf8',
  });
}

test('the CLI rejects arguments it would otherwise ignore', (t) => {
  const directory = fixture(t);
  const base = [
    'check',
    '--image',
    'knowledge.v5',
    '--request',
    'request.json',
  ];
  const ok = run(directory, [...base, '--out', 'result.json']);
  assert.equal(ok.status, 0, ok.stderr);

  for (const [args, message] of [
    [[...base, 'stray'], 'Unexpected argument: stray.'],
    [
      ['explain', 'stray', ...base.slice(1), '--result', 'result.json'],
      'Unexpected argument: stray.',
    ],
    [
      [...base, '--result', 'result.json'],
      '--result is only valid for explain.',
    ],
    [[...base, '--image', 'knowledge.v5'], '--image was given more than once.'],
    [
      [...base, '--request', 'request.json'],
      '--request was given more than once.',
    ],
    [
      [...base, '--out', 'a.json', '--out', 'b.json'],
      '--out was given more than once.',
    ],
    // The argument is rejected before the output is written, so an
    // unwritable --out no longer reaches its own error.
    [
      [...base, 'stray', '--out', 'no-such-directory/result.json'],
      'Unexpected argument: stray.',
    ],
    [
      [
        'explain',
        ...base.slice(1),
        '--result',
        'result.json',
        '--result',
        'result.json',
      ],
      '--result was given more than once.',
    ],
  ]) {
    const result = run(directory, args);
    assert.equal(result.status, 1, args.join(' '));
    assert.equal(result.stdout, '', args.join(' '));
    assert.equal(
      result.stderr.trim(),
      `evidence-gate: ${message}`,
      args.join(' ')
    );
  }
  assert.equal(existsSync(path.join(directory, 'a.json')), false);
  assert.equal(existsSync(path.join(directory, 'b.json')), false);
});

test('single-use flags, explain and a missing flag still behave as before', (t) => {
  const directory = fixture(t);
  const base = ['--image', 'knowledge.v5', '--request', 'request.json'];
  const checked = run(directory, ['check', ...base, '--out', 'result.json']);
  assert.equal(checked.status, 0, checked.stderr);
  assert.equal(existsSync(path.join(directory, 'result.json')), true);
  const explained = run(directory, [
    'explain',
    ...base,
    '--result',
    'result.json',
  ]);
  assert.equal(explained.status, 0, explained.stderr);
  assert.match(explained.stdout, /Refunds are available/);
  // A missing required flag is still reported first, even with a stray word.
  const missing = run(directory, ['check', 'help']);
  assert.equal(missing.status, 1);
  assert.match(missing.stderr, /--image is required\./);
});

test('existing errors keep the order they had before the new checks', (t) => {
  const directory = fixture(t);
  const base = ['--image', 'knowledge.v5', '--request', 'request.json'];
  // [arguments, exit status, first stderr line matcher or null for help]
  for (const [args, status, pattern] of [
    // The image was read before --request was required.
    [['check', '--image', 'missing.v5'], 1, /^evidence-gate: EVIDENCE_GATE_INPUT: .* \(ENOENT\)\.$/],
    [['check', '--image', 'missing.v5', 'stray'], 1, /^evidence-gate: EVIDENCE_GATE_INPUT: .* \(ENOENT\)\.$/],
    [
      ['check', '--image', 'missing.v5', '--result', 'result.json'],
      1,
      /^evidence-gate: EVIDENCE_GATE_INPUT: .* \(ENOENT\)\.$/,
    ],
    // A repeated flag whose last value fails to load.
    [
      [
        'check',
        '--image',
        'knowledge.v5',
        '--image',
        'missing.v5',
        '--request',
        'request.json',
      ],
      1,
      /^evidence-gate: EVIDENCE_GATE_INPUT: .* \(ENOENT\)\.$/,
    ],
    // A repeated flag, with a request file that fails to load.
    [
      [
        'check',
        '--image',
        'knowledge.v5',
        '--image',
        'knowledge.v5',
        '--request',
        'missing.json',
      ],
      1,
      /^evidence-gate: ENOENT/,
    ],
    // A repeated flag with no second value keeps the missing-value error.
    [
      [
        'check',
        '--image',
        'knowledge.v5',
        '--request',
        'request.json',
        '--image',
      ],
      1,
      /^evidence-gate: --image requires a value\.$/,
    ],
    [
      [
        'check',
        '--image',
        'knowledge.v5',
        '--image',
        '--request',
        'request.json',
      ],
      1,
      /^evidence-gate: --image requires a value\.$/,
    ],
    // explain reports a missing --result before a stray word.
    [
      ['explain', ...base, 'stray'],
      1,
      /^evidence-gate: --result is required\.$/,
    ],
    [
      ['check', '--request', 'request.json', 'stray'],
      1,
      /^evidence-gate: --image is required\.$/,
    ],
    // --help still wins over a repeated flag.
    [
      ['check', '--help', '--image', 'knowledge.v5', '--image', 'knowledge.v5'],
      0,
      null,
    ],
  ]) {
    const result = run(directory, args);
    assert.equal(result.status, status, args.join(' ') + ': ' + result.stderr);
    if (pattern) assert.match(result.stderr.trim(), pattern, args.join(' '));
    else assert.match(result.stdout, /Usage:/, args.join(' '));
  }
});
