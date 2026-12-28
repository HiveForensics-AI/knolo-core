import { verifyCortexAnswer } from '@knolo/core/cortex';
import { evaluateKar, verifyKar, verifyKarDossier } from '@knolo/core/kar';
import {
  KnoloPluginError,
  type KnoloCaller,
  type KnoloOpenClawService,
} from '@knolo/tools';
import type { PinnedKarGraph } from './graphs.js';

export const MAX_KAR_PLAN_BYTES = 65536;
export const MAX_KAR_PROPOSITION_BYTES = 4096;
export const MAX_KAR_VERIFY_BYTES = 512 * 1024;
export const MAX_CORTEX_QUESTION_BYTES = 4096;
export const MAX_CORTEX_ANSWER_BYTES = 512 * 1024;
const MAX_JSON_DEPTH = 64;
const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const utf8Encoder = new TextEncoder();
export const KAR_SATISFIED_STATEMENT =
  'SATISFIED means evidence requirements were met. It does not mean a claim is proven.';
export const CORTEX_VERIFY_STATEMENT =
  'Verification checks that the trace matches the image. It does not mean the answer is true.';

function addBytes(
  budget: { bytes: number },
  amount: number,
  maxBytes: number,
  label: string
): void {
  budget.bytes += amount;
  if (budget.bytes > maxBytes) {
    throw new KnoloPluginError(
      'QUERY_INVALID',
      `${label} exceeds ${maxBytes} UTF-8 bytes.`
    );
  }
}

function measureStringJsonBytes(
  value: string,
  budget: { bytes: number },
  maxBytes: number,
  label: string
): void {
  // Lower-bound length check before allocating escaped/encoded string bytes.
  if (value.length + 2 > maxBytes - budget.bytes) {
    throw new KnoloPluginError(
      'QUERY_INVALID',
      `${label} exceeds ${maxBytes} UTF-8 bytes.`
    );
  }
  addBytes(
    budget,
    utf8Encoder.encode(JSON.stringify(value)).length,
    maxBytes,
    label
  );
}

function walkAndMeasureJson(
  value: unknown,
  label: string,
  maxBytes: number,
  budget: { bytes: number },
  ancestors: Set<object>,
  depth: number,
  allowCustomPrototype: boolean
): void {
  if (depth > MAX_JSON_DEPTH) {
    throw new KnoloPluginError(
      'QUERY_INVALID',
      `${label} exceeds maximum nesting depth of ${MAX_JSON_DEPTH}.`
    );
  }
  if (value === null) {
    addBytes(budget, 4, maxBytes, label);
    return;
  }
  switch (typeof value) {
    case 'boolean':
      addBytes(budget, value ? 4 : 5, maxBytes, label);
      return;
    case 'number':
      addBytes(
        budget,
        Number.isFinite(value) ? String(value).length : 4,
        maxBytes,
        label
      );
      return;
    case 'string':
      measureStringJsonBytes(value, budget, maxBytes, label);
      return;
    case 'bigint':
      throw new KnoloPluginError(
        'QUERY_INVALID',
        `${label} must be a JSON object.`
      );
    case 'object':
      break;
    default:
      throw new KnoloPluginError(
        'QUERY_INVALID',
        `${label} must be a JSON object.`
      );
  }
  if (ancestors.has(value)) {
    throw new KnoloPluginError(
      'QUERY_INVALID',
      `${label} must be a JSON object.`
    );
  }
  if (Array.isArray(value)) {
    addBytes(budget, 2, maxBytes, label);
    ancestors.add(value);
    try {
      for (let index = 0; index < value.length; index += 1) {
        if (index > 0) addBytes(budget, 1, maxBytes, label);
        const item = value[index];
        if (
          item === undefined ||
          typeof item === 'function' ||
          typeof item === 'symbol'
        ) {
          addBytes(budget, 4, maxBytes, label);
          continue;
        }
        walkAndMeasureJson(
          item,
          label,
          maxBytes,
          budget,
          ancestors,
          depth + 1,
          allowCustomPrototype
        );
      }
    } finally {
      ancestors.delete(value);
    }
    return;
  }
  const proto = Object.getPrototypeOf(value);
  if (!allowCustomPrototype && proto !== Object.prototype && proto !== null) {
    throw new KnoloPluginError(
      'QUERY_INVALID',
      `${label} must be a plain JSON object.`
    );
  }
  addBytes(budget, 2, maxBytes, label);
  ancestors.add(value);
  try {
    let emitted = 0;
    for (const key of Object.keys(value)) {
      if (FORBIDDEN_KEYS.has(key)) {
        throw new KnoloPluginError(
          'QUERY_INVALID',
          `${label} contains forbidden property ${key}.`
        );
      }
      const prop = (value as Record<string, unknown>)[key];
      if (
        prop === undefined ||
        typeof prop === 'function' ||
        typeof prop === 'symbol'
      ) {
        continue;
      }
      if (emitted > 0) addBytes(budget, 1, maxBytes, label);
      emitted += 1;
      measureStringJsonBytes(key, budget, maxBytes, label);
      addBytes(budget, 1, maxBytes, label);
      walkAndMeasureJson(
        prop,
        label,
        maxBytes,
        budget,
        ancestors,
        depth + 1,
        allowCustomPrototype
      );
    }
  } finally {
    ancestors.delete(value);
  }
}

