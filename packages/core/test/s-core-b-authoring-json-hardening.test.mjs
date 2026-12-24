import assert from 'node:assert/strict';
import test from 'node:test';
import { parseJsonText } from '../dist/experimental/kar/authoring/json.js';

function attachLimits(target) {
  target.maxSourceBytes = 1024;
  target.maxDepth = 8;
  return target;
}

test('parseJsonText rejects prototype-stripped exotic built-ins, spoofed toStringTag, and arguments as limits', () => {
  const strippedError = attachLimits(
    Object.setPrototypeOf(new Error('x'), null)
  );

  const tagSpoofedError = attachLimits(
    Object.setPrototypeOf(new Error('x'), null)
  );
  Object.defineProperty(tagSpoofedError, Symbol.toStringTag, {
    value: 'Object',
  });

  const protoTagSpoofedError = attachLimits(
    Object.setPrototypeOf(
      new Error('x'),
      Object.create(null, { [Symbol.toStringTag]: { value: 'Object' } })
    )
  );

  const argsObj = attachLimits(
    (function () {
      return arguments;
    })()
  );

  const exoticLimits = [
    strippedError,
    tagSpoofedError,
    protoTagSpoofedError,
    argsObj,
    attachLimits(Object.setPrototypeOf(new Date(), null)),
    attachLimits(Object.setPrototypeOf(new Map(), null)),
    attachLimits(Object.setPrototypeOf(new Set(), null)),
    attachLimits(Object.setPrototypeOf(Promise.resolve(), null)),
    attachLimits(Object.setPrototypeOf(new WeakRef({}), null)),
    attachLimits(Object.setPrototypeOf(new RegExp('a'), null)),
    attachLimits(Object.setPrototypeOf(new Number(1), null)),
  ];

  for (const badLimits of exoticLimits) {
    const res = parseJsonText('{"a":1}', badLimits);
    assert.equal(res.ok, false);
    assert.equal(res.diagnostics[0].code, 'CEG_LIMIT_EXCEEDED');
  }
});

test('parseJsonText rejects custom null-parent limits, accepts null-prototype limits, and invokes getters via Reflect.apply', () => {
  const customNullParent = Object.assign(Object.create(Object.create(null)), {
    maxSourceBytes: 1024,
    maxDepth: 8,
  });
  assert.equal(parseJsonText('{"ok":true}', customNullParent).ok, false);
  const nullProtoLimits = Object.assign(Object.create(null), {
    maxSourceBytes: 1024,
    maxDepth: 8,
  });
  const res = parseJsonText('{"ok":true}', nullProtoLimits);
  assert.equal(res.ok, true);
  assert.deepEqual(res.value, { ok: true });

  // Custom .call property on a limit getter must NOT hijack invocation.
  let realGetterCalls = 0;
  let spoofCallInvoked = 0;
  const getter = function () {
    realGetterCalls += 1;
    return 1024;
  };
  getter.call = function () {
    spoofCallInvoked += 1;
    return 999999;
  };
  const limits = { maxDepth: 8 };
  Object.defineProperty(limits, 'maxSourceBytes', {
    enumerable: true,
    get: getter,
  });
  const ok = parseJsonText('{"ok":1}', limits);
  assert.equal(ok.ok, true);
  assert.equal(realGetterCalls, 1);
  assert.equal(spoofCallInvoked, 0);

  // Reject -0 and inherited limit fields without mutating Object.prototype.
  assert.equal(
    parseJsonText('{"ok":1}', { maxSourceBytes: -0, maxDepth: 8 }).ok,
    false
  );
  const inherited = Object.create({ maxSourceBytes: 1024, maxDepth: 8 });
  assert.equal(parseJsonText('{"ok":1}', inherited).ok, false);
});
