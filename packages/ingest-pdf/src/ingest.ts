import {
  formatLocatorString,
  sha256Hex,
  utf8ByteLength,
  utf8Slice,
} from './digest.js';
import { extractPdfPages } from './pdf-read.js';
import type {
  IngestPdfOptionsV1,
  PdfIngestResultV1,
  PdfOcrAdapterV1,
  PdfPageTextV1,
  PdfSourceRecordV1,
} from './types.js';

function normalizeLines(text: string): string[] {
  if (text.length === 0) return [];
  return text.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n');
}

function pageFromLines(
  page: number,
  lines: string[],
  needsOcr: boolean,
  ocrApplied: boolean
): PdfPageTextV1 {
  return {
    page,
    lines,
    text: lines.join('\n'),
    needsOcr,
    ocrApplied,
  };
}

async function applyOcr(
  adapter: PdfOcrAdapterV1,
  fileSha256: string,
  page: number,
  pdfBytes: Uint8Array
): Promise<string[]> {
  const result = await adapter.recognizePage({ fileSha256, page, pdfBytes });
  if (Array.isArray(result.lines))
    return result.lines.map((line) => String(line));
  if (typeof result.text === 'string') return normalizeLines(result.text);
  throw new Error('OCR adapter must return text or lines.');
}

function recordsForPage(
  fileSha256: string,
  page: PdfPageTextV1
): PdfSourceRecordV1[] {
  const records: PdfSourceRecordV1[] = [];
  let charCursor = 0;
  for (let index = 0; index < page.lines.length; index += 1) {
    const line = page.lines[index] ?? '';
    const lineStart = index + 1;
    const charStart = charCursor;
    const charEnd = charStart + utf8ByteLength(line);
    const locator = {
      fileSha256,
      page: page.page,
      lineStart,
      lineEnd: lineStart,
      charStart,
      charEnd,
    };
    records.push({
      text: line,
      locator,
      locatorString: formatLocatorString(locator),
      span: {
        start: charStart,
        end: charEnd,
        lineStart,
        lineEnd: lineStart,
      },
    });
    charCursor = charEnd + (index < page.lines.length - 1 ? 1 : 0);
  }
  return records;
}

export function citePdfLocator(
  pageText: string,
  charStart: number,
  charEnd: number
): string {
  return utf8Slice(pageText, charStart, charEnd);
}

export async function ingestPdf(
  bytes: Uint8Array,
  options: IngestPdfOptionsV1 = {}
): Promise<PdfIngestResultV1> {
  const fileSha256 = sha256Hex(bytes);
  const extracted = extractPdfPages(bytes);
  const pages: PdfPageTextV1[] = [];
  for (const page of extracted) {
    const empty = page.text.trim().length === 0;
    if (empty && options.ocr) {
      const lines = await applyOcr(options.ocr, fileSha256, page.page, bytes);
      pages.push(pageFromLines(page.page, lines, false, true));
      continue;
    }
    pages.push(pageFromLines(page.page, page.lines, empty, false));
  }
  return {
    fileSha256,
    byteLength: bytes.length,
    pageCount: pages.length,
    pages,
    records: pages.flatMap((page) => recordsForPage(fileSha256, page)),
  };
}
