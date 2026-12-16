import { verifyCortexAnswer } from '@knolo/core/cortex';
import {
  evaluateKar,
  KarError,
  verifyKar,
  verifyKarDossier,
} from '@knolo/core/kar';
import { KnoloPluginError, type KnoloOpenClawService } from '@knolo/tools';
import { type McpServer } from '@modelcontextprotocol/server';
import * as z from 'zod/v4';
import type { PinnedKarGraph } from './graphs.js';
import type { ImageRefresh } from './refresh.js';
import { callerFrom, failure, success } from './tool-response.js';

const readOnly = {
  readOnlyHint: true,
  destructiveHint: false,
  idempotentHint: true,
  openWorldHint: false,
} as const;

export const MAX_KAR_PLAN_BYTES = 65536;
export const MAX_KAR_TEXT_BYTES = 65536;
export const MAX_VERIFICATION_PAYLOAD_BYTES = 2 * 1024 * 1024;
export const KAR_SATISFIED_STATEMENT =
  'SATISFIED means evidence requirements were met. It does not mean a claim is proven.';
export const CORTEX_VERIFY_STATEMENT =
  'Verification checks that the trace matches the image. It does not mean the answer is true.';

const planSchema = z.record(z.string(), z.unknown());
const utf8Encoder = new TextEncoder();

function asToolError(error: unknown): unknown {
  if (error instanceof KarError) {
    return new KnoloPluginError('QUERY_INVALID', error.message);
  }
  return error;
}

function assertTextSize(
  name: string,
  value: string,
  maxBytes = MAX_KAR_TEXT_BYTES
): void {
  if (utf8Encoder.encode(value).length > maxBytes) {
    throw new KnoloPluginError(
      'QUERY_INVALID',
      `${name} exceeds ${maxBytes} UTF-8 bytes.`
    );
  }
}

function assertJsonSize(name: string, value: unknown, maxBytes: number): void {
  let encoded: string;
  try {
    const serialized = JSON.stringify(value);
    if (typeof serialized !== 'string') {
      throw new KnoloPluginError(
        'QUERY_INVALID',
        `${name} must be a JSON object.`
      );
    }
    encoded = serialized;
  } catch (error) {
    if (error instanceof KnoloPluginError) throw error;
    throw new KnoloPluginError(
      'QUERY_INVALID',
      `${name} must be a JSON object.`
    );
  }
  if (utf8Encoder.encode(encoded).length > maxBytes) {
    throw new KnoloPluginError(
      'QUERY_INVALID',
      `${name} exceeds ${maxBytes} UTF-8 bytes.`
    );
  }
}

function assertPlanSize(plan: unknown): void {
  assertJsonSize('KAR plan', plan, MAX_KAR_PLAN_BYTES);
}

function requireGraph(
  graphs: ReadonlyMap<string, PinnedKarGraph>,
  mountId: string
): PinnedKarGraph {
  const pinned = graphs.get(mountId);
  if (!pinned) {
    throw new KnoloPluginError(
      'IMAGE_UNAVAILABLE',
      `Mount ${mountId} has no pinned KAR graph.`
    );
  }
  return pinned;
}

// A trace from a session with a bound graph has knowledgeRoot in its image
// identity, even when no KAR evaluation ran. It verifies only with the graph.
function bindsGraph(answer: unknown): boolean {
  if (!answer || typeof answer !== 'object' || Array.isArray(answer))
    return false;
  const { karEvaluations, image } = answer as {
    karEvaluations?: unknown;
    image?: { knowledgeRoot?: unknown } | null;
  };
  if (Array.isArray(karEvaluations) && karEvaluations.length > 0) return true;
  return typeof image?.knowledgeRoot === 'string';
}

function omitted(value: unknown): value is null | undefined {
  return value === undefined || value === null;
}

function questionOf(
  answer: unknown,
  supplied: string | null | undefined
): string {
  if (!omitted(supplied)) return supplied;
  if (
    answer &&
    typeof answer === 'object' &&
    'question' in answer &&
    typeof answer.question === 'string'
  ) {
    return answer.question;
  }
  return '';
}

