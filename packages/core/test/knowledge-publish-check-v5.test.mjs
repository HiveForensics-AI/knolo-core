import assert from 'node:assert/strict';
import test from 'node:test';
import {
  KNOWLEDGE_PUBLISH_SECRET_RULES_V5,
  canonicalCbor,
  checkKnowledgePublishV5,
  createKnowledgeImageV5,
  matchKnowledgePublishSecretsV5,
} from '../dist/index.js';

const encoder = new TextEncoder();

function image({
  text = 'The packguide refund note says annual enterprise refunds stay within 30 days.',
  path = 'skills/refund-notes/SKILL.md',
  scope = 'skills',
  actor = 'knolo-box',
  meta = {},
  header = true,
} = {}) {
  const body = header ? `source: ${path}\nlocator: lines 1-1\n\n${text}` : text;
  return createKnowledgeImageV5({
    actor,
    objects: [
      {
        kind: 'chunk',
        bytes: encoder.encode(body),
        meta: {
          scope,
          ...(path ? { path } : {}),
          locator: 'lines 1-1',
          ...meta,
        },
      },
    ],
  });
}

function check(built, options = {}) {
  return checkKnowledgePublishV5(built.bytes, {
    license: 'Apache-2.0',
    ...options,
  });
}

test('a clean box image passes and names the shareable scope', () => {
  const report = check(image());
  assert.equal(report.ok, true);
  assert.equal(report.verified, true);
  assert.equal(report.chunks, 1);
  assert.deepEqual(report.scopes, ['skills']);
  assert.equal(report.findings.length, 0);
  assert.equal(report.sha256.length, 64);
  assert.match(report.stateRoot, /^sha256-[0-9a-f]{64}$/);
});

test('each widened secret pattern is a finding and the matched text is not copied', () => {
  const secrets = [
    [
      'private-key',
      '-----BEGIN RSA PRIVATE KEY-----\nMIIB\n-----END RSA PRIVATE KEY-----',
    ],
    ['github-token', 'ghp_1234567890abcdefghij'],
    ['github-token', `gho_${'a'.repeat(36)}`],
    ['github-token', `ghs_${'a'.repeat(36)}`],
    ['github-fine-grained-pat', 'github_pat_11AAAAA0123456789'],
    ['aws-access-key', 'AKIAIOSFODNN7EXAMPLE'],
    ['aws-access-key', `ASIA${'IOSFODNN7EXAMPLE'}`],
    ['google-api-key', `AIza${'A'.repeat(35)}`],
    ['slack-token', 'xoxb-1234567890-abcdef'],
    ['stripe-live-key', `sk_live_${'a'.repeat(16)}`],
    ['npm-token', `npm_${'a'.repeat(36)}`],
    ['gitlab-token', `glpat-${'a'.repeat(20)}`],
    ['ai-api-key', `sk-ant-api03-${'a'.repeat(40)}`],
    ['ai-api-key', `sk-proj-${'a'.repeat(40)}`],
    [
      'slack-webhook',
      `https://hooks.slack.com/services/T00000000/B00000000/${'X'.repeat(24)}`,
    ],
    ['bearer-token', `Bearer ${'a'.repeat(24)}`],
    ['hub-token', 'kno_PublishToken012345678901234567890'],
    ['env-secret', 'API_KEY=abcd1234'],
    ['env-secret', 'OPENAI_API_KEY=abcd1234'],
    ['env-secret', 'export GITHUB_TOKEN=abcd1234'],
    ['env-secret', 'DB_PASSWORD=hunter2hunter2'],
    ['env-secret', '  STRIPE_SECRET=abcd1234'],
  ];
  for (const [id, text] of secrets) {
    const report = check(image({ text }));
    assert.equal(report.ok, false, id);
    const finding = report.findings.find(
      (item) => item.detail === `matched ${id}`
    );
    assert.ok(finding, id);
    assert.equal(finding.code, 'secret');
    assert.equal(JSON.stringify(report).includes(text), false, id);
  }
});

test('ordinary key lines and secret words in prose are not findings', () => {
  const report = check(
    image({
      text: 'TITLE=refund\nThe password stays in the vault.\nAPI_KEY is unset.\nMAX_TOKENS=1000\nTOKEN_LIMIT=5\nPASSWORD_MIN_LENGTH=8\nKEYBOARD=us\nSECRETARY=ada\nAPI_KEY=',
    })
  );
  assert.equal(report.ok, true);
  assert.equal(report.findings.length, 0);
});

