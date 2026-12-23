import assert from 'node:assert/strict';
import test from 'node:test';
import { citationHeader, sliceText } from '../dist/chunk.js';

test('sliceText requires string text and boolean markdown flag', () => {
  assert.throws(() => sliceText(123, false), TypeError);
  assert.throws(() => sliceText('hello', 'yes'), TypeError);
  assert.deepEqual(sliceText('hello\nworld', false), [
    { startLine: 1, endLine: 2, text: 'hello\nworld' },
  ]);
});

test('citationHeader requires plain own input fields and snapshots getters once', () => {
  const strippedErr = Object.assign(
    Object.setPrototypeOf(new Error('x'), null),
    {
      source: 's',
      locator: 'l',
      body: 'b',
    }
  );
  assert.throws(() => citationHeader(strippedErr), TypeError);

  // Custom prototype with non-null grandProto is rejected as non-plain
  const customProto = Object.assign(Object.create({ agent: 'injected' }), {
    source: 'doc.md',
    locator: 'L1-L2',
    body: 'text',
  });
  assert.throws(() => citationHeader(customProto), TypeError);

  // Custom prototype whose parent prototype is null is also rejected, while true null-prototype records remain accepted
  const nullGrandProto = Object.assign(Object.create(null), {
    agent: 'injected',
    when: '2026',
  });
  const inherited = Object.assign(Object.create(nullGrandProto), {
    source: 'doc.md',
    locator: 'L1-L2',
    body: 'text',
  });
  assert.throws(() => citationHeader(inherited), TypeError);

  const nullProtoInput = Object.assign(Object.create(null), {
    source: 'doc.md',
    locator: 'L1-L2',
    body: 'text',
  });
  assert.equal(
    citationHeader(nullProtoInput),
    'source: doc.md\nlocator: L1-L2\n\ntext'
  );

  // Revoked Proxy and prototype-stripped WeakRef/FinalizationRegistry fail closed
  const { proxy: revokedInput, revoke } = Proxy.revocable(
    { source: 'doc.md', locator: 'L1', body: 'text' },
    {}
  );
  revoke();
  assert.throws(() => citationHeader(revokedInput), TypeError);
  assert.throws(
    () =>
      citationHeader(
        Object.assign(Object.setPrototypeOf(new WeakRef({}), null), {
          source: 'doc.md',
          locator: 'L1',
          body: 'text',
        })
      ),
    TypeError
  );
  assert.throws(
    () =>
      citationHeader(
        Object.assign(
          Object.setPrototypeOf(new FinalizationRegistry(() => {}), null),
          { source: 'doc.md', locator: 'L1', body: 'text' }
        )
      ),
    TypeError
  );

  let whenReads = 0;
  const singleRead = {
    source: 'doc.md',
    locator: 'L1',
    get when() {
      whenReads += 1;
      return whenReads === 1 ? '2026-01-01' : 'tampered';
    },
    body: 'ok',
  };
  assert.equal(
    citationHeader(singleRead),
    'source: doc.md\nlocator: L1\nwhen: 2026-01-01\n\nok'
  );
  assert.equal(whenReads, 1);

  assert.throws(
    () => citationHeader({ source: 's', locator: 'l', body: 'b', agent: 42 }),
    TypeError
  );
});
