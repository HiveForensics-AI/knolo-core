test('cloneSelector skips meta in the generic key loop (no TOCTOU double read)', () => {
  let calls = 0;
  const selector = { kind: 'text' };
  Object.defineProperty(selector, 'meta', {
    enumerable: true,
    configurable: true,
    get() {
      calls += 1;
      return calls === 1 ? undefined : 'evil';
    },
  });
  const base = createCegSource().build().source;
  const res = addCegEvidence(base, 'e1', selector);
  const e1 = res.source.evidence && res.source.evidence.e1;
  if (e1) {
    assert.notEqual(e1.meta, 'evil');
  }
  assert.equal(calls, 1);
});

test('addCegEvidence rejects non-string aliases without coercing them', () => {
  const base = createCegSource().build().source;
  const revoked = Proxy.revocable({}, {});
  revoked.revoke();
  for (const alias of [revoked.proxy, Object.create(null)]) {
    const res = addCegEvidence(base, alias, {});
    assert.equal(res.diagnostics.length, 1);
    assert.equal(res.diagnostics[0].path, 'evidence');
    assert.equal(
      res.diagnostics[0].message,
      'Evidence alias must be a string.'
    );
    assert.equal(res.source, base);
  }
});

test('CegSourceBuilder.bind rejects a non-string concept instead of falling back to binding.concept', () => {
  const built = createCegSource()
    .bind(undefined, { concept: 'hijacked', evidence: 'e1' })
    .build();
  assert.ok(
    built.diagnostics.some(
      (d) => d.code === 'CEG_SOURCE_INVALID' && d.path === 'bindings'
    )
  );
  assert.equal(built.source.bindings.length, 0);
});

test('mergeCegSources fails closed when a Proxy key vanishes between enumeration and read', () => {
  const vanishing = () => {
    const seen = new Set();
    return new Proxy(
      {},
      {
        ownKeys: () => ['k1'],
        getOwnPropertyDescriptor(_t, key) {
          if (key !== 'k1' || seen.has(key)) return undefined;
          seen.add(key);
          return {
            value: {},
            enumerable: true,
            configurable: true,
            writable: true,
          };
        },
      }
    );
  };
  const res = mergeCegSources([
    { concepts: vanishing(), evidence: vanishing() },
  ]);
  assert.ok(
    res.diagnostics.some(
      (d) => d.severity === 'error' && d.path === 'concepts.k1'
    )
  );
  assert.ok(
    res.diagnostics.some(
      (d) => d.severity === 'error' && d.path === 'evidence.k1'
    )
  );
  assert.equal(Object.keys(res.source.concepts).length, 0);
  assert.equal(Object.keys(res.source.evidence).length, 0);
});
