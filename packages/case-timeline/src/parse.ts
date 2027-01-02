import type { PdfIngestResultV1, PdfSourceRecordV1 } from '@knolo/ingest-pdf';
import { isoDate, parseMoneyToCents } from './money.js';
import type {
  CaseTransactionV1,
  ParsedStatementV1,
  StatementPageLabelV1,
} from './types.js';

export type StatementLayoutParserV1 = {
  id: string;
  matches(records: PdfSourceRecordV1[]): boolean;
  parse(ingest: PdfIngestResultV1): ParsedStatementV1;
};

export type ParseStatementOptionsV1 = {
  parsers?: StatementLayoutParserV1[];
};

function statementText(records: PdfSourceRecordV1[]): string {
  return records.map((record) => record.text).join('\n');
}

function detectAccount(records: PdfSourceRecordV1[], pattern: RegExp): string {
  for (const record of records) {
    const match = pattern.exec(record.text);
    if (match) return match[1];
  }
  throw new Error('Statement account identifier is missing.');
}

export function statementPageLabels(
  ingest: PdfIngestResultV1
): StatementPageLabelV1[] {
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

function parseBuiltin(
  ingest: PdfIngestResultV1,
  layout: 'riverbend' | 'northstar'
): ParsedStatementV1 {
  const account =
    layout === 'riverbend'
      ? detectAccount(ingest.records, /Account:\s*(\S+)/i)
      : detectAccount(ingest.records, /Member account\s+(\S+)/i);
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
    labels: statementPageLabels(ingest),
    transactions,
  };
}

export const BUILTIN_STATEMENT_PARSERS: StatementLayoutParserV1[] = [
  {
    id: 'northstar',
    matches(records) {
      return /NORTHSTAR CREDIT UNION/i.test(statementText(records));
    },
    parse(ingest) {
      return parseBuiltin(ingest, 'northstar');
    },
  },
  {
    id: 'riverbend',
    matches(records) {
      return /RIVERBEND COMMUNITY BANK/i.test(statementText(records));
    },
    parse(ingest) {
      return parseBuiltin(ingest, 'riverbend');
    },
  },
];

export function parseStatement(
  ingest: PdfIngestResultV1,
  options: ParseStatementOptionsV1 = {}
): ParsedStatementV1 {
  const parsers = [...(options.parsers ?? []), ...BUILTIN_STATEMENT_PARSERS];
  const parser = parsers.find((candidate) => candidate.matches(ingest.records));
  if (!parser)
    throw new Error(
      'Statement layout is not recognized. Pass a custom parser or use a Riverbend or Northstar text layout.'
    );
  return parser.parse(ingest);
}
