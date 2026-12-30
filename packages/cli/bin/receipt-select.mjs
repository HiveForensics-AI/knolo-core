// One bit per requested byte span. Keep both the replay work and the
// 2^n table bounded even when the input comes from an automated host.
const MAX_SPANS = 12;
const MAX_BUNDLES = 64;
const SPAN = /^(sha256-[a-f0-9]{64}):(0|[1-9][0-9]*):([1-9][0-9]*)$/;

export const selectUsage =
  'knolo receipt select <bundle.json>... --pack <image | publisher/slug@version> --span <objectId:start:end> [--span ...]';

export function parseSelection(args) {
  const files = [];
  const spans = [];
  let pack;
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (!arg.startsWith('-')) {
      files.push(arg);
      continue;
    }
    if (arg !== '--pack' && arg !== '--span') {
      throw new Error('Unknown receipt select option. Usage: ' + selectUsage);
    }
    const value = args[++i];
    if (!value || value.startsWith('--'))
      throw new Error(arg + ' requires a value.');
    if (arg === '--pack') {
      if (pack) throw new Error('Specify --pack only once.');
      if (/^https?:\/\//i.test(value))
        throw new Error('Receipt select does not contact a registry.');
      pack = value;
    } else {
      const match = SPAN.exec(value);
      if (
        !match ||
        !Number.isSafeInteger(+match[3]) ||
        +match[2] >= +match[3]
      ) {
        throw new Error(
          'Expected --span sha256-<64 lowercase hex digits>:start:end with 0 <= start < end in safe integer bytes.'
        );
      }
      spans.push({ objectId: match[1], start: +match[2], end: +match[3] });
    }
  }
  if (!pack || !files.length || !spans.length)
    throw new Error('Usage: ' + selectUsage);
  if (files.length > MAX_BUNDLES || spans.length > MAX_SPANS) {
    throw new Error('Receipt select accepts up to 64 bundles and 12 spans.');
  }
  return { pack, files, spans };
}

// A single returned range must contain the entire request. A hit alone,
// or a pair of adjacent ranges, is insufficient.
export function coverage(spans, returned) {
  let mask = 0;
  for (const [i, span] of spans.entries()) {
    if (
      returned.some(
        (r) =>
          r.objectId === span.objectId &&
          r.start <= span.start &&
          r.end >= span.end
      )
    ) {
      mask |= 1 << i;
    }
  }
  return mask;
}

// dp[mask] is the cheapest suffix selection satisfying all bits in mask.
// Descending masks read the smaller state before it has seen this file.
// On equal count and bytes, prefer the earlier input, visited last.
export function minimumCover(candidates, count) {
  const full = (1 << count) - 1;
  const dp = new Array(full + 1);
  dp[0] = { indices: [], bytes: 0 };
  for (let i = candidates.length - 1; i >= 0; i--) {
    const { mask, bytes } = candidates[i];
    for (let need = full; need > 0; need--) {
      if (!(need & mask)) continue;
      const rest = dp[need & ~mask];
      if (!rest) continue;
      const prev = dp[need];
      const size = rest.indices.length + 1;
      const total = rest.bytes + bytes;
      if (
        !prev ||
        size < prev.indices.length ||
        (size === prev.indices.length && total <= prev.bytes)
      ) {
        dp[need] = { indices: [i, ...rest.indices], bytes: total };
      }
    }
  }
  return dp[full];
}
