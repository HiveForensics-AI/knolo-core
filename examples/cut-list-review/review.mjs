// All arithmetic stays in tenths of a millimetre, including the signed balance.
function tenths(value, zeroAllowed = false) {
  if (typeof value !== 'string' || !/^(0|[1-9]\d{0,8})(?:\.\d)?$/.test(value)) {
    throw new TypeError('Use decimal mm strings with up to 9 whole digits and one decimal place');
  }
  const [whole, fraction = '0'] = value.split('.');
  const n = BigInt(whole + fraction);
  if (n === 0n && !zeroAllowed) throw new RangeError('A dimension must be positive');
  return n;
}

function readRule(mode, text) {
  if (mode !== 'flush' && mode !== 'return') {
    throw new Error('Confirm the end condition before choosing a mode (flush or return)');
  }
  // The host checks the requested mode even when the search returned a confident hit.
  const blocks = [...text.matchAll(/^```json\r?\n([^\r\n]+)\r?\n```\r?$/gm)];
  if (blocks.length !== 1) throw new Error('Expected one rule card');
  const rule = JSON.parse(blocks[0][1]);
  if (rule.mode !== mode) throw new Error('Retrieved rule does not match the requested mode');
  if (mode === 'flush' && rule.cutsAfterLast === 0 && rule.minimumReturnMm === null) {
    return { cutsAfterLast: rule.cutsAfterLast, minimum: null };
  }
  if (mode === 'return' && rule.cutsAfterLast === 1) {
    return { cutsAfterLast: rule.cutsAfterLast, minimum: tenths(rule.minimumReturnMm) };
  }
  throw new Error('Inconsistent end condition on rule card');
}

function formatMm(n) {
  const abs = n < 0n ? -n : n;
  return `${n < 0n ? '-' : ''}${abs / 10n}.${abs % 10n}`;
}

export function review({ mode, stockMm, trimMm, kerfMm, partsMm }, card) {
  const rule = readRule(mode, card);
  if (!Array.isArray(partsMm) || !partsMm.length || !Array.isArray(trimMm) || trimMm.length !== 2) {
    throw new Error('Supply at least one part and both end allowances');
  }
  const usable = tenths(stockMm) - tenths(trimMm[0], true) - tenths(trimMm[1], true);
  let used = 0n;
  for (const part of partsMm) used += tenths(part);
  const separations = partsMm.length - 1 + rule.cutsAfterLast;
  const balance = usable - used - BigInt(separations) * tenths(kerfMm);
  let status;
  if (balance < 0n) status = 'short';
  else if (rule.minimum === null) status = balance === 0n ? 'exact' : 'surplus';
  else status = balance >= rule.minimum ? 'returnable' : 'scrap';
  const missing = (rule.minimum ?? 0n) - balance;
  return {
    status,
    separations,
    balanceMm: formatMm(balance),
    shortfallMm: formatMm(missing > 0n ? missing : 0n),
  };
}
