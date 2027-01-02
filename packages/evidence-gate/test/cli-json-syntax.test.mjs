import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { createKnowledgeImageV5 } from '@knolo/core';
import { evidenceSourceDigestV1 } from '../dist/index.js';
import { runEvidenceGate } from '../bin/evidence-gate.mjs';

const binFile = fileURLToPath(new URL('../bin/evidence-gate.mjs', import.meta.url));
const encoder = new TextEncoder();

function fixture(t) {
  const directory = mkdtempSync(path.join(tmpdir(), 'knolo-evidence-gate-json-'));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const policy = {
    version: 1,
    default: 'deny',
    rules: [{ effect: 'allow', action: 'read', principal: 'support-agent' }],
  };
  const image = createKnowledgeImageV5({
    policy,
    objects: [{ kind: 'chunk', bytes: encoder.encode('Refunds are available.'), meta: {} }],
  });
  const imagePath = path.join(directory, 'knowledge.v5');
  const requestPath = path.join(directory, 'request.json');
  writeFileSync(imagePath, image.bytes);
  writeFileSync(
    requestPath,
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
  return { directory, imagePath, requestPath };
}

// A cut-off object, a bare word, a trailing comma and text after the value.
const BROKEN = ['{"principal": "support-agent",', 'request', '{"a":1,}', '{} later'];

test('check names a request file that is not JSON', (t) => {
  const { directory, imagePath } = fixture(t);
  for (const raw of BROKEN) {
    const requestPath = path.join(directory, 'request.json');
    writeFileSync(requestPath, raw);
    assert.throws(
      () => runEvidenceGate(['check', '--image', imagePath, '--request', requestPath]),
      (error) =>
        error.message === `${requestPath} is not JSON.` &&
        error.cause instanceof SyntaxError,
      raw
    );
  }
  // An empty file is the shortest broken input.
  const empty = path.join(directory, 'empty.json');
  writeFileSync(empty, '');
  assert.throws(
    () => runEvidenceGate(['check', '--image', imagePath, '--request', empty]),
    (error) => error.message === `${empty} is not JSON.`
  );
  // JSON that is valid but not an object keeps its own message.
  writeFileSync(path.join(directory, 'array.json'), '[]');
  assert.throws(
    () =>
      runEvidenceGate([
        'check',
        '--image',
        imagePath,
        '--request',
        path.join(directory, 'array.json'),
      ]),
    /request JSON must be an object/
  );
});

test('explain names the result file, not the request, when the result is not JSON', (t) => {
  const { directory, imagePath, requestPath } = fixture(t);
  const resultPath = path.join(directory, 'result.json');
  writeFileSync(resultPath, '{"decision": "allow",');
  assert.throws(
    () =>
      runEvidenceGate([
        'explain',
        '--image',
        imagePath,
        '--request',
        requestPath,
        '--result',
        resultPath,
      ]),
    (error) => error.message === `${resultPath} is not JSON.`
  );
});

test('a valid request still checks, and the bin prints the file on stderr', (t) => {
  const { directory, imagePath, requestPath } = fixture(t);
  const checked = runEvidenceGate(['check', '--image', imagePath, '--request', requestPath]);
  assert.ok(checked.value);

  writeFileSync(requestPath, '{"principal": "support-agent",');
  const run = spawnSync(
    process.execPath,
    [binFile, 'check', '--image', imagePath, '--request', requestPath],
    { encoding: 'utf8' }
  );
  assert.equal(run.status, 1);
  assert.equal(run.stdout, '');
  assert.equal(run.stderr.trim(), `evidence-gate: ${requestPath} is not JSON.`);
  // V8's message names a position and a snippet, never the file.
  assert.doesNotMatch(run.stderr, /Unexpected|position/);
});
