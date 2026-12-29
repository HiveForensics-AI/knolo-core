import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import {
  createKnowledgeExchangeOfferV1,
  createKnowledgeImageV5,
  describeKnowledgeExchangeArtifactV1,
} from '../dist/index.js';

function reparent(value, proto, props) {
  Object.setPrototypeOf(value, proto);
  return Object.assign(value, props);
}

test('createKnowledgeExchangeOfferV1 rejects prototype-stripped exotic built-ins and revoked proxies', () => {
  const imageBytes = createKnowledgeImageV5({
    objects: [
      { kind: 'metadata', bytes: new TextEncoder().encode('exotic'), meta: {} },
    ],
  }).bytes;
  const described = describeKnowledgeExchangeArtifactV1(imageBytes);
  const validDraft = {
    sender: 'agent-a',
    recipient: 'agent-b',
    artifactKind: 'knowledge-image',
    sha256: described.sha256,
    stateRoot: described.stateRoot,
    bytesLength: described.bytesLength,
    issuedAt: 10,
    expiresAt: 100,
    algorithm: 'Ed25519',
  };
  const revoked = Proxy.revocable({ ...validDraft }, {});
  revoked.revoke();

  const exotics = [
    reparent(new WeakRef({}), Object.prototype, validDraft),
    reparent(new WeakRef({}), null, validDraft),
    reparent(new FinalizationRegistry(() => {}), null, validDraft),
    reparent(new Map(), Object.prototype, validDraft),
    reparent(new Date(), null, validDraft),
    reparent(Promise.resolve(), null, validDraft),
    reparent(Object(Symbol('s')), null, validDraft),
    reparent(Object(1n), null, validDraft),
    Object.assign(
      vm.runInNewContext('Object.setPrototypeOf(new WeakRef({}), null)'),
      validDraft
    ),
    revoked.proxy,
  ];
  for (const exotic of exotics) {
    assert.throws(
      () => createKnowledgeExchangeOfferV1(exotic),
      /Malformed V5 exchange offer/i
    );
  }
});
