import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { createKnowledgeImageV5 } from '@knolo/core';
import {
  evaluateEvidenceGateV1,
  evidenceSourceDigestV1,
  evidenceSpanTextV1,
  findEvidenceReferencesV1,
} from '../dist/index.js';

const cli = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  '../bin/evidence-gate.mjs'
);
const policy = { version: 1, default: 'allow', rules: [] };

function imageOf(...contents) {
  return createKnowledgeImageV5({
    policy,
    objects: contents.map((content, index) => ({
      kind: 'chunk',
      bytes:
        typeof content === 'string'
          ? new TextEncoder().encode(content)
          : content,
      meta: { path: `${index}.md` },
    })),
  });
}

const spans = (image, references) =>
  references.map((reference) =>
    evidenceSpanTextV1(
      image.objects.find((object) => object.id === reference.objectId),
      reference.start,
      reference.end
    )
  );

test('a quote becomes an evidence reference the gate accepts', () => {
  const quote = 'Refunds are available within 30 days.';
  const image = imageOf(`# Café Olé\n\n${quote} Keep the receipt.`, 'Other.');
  const references = findEvidenceReferencesV1(image, quote);
  assert.equal(references.length, 1);
  const [reference] = references;
  assert.deepEqual(Object.keys(reference), [
    'objectId',
    'sourceDigest',
    'start',
    'end',
    'relation',
  ]);
  assert.equal(
    reference.sourceDigest,
    evidenceSourceDigestV1(image, reference.objectId)
  );
  assert.equal(reference.relation, 'supports');
  assert.deepEqual(spans(image, references), [quote]);
  const result = evaluateEvidenceGateV1({
    image,
    principal: 'support-agent',
    policy: {
      knowledge: policy,
      onConflict: 'contested',
      requireEvidenceFor: ['fact'],
    },
    claims: [{ id: 'c', text: quote, modality: 'fact', evidence: references }],
  });
  assert.equal(result.overall, 'supported');
});

test('a quote matches across line breaks and keeps its other characters', () => {
  const image = imageOf('Refunds are\n  available (within 30 days).');
  assert.deepEqual(
    spans(
      image,
      findEvidenceReferencesV1(image, ' available (within 30 days). ')
    ),
    ['available (within 30 days).']
  );
  assert.deepEqual(
    spans(image, findEvidenceReferencesV1(image, 'Refunds are available')),
    ['Refunds are\n  available']
  );
  assert.deepEqual(findEvidenceReferencesV1(image, 'within.30'), []);
  assert.deepEqual(findEvidenceReferencesV1(image, 'refunds are'), []);
});

test('every place is returned, and one object can be selected', () => {
  const image = imageOf(
    'Paid yearly. Paid yearly.',
    '\uFEFFPaid yearly.',
    Uint8Array.from([0xff, 0xfe, 0x00])
  );
  const all = findEvidenceReferencesV1(image, 'Paid yearly.');
  assert.deepEqual(spans(image, all), Array(3).fill('Paid yearly.'));
  const marked = image.objects.find((object) => object.meta.path === '1.md');
  const [only, ...rest] = findEvidenceReferencesV1(image, 'Paid yearly.', {
    objectId: marked.id,
    relation: 'contradicts',
  });
  assert.equal(rest.length, 0);
  assert.deepEqual(
    [only.objectId, only.start, only.relation],
    [marked.id, 3, 'contradicts']
  );
});

test('bad input is refused', () => {
  const image = imageOf('Paid yearly.');
  assert.throws(() => findEvidenceReferencesV1(image, '  '), /quote/);
  assert.throws(() => findEvidenceReferencesV1(image, 7), /quote/);
  assert.throws(
    () => findEvidenceReferencesV1(image, 'Paid', { relation: 'proves' }),
    /relation/
  );
  assert.throws(
    () => findEvidenceReferencesV1(image, 'Paid', { objectId: 'sha256-x' }),
    /Unknown Knowledge Image object/
  );
});

test('CLI cite, check, and explain work from files alone', (t) => {
  const directory = mkdtempSync(path.join(tmpdir(), 'knolo-gate-cite-'));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const quote = 'Refunds are available within 30 days.';
  writeFileSync(path.join(directory, 'k.v5'), imageOf(`${quote} Ok.`).bytes);
  const run = (...args) =>
    spawnSync(process.execPath, [cli, ...args], {
      cwd: directory,
      encoding: 'utf8',
    });

  const cited = run('cite', '--image', 'k.v5', '--quote', quote);
  assert.equal(cited.status, 0, cited.stderr);
  const request = {
    principal: 'support-agent',
    policy: {
      knowledge: policy,
      onConflict: 'contested',
      requireEvidenceFor: ['fact'],
    },
    claims: [
      {
        id: 'refund-window',
        text: quote,
        modality: 'fact',
        evidence: JSON.parse(cited.stdout),
      },
    ],
  };
  writeFileSync(path.join(directory, 'r.json'), JSON.stringify(request));
  const files = ['--image', 'k.v5', '--request', 'r.json'];
  assert.equal(run('check', ...files, '--out', 'result.json').status, 0);
  const result = readFileSync(path.join(directory, 'result.json'), 'utf8');
  assert.equal(JSON.parse(result).overall, 'supported');
  const explained = run('explain', ...files, '--result', 'result.json');
  assert.equal(JSON.parse(explained.stdout).claims[0].evidence[0].text, quote);

  const missing = run('cite', '--image', 'k.v5', '--quote', 'Not there.');
  assert.equal(missing.status, 1);
  assert.match(missing.stderr, /not found/);
  assert.equal(missing.stdout, '');
  const wrong = run('check', ...files, '--quote', quote);
  assert.equal(wrong.status, 1);
  assert.match(wrong.stderr, /--quote is only valid for cite/);
  const extra = run(
    'cite',
    '--image',
    'k.v5',
    '--quote',
    'Ok.',
    '--request',
    'x'
  );
  assert.equal(extra.status, 1);
  assert.match(extra.stderr, /--request is not valid for cite/);
});
