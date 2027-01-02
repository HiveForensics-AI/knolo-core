import { verifyCortexAnswer } from '@knolo/core/cortex';
import { evaluateKar, verifyKar, verifyKarDossier } from '@knolo/core/kar';
import {
  KnoloPluginError,
  type KnoloCaller,
  type KnoloOpenClawService,
} from '@knolo/tools';
import type { PinnedKarGraph } from './graphs.js';

export const MAX_KAR_PLAN_BYTES = 65536;
const MAX_JSON_DEPTH = 64;
export const KAR_SATISFIED_STATEMENT =
  'SATISFIED means evidence requirements were met. It does not mean a claim is proven.';
export const CORTEX_VERIFY_STATEMENT =
  'Verification checks that the trace matches the image. It does not mean the answer is true.';

const hasOwn = Object.hasOwn;
const objectToString = Object.prototype.toString;
const errorConstructor = Error as unknown as {
  isError?: (value: unknown) => boolean;
};
const errorIsError =
  typeof errorConstructor.isError === 'function'
    ? errorConstructor.isError
    : undefined;
const typedArrayPrototype = Object.getPrototypeOf(
  Uint8Array.prototype
) as Record<PropertyKey, unknown> | null;
const typedArrayTagGetter = typedArrayPrototype
  ? Object.getOwnPropertyDescriptor(typedArrayPrototype, Symbol.toStringTag)
      ?.get
  : undefined;
const arrayBufferByteLengthGetter = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'byteLength'
)?.get;
const sharedArrayBufferByteLengthGetter =
  typeof SharedArrayBuffer === 'function'
    ? Object.getOwnPropertyDescriptor(SharedArrayBuffer.prototype, 'byteLength')
        ?.get
    : undefined;
const dataViewByteLengthGetter = Object.getOwnPropertyDescriptor(
  DataView.prototype,
  'byteLength'
)?.get;
const mapSizeGetter = Object.getOwnPropertyDescriptor(
  Map.prototype,
  'size'
)?.get;
const setSizeGetter = Object.getOwnPropertyDescriptor(
  Set.prototype,
  'size'
)?.get;
const dateValueOf = Date.prototype.valueOf;
const regExpSourceGetter = Object.getOwnPropertyDescriptor(
  RegExp.prototype,
  'source'
)?.get;
const weakMapHas = WeakMap.prototype.has;
const weakSetHas = WeakSet.prototype.has;
const promiseThen = Promise.prototype.then;
const numberValueOf = Number.prototype.valueOf;
const stringValueOf = String.prototype.valueOf;
const booleanValueOf = Boolean.prototype.valueOf;
const symbolValueOf = Symbol.prototype.valueOf;
const bigIntValueOf =
  typeof BigInt === 'function' ? BigInt.prototype.valueOf : undefined;
const weakProbe = {};
const noop = (): void => {};

function hasInternalSlot(
  fn: ((this: unknown) => unknown) | undefined,
  value: object
): boolean {
  if (!fn) return false;
  try {
    fn.call(value);
    return true;
  } catch {
    return false;
  }
}

