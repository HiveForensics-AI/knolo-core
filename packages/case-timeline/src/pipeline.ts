import {
  ingestPdf,
  type IngestPdfOptionsV1,
  type PdfIngestResultV1,
} from '@knolo/ingest-pdf';
import { detectGaps } from './gaps.js';
import {
  citedTimeline,
  evaluateTimelineEvidence,
  packCaseImage,
  queryTimeline,
} from './image.js';
import { parseStatement, type ParseStatementOptionsV1 } from './parse.js';
import type {
  CitedTimelineEntryV1,
  ParsedStatementV1,
  TimelineGapV1,
} from './types.js';
import type {
  EvidenceGateClaimV1,
  EvidenceGateResultV1,
} from '@knolo/evidence-gate';
import type { KnowledgeImageV5, KnowledgeQueryResultV1 } from '@knolo/core';

export type CaseTimelineBuildV1 = {
  ingests: PdfIngestResultV1[];
  statements: ParsedStatementV1[];
  image: KnowledgeImageV5;
  query: KnowledgeQueryResultV1;
  timeline: CitedTimelineEntryV1[];
  gaps: TimelineGapV1[];
  evidenceClaims: EvidenceGateClaimV1[];
  evidence: EvidenceGateResultV1;
};

export type BuildCaseTimelineOptionsV1 = IngestPdfOptionsV1 &
  ParseStatementOptionsV1;

export async function buildCaseTimeline(
  pdfs: Uint8Array[],
  options: BuildCaseTimelineOptionsV1 = {}
): Promise<CaseTimelineBuildV1> {
  if (pdfs.length === 0) throw new Error('At least one PDF is required.');
  const ingests = [];
  for (const pdf of pdfs) ingests.push(await ingestPdf(pdf, options));
  const statements = ingests.map((ingest) => parseStatement(ingest, options));
  const packed = packCaseImage(ingests, statements);
  const query = queryTimeline(packed.image);
  const timeline = citedTimeline(packed, query);
  const gaps = detectGaps(statements, ingests);
  const evidence = evaluateTimelineEvidence(packed.image, timeline);
  for (const claim of evidence.result.claims) {
    if (claim.decision !== 'supported') {
      gaps.push({
        code: 'missing-evidence',
        message: `Evidence Gate did not support ${claim.id}: ${claim.decision}.`,
        locatorString: claim.id,
      });
    }
  }
  return {
    ingests,
    statements,
    image: packed.image,
    query,
    timeline,
    gaps,
    evidenceClaims: evidence.claims,
    evidence: evidence.result,
  };
}
