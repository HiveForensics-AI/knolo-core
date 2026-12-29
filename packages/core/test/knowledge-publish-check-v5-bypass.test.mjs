import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import {
  checkKnowledgePublishV5,
  createKnowledgeImageV5,
  matchKnowledgePublishSecretsV5,
} from '../dist/index.js';

const encoder = new TextEncoder();

function buildChunkImage({
  body = 'source: skills/guide/SKILL.md\nlocator: lines 1-1\n\nClean text.',
  actor = 'knolo-box',
  meta = {
    scope: 'skills',
    path: 'skills/guide/SKILL.md',
    locator: 'lines 1-1',
  },
} = {}) {
  return createKnowledgeImageV5({
    actor,
    objects: [
      {
        kind: 'chunk',
        bytes: encoder.encode(body),
        meta,
      },
    ],
  });
}

test('matchKnowledgePublishSecretsV5 rejects non-strings and catches control-separated secrets including form feed', () => {
  for (const bad of [null, undefined, 42, {}, [], new Uint8Array([65])]) {
    assert.throws(
      () => matchKnowledgePublishSecretsV5(bad),
      /must be a string/i
    );
  }
  assert.deepEqual(
    matchKnowledgePublishSecretsV5('Notes\u0000API_KEY=synthetic1234'),
    ['env-secret']
  );
  assert.deepEqual(
    matchKnowledgePublishSecretsV5('Notes\u000cAPI_KEY=synthetic1234'),
    ['env-secret']
  );
});

test('checkKnowledgePublishV5 catches control-separated secrets inside chunks and chunk metadata keys', () => {
  const nulChunk = checkKnowledgePublishV5(
    buildChunkImage({
      body: 'source: skills/guide/SKILL.md\nlocator: lines 1-1\n\nNotes\u0000API_KEY=synthetic1234',
    }).bytes,
    { license: 'Apache-2.0' }
  );
  assert.equal(nulChunk.ok, false);
  assert.equal(
    nulChunk.findings.some(
      (f) => f.code === 'secret' && f.detail === 'matched env-secret'
    ),
    true
  );

  const ffChunk = checkKnowledgePublishV5(
    buildChunkImage({
      body: 'source: skills/guide/SKILL.md\nlocator: lines 1-1\n\nNotes\u000cAPI_KEY=synthetic1234',
    }).bytes,
    { license: 'Apache-2.0' }
  );
  assert.equal(ffChunk.ok, false);
  assert.equal(
    ffChunk.findings.some(
      (f) => f.code === 'secret' && f.detail === 'matched env-secret'
    ),
    true
  );

  const secretKey = checkKnowledgePublishV5(
    buildChunkImage({
      meta: {
        scope: 'skills',
        path: 'skills/guide/SKILL.md',
        'API_KEY=syntheticKey1234': 'ok',
      },
    }).bytes,
    { license: 'Apache-2.0' }
  );
  assert.equal(secretKey.ok, false);
  assert.equal(
    secretKey.findings.some((f) => f.code === 'secret'),
    true
  );

  const homeKeyAndControl = checkKnowledgePublishV5(
    buildChunkImage({
      meta: {
        scope: 'skills',
        path: 'skills/guide/SKILL.md',
        'prefix\u0000/Users/alice/private.md': 'ok',
        'contact@example.com': 'ok',
      },
    }).bytes,
    { license: 'Apache-2.0' }
  );
  assert.equal(homeKeyAndControl.ok, false);
  assert.equal(
    homeKeyAndControl.findings.some((f) => f.code === 'home-path'),
    true
  );
  assert.equal(
    homeKeyAndControl.findings.some((f) => f.code === 'email'),
    true
  );
});

test('checkKnowledgePublishV5 inspects CRLF citation headers for home paths, emails, and relative paths', () => {
  const crlfHome = checkKnowledgePublishV5(
    buildChunkImage({
      body: 'source: /Users/alice/secret.md\r\nlocator: lines 1-1\r\n\r\nClean body.',
    }).bytes,
    { license: 'Apache-2.0' }
  );
  assert.equal(crlfHome.ok, false);
  assert.equal(
    crlfHome.findings.some((f) => f.code === 'path'),
    true
  );
  assert.equal(
    crlfHome.findings.some((f) => f.code === 'home-path'),
    true
  );

  const crlfEmail = checkKnowledgePublishV5(
    buildChunkImage({
      body: 'source: skills/ada@example.com/SKILL.md\r\nlocator: lines 1-1\r\n\r\nClean body.',
    }).bytes,
    { license: 'Apache-2.0' }
  );
  assert.equal(crlfEmail.ok, false);
  assert.equal(
    crlfEmail.findings.some((f) => f.code === 'email'),
    true
  );
});

test('checkKnowledgePublishV5 rejects drive-relative, empty, padded, and control-char chunk paths', () => {
  const badPaths = [
    'C:relative/secret.md',
    ' skills/guide/SKILL.md',
    'skills/guide/SKILL.md ',
    'skills/guide\u0000/SKILL.md',
    'skills/guide\n/SKILL.md',
    '',
  ];
  for (const badPath of badPaths) {
    const report = checkKnowledgePublishV5(
      buildChunkImage({
        actor: 'knolo-migration',
        body: 'Plain clean body.',
        meta: { scope: 'skills', path: badPath },
      }).bytes,
      { license: 'Apache-2.0' }
    );
    assert.equal(report.ok, false, JSON.stringify(badPath));
    assert.equal(
      report.findings.some((f) => f.code === 'path'),
      true,
      JSON.stringify(badPath)
    );
  }
});

