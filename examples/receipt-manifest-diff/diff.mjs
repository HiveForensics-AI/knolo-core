import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const VERSION = 'knolo-receipt-export-manifest-v1';
const validId = /^qr_[a-f0-9]{24}$/;
const validDigest = /^sha256-[a-f0-9]{64}$/;

function index(m, label) {
  const invalid = reason => { throw new Error(label + ': ' + reason); };
  if (m?.version !== VERSION) invalid('expected v1 export manifest');
  if (typeof m.redactedCaller !== 'boolean' ||
      !Array.isArray(m.entries) || !Array.isArray(m.skipped) ||
      m.entries.length !== m.exportedCount || m.skipped.length !== m.skippedCount) {
    invalid('inconsistent counts or missing redaction flag');
  }
  const items = new Map();
  for (const [i, entry] of m.entries.entries()) {
    const id = entry?.receiptId;
    if (typeof id !== 'string' || !validId.test(id) ||
        entry.file !== id + '.receipt.json' ||
        entry.type !== 'openclaw-knolo-query-v1' ||
        typeof entry.bundleSha256 !== 'string' || !validDigest.test(entry.bundleSha256) ||
        entry.redactedCaller !== m.redactedCaller) invalid('invalid comparison fields at entry ' + i);
    if (items.has(id)) invalid('duplicate receipt ID at entry ' + i);
    items.set(id, entry.bundleSha256);
  }
  return items;
}

export function compare(before, after) {
  const oldIndex = index(before, 'before');
  const newIndex = index(after, 'after');
  const comparable = before.redactedCaller === after.redactedCaller;
  const counts = { added: 0, missing: 0, changed: 0, unchanged: 0, incomparable: 0 };
  const rows = [];
  const ids = new Set([...oldIndex.keys(), ...newIndex.keys()]);
  for (const id of [...ids].sort()) {
    const oldHash = oldIndex.get(id);
    const newHash = newIndex.get(id);
    let status;
    if (!oldHash) status = 'added';
    else if (!newHash) status = 'missing';
    else if (!comparable) status = 'incomparable';
    else status = oldHash === newHash ? 'unchanged' : 'changed';
    counts[status]++;
    rows.push({ receiptId: id, status });
  }
  return {
    counts,
    skipped: { before: before.skippedCount, after: after.skippedCount },
    redactionChanged: !comparable,
    rows,
  };
}

export function csv(report) {
  // Only validated ASCII IDs and fixed status names leave the comparison.
  return ['receiptId,status', ...report.rows.map(row => row.receiptId + ',' + row.status)].join('\r\n') + '\r\n';
}

async function read(file, label) {
  try {
    return JSON.parse(await readFile(file, 'utf8'));
  } catch {
    throw new Error(label + ': cannot read JSON');
  }
}

async function main(args) {
  const flags = args.slice(2);
  if (args.length < 2 || args.slice(0,2).some(x => x.startsWith('--')) ||
      flags.some(x => !['--csv','--check'].includes(x))) {
    throw new Error('Usage: node diff.mjs BEFORE.json AFTER.json [--csv] [--check]');
  }
  const result = compare(await read(args[0], 'before'), await read(args[1], 'after'));
  if (flags.includes('--csv')) {
    process.stdout.write(csv(result));
    const { rows, ...summary } = result;
    console.error(JSON.stringify(summary));
  } else {
    console.log(JSON.stringify(result, null, 2));
  }
  if (flags.includes('--check') && (result.redactionChanged ||
      result.counts.missing || result.counts.changed || result.skipped.after > result.skipped.before)) {
    process.exitCode = 1;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  main(process.argv.slice(2)).catch(error => {
    console.error(error.message);
    process.exitCode = 2;
  });
}
