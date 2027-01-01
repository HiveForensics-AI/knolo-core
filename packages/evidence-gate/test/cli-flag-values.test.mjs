import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  existsSync,
  mkdtempSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { createKnowledgeImageV5 } from '@knolo/core';
import { evidenceSourceDigestV1 } from '../dist/index.js';
import { runEvidenceGate } from '../bin/evidence-gate.mjs';

const binFile = fileURLToPath(
  new URL('../bin/evidence-gate.mjs', import.meta.url)
);
const encoder = new TextEncoder();

function fixture(t) {
  const directory = mkdtempSync(
    path.join(tmpdir(), 'knolo-evidence-gate-flags-')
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
        bytes: encoder.encode('Refunds are available.'),
        meta: {},
      },
    ],
  });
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
              objectId: image.objects[0].id,
              sourceDigest: evidenceSourceDigestV1(image, image.objects[0].id),
              start: 0,
              end: image.objects[0].bytes.length,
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

test('CLI rejects --out followed by another option instead of writing a file named after it', (t) => {
  const directory = fixture(t);
  const before = readdirSync(directory).sort();
  const result = run(directory, [
    'check',
    '--image',
    'knowledge.v5',
    '--request',
    'request.json',
    '--out',
    '--result',
  ]);
  assert.equal(result.status, 1, result.stdout);
  assert.equal(result.stdout, '');
  assert.match(result.stderr, /^evidence-gate: --out requires a value\.\r?$/m);
  assert.equal(existsSync(path.join(directory, '--result')), false);
  assert.deepEqual(readdirSync(directory).sort(), before);
});

test('every valued option rejects a following option as its value', () => {
  // Nonexistent inputs: if an option ever accepts the next option as its
  // value, the run fails while reading files instead of writing output.
  const nonexistent = path.join(tmpdir(), 'knolo-evidence-gate-nonexistent');
  const image = path.join(nonexistent, 'knowledge.v5');
  const request = path.join(nonexistent, 'request.json');
  const cases = [
    [['check', '--image', '--request', request], '--image'],
    [['check', '--image', image, '--request', '--out', 'x.json'], '--request'],
    [
      [
        'explain',
        '--image',
        image,
        '--request',
        request,
        '--result',
        '--out',
        'x.json',
      ],
      '--result',
    ],
    [['check', '--out', '--image', image, '--request', request], '--out'],
    [
      ['check', '--image', image, '--request', request, '--out', '--unknown'],
      '--out',
    ],
  ];
  for (const [args, flag] of cases) {
    assert.throws(
      () => runEvidenceGate(args),
      { message: `${flag} requires a value.` },
      args.join(' ')
    );
  }
});

test('missing and empty values keep their existing error', () => {
  for (const flag of ['--image', '--request', '--result', '--out']) {
    assert.throws(() => runEvidenceGate(['check', flag]), {
      message: `${flag} requires a value.`,
    });
    assert.throws(() => runEvidenceGate(['check', flag, '']), {
      message: `${flag} requires a value.`,
    });
  }
});

test('single-dash values and ./-- paths still run', (t) => {
  const directory = fixture(t);
  for (const out of ['-result.json', './--result.json']) {
    const checked = run(directory, [
      'check',
      '--image',
      'knowledge.v5',
      '--request',
      'request.json',
      '--out',
      out,
    ]);
    assert.equal(checked.status, 0, checked.stderr);
    assert.equal(existsSync(path.join(directory, out)), true, out);
    const explained = run(directory, [
      'explain',
      '--result',
      out,
      '--image',
      'knowledge.v5',
      '--request',
      'request.json',
    ]);
    assert.equal(explained.status, 0, explained.stderr);
    assert.match(explained.stdout, /Refunds are available/);
  }
});