function assertTextSize(value: string, maxBytes: number, label: string): void {
  if (utf8Encoder.encode(value).length > maxBytes) {
    throw new KnoloPluginError(
      'QUERY_INVALID',
      `${label} exceeds ${maxBytes} UTF-8 bytes.`
    );
  }
}

function assertJsonSize(
  value: unknown,
  maxBytes: number,
  label: string,
  options?: { allowCustomPrototype?: boolean }
): void {
  if (
    value === undefined ||
    typeof value === 'function' ||
    typeof value === 'symbol'
  ) {
    throw new KnoloPluginError(
      'QUERY_INVALID',
      `${label} must be a JSON object.`
    );
  }
  walkAndMeasureJson(
    value,
    label,
    maxBytes,
    { bytes: 0 },
    new Set<object>(),
    0,
    options?.allowCustomPrototype ?? false
  );
}

export function assertPlanSize(plan: unknown): void {
  assertJsonSize(plan, MAX_KAR_PLAN_BYTES, 'KAR plan');
}

export function requireGraph(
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
  const record = answer as Record<string, unknown>;
  const karEvaluations = Object.hasOwn(record, 'karEvaluations')
    ? record.karEvaluations
    : undefined;
  if (Array.isArray(karEvaluations) && karEvaluations.length > 0) return true;
  const image = Object.hasOwn(record, 'image') ? record.image : undefined;
  if (!image || typeof image !== 'object' || Array.isArray(image)) return false;
  const imageRecord = image as Record<string, unknown>;
  return (
    Object.hasOwn(imageRecord, 'knowledgeRoot') &&
    typeof imageRecord.knowledgeRoot === 'string'
  );
}

function questionOf(answer: unknown, supplied: string | undefined): string {
  if (supplied !== undefined) return supplied;
  if (
    answer &&
    typeof answer === 'object' &&
    !Array.isArray(answer) &&
    Object.hasOwn(answer, 'question') &&
    typeof (answer as Record<string, unknown>).question === 'string'
  ) {
    return (answer as Record<string, unknown>).question as string;
  }
  return '';
}

export async function evaluateEvidence(input: {
  service: KnoloOpenClawService;
  graphs: ReadonlyMap<string, PinnedKarGraph>;
  caller: KnoloCaller;
  mountId: string;
  proposition: string;
  plan: unknown;
}) {
  assertTextSize(
    input.proposition,
    MAX_KAR_PROPOSITION_BYTES,
    'KAR proposition'
  );
  assertPlanSize(input.plan);
  const mount = input.service.readAuthorizedMount(input.mountId, input.caller);
  const pinned = requireGraph(input.graphs, input.mountId);
  const evaluation = evaluateKar(pinned.session, {
    proposition: input.proposition,
    plan: input.plan,
  });
  const receipt = await input.service.writeEvidenceReceipt({
    imageId: mount.id,
    byteSha256: mount.byteSha256,
    stateRoot: mount.stateRoot,
    caller: input.caller,
    tool: 'knolo_kar_evaluate',
    graphSha256: pinned.graphSha256,
    outcome: {
      status: evaluation.status,
      ...(evaluation.code ? { code: evaluation.code } : {}),
      roots: evaluation.certificate.roots,
    },
  });
  return {
    status: evaluation.status,
    code: evaluation.code,
    evidenceIds: evaluation.selectedEvidence.map((item) => item.id),
    roots: evaluation.certificate.roots,
    statement: KAR_SATISFIED_STATEMENT,
    receiptId: receipt.receiptId,
  };
}

