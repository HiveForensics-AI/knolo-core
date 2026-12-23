// A quote is safe iff every possible one-to-one matching has the same total.
// Even then, the matching need not be unique. This never records a return.
export function amounts(paid, labels, returned = []) {
  const ids = Object.keys(paid);
  if (ids.length < 1 || ids.length > 6)
    throw new RangeError('Expected 1–6 units');
  let total = 0;
  for (const id of ids) {
    if (
      !/^[A-Z][0-9]$/.test(id) ||
      !Number.isSafeInteger(paid[id]) ||
      paid[id] < 0
    ) {
      throw new TypeError(
        'Expected a unit code and non-negative integer cents'
      );
    }
    total += paid[id];
  }
  if (!Number.isSafeInteger(total)) throw new RangeError('Unsafe sale total');
  if (
    !Array.isArray(labels) ||
    !labels.length ||
    !Array.from(labels).every(
      (s) => typeof s === 'string' && /^[A-Z?][0-9?]$/.test(s)
    )
  ) {
    throw new TypeError('Expected a label like A1, A?, ?1 or ?? for each item');
  }
  if (
    !Array.isArray(returned) ||
    new Set(returned).size !== returned.length ||
    !Array.from(returned).every((id) => ids.includes(id))
  ) {
    throw new TypeError('Expected distinct prior returns from this sale');
  }

  const totals = new Set();
  function match(index, available, cents) {
    if (index === labels.length) {
      totals.add(cents);
      return;
    }
    const [letter, digit] = labels[index];
    for (const id of available) {
      if (letter !== '?' && letter !== id[0]) continue;
      if (digit !== '?' && digit !== id[1]) continue;
      match(
        index + 1,
        available.filter((other) => other !== id),
        cents + paid[id]
      );
    }
  }

  // At most 6! complete matches. Removing the chosen unit prevents reuse.
  const available = ids.filter((id) => !returned.includes(id));
  if (labels.length <= available.length) match(0, available, 0);
  return [...totals].sort((a, b) => a - b);
}
