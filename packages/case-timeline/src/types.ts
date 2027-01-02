import type { PdfSourceLocatorV1 } from '@knolo/ingest-pdf';

export type TransactionDirectionV1 = 'debit' | 'credit';

export type CaseTransactionV1 = {
  version: 1;
  date: string;
  amountCents: number;
  direction: TransactionDirectionV1;
  payee: string;
  account: string;
  balanceCents: number | null;
  locator: PdfSourceLocatorV1;
  locatorString: string;
  sourceLine: string;
  amountText: string;
};

export type StatementPageLabelV1 = {
  fileSha256: string;
  page: number;
  declaredPage: number | null;
  declaredPageCount: number | null;
};

export type ParsedStatementV1 = {
  fileSha256: string;
  layout: string;
  account: string;
  pageCount: number;
  labels: StatementPageLabelV1[];
  transactions: CaseTransactionV1[];
};

export type TimelineGapV1 = {
  code:
    'missing-page' | 'balance-discontinuity' | 'missing-evidence' | 'needs-ocr';
  message: string;
  fileSha256?: string;
  page?: number;
  locatorString?: string;
};

export type CitedTimelineEntryV1 = CaseTransactionV1 & {
  objectId: string;
  pageObjectId: string;
  timelineKey: string;
};

export const CASE_TIMELINE_EXPORT_VERSION = 'knolo-case-timeline-export-v1';
export const CASE_TIMELINE_CAVEAT =
  'A Knolo receipt proves integrity (bytes and plan match), not truth. This export is designed to support evidence work. It is not a claim of admissibility.';
