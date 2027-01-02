import assert from 'node:assert/strict';
import test from 'node:test';
import {
  citePdfLocator,
  ingestPdf,
  parseLocatorString,
  writeSimplePdf,
} from '../dist/index.js';

test('text-layer PDFs emit page lines with file, page, line, and char locators', async () => {
  const pdf = writeSimplePdf([
    {
      lines: [
        'RIVERBEND COMMUNITY BANK',
        '01/04/2026  ACME PHARMACY                       -38.12      2461.88',
      ],
    },
    {
      lines: [
        'Page 2 of 2',
        '01/06/2026  SOCIAL SECURITY                     812.00      3273.88',
      ],
    },
  ]);
  const result = await ingestPdf(pdf);
  assert.equal(result.pageCount, 2);
  assert.match(result.fileSha256, /^[a-f0-9]{64}$/);
  const amount = result.records.find((record) =>
    record.text.includes('-38.12')
  );
  assert.ok(amount);
  assert.equal(amount.locator.page, 1);
  assert.equal(amount.locator.lineStart, 2);
  assert.equal(amount.locator.fileSha256, result.fileSha256);
  const cited = citePdfLocator(
    result.pages[0].text,
    amount.locator.charStart,
    amount.locator.charEnd
  );
  assert.equal(cited, amount.text);
  assert.match(cited, /-38\.12/);
  assert.deepEqual(parseLocatorString(amount.locatorString), amount.locator);
  assert.equal(amount.span.lineStart, 2);
  assert.equal(amount.span.lineEnd, 2);
});

test('empty text pages stay marked for optional OCR and an adapter can fill them', async () => {
  const pdf = writeSimplePdf([{ lines: [] }]);
  const withoutOcr = await ingestPdf(pdf);
  assert.equal(withoutOcr.pages[0].needsOcr, true);
  assert.equal(withoutOcr.records.length, 0);

  const withOcr = await ingestPdf(pdf, {
    ocr: {
      recognizePage() {
        return { lines: ['OCR LINE 12.00'] };
      },
    },
  });
  assert.equal(withOcr.pages[0].ocrApplied, true);
  assert.equal(withOcr.records[0].text, 'OCR LINE 12.00');
});
