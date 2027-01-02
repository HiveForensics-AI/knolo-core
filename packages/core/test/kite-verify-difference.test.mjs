import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { createKnowledgeImageV5 } from '../dist/index.js';
import {
  createKiteSession,
  evaluateKiteSession,
  verifyKiteCertificate,
} from '../dist/kite/index.js';

const example = new URL('../../../examples/kite-policy/', import.meta.url);
const [contract, rules, completeness] = [
  'contract',
  'rules',
  'completeness',
].map((name) =>
  JSON.parse(readFileSync(new URL(`${name}.json`, example), 'utf8'))
);
const image = (...texts) =>
  createKnowledgeImageV5({
    actor: 'kite-difference',
    sequence: 1,
    objects: texts.map((text, index) => ({
      kind: 'chunk',
      bytes: Buffer.from(text),
      meta: { source: `${index}.md` },
    })),
  }).bytes;
const policy = 'The security policy forbids contractor access.\n';
const exception = 'The contractor exception allows restricted access.\n';

test('verifyKiteCertificate names the fields that differ', async () => {
  const input = {
    image: image(policy, exception),
    contract,
    rules,
    completeness,
  };
  const { certificate } = await evaluateKiteSession(createKiteSession(input), {
    asOf: '2026-11-10',
  });
  const good = { ...input, certificate, asOf: '2026-11-10' };
  assert.equal((await verifyKiteCertificate(good)).ok, true);

  const different = async (change) => {
    const verified = await verifyKiteCertificate({ ...good, ...change });
    assert.equal(verified.ok, false);
    assert.equal(verified.code, 'KITE_CERTIFICATE_MISMATCH', verified.message);
    const [, names] = verified.message.match(
      /^Certificate does not match a fresh derivation\. Different: (.+)\.$/
    );
    return names.split(', ');
  };
  assert.deepEqual(await different({ asOf: null }), ['asOf', 'invarianceRoot']);
  const other = { ...contract, question: 'Another question?' };
  assert.deepEqual(await different({ contract: other }), [
    'question',
    'invarianceRoot',
  ]);
  const changed = await different({ image: image(policy) });
  assert.ok(changed.includes('stateRoot'), String(changed));
  assert.ok(!changed.includes('question'), String(changed));
  for (const [field, value] of [
    ['agrees', !certificate.agrees],
    ['unmet', []],
    ['stateRoot', `sha256-${'0'.repeat(64)}`],
  ]) {
    if (field === 'agrees' && certificate.witness) continue;
    assert.deepEqual(
      await different({ certificate: { ...certificate, [field]: value } }),
      [field]
    );
  }
});