export async function verifyEvidence(input: {
  service: KnoloOpenClawService;
  graphs: ReadonlyMap<string, PinnedKarGraph>;
  caller: KnoloCaller;
  mountId: string;
  proposition: string;
  plan: unknown;
  result?: Record<string, unknown>;
  dossier?: {
    manifest: unknown;
    certificate: unknown;
    evaluation?: unknown;
    evidenceMarkdown?: string;
  };
}) {
  assertTextSize(
    input.proposition,
    MAX_KAR_PROPOSITION_BYTES,
    'KAR proposition'
  );
  assertPlanSize(input.plan);
  if ((input.result === undefined) === (input.dossier === undefined)) {
    throw new KnoloPluginError(
      'QUERY_INVALID',
      'Provide exactly one of result or dossier.'
    );
  }
  if (input.result !== undefined) {
    assertJsonSize(input.result, MAX_KAR_VERIFY_BYTES, 'KAR result');
  }
  if (input.dossier !== undefined) {
    assertJsonSize(input.dossier, MAX_KAR_VERIFY_BYTES, 'KAR dossier');
  }
  const mount = input.service.readAuthorizedMount(input.mountId, input.caller);
  const pinned = requireGraph(input.graphs, input.mountId);
  const dossier = input.dossier;
  const verdict = dossier
    ? verifyKarDossier({
        image: mount.image,
        graph: pinned.graph,
        plan: input.plan,
        proposition: input.proposition,
        manifest: dossier.manifest,
        certificate: dossier.certificate,
        ...(dossier.evaluation === undefined
          ? {}
          : { evaluation: dossier.evaluation }),
        ...(dossier.evidenceMarkdown === undefined
          ? {}
          : { evidenceMarkdown: dossier.evidenceMarkdown }),
      })
    : verifyKar({
        image: mount.image,
        graph: pinned.graph,
        proposition: input.proposition,
        plan: input.plan,
        result: input.result,
      });
  const receipt = await input.service.writeEvidenceReceipt({
    imageId: mount.id,
    byteSha256: mount.byteSha256,
    stateRoot: mount.stateRoot,
    caller: input.caller,
    tool: 'knolo_kar_verify',
    graphSha256: pinned.graphSha256,
    outcome: {
      ok: verdict.ok,
      code: verdict.code,
      ...(verdict.status ? { status: verdict.status } : {}),
    },
  });
  return {
    ok: verdict.ok,
    code: verdict.code,
    reason: verdict.reason,
    receiptId: receipt.receiptId,
  };
}

export async function verifyCortexEvidence(input: {
  service: KnoloOpenClawService;
  graphs: ReadonlyMap<string, PinnedKarGraph>;
  caller: KnoloCaller;
  mountId: string;
  question?: string;
  answer: Record<string, unknown>;
}) {
  const question = questionOf(input.answer, input.question);
  assertTextSize(question, MAX_CORTEX_QUESTION_BYTES, 'Cortex question');
  assertJsonSize(input.answer, MAX_CORTEX_ANSWER_BYTES, 'Cortex answer', {
    allowCustomPrototype: true,
  });
  const mount = input.service.readAuthorizedMount(input.mountId, input.caller);
  const pinned = input.graphs.get(input.mountId);
  const usedGraph = bindsGraph(input.answer) ? pinned : undefined;
  const verdict = await verifyCortexAnswer({
    image: mount.image.bytes,
    question,
    result: input.answer,
    ...(usedGraph ? { graph: usedGraph.graph } : {}),
  });
  const receipt = await input.service.writeEvidenceReceipt({
    imageId: mount.id,
    byteSha256: mount.byteSha256,
    stateRoot: mount.stateRoot,
    caller: input.caller,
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
  return {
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
  };
}
