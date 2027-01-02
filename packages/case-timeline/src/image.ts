import {
  createKnowledgeImageV5,
  queryKnowledgeImageV5,
  verifyKnowledgeQueryResultV5,
  type KnowledgeImageV5,
  type KnowledgePolicyV1,
  type KnowledgeQueryResultV1,
} from '@knolo/core';
import {
  evaluateEvidenceGateV1,
  evidenceSourceDigestV1,
  verifyEvidenceGateV1,
  type EvidenceGateClaimV1,
  type EvidenceGateResultV1,
} from '@knolo/evidence-gate';
import type { PdfIngestResultV1 } from '@knolo/ingest-pdf';
import type {
  CaseTransactionV1,
  CitedTimelineEntryV1,
  ParsedStatementV1,
} from './types.js';

const encoder = new TextEncoder();

export const CASE_TIMELINE_PRINCIPAL = 'case-timeline';
export const CASE_TIMELINE_QUERY =
  'FROM chunk WHERE meta.recordtype = "transaction" ORDER BY meta.timelinekey ASC LIMIT 1000';

export const CASE_TIMELINE_POLICY: KnowledgePolicyV1 = {
  version: 1,
  default: 'deny',
  rules: [
    { effect: 'allow', action: 'read', principal: CASE_TIMELINE_PRINCIPAL },
    { effect: 'allow', action: 'query', principal: CASE_TIMELINE_PRINCIPAL },
  ],
};

export function timelineKey(transaction: CaseTransactionV1): string {
  return [
    transaction.date,
    transaction.locator.fileSha256.slice(0, 12),
    String(transaction.locator.page).padStart(4, '0'),
    String(transaction.locator.lineStart).padStart(4, '0'),
  ].join('|');
}

function pageKey(fileSha256: string, page: number): string {
  return `${fileSha256}:${page}`;
}

export type PackedCaseImageV1 = {
  image: KnowledgeImageV5;
  pageObjectIds: Map<string, string>;
  transactionObjectIds: Map<string, string>;
};

export function packCaseImage(
  ingests: PdfIngestResultV1[],
  statements: ParsedStatementV1[]
): PackedCaseImageV1 {
  const objects: Array<{
    kind: 'source' | 'chunk';
    bytes: Uint8Array;
    meta: Record<string, string | number>;
  }> = [];

  for (const ingest of ingests) {
    objects.push({
      kind: 'source',
      bytes: encoder.encode(
        JSON.stringify({
          fileSha256: ingest.fileSha256,
          byteLength: ingest.byteLength,
          pageCount: ingest.pageCount,
        })
      ),
      meta: {
        recordtype: 'statement-file',
        filesha256: ingest.fileSha256,
        pagecount: ingest.pageCount,
      },
    });
    for (const page of ingest.pages) {
      objects.push({
        kind: 'chunk',
        bytes: encoder.encode(page.text),
        meta: {
          recordtype: 'page',
          filesha256: ingest.fileSha256,
          page: page.page,
          linestart: 1,
          lineend: page.lines.length,
          locator: `pdf:sha256:${ingest.fileSha256}:page:${page.page}:lines:1-${Math.max(page.lines.length, 1)}:chars:0-${encoder.encode(page.text).length}`,
        },
      });
    }
  }

  for (const statement of statements) {
    for (const transaction of statement.transactions) {
      objects.push({
        kind: 'chunk',
        bytes: encoder.encode(JSON.stringify(transaction)),
        meta: {
          recordtype: 'transaction',
          date: transaction.date,
          amountcents: transaction.amountCents,
          direction: transaction.direction,
          payee: transaction.payee,
          account: transaction.account,
          ...(transaction.balanceCents === null
            ? {}
            : { balancecents: transaction.balanceCents }),
          timelinekey: timelineKey(transaction),
          filesha256: transaction.locator.fileSha256,
          page: transaction.locator.page,
          linestart: transaction.locator.lineStart,
          lineend: transaction.locator.lineEnd,
          charstart: transaction.locator.charStart,
          charend: transaction.locator.charEnd,
          locator: transaction.locatorString,
        },
      });
    }
  }

  const image = createKnowledgeImageV5({
    actor: 'case-timeline',
    sequence: 1,
    policy: CASE_TIMELINE_POLICY,
    objects,
  });

  const pageObjectIds = new Map<string, string>();
  const transactionObjectIds = new Map<string, string>();
  for (const object of image.objects) {
    if (object.meta.recordtype === 'page') {
      pageObjectIds.set(
        pageKey(String(object.meta.filesha256), Number(object.meta.page)),
        object.id
      );
    }
    if (object.meta.recordtype === 'transaction') {
      transactionObjectIds.set(String(object.meta.locator), object.id);
    }
  }
  return { image, pageObjectIds, transactionObjectIds };
}

export function queryTimeline(image: KnowledgeImageV5): KnowledgeQueryResultV1 {
  const result = queryKnowledgeImageV5(image, CASE_TIMELINE_QUERY);
  verifyKnowledgeQueryResultV5(image, result);
  return result;
}

export function citedTimeline(
  packed: PackedCaseImageV1,
  query: KnowledgeQueryResultV1
): CitedTimelineEntryV1[] {
  const byId = new Map(
    packed.image.objects.map((object) => [object.id, object])
  );
  return query.hits.map((hit) => {
    const object = byId.get(hit.objectId);
    if (!object) throw new Error(`Timeline hit ${hit.objectId} is missing.`);
    const transaction = JSON.parse(
      new TextDecoder().decode(object.bytes)
    ) as CaseTransactionV1;
    const pageObjectId = packed.pageObjectIds.get(
      pageKey(transaction.locator.fileSha256, transaction.locator.page)
    );
    if (!pageObjectId)
      throw new Error(
        `Transaction ${transaction.locatorString} has no packed page object.`
      );
    return {
      ...transaction,
      objectId: object.id,
      pageObjectId,
      timelineKey: String(object.meta.timelinekey),
    };
  });
}

export function evidenceClaims(
  image: KnowledgeImageV5,
  timeline: CitedTimelineEntryV1[]
): EvidenceGateClaimV1[] {
  return timeline.map((entry) => ({
    id: entry.locatorString,
    text: `${entry.date} ${entry.direction} ${entry.amountCents} ${entry.payee}`,
    modality: 'fact',
    evidence: [
      {
        objectId: entry.pageObjectId,
        sourceDigest: evidenceSourceDigestV1(image, entry.pageObjectId),
        start: entry.locator.charStart,
        end: Math.max(entry.locator.charEnd, entry.locator.charStart + 1),
        relation: 'supports',
      },
    ],
  }));
}

export function evaluateTimelineEvidence(
  image: KnowledgeImageV5,
  timeline: CitedTimelineEntryV1[]
): { claims: EvidenceGateClaimV1[]; result: EvidenceGateResultV1 } {
  const claims = evidenceClaims(image, timeline);
  const request = {
    image,
    claims,
    principal: CASE_TIMELINE_PRINCIPAL,
    policy: {
      knowledge: CASE_TIMELINE_POLICY,
      onConflict: 'contested' as const,
      requireEvidenceFor: ['fact' as const],
    },
  };
  const result = evaluateEvidenceGateV1(request);
  verifyEvidenceGateV1(result, request);
  return { claims, result };
}
