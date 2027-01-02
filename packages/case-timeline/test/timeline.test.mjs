import assert from 'node:assert/strict';
import test from 'node:test';
import { citePdfLocator, ingestPdf } from '@knolo/ingest-pdf';
import {
  buildCaseTimeline,
  exportCaseTimeline,
  parseStatement,
  riverbendGappedPdf,
  syntheticFixtures,
  verifyCaseTimelineExport,
} from '../dist/index.js';

test('extracts transactions from two statement layouts', async () => {
  for (const fixture of syntheticFixtures()) {
    const ingest = await ingestPdf(fixture.pdf);
    const parsed = parseStatement(ingest);
    assert.equal(parsed.layout, fixture.layout);
    assert.equal(parsed.transactions.length, fixture.expected.length);
    for (const [index, expected] of fixture.expected.entries()) {
      const actual = parsed.transactions[index];
      assert.equal(actual.date, expected.date);
      assert.equal(actual.amountCents, expected.amountCents);
      assert.equal(actual.direction, expected.direction);
      assert.equal(actual.payee, expected.payee);
      assert.equal(actual.amountText, expected.amountText);
    }
  }
});

test('cited page and line contain the extracted amount', async () => {
  for (const fixture of syntheticFixtures()) {
    const ingest = await ingestPdf(fixture.pdf);
    const parsed = parseStatement(ingest);
    for (const transaction of parsed.transactions) {
      const page = ingest.pages.find(
        (candidate) => candidate.page === transaction.locator.page
      );
      assert.ok(page);
      const line = page.lines[transaction.locator.lineStart - 1];
      assert.equal(line, transaction.sourceLine);
      assert.match(
        line,
        new RegExp(transaction.amountText.replace('.', '\\.'))
      );
      const cited = citePdfLocator(
        page.text,
        transaction.locator.charStart,
        transaction.locator.charEnd
      );
      assert.equal(cited, transaction.sourceLine);
      assert.equal(transaction.locator.fileSha256, ingest.fileSha256);
    }
  }
});

test('timeline order is deterministic across rebuilds', async () => {
  const pdfs = syntheticFixtures().map((fixture) => fixture.pdf);
  const first = await buildCaseTimeline(pdfs);
  const second = await buildCaseTimeline(pdfs);
  assert.deepEqual(
    first.timeline.map((entry) => entry.timelineKey),
    second.timeline.map((entry) => entry.timelineKey)
  );
  assert.equal(first.query.resultRoot, second.query.resultRoot);
  const dates = first.timeline.map((entry) => entry.date);
  assert.deepEqual(dates, [...dates].sort());
  assert.equal(first.timeline.length, 8);
});

test('export verifies offline and fails after a tamper', async () => {
  const pdfs = syntheticFixtures().map((fixture) => fixture.pdf);
  const build = await buildCaseTimeline(pdfs);
  const exported = exportCaseTimeline(build);
  verifyCaseTimelineExport(exported);

  const tampered = structuredClone(exported);
  tampered.timeline[0].amountCents += 1;
  assert.throws(() => verifyCaseTimelineExport(tampered));
});

test('a custom layout parser runs before the built-in parsers', async () => {
  const { writeSimplePdf } = await import('@knolo/ingest-pdf');
  const pdf = writeSimplePdf([
    {
      lines: [
        'HARBOR SAVINGS BANK',
        'Account HS-1001',
        'Page 1 of 1',
        '2026-03-02  OUT  12.50  CORNER MARKET  87.50',
      ],
    },
  ]);
  const build = await buildCaseTimeline([pdf], {
    parsers: [
      {
        id: 'harbor',
        matches(records) {
          return records.some((record) =>
            /HARBOR SAVINGS BANK/i.test(record.text)
          );
        },
        parse(ingest) {
          const record = ingest.records.find((entry) =>
            entry.text.includes('CORNER MARKET')
          );
          return {
            fileSha256: ingest.fileSha256,
            layout: 'harbor',
            account: 'HS-1001',
            pageCount: ingest.pageCount,
            labels: ingest.pages.map((page) => ({
              fileSha256: ingest.fileSha256,
              page: page.page,
              declaredPage: 1,
              declaredPageCount: 1,
            })),
            transactions: [
              {
                version: 1,
                date: '2026-03-02',
                amountCents: 1250,
                direction: 'debit',
                payee: 'CORNER MARKET',
                account: 'HS-1001',
                balanceCents: 8750,
                locator: record.locator,
                locatorString: record.locatorString,
                sourceLine: record.text,
                amountText: '12.50',
              },
            ],
          };
        },
      },
    ],
  });
  assert.equal(build.statements[0].layout, 'harbor');
  assert.equal(build.timeline[0].payee, 'CORNER MARKET');
});

test('gap detection flags a missing page and a balance discontinuity', async () => {
  const build = await buildCaseTimeline([riverbendGappedPdf()]);
  const codes = build.gaps.map((gap) => gap.code);
  assert.ok(codes.includes('missing-page'));
  assert.ok(codes.includes('balance-discontinuity'));
  assert.equal(
    build.gaps.some((gap) => gap.code === 'missing-page' && gap.page === 2),
    true
  );
});
