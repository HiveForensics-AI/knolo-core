import type { PdfIngestResultV1 } from '@knolo/ingest-pdf';
import type {
  CaseTransactionV1,
  ParsedStatementV1,
  TimelineGapV1,
} from './types.js';

export function detectGaps(
  statements: ParsedStatementV1[],
  ingests: PdfIngestResultV1[]
): TimelineGapV1[] {
  const gaps: TimelineGapV1[] = [];
  const ingestByDigest = new Map(
    ingests.map((ingest) => [ingest.fileSha256, ingest])
  );

  for (const ingest of ingests) {
    for (const page of ingest.pages) {
      if (page.needsOcr) {
        gaps.push({
          code: 'needs-ocr',
          message: `Page ${page.page} has no text layer. OCR was not applied.`,
          fileSha256: ingest.fileSha256,
          page: page.page,
        });
      }
    }
  }

  for (const statement of statements) {
    const declared = statement.labels
      .map((label) => label.declaredPageCount)
      .filter((value): value is number => value !== null);
    const declaredCount = declared.length > 0 ? Math.max(...declared) : null;
    const declaredPages = new Set(
      statement.labels
        .map((label) => label.declaredPage)
        .filter((value): value is number => value !== null)
    );
    if (declaredCount !== null) {
      for (let page = 1; page <= declaredCount; page += 1) {
        if (!declaredPages.has(page)) {
          gaps.push({
            code: 'missing-page',
            message: `Statement ${statement.account} declares page ${page} of ${declaredCount}, but that page label is absent.`,
            fileSha256: statement.fileSha256,
            page,
          });
        }
      }
    }

    const ordered = [...statement.transactions];
    for (let index = 1; index < ordered.length; index += 1) {
      const previous = ordered[index - 1];
      const current = ordered[index];
      if (previous.balanceCents === null || current.balanceCents === null)
        continue;
      const signed =
        current.direction === 'credit'
          ? current.amountCents
          : -current.amountCents;
      const expected = previous.balanceCents + signed;
      if (expected !== current.balanceCents) {
        gaps.push({
          code: 'balance-discontinuity',
          message: `Balance after ${previous.payee} is ${previous.balanceCents} cents; ${current.payee} implies ${expected} but the statement shows ${current.balanceCents}.`,
          fileSha256: statement.fileSha256,
          page: current.locator.page,
          locatorString: current.locatorString,
        });
      }
    }

    for (const transaction of statement.transactions) {
      if (!transaction.locatorString || !transaction.sourceLine) {
        gaps.push({
          code: 'missing-evidence',
          message: `Transaction ${transaction.payee} on ${transaction.date} has no source locator.`,
          fileSha256: statement.fileSha256,
        });
      }
      const ingest = ingestByDigest.get(statement.fileSha256);
      const page = ingest?.pages.find(
        (candidate) => candidate.page === transaction.locator.page
      );
      if (!page) {
        gaps.push({
          code: 'missing-evidence',
          message: `Transaction ${transaction.payee} cites missing page ${transaction.locator.page}.`,
          fileSha256: statement.fileSha256,
          locatorString: transaction.locatorString,
        });
      }
    }
  }

  return gaps;
}

export function transactionHasEvidence(
  transaction: CaseTransactionV1
): boolean {
  return Boolean(
    transaction.locator.fileSha256 &&
    transaction.locator.page >= 1 &&
    transaction.locator.lineStart >= 1 &&
    transaction.sourceLine
  );
}