test('tokenizer and token-count constants in code samples are not secrets', () => {
  const text = [
    '```python',
    'PAD_TOKEN = "<pad>"',
    'UNK_TOKEN = "<unk>"',
    'BOS_TOKEN = "<s>"',
    'EOS_TOKEN = "</s>"',
    'MASK_TOKEN = "[MASK]"',
    '    SEP_TOKEN = "[SEP]"',
    'MAX_TOKEN = 512',
    '```',
  ].join('\n');
  assert.deepEqual(matchKnowledgePublishSecretsV5(text), []);
  const report = check(image({ text }));
  assert.equal(report.ok, true);
  assert.equal(report.findings.length, 0);
  for (const sample of [
    'GITHUB_TOKEN=abc123def456',
    'SLACK_BOT_TOKEN=abc123def456',
    'REFRESH_TOKEN=abc123def456',
    'TOKEN=abc123def456',
  ]) {
    assert.deepEqual(matchKnowledgePublishSecretsV5(sample), ['env-secret'], sample);
  }
});

test('an email or home path in the chunk body is allowed', () => {
  const report = check(
    image({
      text: 'Write to ada@example.com about /home/ada/notes later.',
    })
  );
  assert.equal(report.ok, true);
});

test('an email or home path in a chunk header is refused', () => {
  const emailed = check(
    image({
      path: 'skills/ada@example.com/SKILL.md',
    })
  );
  assert.equal(emailed.ok, false);
  assert.equal(
    emailed.findings.some((finding) => finding.code === 'email'),
    true
  );
  const homed = check(image({ path: '/home/ada/skills/SKILL.md' }));
  assert.equal(homed.ok, false);
  assert.equal(
    homed.findings.some((finding) => finding.code === 'home-path'),
    true
  );
  assert.equal(
    homed.findings.some((finding) => finding.code === 'path'),
    true
  );
});

test('chunk paths must be relative for a box image', () => {
  const parent = check(image({ path: 'skills/../SKILL.md' }));
  assert.equal(parent.ok, false);
  assert.equal(
    parent.findings.some((finding) => finding.code === 'path'),
    true
  );
  const missing = checkKnowledgePublishV5(
    createKnowledgeImageV5({
      actor: 'knolo-box',
      objects: [
        {
          kind: 'chunk',
          bytes: encoder.encode(
            'source: skills/notes/SKILL.md\nlocator: lines 1-1\n\nnote'
          ),
          meta: { scope: 'skills', locator: 'lines 1-1' },
        },
      ],
    }).bytes,
    { license: 'MIT' }
  );
  assert.equal(missing.ok, false);
  assert.equal(
    missing.findings.some(
      (finding) => finding.detail === 'chunk path is missing'
    ),
    true
  );
});

test('a non-box image without a path can still pass', () => {
  const built = createKnowledgeImageV5({
    actor: 'knolo-migration',
    objects: [
      {
        kind: 'chunk',
        bytes: encoder.encode('plain note'),
        meta: {},
      },
    ],
  });
  const report = check(built);
  assert.equal(report.ok, true);
});

test('reports secrets in structured V5 objects without their values', () => {
  const assignment = ['API_KEY', 'synthetic-fixture-value'].join('=');
  const bearer = 'Bearer ' + 'SyntheticFixtureOnly12345';
  const objects = [
    { kind: 'source', bytes: encoder.encode(assignment), meta: {} },
    {
      kind: 'claims',
      bytes: encoder.encode(JSON.stringify({ nodes: [{ label: assignment }] })),
      meta: { encoding: 'json-v4' },
    },
    {
      kind: 'agents',
      bytes: encoder.encode(
        JSON.stringify({ agents: [{ systemPrompt: [assignment] }] })
      ),
      meta: { encoding: 'json-v4' },
    },
    {
      kind: 'metadata',
      bytes: canonicalCbor({ notes: [assignment, bearer] }),
      meta: { notes: [assignment] },
    },
  ];
  const report = check(createKnowledgeImageV5({ objects }));
  assert.equal(report.ok, false);
  assert.equal(report.chunks, 0);
  assert.equal(report.findings.length, objects.length + 1);
  for (const { kind } of objects) {
    const detail = new RegExp(
      `^matched env-secret in ${kind} object sha256-[0-9a-f]{64}$`
    );
    assert.ok(
      report.findings.some(
        (finding) => finding.code === 'secret' && detail.test(finding.detail)
      ),
      kind
    );
  }
  assert.ok(
    report.findings.some((finding) =>
      finding.detail.startsWith('matched bearer-token in metadata object ')
    )
  );
  assert.equal(JSON.stringify(report).includes(assignment), false);
  assert.equal(JSON.stringify(report).includes(bearer), false);
});

