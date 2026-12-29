// Synthetic demonstration. Monetary values are integer minor units.
export function reconcile(rows, { currency, allowRefunds = false } = {}) {
  if (!Array.isArray(rows) || !['INR', 'USD', 'EUR'].includes(currency)
      || typeof allowRefunds !== 'boolean') {
    throw new TypeError('Provide rows, an INR/USD/EUR currency and a boolean refund policy');
  }
  const counts = new Map();
  for (const row of rows) {
    const id = typeof row?.line_id === 'string' ? row.line_id.trim() : '';
    if (id) counts.set(id, (counts.get(id) ?? 0) + 1);
  }
  const excluded = [];
  const monthly = new Map();
  const products = new Map();
  let total = 0n;
  let included = 0;
  for (const [index, row] of rows.entries()) {
    const id = typeof row?.line_id === 'string' ? row.line_id.trim() : '';
    const product = typeof row?.product === 'string' ? row.product.trim() : '';
    const date = typeof row?.date === 'string' ? row.date : '';
    const amount = typeof row?.net_sales === 'string' ? row.net_sales : '';
    const validDate = /^\d{4}-\d{2}-\d{2}$/.test(date)
      && !Number.isNaN(Date.parse(date))
      && new Date(date).toISOString().slice(0, 10) === date;
    const money = /^(-?)(\d+)(?:\.(\d{1,2}))?$/.exec(amount);
    let reason = !id ? 'missing ID' : counts.get(id) > 1 ? 'duplicate ID'
      : !product ? 'missing product' : !validDate ? 'invalid date'
      : !money ? 'invalid amount' : null;
    let cents = 0n;
    if (!reason) {
      cents = (BigInt(money[2]) * 100n + BigInt((money[3] ?? '').padEnd(2, '0')))
        * (money[1] ? -1n : 1n);
      if (cents < 0n && !allowRefunds) reason = 'refund policy required';
    }
    if (reason) {
      excluded.push({ sourceRow: index + 1, reason });
      continue;
    }
    included++;
    total += cents;
    const month = date.slice(0, 7);
    monthly.set(month, (monthly.get(month) ?? 0n) + cents);
    products.set(product, (products.get(product) ?? 0n) + cents);
  }
  const serialize = (map) => Object.fromEntries(
    [...map].map(([key, value]) => [key, value.toString()])
  );
  return { currency, included, excluded, totalMinor: total.toString(),
    monthlyMinor: serialize(monthly), productMinor: serialize(products) };
}
