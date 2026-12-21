import assert from 'node:assert/strict';
import { setImmediate as flush } from 'node:timers/promises';
import test from 'node:test';
import { bindCheck } from './check.mjs';

function fixture() {
  const bundle = new EventTarget();
  const image = new EventTarget();
  const check = new EventTarget();
  const out = { textContent: '' };
  const calls = [];
  bundle.files = [{ text: async () => '{"id":"A"}' }];
  image.files = [{ arrayBuffer: async () => Uint8Array.of(42).buffer }];
  bindCheck({ bundle, image, check, out }, (receipt, bytes) => {
    calls.push([receipt, bytes]);
    return { id: receipt.id, byte: bytes[0] };
  });
  return { bundle, image, out, calls, run: () => check.dispatchEvent(new Event('click')) };
}

test('passes the parsed bundle and image bytes through and formats the report', async () => {
  const f = fixture();
  f.run();
  await flush();
  assert.deepEqual(f.calls, [[{ id: 'A' }, Uint8Array.of(42)]]);
  assert.equal(f.out.textContent, JSON.stringify({ id: 'A', byte: 42 }, null, 2));
});

for (const input of ['bundle', 'image']) {
  test('clears old output on change of ' + input, async () => {
    const f = fixture();
    f.run();
    await flush();
    assert.ok(f.out.textContent);
    f[input].files = [];
    f[input].dispatchEvent(new Event('change'));
    assert.equal(f.out.textContent, '');
    f.run();
    assert.equal(f.out.textContent, 'Choose a bundle and an image.');
  });
}

for (const stage of ['text', 'arrayBuffer']) {
  for (const fails of [false, true]) {
    test('ignores late ' + stage + (fails ? ' failure' : ' success'), async () => {
      const f = fixture();
      const file = stage === 'text' ? f.bundle.files[0] : f.image.files[0];
      const original = file[stage];
      let release;
      file[stage] = () => new Promise((resolve, reject) => {
        release = () => fails ? reject(new Error('old')) : resolve(original());
      });
      f.run();
      await flush();
      file[stage] = original;
      f.bundle.files = [{ text: async () => '{"id":"B"}' }];
      f.bundle.dispatchEvent(new Event('change'));
      f.run();
      await flush();
      release();
      await flush();
      assert.equal(JSON.parse(f.out.textContent).id, 'B');
      assert.equal(f.calls.length, 1);
    });
  }
}

test('a second click supersedes a pending read without a selection change', async () => {
  const f = fixture();
  let release;
  f.bundle.files[0].text = () => new Promise(resolve => { release = resolve; });
  f.run();
  f.bundle.files[0].text = async () => '{"id":"retry"}';
  f.run();
  await flush();
  release('{"id":"stale"}');
  await flush();
  assert.equal(JSON.parse(f.out.textContent).id, 'retry');
  assert.equal(f.calls.length, 1);
});

test('an invalid current bundle reports an error without reading the image', async () => {
  const f = fixture();
  let reads = 0;
  f.bundle.files[0].text = async () => '{';
  f.image.files[0].arrayBuffer = () => { reads++; };
  f.run();
  await flush();
  assert.match(f.out.textContent, /JSON/i);
  assert.equal(reads, 0);
  assert.equal(f.calls.length, 0);
});
