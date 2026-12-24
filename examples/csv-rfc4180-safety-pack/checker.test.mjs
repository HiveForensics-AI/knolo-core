import assert from 'node:assert/strict';
import test from 'node:test';
import {
  decodeUtf8Csv,
  detectDelimiter,
  isFormulaRisk,
  parseCsv,
  sanitizeCsvCell,
  serializeCsvRow,
  validateCsv,
} from './checker.mjs';

test('strips a single leading UTF-8 BOM and rejects invalid UTF-8 bytes', () => {
  const withBom = Buffer.concat([
    Buffer.from([0xef, 0xbb, 0xbf]),
    Buffer.from('order_id,amount\n001,10\n', 'utf8'),
  ]);
  const decoded = decodeUtf8Csv(new Uint8Array(withBom));
  assert.equal(decoded.hasBom, true);
  assert.equal(decoded.text.startsWith('order_id,amount'), true);

  assert.throws(
    () => decodeUtf8Csv(new Uint8Array([0xff, 0xfe, 0x00])),
    TypeError
  );
});

test('parses RFC 4180 embedded commas, escaped quotes, and multiline fields', () => {
  const csv = [
    'sku,note',
    '"SKU-01","Packed, then ""double-checked"""',
    '"SKU-02","line A\r\nline B"',
  ].join('\r\n');
  const parsed = parseCsv(csv);
  assert.equal(parsed.rows.length, 3);
  assert.deepEqual(parsed.rows[1].cells, ['SKU-01', 'Packed, then "double-checked"']);
  assert.deepEqual(parsed.rows[2].cells, ['SKU-02', 'line A\nline B']);
});

test('rejects stray quotes and unterminated quoted fields', () => {
  assert.throws(() => parseCsv('a,b\nfoo"bar,baz\n'), SyntaxError);
  assert.throws(() => parseCsv('a,b\n"unterminated,1\n'), SyntaxError);
});

test('detects European semicolon-delimited headers without unquoted commas', () => {
  assert.equal(detectDelimiter('id;amount;note\n1;2.5;ok\n'), ';');
  assert.equal(detectDelimiter('id,"a;b",note\n1,x,ok\n'), ',');
});

test('neutralizes formula triggers while permitting plain numbers in numeric columns', () => {
  assert.equal(isFormulaRisk("=CMD|' /C calc'!A0"), true);
  assert.equal(isFormulaRisk('  +SUM(A1:A9)'), true);
  assert.equal(isFormulaRisk('\t@HYPERLINK("https://example.invalid")'), true);
  assert.equal(isFormulaRisk('-42.50', { allowNumeric: true }), false);
  assert.equal(isFormulaRisk('-42.50', { allowNumeric: false }), true);

  assert.equal(sanitizeCsvCell('=1+1'), "'=1+1");
  assert.equal(sanitizeCsvCell('-42.50', { allowNumeric: true }), '-42.50');
});

test('serializes RFC 4180 rows safely with formula neutralization', () => {
  const line = serializeCsvRow(['SKU-01', '=SUM(A1:A2)', 'a, "b"'], {
    numericColumns: new Set([3]),
  });
  assert.equal(line, 'SKU-01,\'=SUM(A1:A2),"a, ""b"""');
});

test('flags duplicate keys, row width mismatches, formula risk, long IDs, and ambiguous dates', () => {
  const csv = [
    '\uFEFFid,amount,date,note',
    '001,-10.00,2026-12-24,ok',
    '001,123456789012345678,03/04/2026,=BAD()',
    '002,5',
  ].join('\n');
  const report = validateCsv(csv, { primaryKey: 'id', numericColumns: ['amount'] });
  assert.equal(report.ok, false);
  assert.equal(report.hasBom, true);
  assert.deepEqual(report.headers, ['id', 'amount', 'date', 'note']);

  const codes = report.issues.map((item) => item.code);
  assert.ok(codes.includes('duplicate_key'));
  assert.ok(codes.includes('precision_loss_risk'));
  assert.ok(codes.includes('ambiguous_date'));
  assert.ok(codes.includes('formula_risk'));
  assert.ok(codes.includes('row_width_mismatch'));
  // Plain negative number -10.00 on line 2 must NOT trigger formula_risk.
  const line2Formula = report.issues.filter((i) => i.line === 2 && i.code === 'formula_risk');
  assert.equal(line2Formula.length, 0);
});

test('clean synthetic CSV passes validation with zero issues', () => {
  const csv = [
    'id,amount,date,note',
    'SKU-01,18.50,2026-12-24,"Warehouse A, bin 2"',
    'SKU-02,-4.00,2026-12-24,Returned item',
  ].join('\n');
  const report = validateCsv(csv, { primaryKey: 'id', numericColumns: ['amount'] });
  assert.equal(report.ok, true);
  assert.equal(report.rowCount, 2);
  assert.deepEqual(report.issues, []);
});