export function registerKarTools(
  server: McpServer,
  options: {
    service: KnoloOpenClawService;
    agentId: string;
    sessionId?: string;
    graphs: ReadonlyMap<string, PinnedKarGraph>;
    refresh?: ImageRefresh;
  }
): void {
  const { service, agentId, sessionId, graphs, refresh } = options;

  server.registerTool(
    'knolo_kar_evaluate',
    {
      description: `Evaluate a proposition against a pinned KAR graph. ${KAR_SATISFIED_STATEMENT}`,
      inputSchema: z.object({
        mountId: z.string().min(1),
        proposition: z.string().min(1),
        plan: planSchema,
      }),
      annotations: readOnly,
    },
    async ({ mountId, proposition, plan }) => {
      try {
        await refresh?.();
        assertTextSize('KAR proposition', proposition);
        assertPlanSize(plan);
        const caller = callerFrom(server, agentId, sessionId);
        const mount = service.readAuthorizedMount(mountId, caller);
        const pinned = requireGraph(graphs, mountId);
        const evaluation = evaluateKar(pinned.session, { proposition, plan });
        const receipt = await service.writeEvidenceReceipt({
          imageId: mount.id,
          byteSha256: mount.byteSha256,
          stateRoot: mount.stateRoot,
          caller,
          tool: 'knolo_kar_evaluate',
          graphSha256: pinned.graphSha256,
          outcome: {
            status: evaluation.status,
            ...(evaluation.code ? { code: evaluation.code } : {}),
            roots: evaluation.certificate.roots,
          },
        });
        return success({
          status: evaluation.status,
          code: evaluation.code,
          evidenceIds: evaluation.selectedEvidence.map((item) => item.id),
          roots: evaluation.certificate.roots,
          statement: KAR_SATISFIED_STATEMENT,
          receiptId: receipt.receiptId,
        });
      } catch (error) {
        return failure(asToolError(error));
      }
    }
  );

  server.registerTool(
    'knolo_kar_verify',
    {
      description:
        'Verify a KAR result or dossier against the pinned image and graph.',
      inputSchema: z
        .object({
          mountId: z.string().min(1),
          proposition: z.string().min(1),
          plan: planSchema,
          result: z.record(z.string(), z.unknown()).nullish(),
          dossier: z
            .object({
              manifest: z.unknown(),
              certificate: z.unknown(),
              evaluation: z.unknown().nullish(),
              evidenceMarkdown: z.string().nullish(),
            })
            .nullish(),
        })
        .superRefine((value, context) => {
          const selected =
            Number(!omitted(value.result)) + Number(!omitted(value.dossier));
          if (selected !== 1) {
            context.addIssue({
              code: 'custom',
              message: 'Provide exactly one of result or dossier.',
            });
          }
        }),
      annotations: readOnly,
    },
    async ({ mountId, proposition, plan, result, dossier }) => {
      try {
        await refresh?.();
        assertTextSize('KAR proposition', proposition);
        assertPlanSize(plan);
        const resultValue = omitted(result) ? undefined : result;
        const dossierValue = omitted(dossier) ? undefined : dossier;
        if ((resultValue === undefined) === (dossierValue === undefined)) {
          throw new KnoloPluginError(
            'QUERY_INVALID',
            'Provide exactly one of result or dossier.'
          );
        }
        if (resultValue !== undefined) {
          assertJsonSize(
            'KAR result',
            resultValue,
            MAX_VERIFICATION_PAYLOAD_BYTES
          );
        }
        if (dossierValue !== undefined) {
          assertJsonSize(
            'KAR dossier',
            dossierValue,
            MAX_VERIFICATION_PAYLOAD_BYTES
          );
        }
        const caller = callerFrom(server, agentId, sessionId);
        const mount = service.readAuthorizedMount(mountId, caller);
        const pinned = requireGraph(graphs, mountId);
        const verdict = dossierValue
          ? verifyKarDossier({
              image: mount.image,
              graph: pinned.graph,
              plan,
              proposition,
              manifest: dossierValue.manifest,
              certificate: dossierValue.certificate,
              ...(omitted(dossierValue.evaluation)
                ? {}
                : { evaluation: dossierValue.evaluation }),
              ...(omitted(dossierValue.evidenceMarkdown)
                ? {}
                : { evidenceMarkdown: dossierValue.evidenceMarkdown }),
            })
          : verifyKar({
              image: mount.image,
              graph: pinned.graph,
              proposition,
              plan,
              result: resultValue,
            });
        const receipt = await service.writeEvidenceReceipt({
          imageId: mount.id,
          byteSha256: mount.byteSha256,
          stateRoot: mount.stateRoot,
          caller,
          tool: 'knolo_kar_verify',
          graphSha256: pinned.graphSha256,
          outcome: {
            ok: verdict.ok,
            code: verdict.code,
            ...(verdict.status ? { status: verdict.status } : {}),
          },
        });
        return success({
          ok: verdict.ok,
          code: verdict.code,
          reason: verdict.reason,
          receiptId: receipt.receiptId,
        });
      } catch (error) {
        return failure(asToolError(error));
      }
    }
  );

  server.registerTool(
    'knolo_cortex_verify',
    {
      description: `Verify a Cortex trace against a pinned Knowledge Image. ${CORTEX_VERIFY_STATEMENT}`,
      inputSchema: z.object({
        mountId: z.string().min(1),
        question: z.string().min(1).nullish(),
        answer: z.record(z.string(), z.unknown()),
      }),
      annotations: readOnly,
    },
    async ({ mountId, question, answer }) => {
      try {
        await refresh?.();
        const resolvedQuestion = questionOf(answer, question);
        assertTextSize('Cortex question', resolvedQuestion);
        assertJsonSize('Cortex answer', answer, MAX_VERIFICATION_PAYLOAD_BYTES);
        const caller = callerFrom(server, agentId, sessionId);
        const mount = service.readAuthorizedMount(mountId, caller);
        const pinned = graphs.get(mountId);
        const usedGraph = bindsGraph(answer) ? pinned : undefined;
        const verdict = await verifyCortexAnswer({
          image: mount.image.bytes,
          question: resolvedQuestion,
          result: answer,
          ...(usedGraph ? { graph: usedGraph.graph } : {}),
        });
        const receipt = await service.writeEvidenceReceipt({
          imageId: mount.id,
          byteSha256: mount.byteSha256,
          stateRoot: mount.stateRoot,
          caller,
          tool: 'knolo_cortex_verify',
          graphSha256: usedGraph ? usedGraph.graphSha256 : null,
          outcome: verdict.ok
            ? {
                ok: true,
                roots: {
                  traceRoot: verdict.traceRoot,
                  answerRoot: verdict.answerRoot,
                  evidenceRoot: verdict.evidenceRoot,
                },
              }
            : { ok: false, code: verdict.code },
        });
        return success({
          ok: verdict.ok,
          ...(verdict.ok
            ? {
                traceRoot: verdict.traceRoot,
                answerRoot: verdict.answerRoot,
                evidenceRoot: verdict.evidenceRoot,
              }
            : { code: verdict.code, message: verdict.message }),
          statement: CORTEX_VERIFY_STATEMENT,
          receiptId: receipt.receiptId,
        });
      } catch (error) {
        return failure(asToolError(error));
      }
    }
  );
}
