import {
  mountKnowledgeImageV5,
  verifyKnowledgeQueryResultV5,
  type KnowledgeQueryResultV1,
} from '@knolo/core';
import {
  evaluateEvidenceGateV1,
  verifyEvidenceGateV1,
  type EvidenceGateClaimV1,
} from '@knolo/evidence-gate';
import { citePdfLocator } from '@knolo/ingest-pdf';
import { imageByteSha256, manifestRoot } from './canonical.js';
import {
  CASE_TIMELINE_POLICY,
  CASE_TIMELINE_PRINCIPAL,
  citedTimeline,
  queryTimeline,
} from './image.js';
import type { CaseTimelineBuildV1 } from './pipeline.js';
import {
  CASE_TIMELINE_CAVEAT,
  CASE_TIMELINE_EXPORT_VERSION,
  type CitedTimelineEntryV1,
  type TimelineGapV1,
} from './types.js';

export type CaseTimelineExportV1 = {
  version: typeof CASE_TIMELINE_EXPORT_VERSION;
  caveat: string;
  imageByteSha256: string;
  imageBase64: string;
  stateRoot: string;
  query: KnowledgeQueryResultV1;
  timeline: CitedTimelineEntryV1[];
  gaps: TimelineGapV1[];
  evidenceClaims: EvidenceGateClaimV1[];
  evidence: CaseTimelineBuildV1['evidence'];
  pages: Array<{
    fileSha256: string;
    page: number;
    text: string;
  }>;
  sources: Array<{
    fileSha256: string;
    pageCount: number;
  }>;
  manifestRoot: string;
};

function exportBody(
  value: Omit<CaseTimelineExportV1, 'manifestRoot'>
): Omit<CaseTimelineExportV1, 'manifestRoot'> {
  return value;
}

export function exportCaseTimeline(
  build: CaseTimelineBuildV1
): CaseTimelineExportV1 {
  const body = exportBody({
    version: CASE_TIMELINE_EXPORT_VERSION,
    caveat: CASE_TIMELINE_CAVEAT,
    imageByteSha256: imageByteSha256(build.image.bytes),
    imageBase64: Buffer.from(build.image.bytes).toString('base64'),
    stateRoot: build.image.stateRoot,
    query: build.query,
    timeline: build.timeline,
    gaps: build.gaps,
    evidenceClaims: build.evidenceClaims,
    evidence: build.evidence,
    pages: build.ingests.flatMap((ingest) =>
      ingest.pages.map((page) => ({
        fileSha256: ingest.fileSha256,
        page: page.page,
        text: page.text,
      }))
    ),
    sources: build.ingests.map((ingest) => ({
      fileSha256: ingest.fileSha256,
      pageCount: ingest.pageCount,
    })),
  });
  return { ...body, manifestRoot: manifestRoot(body) };
}

export function verifyCaseTimelineExport(exported: CaseTimelineExportV1): void {
  if (exported.version !== CASE_TIMELINE_EXPORT_VERSION)
    throw new Error('Unsupported case timeline export version.');
  const { manifestRoot: claimedRoot, ...body } = exported;
  const expectedRoot = manifestRoot(body);
  if (claimedRoot !== expectedRoot)
    throw new Error('Case timeline manifest root mismatch.');

  const imageBytes = Uint8Array.from(
    Buffer.from(exported.imageBase64, 'base64')
  );
  if (imageByteSha256(imageBytes) !== exported.imageByteSha256)
    throw new Error('Case timeline image digest mismatch.');
  const image = mountKnowledgeImageV5(imageBytes);
  if (image.stateRoot !== exported.stateRoot)
    throw new Error('Case timeline state root mismatch.');

  verifyKnowledgeQueryResultV5(image, exported.query);
  const replayed = queryTimeline(image);
  if (replayed.resultRoot !== exported.query.resultRoot)
    throw new Error('Case timeline query replay mismatch.');

  const packed = {
    image,
    pageObjectIds: new Map(
      image.objects
        .filter((object) => object.meta.recordtype === 'page')
        .map((object) => [
          `${String(object.meta.filesha256)}:${Number(object.meta.page)}`,
          object.id,
        ])
    ),
    transactionObjectIds: new Map(
      image.objects
        .filter((object) => object.meta.recordtype === 'transaction')
        .map((object) => [String(object.meta.locator), object.id])
    ),
  };
  const timeline = citedTimeline(packed, exported.query);
  if (JSON.stringify(timeline) !== JSON.stringify(exported.timeline))
    throw new Error('Cited timeline does not match the packed image.');

  const pages = new Map(
    exported.pages.map((page) => [`${page.fileSha256}:${page.page}`, page.text])
  );
  for (const entry of exported.timeline) {
    const pageText = pages.get(
      `${entry.locator.fileSha256}:${entry.locator.page}`
    );
    if (pageText === undefined)
      throw new Error(
        `Export is missing page text for ${entry.locatorString}.`
      );
    const cited = citePdfLocator(
      pageText,
      entry.locator.charStart,
      entry.locator.charEnd
    );
    if (cited !== entry.sourceLine)
      throw new Error(`Cited line does not match ${entry.locatorString}.`);
    if (
      !cited.includes(entry.amountText.replace(/^-/, '')) &&
      !cited.includes(entry.amountText)
    )
      throw new Error(
        `Cited line for ${entry.locatorString} does not contain the amount.`
      );
    const lines = pageText.split('\n');
    const line = lines[entry.locator.lineStart - 1] ?? '';
    if (
      !line.includes(entry.amountText) &&
      !line.includes(entry.amountText.replace(/^-/, ''))
    )
      throw new Error(
        `Cited page ${entry.locator.page} line ${entry.locator.lineStart} does not contain the amount.`
      );
  }

  const request = {
    image,
    claims: exported.evidenceClaims,
    principal: CASE_TIMELINE_PRINCIPAL,
    policy: {
      knowledge: CASE_TIMELINE_POLICY,
      onConflict: 'contested' as const,
      requireEvidenceFor: ['fact' as const],
    },
  };
  verifyEvidenceGateV1(exported.evidence, request);
  const replayedEvidence = evaluateEvidenceGateV1(request);
  if (replayedEvidence.certificateRoot !== exported.evidence.certificateRoot)
    throw new Error('Evidence Gate certificate mismatch.');
}
