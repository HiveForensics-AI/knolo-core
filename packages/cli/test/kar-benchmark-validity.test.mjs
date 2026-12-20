import assert from 'node:assert/strict';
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
import { runKarBenchmark } from '../bin/kar-benchmark.mjs';

test('kar benchmark rejects inverted or zero-length validity windows in annotate and adjudicate', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'kar-benchmark-validity-'));
  const quote = 'The agreement is effective 2026-04-01 and expires 2026-10-01.';
  const packetPath = path.join(dir, 'packet.json');
  const passAPath = path.join(dir, 'pass-a.json');
  const passBPath = path.join(dir, 'pass-b.json');

  writeFileSync(
    packetPath,
    JSON.stringify({
      format: 'kar-annotation-packet-1',
      documentId: 'validity-doc',
      domain: 'contracts',
      blocks: [{ evidenceId: 'term-1', text: quote }],
    })
  );
  const passBase = {
    format: 'kar-annotation-pass-1',
    documentId: 'validity-doc',
    role: 'human',
    human: true,
    items: [],
  };
  writeFileSync(
    passAPath,
    JSON.stringify({ ...passBase, reviewerId: 'rev-a' })
  );
  writeFileSync(
    passBPath,
    JSON.stringify({ ...passBase, reviewerId: 'rev-b' })
  );

  const baseDecision = {
    evidenceId: 'term-1',
    action: 'label',
    quote,
    relation: 'valid_after',
    from: 'agreement',
    fromKind: 'agreement',
    to: 'effective-date',
    toKind: 'effective-date',
    requirements: ['temporal-bound'],
  };

  const writeDecisions = (name, patch) => {
    const file = path.join(dir, name);
    writeFileSync(
      file,
      JSON.stringify({ items: [{ ...baseDecision, ...patch }] })
    );
    return file;
  };

  try {
    for (const [label, patch] of [
      ['inverted', { validFrom: '2026-10-01', validUntil: '2026-04-01' }],
      ['equal', { validFrom: '2026-04-01', validUntil: '2026-04-01' }],
    ]) {
      const decisionsPath = writeDecisions(`dec-${label}.json`, patch);
      const annotateOut = path.join(dir, `annotate-${label}.json`);
      assert.throws(
        () =>
          runKarBenchmark(['annotate'], {
            packet: packetPath,
            decisions: decisionsPath,
            out: annotateOut,
            role: 'human',
            'reviewer-id': 'rev-a',
          }),
        /validFrom must be earlier than validUntil/,
        `annotate should reject ${label} validity window`
      );
      assert.equal(existsSync(annotateOut), false);

      const adjudicateOut = path.join(dir, `adjudicate-${label}.json`);
      assert.throws(
        () =>
          runKarBenchmark(['adjudicate'], {
            packet: packetPath,
            a: passAPath,
            b: passBPath,
            decisions: decisionsPath,
            out: adjudicateOut,
            role: 'human-adjudicator',
            'reviewer-id': 'judge-a',
          }),
        /validFrom must be earlier than validUntil/,
        `adjudicate should reject ${label} validity window`
      );
      assert.equal(existsSync(adjudicateOut), false);
    }

    const validOut = path.join(dir, 'annotate-valid.json');
    runKarBenchmark(['annotate'], {
      packet: packetPath,
      decisions: writeDecisions('dec-valid.json', {
        validFrom: '2026-04-01',
        validUntil: '2026-10-01',
      }),
      out: validOut,
      role: 'human',
      'reviewer-id': 'rev-a',
    });
    const saved = JSON.parse(readFileSync(validOut, 'utf8'));
    assert.equal(saved.items.length, 1);
    assert.equal(saved.items[0].validFrom, '2026-04-01');
    assert.equal(saved.items[0].validUntil, '2026-10-01');

    const singleOut = path.join(dir, 'annotate-single.json');
    runKarBenchmark(['annotate'], {
      packet: packetPath,
      decisions: writeDecisions('dec-single.json', {
        validUntil: '2026-10-01',
      }),
      out: singleOut,
      role: 'human',
      'reviewer-id': 'rev-a',
    });
    const singleSaved = JSON.parse(readFileSync(singleOut, 'utf8'));
    assert.equal(singleSaved.items.length, 1);
    assert.equal(singleSaved.items[0].validFrom, undefined);
    assert.equal(singleSaved.items[0].validUntil, '2026-10-01');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