test('accepts opaque bytes and clean structured payloads', () => {
  const binary = new Uint8Array([0xff, 0x00, 0x80, 0x02]);
  const report = check(
    createKnowledgeImageV5({
      objects: [
        { kind: 'source', bytes: binary, meta: {} },
        { kind: 'metadata', bytes: binary, meta: {} },
        {
          kind: 'metadata',
          bytes: canonicalCbor({ preview: binary, notes: ['TOKEN_LIMIT=50'] }),
          meta: { scope: 'files' },
        },
        {
          kind: 'agents',
          bytes: encoder.encode(
            JSON.stringify({
              agents: [{ systemPrompt: ['Keep credentials in a vault.'] }],
            })
          ),
          meta: { encoding: 'json-v4' },
        },
      ],
    })
  );
  assert.equal(report.ok, true);
  assert.deepEqual(report.scopes, ['files']);
  assert.deepEqual(report.findings, []);
});

test('CBOR byte strings remain opaque even when their bytes are readable', (t) => {
  const marker = 'readable binary fixture';
  const rule = KNOWLEDGE_PUBLISH_SECRET_RULES_V5.find(
    ({ id }) => id === 'private-key'
  );
  assert.ok(rule);
  t.mock.method(rule.pattern, 'test', (text) => text.includes(marker));

  const input = encoder.encode(marker);
  const text = check(
    createKnowledgeImageV5({
      objects: [{ kind: 'metadata', bytes: input, meta: {} }],
    })
  );
  assert.equal(text.ok, false);

  const binary = check(
    createKnowledgeImageV5({
      objects: [
        { kind: 'metadata', bytes: canonicalCbor(input), meta: {} },
        {
          kind: 'metadata',
          bytes: canonicalCbor({ preview: input }),
          meta: {},
        },
      ],
    })
  );
  assert.equal(binary.ok, true);
  assert.deepEqual(binary.findings, []);
});

test('control characters separate readable UTF-8 text in the publish scan', () => {
  const placeholder = 'synthetic-fixture-value';
  const text = `Notes\u0000API_KEY=${placeholder}`;
  const report = check(
    createKnowledgeImageV5({
      objects: [{ kind: 'source', bytes: encoder.encode(text), meta: {} }],
    })
  );
  assert.equal(report.ok, false);
  assert.match(
    report.findings[0].detail,
    /^matched env-secret in source object /
  );
  assert.equal(JSON.stringify(report).includes(placeholder), false);
});

test('report scopes omit values matched across control separators', () => {
  const placeholder = 'synthetic-fixture-scope';
  const report = check(
    createKnowledgeImageV5({
      objects: [
        {
          kind: 'metadata',
          bytes: canonicalCbor({ notes: 'Ordinary metadata.' }),
          meta: { scope: `files\u0000API_KEY=${placeholder}` },
        },
      ],
    })
  );
  assert.equal(report.ok, false);
  assert.deepEqual(report.scopes, []);
  assert.equal(report.findings.length, 1);
  assert.equal(report.findings[0].scope, undefined);
  assert.match(
    report.findings[0].detail,
    /^matched env-secret in metadata object /
  );
  assert.equal(JSON.stringify(report).includes(placeholder), false);
});

test('recognizes private scopes on objects other than chunks', () => {
  const built = createKnowledgeImageV5({
    objects: [
      {
        kind: 'metadata',
        bytes: canonicalCbor({ notes: 'A synthetic memory note.' }),
        meta: { scope: 'memory' },
      },
    ],
  });
  const refused = check(built, { allowFindings: true });
  assert.equal(refused.ok, false);
  assert.deepEqual(refused.scopes, ['memory']);
  assert.deepEqual(refused.findings, [
    { code: 'private-scope', scope: 'memory', detail: 'private scope memory' },
  ]);
  assert.equal(check(built, { allowPrivate: true }).ok, true);
});

test('a finding omits chunk paths and scopes that match credential rules', () => {
  const marker = 'kno_' + 'SyntheticFixtureOnly12345';
  const report = check(image({ path: `/${marker}/SKILL.md`, scope: marker }));
  assert.equal(report.ok, false);
  assert.deepEqual(
    report.findings.map(({ code }) => code),
    ['path', 'secret']
  );
  assert.equal(JSON.stringify(report).includes(marker), false);
});

