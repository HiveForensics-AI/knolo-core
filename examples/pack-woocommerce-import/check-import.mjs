import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

// The checks in this file implement the rules stated in the pack
// notes under sources/: preflight shape, the three GTIN buckets
// (ok / missing / bad), and the counts an acceptance check needs.

const GTIN_LENGTHS = new Set([8, 12, 13, 14]);

export function gtinCheckDigitOk(digits) {
  if (!/^\d+$/.test(digits) || !GTIN_LENGTHS.has(digits.length)) return false;
  let sum = 0;
  // From the rightmost digit before the check digit, weights alternate
  // 3, 1, 3, 1, ...
  for (
    let i = digits.length - 2, weight = 3;
    i >= 0;
    i -= 1, weight = weight === 3 ? 1 : 3
  ) {
    sum += Number(digits[i]) * weight;
  }
  const expected = (10 - (sum % 10)) % 10;
  return Number(digits[digits.length - 1]) === expected;
}

export function classifyGtin(value) {
  const cleaned = String(value ?? '').replace(/[\s-]/g, '');
  if (cleaned === '') return 'missing';
  return gtinCheckDigitOk(cleaned) ? 'ok' : 'bad';
}

function parseCsv(text) {
  const rows = [];
  let row = [];
  let field = '';
  let quoted = false;
  const body = text.replace(/^\uFEFF/, '');
  for (let i = 0; i < body.length; i += 1) {
    const ch = body[i];
    if (quoted) {
      if (ch === '"' && body[i + 1] === '"') {
        field += '"';
        i += 1;
      } else if (ch === '"') {
        quoted = false;
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      quoted = true;
    } else if (ch === ',') {
      row.push(field);
      field = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && body[i + 1] === '\n') i += 1;
      row.push(field);
      field = '';
      rows.push(row);
      row = [];
    } else {
      field += ch;
    }
  }
  if (field !== '' || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows.filter((cells) => cells.some((cell) => cell.trim() !== ''));
}

export function checkImportCsv(text) {
  const rows = parseCsv(text);
  if (rows.length === 0) throw new Error('empty import file');
  const header = rows[0].map((cell) => cell.trim().toLowerCase());
  const required = ['sku', 'name', 'regular_price', 'stock_quantity'];
  for (const column of required) {
    if (!header.includes(column))
      throw new Error(`missing required column: ${column}`);
  }
  const index = Object.fromEntries(header.map((name, i) => [name, i]));
  const summary = {
    rows: 0,
    gtinOk: 0,
    gtinMissing: 0,
    gtinBad: 0,
    duplicateSkus: [],
    duplicateRows: 0,
    invalidPrice: 0,
    invalidStock: 0,
    missingSku: 0,
  };
  const seen = new Set();
  const duplicated = new Set();
  for (const cells of rows.slice(1)) {
    summary.rows += 1;
    const sku = (cells[index.sku] ?? '').trim();
    if (sku === '') {
      summary.missingSku += 1;
    } else if (seen.has(sku)) {
      summary.duplicateRows += 1;
      duplicated.add(sku);
    } else {
      seen.add(sku);
    }
    const bucket = classifyGtin(
      index.gtin === undefined ? '' : cells[index.gtin]
    );
    if (bucket === 'ok') summary.gtinOk += 1;
    else if (bucket === 'missing') summary.gtinMissing += 1;
    else summary.gtinBad += 1;
    const price = Number((cells[index.regular_price] ?? '').trim());
    if (!Number.isFinite(price) || price <= 0) summary.invalidPrice += 1;
    const stockText = (cells[index.stock_quantity] ?? '').trim();
    const stock = Number(stockText);
    if (stockText === '' || !Number.isInteger(stock) || stock < 0)
      summary.invalidStock += 1;
  }
  summary.duplicateSkus = [...duplicated].sort();
  return summary;
}

function main() {
  const [file, ...flags] = process.argv.slice(2);
  if (!file) {
    console.error('usage: node check-import.mjs <products.csv> [--strict]');
    process.exit(2);
  }
  const summary = checkImportCsv(readFileSync(file, 'utf8'));
  console.log(JSON.stringify(summary, null, 2));
  const problems =
    summary.gtinBad +
    summary.duplicateRows +
    summary.invalidPrice +
    summary.invalidStock +
    summary.missingSku;
  if (flags.includes('--strict') && problems > 0) process.exit(1);
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  main();
}
