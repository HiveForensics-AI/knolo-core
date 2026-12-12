import { randomUUID } from 'node:crypto';
import { mkdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { genkit, z, type Genkit } from 'genkit';
import { parseMcpToolPayload, type DiscoveredKnoloTools } from './host.js';
import {
  exportReceiptBundle,
  normalizeKnoloQuery,
  RECEIPT_INTEGRITY_DISCLAIMER,
  verifyReceiptBundleAndCite,
  type AbstainReason,
  type HitSpan,
  type KnoloCliInvocation,
  type PackPin,
  type ReceiptVerifyReport,
  type VerifiedAnswerCitation,
} from './receipt-gate.js';

export interface VerifiedFlowDependencies {
  ai?: Genkit;
  tools: DiscoveredKnoloTools;
  configPath: string;
  bundleOutDir: string;
  cli?: KnoloCliInvocation;
}

interface MountEntry {
  id: string;
  path: string;
  sha256: string;
  stateRoot: string;
}

const SHA256_PATTERN = /^[a-f0-9]{64}$/;
const STATE_ROOT_PATTERN = /^sha256-[a-f0-9]{64}$/;

const AbstainReasonSchema = z.enum([
  'AUDIT_UNAVAILABLE',
  'POLICY_DENIED',
  'MOUNT_UNVERIFIED',
  'QUERY_INVALID',
  'NO_VERIFIED_EVIDENCE',
  'RECEIPT_MISSING',
  'RECEIPT_EXPORT_FAILED',
  'RECEIPT_VERIFY_FAILED',
  'RECEIPT_CITE_FAILED',
  'PACK_MISMATCH',
  'QUERY_MISMATCH',
  'EVIDENCE_NOT_IN_RECEIPT',
  'CALLER_NOT_REDACTED',
]);

const CoordinateSchema = z.object({
  imageId: z.string(),
  objectId: z.string(),
  stateRoot: z.string(),
  start: z.number().int().nonnegative(),
  end: z.number().int().nonnegative(),
});

const VerifyReportSchema = z.object({
  ok: z.literal(true),
  version: z.literal('knolo-receipt-bundle-v1'),
  type: z.literal('openclaw-knolo-query-v1'),
  receiptId: z.string(),
  byteSha256: z.string(),
  stateRoot: z.string(),
  principal: z.string(),
  redactedCaller: z.boolean(),
  integrity: z.literal('record-and-replay'),
  decision: z.string(),
});

const CitationSchema = z.object({
  version: z.literal('knolo-verified-answer-v1'),
  bundleSha256: z.string(),
  pack: z.object({
    byteSha256: z.string(),
    stateRoot: z.string(),
    reference: z.string().optional(),
  }),
});

export const VerifiedAnswerFlowInputSchema = z.object({
  question: z.string().min(1),
  imageId: z.string().min(1),
  limit: z.number().int().min(1).max(20).optional(),
  requireRedactedCaller: z.boolean().optional(),
  redactCaller: z.boolean().optional(),
});

export const VerifiedAnswerFlowOutputSchema = z.discriminatedUnion('status', [
  z.object({
    status: z.literal('verified'),
    imageId: z.string(),
    query: z.string(),
    excerpt: z.string(),
    coordinate: CoordinateSchema,
    receiptId: z.string(),
    bundlePath: z.string(),
    verifyReport: VerifyReportSchema,
    citation: CitationSchema,
    disclaimer: z.string(),
  }),
  z.object({
    status: z.literal('abstain'),
    imageId: z.string(),
    query: z.string(),
    reason: AbstainReasonSchema,
    detail: z.string(),
    disclaimer: z.string(),
  }),
]);

export type VerifiedAnswerFlowInput = z.infer<
  typeof VerifiedAnswerFlowInputSchema
>;
export type VerifiedAnswerFlowOutput = z.infer<
  typeof VerifiedAnswerFlowOutputSchema
>;

export const VerifyExternalReceiptInputSchema = z.object({
  bundlePath: z.string().min(1),
  packPath: z.string().min(1),
  expectedPack: z
    .object({
      sha256: z.string().min(1),
      stateRoot: z.string().min(1),
    })
    .optional(),
  expectedQuery: z.string().min(1).optional(),
  expectedHit: z
    .object({
      objectId: z.string().min(1),
      start: z.number().int().nonnegative(),
      end: z.number().int().nonnegative(),
    })
    .refine((hit) => hit.end > hit.start, {
      message: 'expectedHit.end must be greater than expectedHit.start.',
    })
    .optional(),
  expectedExcerpt: z.string().optional(),
  readbackExcerpt: z.string().optional(),
  requireRedactedCaller: z.boolean().optional(),
});

export const VerifyExternalReceiptOutputSchema = z.discriminatedUnion(
  'status',
  [
    z.object({
      status: z.literal('verified'),
      receiptId: z.string(),
      bundleSha256: z.string(),
      verifyReport: VerifyReportSchema,
      citation: CitationSchema,
      disclaimer: z.string(),
    }),
    z.object({
      status: z.literal('abstain'),
      reason: AbstainReasonSchema,
      detail: z.string(),
      disclaimer: z.string(),
    }),
  ]
);

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function stripUtf8Bom(text: string): string {
  return text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
}

function classifyMcpError(
  payload: Record<string, unknown>,
  errorText: string
): AbstainReason {
  const combined = `${String(payload.code ?? '')} ${errorText}`;
  if (/AUDIT_UNAVAILABLE/i.test(combined)) {
    return 'AUDIT_UNAVAILABLE';
  }
  if (
    /POLICY_DENIED|ACCESS_DENIED|UNAUTHORIZED|FORBIDDEN|denied/i.test(combined)
  ) {
    return 'POLICY_DENIED';
  }
  if (/QUERY_INVALID/i.test(combined)) {
    return 'QUERY_INVALID';
  }
  if (
    /IMAGE_INVALID|PIN_MISMATCH|STATE_ROOT_MISMATCH|MOUNT_NOT_FOUND/i.test(
      combined
    )
  ) {
    return 'MOUNT_UNVERIFIED';
  }
  return 'MOUNT_UNVERIFIED';
}

function abstainAnswer(
  imageId: string,
  query: string,
  reason: AbstainReason,
  detail: string
): VerifiedAnswerFlowOutput {
  return {
    status: 'abstain',
    imageId,
    query,
    reason,
    detail,
    disclaimer: RECEIPT_INTEGRITY_DISCLAIMER,
  };
}

async function resolveConfiguredMount(
  configPath: string,
  imageId: string
): Promise<MountEntry | null> {
  let raw: unknown;
  try {
    const text = await readFile(configPath, 'utf8');
    raw = JSON.parse(stripUtf8Bom(text));
  } catch {
    return null;
  }
  if (!isPlainRecord(raw) || !Array.isArray(raw.mounts)) return null;
  for (const item of raw.mounts) {
    if (
      isPlainRecord(item) &&
      item.id === imageId &&
      typeof item.path === 'string' &&
      path.isAbsolute(item.path) &&
      typeof item.sha256 === 'string' &&
      SHA256_PATTERN.test(item.sha256) &&
      typeof item.stateRoot === 'string' &&
      STATE_ROOT_PATTERN.test(item.stateRoot)
    ) {
      return {
        id: item.id,
        path: item.path,
        sha256: item.sha256,
        stateRoot: item.stateRoot,
      };
    }
  }
  return null;
}

export function createVerifiedKnoloFlows(deps: VerifiedFlowDependencies) {
  const ai = deps.ai ?? genkit({});

  const knoloVerifiedAnswerFlow = ai.defineFlow(
    {
      name: 'knoloVerifiedAnswerFlow',
      inputSchema: VerifiedAnswerFlowInputSchema,
      outputSchema: VerifiedAnswerFlowOutputSchema,
    },
    async (input): Promise<VerifiedAnswerFlowOutput> => {
      const { imageId } = input;
      const question = normalizeKnoloQuery(input.question);
      const limit = input.limit ?? 3;
      const redactCaller = input.redactCaller ?? true;
      const requireRedactedCaller = input.requireRedactedCaller ?? true;

      if (!question) {
        return abstainAnswer(
          imageId,
          input.question,
          'QUERY_INVALID',
          'Query must contain at least one non-whitespace character.'
        );
      }

      const mount = await resolveConfiguredMount(deps.configPath, imageId);
      if (!mount) {
        return abstainAnswer(
          imageId,
          question,
          'MOUNT_UNVERIFIED',
          `Mount ${JSON.stringify(imageId)} is not validly configured in ${deps.configPath}.`
        );
      }

      // 1. Verify mounted image integrity over live stdio MCP.
      let verifyToolParsed;
      try {
        verifyToolParsed = parseMcpToolPayload(
          await deps.tools.verify({ imageId })
        );
      } catch (error) {
        return abstainAnswer(
          imageId,
          question,
          'MOUNT_UNVERIFIED',
          `knolo_verify threw: ${
            error instanceof Error ? error.message : String(error)
          }`
        );
      }
      if (verifyToolParsed.isError) {
        return abstainAnswer(
          imageId,
          question,
          classifyMcpError(
            verifyToolParsed.payload,
            verifyToolParsed.errorText
          ),
          verifyToolParsed.errorText
        );
      }
      const verifyResults = Array.isArray(verifyToolParsed.payload.results)
        ? verifyToolParsed.payload.results
        : [];
      const mountVerify = verifyResults.find(
        (entry): entry is Record<string, unknown> =>
          isPlainRecord(entry) && entry.imageId === imageId
      );
      if (
        !mountVerify ||
        mountVerify.valid !== true ||
        mountVerify.byteSha256 !== mount.sha256 ||
        mountVerify.stateRoot !== mount.stateRoot
      ) {
        return abstainAnswer(
          imageId,
          question,
          'MOUNT_UNVERIFIED',
          `knolo_verify did not validate mount ${imageId} at pin ${mount.sha256} / ${mount.stateRoot}.`
        );
      }

      // 2. Search the pinned mount over live stdio MCP.
      let searchParsed;
      try {
        searchParsed = parseMcpToolPayload(
          await deps.tools.search({
            query: question,
            imageIds: [imageId],
            limit,
          })
        );
      } catch (error) {
        const msg = error instanceof Error ? error.message : String(error);
        return abstainAnswer(
          imageId,
          question,
          classifyMcpError({}, msg),
          `knolo_search threw: ${msg}`
        );
      }
      if (searchParsed.isError) {
        return abstainAnswer(
          imageId,
          question,
          classifyMcpError(searchParsed.payload, searchParsed.errorText),
          searchParsed.errorText
        );
      }

      const receipts = Array.isArray(searchParsed.payload.receipts)
        ? searchParsed.payload.receipts
        : [];
      const firstReceipt = receipts.find(
        (entry): entry is Record<string, unknown> =>
          isPlainRecord(entry) &&
          typeof entry.receiptId === 'string' &&
          entry.imageId === imageId
      );
      const receiptId =
        typeof firstReceipt?.receiptId === 'string'
          ? firstReceipt.receiptId
          : '';
      if (!receiptId) {
        return abstainAnswer(
          imageId,
          question,
          'RECEIPT_MISSING',
          'knolo_search returned no query receipt id; host abstains fail-closed.'
        );
      }

      const hits = Array.isArray(searchParsed.payload.hits)
        ? searchParsed.payload.hits
        : [];
      const topHit = hits[0];
      if (!isPlainRecord(topHit)) {
        return abstainAnswer(
          imageId,
          question,
          'NO_VERIFIED_EVIDENCE',
          `knolo_search returned zero hits for ${JSON.stringify(question)} (receipt ${receiptId}).`
        );
      }

      const hitImageId =
        typeof topHit.imageId === 'string' ? topHit.imageId : '';
      const objectId =
        typeof topHit.objectId === 'string' ? topHit.objectId : '';
      const stateRoot =
        typeof topHit.stateRoot === 'string' ? topHit.stateRoot : '';
      const start =
        typeof topHit.start === 'number' && Number.isInteger(topHit.start)
          ? topHit.start
          : -1;
      const end =
        typeof topHit.end === 'number' && Number.isInteger(topHit.end)
          ? topHit.end
          : -1;
      const excerpt = typeof topHit.excerpt === 'string' ? topHit.excerpt : '';
      const hitReceiptId =
        typeof topHit.receiptId === 'string' ? topHit.receiptId : undefined;
      if (
        hitImageId !== imageId ||
        !objectId ||
        stateRoot !== mount.stateRoot ||
        start < 0 ||
        end <= start ||
        !excerpt ||
        (hitReceiptId !== undefined && hitReceiptId !== receiptId)
      ) {
        return abstainAnswer(
          imageId,
          question,
          'EVIDENCE_NOT_IN_RECEIPT',
          'Top search hit is missing valid pinned coordinates, receipt binding, or excerpt.'
        );
      }

      // 3. Read back the exact span via knolo_get at the search stateRoot.
      let getParsed;
      try {
        getParsed = parseMcpToolPayload(
          await deps.tools.get({
            imageId,
            objectId,
            stateRoot,
            start,
            end,
          })
        );
      } catch (error) {
        const msg = error instanceof Error ? error.message : String(error);
        return abstainAnswer(
          imageId,
          question,
          classifyMcpError({}, msg),
          `knolo_get threw: ${msg}`
        );
      }
      if (getParsed.isError) {
        return abstainAnswer(
          imageId,
          question,
          classifyMcpError(getParsed.payload, getParsed.errorText),
          getParsed.errorText
        );
      }
      const readbackContent =
        typeof getParsed.payload.content === 'string'
          ? getParsed.payload.content
          : '';
      if (readbackContent !== excerpt) {
        return abstainAnswer(
          imageId,
          question,
          'EVIDENCE_NOT_IN_RECEIPT',
          'knolo_get readback content did not match the search hit excerpt.'
        );
      }

      // 4. Export a portable receipt bundle from auditDir.
      try {
        await mkdir(deps.bundleOutDir, { recursive: true });
      } catch (error) {
        return abstainAnswer(
          imageId,
          question,
          'RECEIPT_EXPORT_FAILED',
          `Could not create receipt bundle output directory: ${
            error instanceof Error ? error.message : String(error)
          }`
        );
      }
      const bundlePath = path.join(
        deps.bundleOutDir,
        `${receiptId}-${randomUUID().slice(0, 8)}.bundle.json`
      );
      const exported = await exportReceiptBundle({
        receiptId,
        configPath: deps.configPath,
        outPath: bundlePath,
        redact: redactCaller,
        ...(deps.cli === undefined ? {} : { cli: deps.cli }),
      });
      if (!exported.ok) {
        return abstainAnswer(
          imageId,
          question,
          'RECEIPT_EXPORT_FAILED',
          `knolo receipt export failed: ${exported.detail}`
        );
      }

      // 5. Enforce fail-closed receipt verify + receipt cite + host bindings.
      const expectedPack: PackPin = {
        sha256: mount.sha256,
        stateRoot: mount.stateRoot,
      };
      const expectedHit: HitSpan = { objectId, start, end };
      const gate = await verifyReceiptBundleAndCite({
        bundlePath,
        packPath: mount.path,
        expectedPack,
        expectedQuery: question,
        expectedHit,
        expectedExcerpt: excerpt,
        readbackExcerpt: readbackContent,
        requireRedactedCaller,
        ...(deps.cli === undefined ? {} : { cli: deps.cli }),
      });
      if (gate.status === 'abstain') {
        return abstainAnswer(imageId, question, gate.reason, gate.detail);
      }

      return {
        status: 'verified',
        imageId,
        query: question,
        excerpt,
        coordinate: {
          imageId,
          objectId,
          stateRoot,
          start,
          end,
        },
        receiptId: gate.receiptId,
        bundlePath,
        verifyReport: gate.verifyReport as ReceiptVerifyReport,
        citation: gate.citation as VerifiedAnswerCitation,
        disclaimer: gate.disclaimer,
      };
    }
  );

  const knoloVerifyReceiptFlow = ai.defineFlow(
    {
      name: 'knoloVerifyReceiptFlow',
      inputSchema: VerifyExternalReceiptInputSchema,
      outputSchema: VerifyExternalReceiptOutputSchema,
    },
    async (input) => {
      const gate = await verifyReceiptBundleAndCite({
        bundlePath: input.bundlePath,
        packPath: input.packPath,
        ...(input.expectedPack === undefined
          ? {}
          : { expectedPack: input.expectedPack }),
        ...(input.expectedQuery === undefined
          ? {}
          : { expectedQuery: input.expectedQuery }),
        ...(input.expectedHit === undefined
          ? {}
          : { expectedHit: input.expectedHit }),
        ...(input.expectedExcerpt === undefined
          ? {}
          : { expectedExcerpt: input.expectedExcerpt }),
        ...(input.readbackExcerpt === undefined
          ? {}
          : { readbackExcerpt: input.readbackExcerpt }),
        ...(input.requireRedactedCaller === undefined
          ? {}
          : { requireRedactedCaller: input.requireRedactedCaller }),
        ...(deps.cli === undefined ? {} : { cli: deps.cli }),
      });
      if (gate.status === 'abstain') {
        return {
          status: 'abstain' as const,
          reason: gate.reason,
          detail: gate.detail,
          disclaimer: gate.disclaimer,
        };
      }
      return {
        status: 'verified' as const,
        receiptId: gate.receiptId,
        bundleSha256: gate.bundleSha256,
        verifyReport: gate.verifyReport,
        citation: gate.citation,
        disclaimer: gate.disclaimer,
      };
    }
  );

  return { ai, knoloVerifiedAnswerFlow, knoloVerifyReceiptFlow };
}
