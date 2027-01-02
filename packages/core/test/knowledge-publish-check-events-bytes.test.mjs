import assert from 'node:assert/strict';
import test from 'node:test';
import {
  canonicalCbor,
  checkKnowledgePublishV5,
  createKnowledgeImageV5,
} from '../dist/index.js';

const encoder = new TextEncoder();

function baseChunk(meta = {}) {
  const path = 'skills/guide/SKILL.md';
  return {
    kind: 'chunk',
    bytes: encoder.encode(
      `source: ${path}\nlocator: lines 1-1\n\nClean knowledge content.`
    ),
    meta: {
      scope: 'skills',
      path,
      locator: 'lines 1-1',
      ...meta,
    },
  };
}

function makeEvent({
  actor = 'knolo-box',
  kind = 'upsert',
  target,
  payload,
  provenance = { origin: 'clean-pipeline' },
}) {
  return {
    version: 1,
    parents: [],
    actor,
    actorCounter: 1,
    kind,
    target,
    payload,
    provenance,
  };
}

function check(built) {
  return checkKnowledgePublishV5(built.bytes, { license: 'Apache-2.0' });
}

test('clean image with events, views, and opaque CBOR bytes passes', () => {
  const seed = createKnowledgeImageV5({
    actor: 'knolo-box',
    objects: [baseChunk()],
  });
  const target = seed.objects[0].id;
  const built = createKnowledgeImageV5({
    actor: 'knolo-box',
    views: { 'skills-default': target },
    objects: [
      baseChunk({
        rawDigest: new Uint8Array([0xff, 0xfe, 0x00, 0x80]),
      }),
      {
        kind: 'metadata',
        bytes: canonicalCbor({
          label: 'clean-metadata',
          binary: new Uint8Array([0x80, 0xff, 0xc0, 0xaf]),
        }),
        meta: { scope: 'skills' },
      },
    ],
    events: [
      makeEvent({
        target,
        payload: target,
        provenance: {
          pipeline: 'ci-build',
          signature: new Uint8Array([0xff, 0x00, 0xfe, 0x81]),
        },
      }),
    ],
  });

  const report = check(built);
  assert.equal(report.ok, true);
  assert.equal(report.verified, true);
  assert.equal(report.stateRoot, built.stateRoot);
  assert.equal(report.findings.length, 0);
});

test('secrets, emails, and home paths in event.provenance fail without echoing secret text', () => {
  const seed = createKnowledgeImageV5({
    actor: 'knolo-box',
    objects: [baseChunk()],
  });
  const target = seed.objects[0].id;
  const secret = 'ghp_1234567890abcdefghij9876';

  const withSecret = check(
    createKnowledgeImageV5({
      actor: 'knolo-box',
      objects: [baseChunk()],
      events: [
        makeEvent({
          target,
          payload: target,
          provenance: { nested: { token: secret } },
        }),
      ],
    })
  );
  assert.equal(withSecret.ok, false);
  assert.equal(
    withSecret.findings.some(
      (f) => f.code === 'secret' && f.detail.includes('github-token')
    ),
    true
  );
  assert.equal(JSON.stringify(withSecret).includes(secret), false);

  const withSecretKey = check(
    createKnowledgeImageV5({
      actor: 'knolo-box',
      objects: [baseChunk()],
      events: [
        makeEvent({
          target,
          payload: target,
          provenance: { [secret]: 'ok' },
        }),
      ],
    })
  );
  assert.equal(withSecretKey.ok, false);
  assert.equal(
    withSecretKey.findings.some(
      (f) => f.code === 'secret' && f.detail.includes('github-token')
    ),
    true
  );
  assert.equal(JSON.stringify(withSecretKey).includes(secret), false);

  const withEmail = check(
    createKnowledgeImageV5({
      actor: 'knolo-box',
      objects: [baseChunk()],
      events: [
        makeEvent({
          target,
          payload: target,
          provenance: { author: 'alice@example.com' },
        }),
      ],
    })
  );
  assert.equal(withEmail.ok, false);
  assert.equal(
    withEmail.findings.some((f) => f.code === 'email'),
    true
  );

  const withHomePath = check(
    createKnowledgeImageV5({
      actor: 'knolo-box',
      objects: [baseChunk()],
      events: [
        makeEvent({
          target,
          payload: target,
          provenance: { sourceDir: '/Users/alice/private-repo' },
        }),
      ],
    })
  );
  assert.equal(withHomePath.ok, false);
  assert.equal(
    withHomePath.findings.some((f) => f.code === 'home-path'),
    true
  );
});

test('secrets, emails, and home paths in event.actor and event.kind fail without echoing secrets', () => {
  const seed = createKnowledgeImageV5({
    actor: 'knolo-box',
    objects: [baseChunk()],
  });
  const target = seed.objects[0].id;
  const secret = 'kno_SecretEventActorToken123456';

  const actorSecret = check(
    createKnowledgeImageV5({
      actor: 'knolo-box',
      objects: [baseChunk()],
      events: [
        makeEvent({
          actor: secret,
          target,
          payload: target,
        }),
      ],
    })
  );
  assert.equal(actorSecret.ok, false);
  assert.equal(
    actorSecret.findings.some(
      (f) => f.code === 'secret' && f.detail.includes('hub-token')
    ),
    true
  );
  assert.equal(JSON.stringify(actorSecret).includes(secret), false);

  const actorEmailAndHome = check(
    createKnowledgeImageV5({
      actor: 'knolo-box',
      objects: [baseChunk()],
      events: [
        makeEvent({
          actor: 'dev@example.com',
          kind: '/home/dev/ingest',
          target,
          payload: target,
        }),
      ],
    })
  );
  assert.equal(actorEmailAndHome.ok, false);
  assert.equal(
    actorEmailAndHome.findings.some((f) => f.code === 'email'),
    true
  );
  assert.equal(
    actorEmailAndHome.findings.some((f) => f.code === 'home-path'),
    true
  );
});

test('secrets, emails, and home paths in commit.actor and commit.views keys fail without echoing secrets', () => {
  const seed = createKnowledgeImageV5({
    actor: 'knolo-box',
    objects: [baseChunk()],
  });
  const viewDigest = seed.objects[0].id;
  const secret = 'glpat-abcdefghij1234567890xyz';

  const commitActorSecret = check(
    createKnowledgeImageV5({
      actor: secret,
      objects: [baseChunk()],
    })
  );
  assert.equal(commitActorSecret.ok, false);
  assert.equal(
    commitActorSecret.findings.some(
      (f) => f.code === 'secret' && f.detail.includes('gitlab-token')
    ),
    true
  );
  assert.equal(JSON.stringify(commitActorSecret).includes(secret), false);

  const commitActorEmail = check(
    createKnowledgeImageV5({
      actor: 'builder@example.com',
      objects: [baseChunk()],
    })
  );
  assert.equal(commitActorEmail.ok, false);
  assert.equal(
    commitActorEmail.findings.some((f) => f.code === 'email'),
    true
  );

  const commitViewKey = check(
    createKnowledgeImageV5({
      actor: 'knolo-box',
      views: {
        [`/home/alice/${secret}`]: viewDigest,
      },
      objects: [baseChunk()],
    })
  );
  assert.equal(commitViewKey.ok, false);
  assert.equal(
    commitViewKey.findings.some((f) => f.code === 'home-path'),
    true
  );
  assert.equal(
    commitViewKey.findings.some(
      (f) => f.code === 'secret' && f.detail.includes('gitlab-token')
    ),
    true
  );
  assert.equal(JSON.stringify(commitViewKey).includes(secret), false);
});