test('memory and transcripts need an explicit allow', () => {
  const built = image({ scope: 'memory', path: 'topics/note.md' });
  const refused = check(built);
  assert.equal(refused.ok, false);
  assert.equal(refused.findings[0].code, 'private-scope');
  const allowed = check(built, { allowPrivate: true });
  assert.equal(allowed.ok, true);
  assert.deepEqual(allowed.overrides, ['allow-private']);
  assert.match(allowed.confirmations[0], /Private scopes included: memory/);
  assert.equal(
    allowed.findings.some((finding) => finding.code === 'private-scope'),
    true
  );
});

test('a secret override is recorded and a bad license is not overridden', () => {
  const built = image({ text: 'API_KEY=abcd1234' });
  const overridden = check(built, { allowFindings: true });
  assert.equal(overridden.ok, true);
  assert.deepEqual(overridden.overrides, ['allow-findings']);
  assert.equal(overridden.findings[0].code, 'secret');
  const license = check(image(), {
    license: 'see license',
    allowFindings: true,
  });
  assert.equal(license.ok, false);
  assert.equal(
    license.findings.some((finding) => finding.code === 'license'),
    true
  );
  const expression = check(image(), { license: 'MIT OR Apache-2.0' });
  assert.equal(expression.ok, true);
});

test('publish preserves grouped SPDX expressions without changing the image pin', () => {
  const built = image();
  const pin = check(built);
  for (const license of [
    '(MIT OR Apache-2.0) AND BSD-3-Clause',
    'MIT AND (Apache-2.0 OR (BSD-3-Clause AND Zlib))',
    '( MIT OR Apache-2.0 ) AND (ISC OR Zlib)',
    '(GPL-2.0-only WITH Classpath-exception-2.0 OR MIT) AND Zlib',
  ]) {
    const report = check(built, { license });
    assert.equal(report.ok, true, license);
    assert.equal(report.license, license);
    assert.equal(report.sha256, pin.sha256);
    assert.equal(report.stateRoot, pin.stateRoot);
  }
});

test('malformed SPDX groups still block publish with allowFindings', () => {
  const built = image();
  for (const license of [
    '(MIT OR Apache-2.0',
    'MIT OR Apache-2.0)',
    'MIT AND ()',
    '(MIT OR) AND Zlib',
    '(MIT) (Apache-2.0)',
    '(MIT AND OR Apache-2.0)',
    '(MIT OR GPL-2.0-only) WITH Classpath-exception-2.0',
    'GPL-2.0-only WITH (Classpath-exception-2.0)',
    '(GPL-2.0-only WITH Classpath-exception-2.0 WITH GCC-exception-3.1)',
    '(MIT OR Apache-2.0!)',
    `MIT AND (${'x'.repeat(65)})`,
  ]) {
    const report = check(built, { license, allowFindings: true });
    assert.equal(report.ok, false, license);
    assert.equal(report.findings.length, 1);
    assert.equal(report.findings[0].code, 'license');
  }
});

test('matchKnowledgePublishSecretsV5 matches every shared rule without copying secret text', () => {
  const cases = [
    ['private-key', '-----BEGIN PRIVATE KEY-----'],
    ['github-token', 'ghp_1234567890abcdefghij'],
    ['github-fine-grained-pat', 'github_pat_11AAAAA0123456789'],
    ['aws-access-key', 'AKIAIOSFODNN7EXAMPLE'],
    ['google-api-key', `AIza${'A'.repeat(35)}`],
    ['slack-token', 'xoxb-1234567890-abcdef'],
    ['stripe-live-key', `rk_live_${'b'.repeat(16)}`],
    ['bearer-token', `Bearer ${'a'.repeat(24)}`],
    ['hub-token', 'kno_PublishToken012345678901234567890'],
    ['npm-token', `npm_${'a'.repeat(36)}`],
    ['gitlab-token', `glpat-${'a'.repeat(20)}`],
    ['ai-api-key', `sk-ant-api03-${'a'.repeat(40)}`],
    [
      'slack-webhook',
      `https://hooks.slack.com/services/T00000000/B00000000/${'X'.repeat(24)}`,
    ],
    ['env-secret', 'export DATABASE_URL=postgres://user:pass@localhost/db'],
    ['env-secret', 'OPENAI_API_KEY=abcd1234'],
    ['github-token', `ghs_${'a'.repeat(36)}`],
    ['aws-access-key', `ASIA${'IOSFODNN7EXAMPLE'}`],
  ];
  assert.deepEqual(
    [...new Set(cases.map(([id]) => id))].sort(),
    KNOWLEDGE_PUBLISH_SECRET_RULES_V5.map((rule) => rule.id).sort(),
    'every rule must be covered'
  );
  for (const [expectedId, sample] of cases) {
    assert.deepEqual(matchKnowledgePublishSecretsV5(sample), [expectedId]);
  }
  assert.deepEqual(
    matchKnowledgePublishSecretsV5(
      'TITLE=refund\nThe password stays in the vault.\nAPI_KEY is unset.\nMAX_TOKENS=1000\nTOKEN_LIMIT=5\nPASSWORD_MIN_LENGTH=8\nKEYBOARD=us\nSECRETARY=ada\nAPI_KEY='
    ),
    []
  );
});

