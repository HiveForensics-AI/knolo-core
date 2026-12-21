// Page labels are one-based source indices. null denotes a blank panel.
export function readRule(passage) {
  const lines = passage
    .split(/\r?\n/)
    .filter((line) => line.startsWith('Padding rule '));
  if (lines.length !== 1) throw new Error('Expected exactly one padding rule');
  if (lines[0] === 'Padding rule `keep-cover`') return 'keep-cover';
  if (lines[0] === 'Padding rule `append`') return 'append';
  throw new Error('Unknown padding rule');
}

function checkJob({ pages, binding, padding }) {
  if (!Number.isInteger(pages) || pages < 4 || pages > 64) {
    throw new RangeError('This example takes 4 to 64 source pages');
  }
  if (!['left', 'right'].includes(binding))
    throw new Error('Specify left or right binding');
  if (!['append', 'keep-cover'].includes(padding))
    throw new Error('Specify a padding rule');
}

export function impose(job) {
  checkJob(job);
  const { pages, binding, padding } = job;
  const count = 4 * Math.ceil(pages / 4);
  function page(slot) {
    if (padding === 'keep-cover') {
      if (slot === count) return pages;
      if (slot >= pages) return null;
    }
    return slot <= pages ? slot : null;
  }
  function face(left, right) {
    const pair = [page(left), page(right)];
    return binding === 'left' ? pair : pair.reverse();
  }
  const sheets = [];
  for (let low = 1, high = count; low < high; low += 2, high -= 2) {
    sheets.push({ front: face(high, low), back: face(low + 1, high - 1) });
  }
  return sheets;
}

// Walk the folded stack independently of the arithmetic that generated it.
// Checking a permutation alone accepts both the wrong binding and a blank cover.
export function proof(job, sheets) {
  checkJob(job);
  const { pages, binding, padding } = job;
  const left = binding === 'left' ? 0 : 1;
  const right = 1 - left;
  const reading = [];
  for (const { front, back } of sheets) {
    if (
      ![front, back].every((side) => Array.isArray(side) && side.length === 2)
    ) {
      throw new Error('Expected two panels per face');
    }
    reading.push(front[right], back[left]);
  }
  for (const { front, back } of [...sheets].reverse()) {
    reading.push(back[right], front[left]);
  }
  const expected = Array.from({ length: pages }, (_, i) => i + 1);
  while (expected.length % 4) {
    expected.splice(padding === 'append' ? expected.length : -1, 0, null);
  }
  if (reading.length !== expected.length)
    throw new Error('Incorrect sheet count');
  const error = reading.findIndex((value, i) => value !== expected[i]);
  if (error !== -1)
    throw new Error(`Unexpected panel at reading slot ${error + 1}`);
  return reading;
}
