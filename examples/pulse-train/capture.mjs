// Integer ticks. See README.md for the finite capture and edge convention.
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

function gcd(a, b) {
  while (b) [a, b] = [b, a % b];
  return a;
}

function inRange(value, low, high, name) {
  if (!Number.isSafeInteger(value) || value < low || value > high) {
    throw new RangeError(`${name} must be an integer from ${low} to ${high}`);
  }
}

export function capture(sample, period, width, phase, pulses) {
  inRange(sample, 1, 1_000_000, 'sample interval');
  inRange(period, 2, 1_000_000, 'pulse period');
  inRange(width, 1, period - 1, 'high width');
  inRange(phase, 0, sample - 1, 'phase');
  inRange(pulses, 1, 1_000_000_000, 'pulses');

  const cycle = sample / gcd(sample, period);
  let seen = 0;
  let runs = 0;
  // For narrow pulses, one arc on the phase circle identifies every clock
  // offset that sees a pulse. Count these arcs with a difference array.
  const changes = width < sample ? new Int32Array(sample + 1) : null;
  for (let i = 0; i < Math.min(cycle, pulses); i++) {
    const copies = 1 + Math.floor((pulses - 1 - i) / cycle);
    const start = (i * period) % sample;
    const delay = (phase + sample - start) % sample;
    if (delay < width) {
      seen += copies;
      // Only the first sample inside a pulse can start a new run.
      // Check its predecessor even if it was several pulse periods ago.
      const previous = (((delay - sample) % period) + period) % period;
      if (previous >= width) runs += copies;
      else if (i * period + delay < sample) runs++; // capture opens high
    }
    if (changes) {
      changes[start] += copies;
      const end = start + width;
      if (end > sample) changes[0] += copies;
      changes[end > sample ? end - sample : end] -= copies;
    }
  }

  let minSeen = pulses;
  let maxSeen = changes ? 0 : pulses;
  let blindOffsets = 0;
  let firstBlind = null;
  if (changes) {
    let hits = 0;
    for (let offset = 0; offset < sample; offset++) {
      hits += changes[offset];
      minSeen = Math.min(minSeen, hits);
      maxSeen = Math.max(maxSeen, hits);
      if (!hits) {
        blindOffsets++;
        firstBlind ??= offset;
      }
    }
  }

  return {
    seen,
    missed: pulses - seen,
    runs,
    cycle,
    minSeen,
    maxSeen,
    blindOffsets,
    firstBlind,
  };
}

if (
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  const args = process.argv.slice(2);
  try {
    if (args.length !== 5 || !args.every((s) => /^\d+$/u.test(s))) {
      throw new Error(
        'Usage: node capture.mjs SAMPLE PERIOD WIDTH PHASE PULSES'
      );
    }
    console.log(JSON.stringify(capture(...args.map(Number))));
  } catch (err) {
    console.error(err.message);
    process.exitCode = 2;
  }
}
