// Optional. Read the public order/ capture directory named in README.md.
// Output only release-relative clocks. No prompt bytes or generated text.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

function second(wave) {
  assert.equal(wave.calls.length, 16);
  const clocks = Array.from({ length: 4 }, () => []);
  const seen = new Set();
  for (const call of wave.calls) {
    const [caller, candidate] = call;
    assert([0, 1, 2, 3].includes(caller) && [0, 1, 2, 3].includes(candidate));
    const us = call[7]; // terminal choice, not the final HTTP close
    assert.deepEqual(call.slice(9, 11), [128, 64]);
    assert(Number.isSafeInteger(us) && us > 0);
    clocks[caller].push(us);
    seen.add(`${caller}/${candidate}`);
  }
  assert.equal(seen.size, 16);
  return clocks.map((row) => {
    assert.equal(row.length, 4);
    return row.sort((a, b) => a - b)[1];
  });
}

assert(process.argv[2], 'Pass the order directory');
console.log(
  'slots,block,rep,singleA,singleB,singleC,singleD,pairA,pairB,pairC,pairD'
);
for (const [arm, cap] of [
  ['R', 4],
  ['S', 16],
  ['D', null],
]) {
  for (let block = 1; block <= 12; block++) {
    const name = `${String(block).padStart(2, '0')}-${arm}.json`;
    const run = JSON.parse(readFileSync(join(process.argv[2], name), 'utf8'));
    assert.equal(run.arm, arm);
    assert.equal(run.block, block);
    assert.equal(run.server.requested_cap, cap);
    assert.equal(run.server.model, 'Qwen3-0.6B-Base');
    assert.equal(run.server.loaded, true);
    assert.equal(run.server.errors, 0);
    assert.equal(run.waves.length, 20);
    for (let rep = 0; rep < 4; rep++) {
      const row = [cap ?? 1024, block, rep];
      const signature = (wave) =>
        wave.calls.map((call) => JSON.stringify(call.slice(0, 4))).sort();
      let inputs;
      for (const method of ['single', 'pair']) {
        const hits = run.waves.filter(
          (w) => w.rep === rep && w.method === method
        );
        assert.equal(hits.length, 1);
        const wave = hits[0];
        const ids = wave.calls.map((call) => call[0]);
        const letters = [...new Set(ids)];
        const order = ids.map((id) => 'ABCD'[letters.indexOf(id)]).join('');
        assert.equal(
          order,
          method === 'single' ? 'ABCD'.repeat(4) : 'AABBCCDD'.repeat(2)
        );
        inputs ??= signature(wave);
        assert.deepEqual(signature(wave), inputs);
        row.push(...second(wave));
      }
      console.log(row.join(','));
    }
  }
}
