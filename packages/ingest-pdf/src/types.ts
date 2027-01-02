export type PdfSourceLocatorV1 = {
  fileSha256: string;
  page: number;
  lineStart: number;
  lineEnd: number;
  charStart: number;
  charEnd: number;
};

export type PdfTextSpanV1 = {
  start: number;
  end: number;
  lineStart: number;
  lineEnd: number;
};

export type PdfSourceRecordV1 = {
  text: string;
  locator: PdfSourceLocatorV1;
  locatorString: string;
  span: PdfTextSpanV1;
};

export type PdfPageTextV1 = {
  page: number;
  text: string;
  lines: string[];
  needsOcr: boolean;
  ocrApplied: boolean;
};

export type PdfIngestResultV1 = {
  fileSha256: string;
  byteLength: number;
  pageCount: number;
  pages: PdfPageTextV1[];
  records: PdfSourceRecordV1[];
};

export type PdfOcrPageInputV1 = {
  fileSha256: string;
  page: number;
  pdfBytes: Uint8Array;
};

export type PdfOcrPageResultV1 = {
  text?: string;
  lines?: string[];
};

export type PdfOcrAdapterV1 = {
  recognizePage(
    input: PdfOcrPageInputV1
  ): Promise<PdfOcrPageResultV1> | PdfOcrPageResultV1;
};

export type IngestPdfOptionsV1 = {
  ocr?: PdfOcrAdapterV1;
};