function isExoticOrBuiltin(value: object): boolean {
  try {
    if (errorIsError?.(value)) return true;
    if (
      value instanceof Error ||
      value instanceof Date ||
      value instanceof RegExp ||
      value instanceof Map ||
      value instanceof Set ||
      value instanceof WeakMap ||
      value instanceof WeakSet ||
      value instanceof Promise ||
      ArrayBuffer.isView(value) ||
      value instanceof ArrayBuffer ||
      (typeof SharedArrayBuffer !== 'undefined' &&
        value instanceof SharedArrayBuffer)
    ) {
      return true;
    }
    if (typedArrayTagGetter) {
      try {
        if (typedArrayTagGetter.call(value) !== undefined) return true;
      } catch {
        /* not a TypedArray */
      }
    }
    if (
      hasInternalSlot(dataViewByteLengthGetter, value) ||
      hasInternalSlot(arrayBufferByteLengthGetter, value) ||
      hasInternalSlot(sharedArrayBufferByteLengthGetter, value) ||
      hasInternalSlot(mapSizeGetter, value) ||
      hasInternalSlot(setSizeGetter, value) ||
      hasInternalSlot(dateValueOf, value) ||
      hasInternalSlot(regExpSourceGetter, value) ||
      hasInternalSlot(numberValueOf, value) ||
      hasInternalSlot(stringValueOf, value) ||
      hasInternalSlot(booleanValueOf, value) ||
      hasInternalSlot(symbolValueOf, value) ||
      hasInternalSlot(bigIntValueOf, value)
    ) {
      return true;
    }
    try {
      weakMapHas.call(value, weakProbe);
      return true;
    } catch {
      /* not a WeakMap */
    }
    try {
      weakSetHas.call(value, weakProbe);
      return true;
    } catch {
      /* not a WeakSet */
    }
    try {
      promiseThen.call(value, noop, noop);
      return true;
    } catch {
      /* not a Promise */
    }
    if (hasOwn(value, Symbol.toStringTag)) return true;
    const proto = Object.getPrototypeOf(value);
    if (
      proto !== null &&
      proto !== Object.prototype &&
      Symbol.toStringTag in value
    ) {
      return true;
    }
    return objectToString.call(value) !== '[object Object]';
  } catch {
    return true;
  }
}

function cloneJsonValue(
  value: unknown,
  label: string,
  seen: Set<object>,
  depth = 0
): unknown {
  if (depth > MAX_JSON_DEPTH) {
    throw new KnoloPluginError(
      'QUERY_INVALID',
      `${label} exceeds maximum nesting depth.`
    );
  }
  if (
    value === null ||
    value === undefined ||
    typeof value === 'string' ||
    typeof value === 'boolean'
  ) {
    return value;
  }
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) {
      throw new KnoloPluginError(
        'QUERY_INVALID',
        `${label} must be a JSON object.`
      );
    }
    return value;
  }
  if (typeof value !== 'object') {
    throw new KnoloPluginError(
      'QUERY_INVALID',
      `${label} must be a JSON object.`
    );
  }
  if (seen.has(value)) {
    throw new KnoloPluginError(
      'QUERY_INVALID',
      `${label} must be a JSON object.`
    );
  }
  seen.add(value);
  try {
    if (Array.isArray(value)) {
      const out: unknown[] = new Array(value.length);
      for (let i = 0; i < value.length; i += 1) {
        if (!hasOwn(value, i)) {
          throw new KnoloPluginError(
            'QUERY_INVALID',
            `${label} must not contain sparse arrays.`
          );
        }
        const item = cloneJsonValue(value[i], label, seen, depth + 1);
        if (item === undefined) {
          throw new KnoloPluginError(
            'QUERY_INVALID',
            `${label} must be a JSON object.`
          );
        }
        out[i] = item;
      }
      return out;
    }
    if (isExoticOrBuiltin(value)) {
      throw new KnoloPluginError(
        'QUERY_INVALID',
        `${label} must be a JSON object.`
      );
    }
    const source = value as Record<string, unknown>;
    if (hasOwn(source, '__proto__')) {
      throw new KnoloPluginError(
        'QUERY_INVALID',
        `${label} must not contain an own __proto__ property.`
      );
    }
    if (hasOwn(source, 'toJSON') && typeof source.toJSON === 'function') {
      throw new KnoloPluginError(
        'QUERY_INVALID',
        `${label} must not define a custom toJSON method.`
      );
    }
    const out: Record<string, unknown> = {};
    for (const key of Object.keys(source)) {
      if (key === '__proto__') {
        throw new KnoloPluginError(
          'QUERY_INVALID',
          `${label} must not contain an own __proto__ property.`
        );
      }
      const child = cloneJsonValue(source[key], label, seen, depth + 1);
      if (child !== undefined) {
        Object.defineProperty(out, key, {
          value: child,
          enumerable: true,
          writable: true,
          configurable: true,
        });
      }
    }
    return out;
  } finally {
    seen.delete(value);
  }
}