test('checkKnowledgePublishV5 validates binary input, rejects non-binary/detached inputs, and accepts cross-realm/SharedArrayBuffer', () => {
  for (const bad of [
    null,
    undefined,
    1024 * 1024,
    'not-bytes',
    {},
    [1, 2, 3],
    new Uint16Array(8),
    new DataView(new ArrayBuffer(8)),
    {
      [Symbol.toStringTag]: 'Uint8Array',
      buffer: new ArrayBuffer(4),
      byteOffset: 0,
      byteLength: 4,
    },
  ]) {
    assert.throws(
      () => checkKnowledgePublishV5(bad, { license: 'Apache-2.0' }),
      /Uint8Array or ArrayBuffer/i
    );
  }

  const built = buildChunkImage();
  const detachedBuf = built.bytes.slice().buffer;
  const detachedView = new Uint8Array(detachedBuf);
  structuredClone(detachedBuf, { transfer: [detachedBuf] });
  assert.throws(
    () => checkKnowledgePublishV5(detachedBuf, { license: 'Apache-2.0' }),
    /detached/i
  );
  assert.throws(
    () => checkKnowledgePublishV5(detachedView, { license: 'Apache-2.0' }),
    /detached/i
  );

  // Cross-realm Uint8Array & ArrayBuffer
  const foreignU8 = vm.runInNewContext('new Uint8Array(src)', {
    src: built.bytes,
  });
  const foreignReport = checkKnowledgePublishV5(foreignU8, {
    license: 'Apache-2.0',
  });
  assert.equal(foreignReport.ok, true);

  const foreignAb = vm.runInNewContext('new Uint8Array(src).buffer', {
    src: built.bytes,
  });
  const foreignAbReport = checkKnowledgePublishV5(foreignAb, {
    license: 'Apache-2.0',
  });
  assert.equal(foreignAbReport.ok, true);

  // SharedArrayBuffer
  const sab = new SharedArrayBuffer(built.bytes.byteLength);
  new Uint8Array(sab).set(built.bytes);
  const sabReport = checkKnowledgePublishV5(sab, { license: 'Apache-2.0' });
  assert.equal(sabReport.ok, true);
});

test('checkKnowledgePublishV5 catches Windows lowercase, backslash-tilde, and extended-length home paths in headers', () => {
  const homeVariants = [
    'c:\\users\\alice\\notes.md',
    'C:/USERS/alice/notes.md',
    '~\\Documents\\notes.md',
    '\\\\?\\C:\\Users\\alice\\notes.md',
    '\\\\.\\c:\\users\\alice\\notes.md',
  ];
  for (const variant of homeVariants) {
    const headerReport = checkKnowledgePublishV5(
      buildChunkImage({
        body: `source: ${variant}\nlocator: lines 1-1\n\nClean body.`,
      }).bytes,
      { license: 'Apache-2.0' }
    );
    assert.equal(headerReport.ok, false, variant);
    assert.equal(
      headerReport.findings.some((f) => f.code === 'home-path'),
      true,
      `expected home-path finding for ${variant}`
    );
    assert.equal(
      headerReport.findings.some((f) => f.code === 'path'),
      true,
      `expected path finding for ${variant}`
    );

    const metaReport = checkKnowledgePublishV5(
      buildChunkImage({
        meta: {
          scope: 'skills',
          path: 'skills/guide/SKILL.md',
          origin: variant,
        },
      }).bytes,
      { license: 'Apache-2.0' }
    );
    assert.equal(metaReport.ok, false, `meta ${variant}`);
    assert.equal(
      metaReport.findings.some((f) => f.code === 'home-path'),
      true,
      `expected meta home-path finding for ${variant}`
    );
  }
});

test('checkKnowledgePublishV5 inspects multi-space, tab-delimited, and duplicate source citation headers', () => {
  const multiSpace = checkKnowledgePublishV5(
    buildChunkImage({
      body: 'source:  /Users/alice/secret.md\nlocator: lines 1-1\n\nClean body.',
    }).bytes,
    { license: 'Apache-2.0' }
  );
  assert.equal(multiSpace.ok, false);
  assert.equal(
    multiSpace.findings.some((f) => f.code === 'home-path'),
    true
  );
  assert.equal(
    multiSpace.findings.some((f) => f.code === 'path'),
    true
  );

  const tabSeparated = checkKnowledgePublishV5(
    buildChunkImage({
      body: 'source:\tada@example.com/secret.md\nlocator:\tlines 1-1\n\nClean body.',
    }).bytes,
    { license: 'Apache-2.0' }
  );
  assert.equal(tabSeparated.ok, false);
  assert.equal(
    tabSeparated.findings.some((f) => f.code === 'email'),
    true
  );

  const duplicateSource = checkKnowledgePublishV5(
    buildChunkImage({
      body: 'source: skills/guide/SKILL.md\nsource: ../escape/secret.md\nlocator: lines 1-1\n\nClean body.',
    }).bytes,
    { license: 'Apache-2.0' }
  );
  assert.equal(duplicateSource.ok, false);
  assert.equal(
    duplicateSource.findings.some(
      (f) => f.code === 'path' && f.path === '../escape/secret.md'
    ),
    true
  );
});