test('a damaged image is rejected before a report', () => {
  const built = image();
  const damaged = Uint8Array.from(built.bytes);
  damaged[damaged.length - 1] ^= 0xff;
  assert.throws(() => checkKnowledgePublishV5(damaged, { license: 'MIT' }));
});

test('scans V5 events and commit metadata for secrets without copying matched text', () => {
  const token = 'ghp_1234567890abcdefghij';
  const bearer = `Bearer ${'b'.repeat(24)}`;
  const assignment = 'API_KEY=syntheticEventSecret1234';
  const hubToken = 'kno_SyntheticCommitToken12345678';
  const cleanObject = {
    kind: 'metadata',
    bytes: canonicalCbor({ notes: 'Clean payload.' }),
    meta: { scope: 'files' },
  };
  const zeroDigest = `sha256-${'0'.repeat(64)}`;

  const eventImage = createKnowledgeImageV5({
    actor: 'knolo-box',
    objects: [cleanObject],
    events: [
      {
        version: 1,
        parents: [],
        actor: token,
        actorCounter: 1,
        kind: `ingest.${token}`,
        target: zeroDigest,
        payload: zeroDigest,
        provenance: {
          nested: { note: `prefix\u0000${assignment}` },
          [bearer]: 'ok',
        },
      },
    ],
  });
  const eventReport = check(eventImage);
  assert.equal(eventReport.ok, false);
  const eventId = eventImage.events[0].id;
  const eventSecretDetails = eventReport.findings
    .filter((finding) => finding.code === 'secret')
    .map((finding) => finding.detail)
    .sort();
  assert.deepEqual(eventSecretDetails, [
    `matched bearer-token in event ${eventId}`,
    `matched env-secret in event ${eventId}`,
    `matched github-token in event ${eventId}`,
  ]);
  assert.equal(JSON.stringify(eventReport).includes(token), false);
  assert.equal(JSON.stringify(eventReport).includes(bearer), false);
  assert.equal(JSON.stringify(eventReport).includes(assignment), false);

  const commitImage = createKnowledgeImageV5({
    actor: `ci\u0000${assignment}`,
    objects: [cleanObject],
    events: [],
    views: {
      [`view-${hubToken}`]: zeroDigest,
    },
  });
  const commitReport = check(commitImage);
  assert.equal(commitReport.ok, false);
  assert.deepEqual(
    commitReport.findings
      .filter((finding) => finding.code === 'secret')
      .map((finding) => finding.detail)
      .sort(),
    ['matched env-secret in commit', 'matched hub-token in commit']
  );
  assert.equal(JSON.stringify(commitReport).includes(assignment), false);
  assert.equal(JSON.stringify(commitReport).includes(hubToken), false);

  const overridden = check(commitImage, { allowFindings: true });
  assert.equal(overridden.ok, true);
  assert.deepEqual(overridden.overrides, ['allow-findings']);
  assert.equal(overridden.findings.length, 2);

  const cleanEventAndCommit = check(
    createKnowledgeImageV5({
      actor: 'knolo-box',
      objects: [cleanObject],
      views: { lexical: zeroDigest },
      events: [
        {
          version: 1,
          parents: [],
          actor: 'knolo-box',
          actorCounter: 1,
          kind: 'object.put',
          target: zeroDigest,
          payload: zeroDigest,
          provenance: {
            source: 'skills/guide/SKILL.md',
            opaque: encoder.encode(token),
          },
        },
      ],
    })
  );
  assert.equal(cleanEventAndCommit.ok, true);
  assert.deepEqual(cleanEventAndCommit.findings, []);
});
