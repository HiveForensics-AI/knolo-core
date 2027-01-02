import assert from 'node:assert/strict';
import { writeSimplePdf } from '@knolo/ingest-pdf';
import {
  buildCaseTimeline,
  parseMoneyToCents,
  parseStatement,
  statementPageLabels,
} from '@knolo/case-timeline';
import { ingestPdf } from '@knolo/ingest-pdf';

const harborParser = {
  id: 'harbor',
  matches(records) {
    return records.some((record) => /HARBOR SAVINGS BANK/i.test(record.text));
  },
  parse(ingest) {
    const accountLine = ingest.records.find((record) =>
      /Account\s+(\S+)/i.test(record.text)
    );
    const account = accountLine
      ? /Account\s+(\S+)/i.exec(accountLine.text)[1]
      : '';
    const transactions = [];
    for (const record of ingest.records) {
      const match =
        /^(\d{4}-\d{2}-\d{2})\s+(IN|OUT)\s+(\d+\.\d{2})\s+(.+?)\s+(\d+\.\d{2})$/.exec(
          record.text.trim()
        );
      if (!match) continue;
      const amountCents = parseMoneyToCents(match[3]);
      const balanceCents = parseMoneyToCents(match[5]);
      transactions.push({
        version: 1,
        date: match[1],
        amountCents,
        direction: match[2] === 'OUT' ? 'debit' : 'credit',
        payee: match[4].trim(),
        account,
        balanceCents,
        locator: record.locator,
        locatorString: record.locatorString,
        sourceLine: record.text,
        amountText: match[3],
      });
    }
    return {
      fileSha256: ingest.fileSha256,
      layout: 'harbor',
      account,
      pageCount: ingest.pageCount,
      labels: statementPageLabels(ingest),
      transactions,
    };
  },
};

const pdf = writeSimplePdf([
  {
    lines: [
      'HARBOR SAVINGS BANK',
      'Account HS-1001',
      'Page 1 of 1',
      '2026-03-02  OUT  12.50  CORNER MARKET  87.50',
      '2026-03-04  IN   40.00  FAMILY TRANSFER  127.50',
    ],
  },
]);

const ingest = await ingestPdf(pdf);
const parsed = parseStatement(ingest, { parsers: [harborParser] });
assert.equal(parsed.layout, 'harbor');
assert.equal(parsed.account, 'HS-1001');
assert.equal(parsed.transactions.length, 2);
assert.equal(parsed.transactions[0].payee, 'CORNER MARKET');

const build = await buildCaseTimeline([pdf], { parsers: [harborParser] });
assert.equal(build.timeline.length, 2);
assert.equal(build.gaps.length, 0);

console.log(
  JSON.stringify(
    {
      layout: parsed.layout,
      transactions: build.timeline.map((entry) => ({
        date: entry.date,
        payee: entry.payee,
        amountText: entry.amountText,
        citation: entry.locatorString,
      })),
    },
    null,
    2
  )
);
