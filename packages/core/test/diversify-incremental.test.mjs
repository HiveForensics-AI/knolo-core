import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import test from 'node:test';
import { diversifyAndDedupe } from '../dist/quality/diversify.js';
import { jaccard5 } from '../dist/quality/similarity.js';

/** The plain definition: compare every hit with every kept hit in each round. */
function reference(hits, { k, lambda = 0.8, simThreshold = 0.92, sim }) {
  const pool = [...hits].sort(
    (a, b) => b.score - a.score || a.blockId - b.blockId
  );
  const kept = [];
  while (kept.length < k) {
    let best;
    for (const hit of pool) {
      if (kept.includes(hit)) continue;
      const sims = kept.map((other) => sim(hit, other)).filter(Number.isFinite);
      if (sims.some((value) => value >= simThreshold)) continue;
      const mmr = lambda * hit.score - (1 - lambda) * Math.max(0, ...sims);
      if (!best || mmr > best.mmr) best = { hit, mmr };
    }
    if (!best) break;
    kept.push(best.hit);
  }
  return kept;
}

function randomHits(random) {
  const words = ['refund', 'notice', 'cancel', 'Ärger', '환불', 'a', '', '...'];
  const pick = (list) => list[Math.floor(random() * list.length)];
  const texts = Array.from({ length: 12 }, () =>
    Array.from({ length: Math.floor(random() * 9) }, () => pick(words)).join(
      ' '
    )
  );
  return Array.from({ length: 25 }, (_, blockId) => ({
    blockId,
    score: Math.floor(random() * 6) / 4,
    text: random() < 0.7 ? pick(texts) : `${pick(texts)} ${pick(words)}`,
  }));
}

test('diversifyAndDedupe returns the same hits as the plain MMR definition', () => {
  let state = 20261222;
  const random = () => {
    state = (Math.imul(state, 1103515245) + 12345) & 0x7fffffff;
    return state / 0x7fffffff;
  };
  const textSim = (a, b) => jaccard5(a.text, b.text);
  const lengthSim = (a, b) =>
    a.text ? Math.min(a.text.length, b.text.length) / a.text.length : NaN;
  for (let round = 0; round < 300; round += 1) {
    const hits = randomHits(random);
    const options = {
      k: 1 + Math.floor(random() * 25),
      lambda: [0, 0.5, 0.8, 1][round % 4],
      simThreshold: [0.3, 0.92, 2][round % 3],
    };
    assert.deepEqual(
      diversifyAndDedupe(hits, options),
      reference(hits, { ...options, sim: textSim }),
      `text similarity, round ${round}`
    );
    assert.deepEqual(
      diversifyAndDedupe(hits, { ...options, sim: lengthSim }),
      reference(hits, { ...options, sim: lengthSim }),
      `custom similarity, round ${round}`
    );
  }
});

test('diversifyAndDedupe splits each text into 5-grams at most once', () => {
  const url = new URL('../dist/quality/diversify.js', import.meta.url).href;
  // Counting needs a wrapped built-in, so it runs in a process of its own.
  const script = `
    const { normalize } = String.prototype;
    let splits = 0;
    String.prototype.normalize = function (form) {
      splits += 1;
      return Reflect.apply(normalize, this, [form]);
    };
    const { diversifyAndDedupe } = await import(${JSON.stringify(url)});
    // Equal scores: every hit left must be compared with every hit kept.
    const hits = Array.from({ length: 100 }, (_, blockId) => ({
      blockId,
      score: 1,
      text: 'passage ' + blockId + ' of the refund policy',
    }));
    const kept = diversifyAndDedupe(hits, { k: 20 });
    console.log(JSON.stringify({ kept: kept.length, splits }));
  `;
  const child = spawnSync(
    process.execPath,
    ['--input-type=module', '--eval', script],
    { encoding: 'utf8' }
  );
  assert.equal(child.status, 0, child.stderr);
  const { kept, splits } = JSON.parse(child.stdout);
  assert.equal(kept, 20);
  assert.ok(splits <= 100, `${splits} splits of 100 texts`);
});
