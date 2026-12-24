import assert from 'node:assert/strict';
import test from 'node:test';
import { createKnowledgeImageV5 } from '../dist/index.js';
import {
  createCompositionRecord,
  verifyCompositionRecord,
} from '../dist/composition/index.js';

const image = createKnowledgeImageV5({
  actor: 'alias-test',
  objects: [
    { kind: 'chunk', bytes: new TextEncoder().encode('refund'), meta: {} },
  ],
});

function create(alias, extra = []) {
  return createCompositionRecord({
    members: [{ alias, kind: 'v5-image', bytes: image.bytes }, ...extra],
  });
}

test('a member called host is told that the name is reserved', () => {
  assert.throws(
    () => create('host'),
    (error) => {
      assert.equal(error.code, 'COMPOSITION_INVALID');
      assert.equal(error.path, 'members.alias');
      assert.match(error.message, /"host".*reserved/);
      assert.doesNotMatch(error.message, /128/);
      return true;
    }
  );
});

test('an alias with a space is told that whitespace is not allowed', () => {
  for (const alias of ['Refund notes', '환불 정책', 'a\tb']) {
    assert.throws(
      () => create(alias),
      (error) =>
        error.code === 'COMPOSITION_INVALID' && /whitespace/.test(error.message)
    );
  }
});

test('an alias keeps its length limit and other names stay valid', () => {
  assert.throws(() => create(''), /1–128 characters/);
  assert.throws(() => create('x'.repeat(129)), /1–128 characters/);
  for (const alias of ['x'.repeat(128), 'Host', 'host-1', '환불-정책']) {
    const { record } = create(alias);
    const report = verifyCompositionRecord(record, {
      members: { [alias]: { bytes: image.bytes } },
    });
    assert.equal(report.ok, true);
  }
});
