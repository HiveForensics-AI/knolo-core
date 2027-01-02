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
export const KAR_SATISFIED_STATEMENT =
  'SATISFIED means evidence requirements were met. It does not mean a claim is proven.';
export const CORTEX_VERIFY_STATEMENT =
  'Verification checks that the trace matches the image. It does not mean the answer is true.';

const MAX_PROTO_SCAN_NODES = 65536;
const MAX_PROTO_SCAN_KEYS = 65536;

type ProtoScanOutcome = 'ok' | 'proto' | 'invalid';

function isArraySafe(value: unknown): boolean | null {
  try {
    return Array.isArray(value);
  } catch {
    return null;
  }
}

function inspectProtoSafety(root: unknown): ProtoScanOutcome {
  const stack: unknown[] = [root];
  const seen = new Set<object>();
  let scannedKeys = 0;

  while (stack.length > 0) {
    const current = stack.pop();
    if (typeof current !== 'object' || current === null) {
      continue;
    }
    if (seen.has(current)) {
      continue;
    }
    if (seen.size >= MAX_PROTO_SCAN_NODES) {
      return 'invalid';
    }
    seen.add(current);

    let keys: string[];
    try {
      if (Object.prototype.hasOwnProperty.call(current, '__proto__')) {
        return 'proto';
      }
      // Exercise IsArray inside try so revoked Proxies fail closed.
      Array.isArray(current);
      // Object.keys enumerates only populated own keys in O(populated)
      // instead of O(array.length), preventing sparse-array DoS hangs.
      keys = Object.keys(current);
    } catch {
      return 'invalid';
    }

    for (let index = 0; index < keys.length; index += 1) {
      scannedKeys += 1;
      if (scannedKeys > MAX_PROTO_SCAN_KEYS) {
        return 'invalid';
      }
      const key = keys[index]!;
      let child: unknown;
      try {
        child = (current as Record<string, unknown>)[key];
      } catch {
        return 'invalid';
      }
      if (typeof child === 'object' && child !== null) {
        stack.push(child);
      }
    }
  }
  return 'ok';
}

// Zod's z.record() and z.object() silently strip own "__proto__" keys when
// building their output object, hiding unexpected fields from KAR validation
// and mutating KAR/Cortex tool payloads before verification.
function guardProto<T extends z.ZodType>(label: string, schema: T) {
  return z.preprocess((value, context) => {
    if (typeof value === 'object' && value !== null) {
      const arrayFlag = isArraySafe(value);
      if (arrayFlag === null) {
        context.addIssue({
          code: 'custom',
          message: `${label} must be a valid JSON object.`,
        });
        return z.NEVER;
      }
      if (!arrayFlag) {
        const outcome = inspectProtoSafety(value);
        if (outcome === 'proto') {
          context.addIssue({
            code: 'custom',
            message: `${label} must not contain an own __proto__ property.`,
          });
          return z.NEVER;
        }
        if (outcome === 'invalid') {
          context.addIssue({
            code: 'custom',
            message: `${label} must be a valid JSON object.`,
          });
          return z.NEVER;
        }
      }
    }
    return value;
  }, schema);
}

const jsonObject = (label: string) =>
  guardProto(label, z.record(z.string(), z.unknown()));

const planSchema = jsonObject('KAR plan');
const dossierSchema = guardProto(
  'KAR dossier',
  z.object({
    manifest: z.unknown(),
    certificate: z.unknown(),
    evaluation: z.unknown().nullish(),
    evidenceMarkdown: z.string().nullish(),
  })
);

function asToolError(error: unknown): unknown {
  if (error instanceof KarError) {
    return new KnoloPluginError('QUERY_INVALID', error.message);
  }
  return error;
}

function assertPlanSize(plan: unknown): void {
  let encoded: string;
  try {
    const serialized = JSON.stringify(plan);
    if (typeof serialized !== 'string') {
      throw new KnoloPluginError(
        'QUERY_INVALID',
        'KAR plan must be a JSON object.'
      );
    }
    encoded = serialized;
  } catch (error) {
    if (error instanceof KnoloPluginError) throw error;
    throw new KnoloPluginError(
      'QUERY_INVALID',
      'KAR plan must be a JSON object.'
    );
  }
  if (new TextEncoder().encode(encoded).length > MAX_KAR_PLAN_BYTES) {
    throw new KnoloPluginError(
      'QUERY_INVALID',
      `KAR plan exceeds ${MAX_KAR_PLAN_BYTES} UTF-8 bytes.`
    );
  }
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
  try {
    if (!answer || typeof answer !== 'object' || Array.isArray(answer)) {
      return false;
    }
    const record = answer as {
      karEvaluations?: unknown;
      image?: { knowledgeRoot?: unknown } | null;
    };
    const karEvaluations = Object.prototype.hasOwnProperty.call(
      record,
      'karEvaluations'
    )
      ? record.karEvaluations
      : undefined;
    if (Array.isArray(karEvaluations) && karEvaluations.length > 0) return true;
    const image = Object.prototype.hasOwnProperty.call(record, 'image')
      ? record.image
      : undefined;
    if (image && typeof image === 'object' && !Array.isArray(image)) {
      return (
        Object.prototype.hasOwnProperty.call(image, 'knowledgeRoot') &&
        typeof image.knowledgeRoot === 'string'
      );
    }
    return false;
  } catch {
    return false;
  }
}

function omitted(value: unknown): value is null | undefined {
  return value === undefined || value === null;
}

function questionOf(
  answer: unknown,
  supplied: string | null | undefined
): string {
  if (!omitted(supplied)) return supplied;
  try {
    if (
      answer &&
      typeof answer === 'object' &&
      !Array.isArray(answer) &&
      Object.prototype.hasOwnProperty.call(answer, 'question')
    ) {
      const q = (answer as { question?: unknown }).question;
      if (typeof q === 'string') return q;
    }
  } catch {
    return '';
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
          result: jsonObject('KAR result').nullish(),
          dossier: dossierSchema.nullish(),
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
        assertPlanSize(plan);
        const resultValue = omitted(result) ? undefined : result;
        const dossierValue = omitted(dossier) ? undefined : dossier;
        if ((resultValue === undefined) === (dossierValue === undefined)) {
          throw new KnoloPluginError(
            'QUERY_INVALID',
            'Provide exactly one of result or dossier.'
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
        answer: jsonObject('Cortex answer'),
      }),
      annotations: readOnly,
    },
    async ({ mountId, question, answer }) => {
      try {
        await refresh?.();
        const caller = callerFrom(server, agentId, sessionId);
        const mount = service.readAuthorizedMount(mountId, caller);
        const pinned = graphs.get(mountId);
        const usedGraph = bindsGraph(answer) ? pinned : undefined;
        const verdict = await verifyCortexAnswer({
          image: mount.image.bytes,
          question: questionOf(answer, question),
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