export function snapshotJsonObject(
  value: unknown,
  label: string
): Record<string, unknown> {
  try {
    if (!value || typeof value !== 'object' || Array.isArray(value)) {
      throw new KnoloPluginError(
        'QUERY_INVALID',
        `${label} must be a JSON object.`
      );
    }
    return cloneJsonValue(value, label, new Set()) as Record<string, unknown>;
  } catch (error) {
    if (error instanceof KnoloPluginError) throw error;
    throw new KnoloPluginError(
      'QUERY_INVALID',
      `${label} must be a JSON object.`
    );
  }
}

function snapshotPlan(plan: unknown): Record<string, unknown> {
  const snapshot = snapshotJsonObject(plan, 'KAR plan');
  let encoded: string;
  try {
    const serialized = JSON.stringify(snapshot);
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
  return snapshot;
}

export function assertPlanSize(plan: unknown): void {
  snapshotPlan(plan);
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
  const karEvaluations = hasOwn(record, 'karEvaluations')
    ? record.karEvaluations
    : undefined;
  if (Array.isArray(karEvaluations) && karEvaluations.length > 0) return true;
  const image = hasOwn(record, 'image') ? record.image : undefined;
  if (!image || typeof image !== 'object' || Array.isArray(image)) return false;
  const imageRecord = image as Record<string, unknown>;
  return (
    hasOwn(imageRecord, 'knowledgeRoot') &&
    typeof imageRecord.knowledgeRoot === 'string'
  );
}

function questionOf(answer: unknown, supplied: string | undefined): string {
  if (supplied !== undefined) return supplied;
  if (
    answer &&
    typeof answer === 'object' &&
    !Array.isArray(answer) &&
    hasOwn(answer, 'question') &&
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
  const plan = snapshotPlan(input.plan);
  const mount = input.service.readAuthorizedMount(input.mountId, input.caller);
  const pinned = requireGraph(input.graphs, input.mountId);
  const evaluation = evaluateKar(pinned.session, {
    proposition: input.proposition,
    plan,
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
  const plan = snapshotPlan(input.plan);
  if ((input.result === undefined) === (input.dossier === undefined)) {
    throw new KnoloPluginError(
      'QUERY_INVALID',
      'Provide exactly one of result or dossier.'
    );
  }
  const result =
    input.result === undefined
      ? undefined
      : snapshotJsonObject(input.result, 'KAR result');
  const dossier =
    input.dossier === undefined
      ? undefined
      : snapshotJsonObject(input.dossier, 'KAR dossier');
  const mount = input.service.readAuthorizedMount(input.mountId, input.caller);
  const pinned = requireGraph(input.graphs, input.mountId);
  const verdict = dossier
    ? verifyKarDossier({
        image: mount.image,
        graph: pinned.graph,
        plan,
        proposition: input.proposition,
        manifest: hasOwn(dossier, 'manifest') ? dossier.manifest : undefined,
        certificate: hasOwn(dossier, 'certificate')
          ? dossier.certificate
          : undefined,
        ...(hasOwn(dossier, 'evaluation')
          ? { evaluation: dossier.evaluation }
          : {}),
        ...(hasOwn(dossier, 'evidenceMarkdown') &&
        typeof dossier.evidenceMarkdown === 'string'
          ? { evidenceMarkdown: dossier.evidenceMarkdown }
          : {}),
      })
    : verifyKar({
        image: mount.image,
        graph: pinned.graph,
        proposition: input.proposition,
        plan,
        result,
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
  const answer = snapshotJsonObject(input.answer, 'Cortex answer');
  const mount = input.service.readAuthorizedMount(input.mountId, input.caller);
  const pinned = input.graphs.get(input.mountId);
  const usedGraph = bindsGraph(answer) ? pinned : undefined;
  const verdict = await verifyCortexAnswer({
    image: mount.image.bytes,
    question: questionOf(answer, input.question),
    result: answer,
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
