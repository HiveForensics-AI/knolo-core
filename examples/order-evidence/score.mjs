// This example's decision rule. Knolo verifies evidence, not this arithmetic.
import assert from 'node:assert/strict';

const caps = [4, 16, 1024];
const metrics = ['average', 'last'];
const header =
  'slots,block,rep,singleA,singleB,singleC,singleD,pairA,pairB,pairC,pairD';
const add = (sum, n) => sum + n;

export function analyze(csv) {
  const [columns, ...lines] = csv.trimEnd().split(/\r?\n/);
  assert.equal(columns, header);
  const observations = new Map();
  for (const raw of lines) {
    const [slots, block, rep, ...times] = raw.split(',').map(Number);
    assert.equal(times.length, 8);
    assert(
      times.every((n) => Number.isSafeInteger(n) && n > 0 && n < 60_000_000)
    );
    const key = [slots, block, rep].join('/');
    assert(!observations.has(key), `duplicate ${key}`);
    observations.set(key, times);
  }
  assert.equal(observations.size, 3 * 12 * 4, 'expected 144 paired waves');
  return caps.flatMap((slots) =>
    metrics.map((metric) => {
      // Integer numerator in us, scaled by four even for the last caller.
      const elapsed = (t) =>
        metric === 'average' ? t.reduce(add, 0) : 4 * Math.max(...t);
      const delta = [];
      for (let b = 1; b <= 12; b++) {
        let sum = 0;
        for (let rep = 0; rep < 4; rep++) {
          const t = observations.get([slots, b, rep].join('/'));
          assert(t, `missing slot/block/repetition ${slots}/${b}/${rep}`);
          sum += elapsed(t.slice(0, 4)) - elapsed(t.slice(4));
        }
        delta.push(sum);
      }
      return { slots, metric, delta };
    })
  );
}

export function decision({ slots, metric, delta }) {
  assert(caps.includes(slots) && metrics.includes(metric));
  assert(delta.length === 12 && delta.every(Number.isSafeInteger));
  const sorted = [...delta].sort((a, b) => a - b);
  // Each numerator includes four repetitions and the four-caller scale.
  const medianMs = Number(((sorted[5] + sorted[6]) / 32000).toFixed(2));
  const passes = delta.filter((n) => n >= 100 * 16000).length;
  return { slots, metric, medianMs, passes, changeOrder: passes === 12 };
}

export function subject({ slots, metric }) {
  return `Second draft, ${slots} slots, the ${metric} caller`;
}

export function card(row) {
  const { metric, delta } = row;
  const scope =
    metric === 'average'
      ? 'the average caller (mean across the four waits)'
      : 'the last caller (max across the four waits)';
  return [
    subject(row) + '.',
    'M5 Ultra, vLLM, Qwen3-0.6B-Base. Four callers each requested four drafts of 64 tokens.',
    'Start all clocks at release. Take the second finish per caller.',
    `For ${scope}, subtract pairs (AABBCCDD twice) from singles (ABCD four times).`,
    'Positive favors pairs. Divide each integer by 16000 for ms per matched block (four waves per policy).',
    'Approve a switch only if all twelve gains are at least 100 ms. Scope limited to this capture.',
    `Gains ${delta.join(' ')}`,
    'Capture https://github.com/yonabeya/lamport/tree/036c8b15239c81cf439d076cef75b1a65f5c5914/experiments/metal_choices/order',
  ].join('\n');
}
