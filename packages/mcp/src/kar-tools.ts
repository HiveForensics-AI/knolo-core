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

function hasOwnProtoKey(root: unknown): boolean {
  const stack: unknown[] = [root];
  const seen = new Set<object>();
  while (stack.length > 0) {
    const current = stack.pop();
    if (typeof current !== 'object' || current === null) {
      continue;
    }
    if (seen.has(current)) {
      continue;
    }
    seen.add(current);
    if (Array.isArray(current)) {
      for (let index = 0; index < current.length; index += 1) {
        if (Object.prototype.hasOwnProperty.call(current, index)) {
          stack.push(current[index]);
        }
      }
      continue;
    }
    if (Object.prototype.hasOwnProperty.call(current, '__proto__')) {
      return true;
    }
    for (const key of Object.keys(current)) {
      stack.push((current as Record<string, unknown>)[key]);
    }
  }
  return false;
}

// Zod's z.record() and z.object() silently strip own "__proto__" keys when
// building their output object, hiding unexpected fields from KAR validation
// and mutating KAR/Cortex tool payloads before verification.
function guardProto<T extends z.ZodType>(label: string, schema: T) {
  return z.preprocess((value, context) => {
    if (
      typeof value === 'object' &&
      value !== null &&
      !Array.isArray(value) &&
      hasOwnProtoKey(value)
    ) {
      context.addIssue({
        code: 'custom',
        message: `${label} must not contain an own __proto__ property.`,
      });
      return z.NEVER;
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

const OBJECT_PROTO = Object.prototype;
const DATE_GET_TIME = Date.prototype.getTime;
const REGEXP_EXEC = RegExp.prototype.exec;
const MAP_SIZE = Object.getOwnPropertyDescriptor(Map.prototype, 'size')?.get;
const SET_SIZE = Object.getOwnPropertyDescriptor(Set.prototype, 'size')?.get;
const ARRAY_BUFFER_BYTE_LENGTH = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'byteLength'
)?.get;
const SHARED_ARRAY_BUFFER_BYTE_LENGTH =
  typeof SharedArrayBuffer === 'function'
    ? Object.getOwnPropertyDescriptor(SharedArrayBuffer.prototype, 'byteLength')
        ?.get
    : undefined;
const WEAK_MAP_HAS = WeakMap.prototype.has;
const WEAK_SET_HAS = WeakSet.prototype.has;
const PROMISE_THEN = Promise.prototype.then;

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (value === null || typeof value !== 'object') return false;
  const proto = Object.getPrototypeOf(value);
  if (proto !== OBJECT_PROTO && proto !== null) return false;
  if (Array.isArray(value) || ArrayBuffer.isView(value)) return false;
  try {
    DATE_GET_TIME.call(value);
    return false;
  } catch {}
  try {
    REGEXP_EXEC.call(value, '');
    return false;
  } catch {}
  if (MAP_SIZE) {
    try {
      MAP_SIZE.call(value);
      return false;
    } catch {}
  }
  if (SET_SIZE) {
    try {
      SET_SIZE.call(value);
      return false;
    } catch {}
  }
  if (ARRAY_BUFFER_BYTE_LENGTH) {
    try {
      ARRAY_BUFFER_BYTE_LENGTH.call(value);
      return false;
    } catch {}
  }
  if (SHARED_ARRAY_BUFFER_BYTE_LENGTH) {
    try {
      SHARED_ARRAY_BUFFER_BYTE_LENGTH.call(value);
      return false;
    } catch {}
  }
  try {
    WEAK_MAP_HAS.call(value, value);
    return false;
  } catch {}
  try {
    WEAK_SET_HAS.call(value, value);
    return false;
  } catch {}
  try {
    PROMISE_THEN.call(value);
    return false;
  } catch {}
  return true;
}

const HAS_OWN = Object.prototype.hasOwnProperty;
const MAP_GET = Map.prototype.get;

function ownField(record: Record<string, unknown>, key: string): unknown {
  return HAS_OWN.call(record, key) ? record[key] : undefined;
}

function isMapLike(
  value: unknown
): value is ReadonlyMap<string, PinnedKarGraph> {
  if (!value || typeof value !== 'object') return false;
  try {
    MAP_GET.call(value, '');
    return true;
  } catch {
    return typeof (value as { get?: unknown }).get === 'function';
  }
}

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
  if (
    !server ||
    typeof server !== 'object' ||
    typeof server.registerTool !== 'function'
  ) {
    throw new KnoloPluginError(
      'IMAGE_INVALID',
      'KAR tool registration requires an MCP server.'
    );
  }
  if (!isPlainRecord(options)) {
    throw new KnoloPluginError(
      'IMAGE_INVALID',
      'KAR tool registration options must be a plain object.'
    );
  }
  const service = ownField(options, 'service') as KnoloOpenClawService;
  if (!service || typeof service !== 'object') {
    throw new KnoloPluginError(
      'IMAGE_INVALID',
      'KAR tool registration requires a valid service.'
    );
  }
  const agentId = ownField(options, 'agentId');
  if (typeof agentId !== 'string' || !agentId.trim()) {
    throw new KnoloPluginError(
      'IMAGE_INVALID',
      'KAR tool registration requires a non-empty agentId.'
    );
  }
  const sessionId = ownField(options, 'sessionId') as string | undefined;
  if (sessionId !== undefined && typeof sessionId !== 'string') {
    throw new KnoloPluginError(
      'IMAGE_INVALID',
      'KAR tool registration sessionId must be a string when present.'
    );
  }
  const graphs = ownField(options, 'graphs') as ReadonlyMap<
    string,
    PinnedKarGraph
  >;
  if (!isMapLike(graphs)) {
    throw new KnoloPluginError(
      'IMAGE_INVALID',
      'KAR tool registration requires a pinned graphs map.'
    );
  }
  const refresh = ownField(options, 'refresh') as ImageRefresh | undefined;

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
