import type { PdfIngestResultV1, PdfSourceRecordV1 } from '@knolo/ingest-pdf';
import { isoDate, parseMoneyToCents } from './money.js';
import type {
  CaseTransactionV1,
  ParsedStatementV1,
  StatementPageLabelV1,
} from './types.js';

function detectLayout(records: PdfSourceRecordV1[]): 'riverbend' | 'northstar' {
  const text = records.map((record) => record.text).join('\n');
  if (/NORTHSTAR CREDIT UNION/i.test(text)) return 'northstar';
  if (/RIVERBEND COMMUNITY BANK/i.test(text)) return 'riverbend';
  throw new Error(
    'Statement layout is not recognized. This prototype reads Riverbend and Northstar text layouts.'
  );
}

function detectAccount(
  records: PdfSourceRecordV1[],
  layout: 'riverbend' | 'northstar'
): string {
  for (const record of records) {
    if (layout === 'riverbend') {
      const match = /Account:\s*(\S+)/i.exec(record.text);
      if (match) return match[1];
    } else {
      const match = /Member account\s+(\S+)/i.exec(record.text);
      if (match) return match[1];
    }
  }
  throw new Error('Statement account identifier is missing.');
}

function pageLabels(ingest: PdfIngestResultV1): StatementPageLabelV1[] {
  return ingest.pages.map((page) => {
    const label = page.lines.find((line) =>
      /Page\s+\d+\s+of\s+\d+/i.test(line)
    );
    const match = label ? /Page\s+(\d+)\s+of\s+(\d+)/i.exec(label) : null;
    return {
      fileSha256: ingest.fileSha256,
      page: page.page,
      declaredPage: match ? Number(match[1]) : null,
      declaredPageCount: match ? Number(match[2]) : null,
    };
  });
}

function riverbendTransaction(
  record: PdfSourceRecordV1,
  account: string
): CaseTransactionV1 | null {
  const match =
    /^(\d{2}\/\d{2}\/\d{4})\s+(.+?)\s+(-?\$?[\d,]+\.\d{2})\s+(\$?[\d,]+\.\d{2})$/.exec(
      record.text.trim()
    );
  if (!match) return null;
  const date = isoDate(match[1]);
  const amount = parseMoneyToCents(match[3]);
  const balance = parseMoneyToCents(match[4]);
  if (!date || amount === null || amount === 0 || balance === null) return null;
  return {
    version: 1,
    date,
    amountCents: Math.abs(amount),
    direction: amount < 0 ? 'debit' : 'credit',
    payee: match[2].trim(),
    account,
    balanceCents: balance,
    locator: record.locator,
    locatorString: record.locatorString,
    sourceLine: record.text,
    amountText: match[3],
  };
}

function northstarTransaction(
  record: PdfSourceRecordV1,
  account: string
): CaseTransactionV1 | null {
  const match =
    /^(\d{4}-\d{2}-\d{2})\s+([WD])\s+(\$?[\d,]+\.\d{2})\s+(.+?)\s+(\$?[\d,]+\.\d{2})$/.exec(
      record.text.trim()
    );
  if (!match) return null;
  const date = isoDate(match[1]);
  const amountCents = parseMoneyToCents(match[3]);
  const balance = parseMoneyToCents(match[5]);
  if (!date || amountCents === null || amountCents === 0 || balance === null)
    return null;
  return {
    version: 1,
    date,
    amountCents,
    direction: match[2] === 'W' ? 'debit' : 'credit',
    payee: match[4].trim(),
    account,
    balanceCents: balance,
    locator: record.locator,
    locatorString: record.locatorString,
    sourceLine: record.text,
    amountText: match[3],
  };
}

export function parseStatement(ingest: PdfIngestResultV1): ParsedStatementV1 {
  const layout = detectLayout(ingest.records);
  const account = detectAccount(ingest.records, layout);
  const transactions = ingest.records
    .map((record) =>
      layout === 'riverbend'
        ? riverbendTransaction(record, account)
        : northstarTransaction(record, account)
    )
    .filter((entry): entry is CaseTransactionV1 => entry !== null);
  return {
    fileSha256: ingest.fileSha256,
    layout,
    account,
    pageCount: ingest.pageCount,
    labels: pageLabels(ingest),
    transactions,
  };
}
