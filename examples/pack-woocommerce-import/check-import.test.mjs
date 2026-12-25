import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  checkImportCsv,
  classifyGtin,
  gtinCheckDigitOk,
} from './check-import.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));

test('gtin check digit accepts known valid codes', () => {
  assert.equal(gtinCheckDigitOk('5901234123457'), true); // GTIN-13
  assert.equal(gtinCheckDigitOk('4006381333931'), true); // GTIN-13
  assert.equal(gtinCheckDigitOk('036000291452'), true); // GTIN-12
  assert.equal(gtinCheckDigitOk('96385074'), true); // GTIN-8
});

test('gtin check digit rejects a flipped final digit', () => {
  assert.equal(gtinCheckDigitOk('5901234123458'), false);
  assert.equal(gtinCheckDigitOk('96385075'), false);
});

test('gtin classification keeps ok, missing, and bad apart', () => {
  assert.equal(classifyGtin('5901234123457'), 'ok');
  assert.equal(classifyGtin(''), 'missing');
  assert.equal(classifyGtin('  '), 'missing');
  assert.equal(classifyGtin('5901234123458'), 'bad'); // bad check digit
  assert.equal(classifyGtin('12345'), 'bad'); // wrong length
  assert.equal(classifyGtin('59012341234a7'), 'bad'); // non-numeric
  assert.equal(classifyGtin('5901 2341 2345 7'), 'ok'); // spaces are presentation
});

test('fixture summary matches the hand-counted buckets', () => {
  const summary = checkImportCsv(
    readFileSync(path.join(here, 'fixtures/products.csv'), 'utf8')
  );
  assert.deepEqual(summary, {
    rows: 8,
    gtinOk: 4,
    gtinMissing: 2,
    gtinBad: 2,
    duplicateSkus: ['SKU-002'],
    duplicateRows: 1,
    invalidPrice: 2,
    invalidStock: 2,
    missingSku: 0,
  });
});

test('a clean file reports no problems', () => {
  const summary = checkImportCsv(
    'sku,name,regular_price,stock_quantity,gtin\n' +
      'SKU-100,Clean widget,1.99,5,5901234123457\n' +
      'SKU-101,No barcode widget,2.99,0,\n'
  );
  assert.equal(summary.rows, 2);
  assert.equal(summary.gtinOk, 1);
  assert.equal(summary.gtinMissing, 1);
  assert.equal(summary.gtinBad, 0);
  assert.equal(summary.duplicateRows, 0);
  assert.equal(summary.invalidPrice, 0);
  assert.equal(summary.invalidStock, 0);
});

test('a missing required column is a structural error', () => {
  assert.throws(
    () => checkImportCsv('sku,name,stock_quantity\nSKU-1,X,1\n'),
    /missing required column: regular_price/
  );
});
