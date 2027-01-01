// Fabricated data with the documented query bundle shape.
export function syntheticQueryBundle() {
  const pack = {
    byteSha256: 'a'.repeat(64),
    stateRoot: 'sha256-' + 'b'.repeat(64),
    reference: 'fictional-archive/moon-kites@0.0.0',
  };
  const principal = 'fictional-archive:reader';
  const hit = { objectId: 'sha256-' + 'c'.repeat(64), kind: 'chunk' };
  const planRoot = 'sha256-' + 'd'.repeat(64);
  return {
    version: 'knolo-receipt-bundle-v1',
    type: 'openclaw-knolo-query-v1',
    pack,
    principal,
    policy: {
      version: 1,
      default: 'deny',
      rules: [
        { effect: 'allow', action: 'query', principal, kind: 'chunk' },
        { effect: 'allow', action: 'read', principal, kind: 'chunk' },
      ],
    },
    redacted: null,
    receipt: {
      version: 'openclaw-knolo-query-v1',
      receiptId: 'qr_' + 'e'.repeat(24),
      recordDigest: 'sha256-' + 'f'.repeat(64),
      createdAt: '2001-02-03T04:05:06.000Z',
      imageId: 'moon-kites-fictional-mount',
      byteSha256: pack.byteSha256,
      stateRoot: pack.stateRoot,
      caller: { agentId: 'fictional-agent', sessionId: 'fictional-session' },
      query: 'moon kites',
      match: 'all',
      hitCount: 1,
      durationMs: 5,
      queryResult: {
        version: 1,
        stateRoot: pack.stateRoot,
        plan: {
          version: 1,
          source: 'knowledge-image-v5',
          kind: 'chunk',
          filters: [],
          search: null,
          limit: 5,
          textQuery: {
            mode: 'all',
            rank: 'relevance',
            terms: [
              { text: 'moon', phrase: false },
              { text: 'kites', phrase: false },
            ],
          },
        },
        planRoot,
        hits: [hit],
        resultRoot: 'sha256-' + '1'.repeat(64),
      },
      authorization: {
        version: 1,
        stateRoot: pack.stateRoot,
        policyRoot: 'sha256-' + '2'.repeat(64),
        planRoot,
        principal,
        action: 'query',
        decision: 'allow',
        allowedHits: [hit],
        deniedHits: [],
        authorizationRoot: 'sha256-' + '3'.repeat(64),
      },
      returned: [{ objectId: hit.objectId, start: 0, end: 17 }],
    },
  };
}

// Model the legacy export shape using a fresh synthetic object.
export function syntheticCallerRedactedBundle() {
  const bundle = syntheticQueryBundle();
  delete bundle.receipt.caller;
  delete bundle.receipt.recordDigest;
  bundle.redacted = { caller: true };
  return bundle;
}

// Only presence matters here. These placeholders carry no proof.
export function syntheticCommittedBundle({ redacted = false } = {}) {
  const bundle = syntheticQueryBundle();
  bundle.receipt.callerCommitment = 'fictional-commitment';
  if (redacted) {
    delete bundle.receipt.caller;
    bundle.redacted = { caller: true };
  } else {
    bundle.receipt.callerSalt = 'fictional-salt';
  }
  return bundle;
}

// Keep the envelope versions and field shapes. Vary every other string,
// including nested IDs, terms, filters and values inside array entries.
export function withDifferentValues(bundle) {
  let serial = 0;
  return JSON.parse(
    JSON.stringify(bundle, (key, value) => {
      if (typeof value !== 'string' || key === 'version' || key === 'type') {
        return value;
      }
      if (value === '') return value;
      return 'fictional/café/"private"\\file\n' + ++serial;
    })
  );
}
