import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { certify, certificate } from './check-circuit.mjs';
const here = path.dirname(fileURLToPath(import.meta.url)),
  i = process.argv.indexOf('--runtime');
const cli =
  i < 0
    ? path.resolve(here, '../../packages/cli/bin/knolo.mjs')
    : path.resolve(
        process.argv[i + 1],
        'node_modules/@knolo/cli/bin/knolo.mjs'
      );
const result = [];
for (const topic of [
  'representation',
  'accumulator',
  'phase',
  'counts',
  'evidence',
]) {
  const bundle = path.join(here, 'proof', topic + '.receipt.json'),
    image = path.join(here, 'proof/files.v5');
  const outputs = { topic };
  for (const verb of ['verify', 'cite']) {
    const r = spawnSync(
      process.execPath,
      [cli, 'receipt', verb, bundle, '--pack', image],
      { encoding: 'utf8', timeout: 30000 }
    );
    assert.equal(r.status, 0, r.stderr);
    outputs[verb] = JSON.parse(r.stdout);
  }
  assert.equal(outputs.verify.ok, true);
  assert.equal(outputs.cite.version, 'knolo-verified-answer-v1');
  result.push(outputs);
}
assert.equal(certify(certificate).outputIdentities, 36);
const saved = JSON.parse(readFileSync(path.join(here, 'proof/results.json')));
assert.equal(saved.tests.receiptsVerified, result.length);
console.log(
  JSON.stringify({
    ok: true,
    savedReceiptsReverified: result.length,
    citationsReemitted: result.length,
    exactCircuitIdentity: true,
  })
);
