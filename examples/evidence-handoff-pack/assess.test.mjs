import assert from 'node:assert/strict';
import test from 'node:test';
import { assessHandoff, sha256 } from './assess.mjs';
import { cloneFixture, loadFixture, scenarios } from './fixtures.mjs';

const fixture = await loadFixture();

for (const scenario of scenarios) {
  test(scenario.name, () => {
    const input = cloneFixture(fixture);
    scenario.change(input);
    const result = assessHandoff(input);
    assert.equal(result.status, scenario.status);
    assert.deepEqual(
      result.issues.map((issue) => issue.code),
      scenario.codes
    );
    assert.equal(result.originAuthenticated, false);
    assert.equal(result.claimTruthEstablished, false);
    for (const bytes of input.files.values()) {
      assert.ok(
        !JSON.stringify(result).includes(new TextDecoder().decode(bytes))
      );
    }
    if (scenario.name === 'same-length-byte-change') {
      assert.equal(
        input.files.get('service-log.txt').length,
        fixture.files.get('service-log.txt').length
      );
    }
    if (scenario.name === 'custody-gap-with-intact-bytes') {
      assert.equal(result.checks.byteIntegrity, 'pass');
      assert.equal(result.checks.custody, 'fail');
    }
  });
}

function changedManifest(change, bytes) {
  const input = cloneFixture(fixture);
  const manifest = JSON.parse(new TextDecoder().decode(input.manifestBytes));
  change(manifest);
  input.manifestBytes =
    bytes ?? new TextEncoder().encode(JSON.stringify(manifest));
  // These cases test schema handling after a reviewed pin, not a pin bypass.
  input.expectedManifestSha256 = sha256(input.manifestBytes);
  return input;
}

for (const [name, change] of [
  [
    'duplicate item IDs',
    (m) => {
      m.items[1].id = m.items[0].id;
    },
  ],
  [
    'case-folded path collision',
    (m) => {
      m.items[1].path = m.items[0].path.toUpperCase();
    },
  ],
  [
    'parent traversal',
    (m) => {
      m.items[0].path = '../outside.txt';
    },
  ],
  [
    'absolute path',
    (m) => {
      m.items[0].path = '/outside.txt';
    },
  ],
  [
    'backslash path',
    (m) => {
      m.items[0].path = 'folder\\file.txt';
    },
  ],
  [
    'newline in path',
    (m) => {
      m.items[0].path += '\n';
    },
  ],
  [
    'newline in identifier',
    (m) => {
      m.items[0].id += '\n';
    },
  ],
  [
    'missing case ID',
    (m) => {
      delete m.caseId;
    },
  ],
  [
    'fractional length',
    (m) => {
      m.items[0].bytes = 1.5;
    },
  ],
  [
    'unbounded item list',
    (m) => {
      m.items = Array(65).fill(m.items[0]);
    },
  ],
  [
    'invalid collection date',
    (m) => {
      m.items[0].collectedAt = '2026-02-30T00:00:00.000Z';
    },
  ],
]) {
  test(`rejects ${name}`, () => {
    assert.deepEqual(assessHandoff(changedManifest(change)).issues, [
      { code: 'INVALID_MANIFEST' },
    ]);
  });
}

test('rejects malformed JSON and invalid UTF-8 after pin verification', () => {
  for (const bytes of [new TextEncoder().encode('{'), Uint8Array.of(0xff)]) {
    assert.deepEqual(assessHandoff(changedManifest(() => {}, bytes)).issues, [
      { code: 'INVALID_MANIFEST' },
    ]);
  }
});

test('custody records fail closed on invalid sequence, unknown items and invalid timestamps', () => {
  for (const change of [
    (f) => {
      f.custody.events[0].sequence = 2;
    },
    (f) => {
      f.custody.events[0].itemId = 'unknown-item';
    },
    (f) => {
      f.custody.events[0].at = 'yesterday';
    },
    (f) => {
      f.custody.events[0].purpose = '';
    },
    (f) => {
      f.custody.caseId = 'OTHER-CASE';
    },
    (f) => {
      f.custody.events = null;
    },
    (f) => {
      f.custody.events = Array(257).fill(f.custody.events[0]);
    },
    (f) => {
      f.receiver = 'different-reviewer';
    },
  ]) {
    const input = cloneFixture(fixture);
    change(input);
    const result = assessHandoff(input);
    assert.equal(result.status, 'HOLD');
    assert.equal(result.checks.custody, 'fail');
  }
});

test('invalid input and file sets cannot produce a ready assessment', () => {
  assert.equal(assessHandoff().status, 'HOLD');
  for (const files of [
    null,
    new Map([['../outside', new Uint8Array()]]),
    new Map([['file.txt', 'text']]),
  ]) {
    assert.equal(assessHandoff({ ...fixture, files }).status, 'HOLD');
  }
  const short = cloneFixture(fixture);
  short.files.set(
    'service-log.txt',
    short.files.get('service-log.txt').subarray(1)
  );
  assert.deepEqual(
    assessHandoff(short).issues.map((issue) => issue.code),
    ['BYTE_LENGTH_MISMATCH', 'DIGEST_MISMATCH']
  );
});
