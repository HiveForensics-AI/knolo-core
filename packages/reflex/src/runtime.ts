import {
  buildPack,
  canonicalCbor,
  decodeCanonicalCbor,
  digestDomain,
  mountPackFromBuffer,
  openKnowledgeImageV5,
  queryWithPlan,
  type KnowledgeImageReaderV5,
} from '@knolo/core';
import {
  REFLEX_RENDERER_V1,
  type ReflexAtomV1,
  type ReflexBundleV1,
  type ReflexManifestV1,
  validateReflexAtomV1,
  validateReflexBundleV1,
  validateReflexManifestV1,
  validateReflexOutputSchemaV1,
} from './index.js';
import { optimizeMinimumReflexSetV1 } from './optimizer.js';
import type { ReflexMRSProblemV1 } from './optimizer.js';
import {
  computeReflexMRSFrontierEntryDigestV1,
  computeReflexMRSProblemDigestV1,
  lookupReflexMRSFrontierV1,
  validateReflexMRSFrontierV1,
  type ReflexMRSFrontierV1,
} from './frontier.js';
import { verifyReflexImageV1 } from './verify.js';

export type ReflexRuntimeMRSConfigV1 = {
  contributionByAtomKey: Record<string, number>;
  successThreshold: number;
  intercept?: number;
  maxSearchAtoms?: number;
};

export type ReflexRuntimeConfig = {
  namespace: string;
  productVersion?: string;
  locale?: string;
  availableInputs?: string[];
  topK?: number;
  maxContextAtoms?: number;
  maxInputTokens?: number;
  tokenizerId?: string;
  countTokens?: (text: string) => number;
  mrs?: ReflexRuntimeMRSConfigV1;
  mrsFrontier?: ReflexMRSFrontierV1;
};

export type ReflexSelectionReceiptV1 = {
  schema: 'knolo.reflex.selection-receipt/v1';
  behaviorRoot: string;
  stateRoot: string;
  commitDigest: string;
  queryCommitment: string;
  candidateProjectionIds: string[];
  selectedBundleId: string | null;
  /** Atom IDs actually delivered to the caller. */
  selectedAtomIds: string[];
  attemptedAtomIds: string[];
  deliveredAtomIds: string[];
  attemptedContextDigest: string;
  renderedContextDigest: string;
  inputTokens: number;
  tokenizerId: string;
  renderer: string;
  selectionPolicyDigest: string;
  mrsFrontierDigest: string | null;
  mrsFrontierEntryDigest: string | null;
  disposition: ReflexSelectionDisposition;
};

export type ReflexSelectionDisposition =
  'ready' | 'no_applicable_bundle' | 'conflict_detected' | 'budget_exceeded';

export type ReflexSelectionResult =
  | {
      disposition: 'ready';
      context: string;
      selectedBundleId: string;
      selectedAtomIds: string[];
      outputSchema: Record<string, unknown>;
      receipt: ReflexSelectionReceiptV1;
    }
  | {
      disposition:
        'no_applicable_bundle' | 'conflict_detected' | 'budget_exceeded';
      context: '';
      selectedBundleId: string | null;
      selectedAtomIds: [];
      outputSchema: null;
      receipt: ReflexSelectionReceiptV1;
    };

export type ReflexOutputValidation = {
  valid: boolean;
  errors: string[];
};

export type ReflexOutputSchemaV1 = Record<string, unknown>;

export type ReflexSessionV1 = {
  reader: KnowledgeImageReaderV5;
  manifest: ReflexManifestV1;
  atoms: Map<string, ReflexAtomV1>;
  bundles: Map<string, ReflexBundleV1>;
  projections: Map<string, { atomId: string; text: string }>;
  lexicalPack: ReturnType<typeof mountPackFromBuffer>;
  config: Required<
    Pick<
      ReflexRuntimeConfig,
      | 'namespace'
      | 'topK'
      | 'maxContextAtoms'
      | 'maxInputTokens'
      | 'tokenizerId'
    >
  > &
    Pick<
      ReflexRuntimeConfig,
      | 'productVersion'
      | 'locale'
      | 'availableInputs'
      | 'countTokens'
      | 'mrs'
      | 'mrsFrontier'
    >;
};

const MAX_SCHEMA_DEPTH = 64;
const MAX_SCHEMA_NODES = 10_000;
const MAX_VALIDATION_STEPS = 100_000;

const ALLOWED_SCHEMA_KEYWORDS = new Set([
  'type',
  'required',
  'properties',
  'additionalProperties',
  'items',
  'enum',
  'const',
]);

const FRONTIER_ALLOWED_FIELDS = new Set([
  'schema',
  'candidateAtomIds',
  'requiredAtomIds',
  'threshold',
  'problemDigest',
  'entries',
  'frontierDigest',
]);

const FRONTIER_ENTRY_ALLOWED_FIELDS = new Set([
  'selectedAtomIds',
  'tokenCost',
  'predictedSuccess',
]);

const objectToString = Object.prototype.toString;
const dateGetTime = Date.prototype.getTime;
const regExpSourceGetter = Object.getOwnPropertyDescriptor(
  RegExp.prototype,
  'source'
)?.get;
const mapSizeGetter = Object.getOwnPropertyDescriptor(
  Map.prototype,
  'size'
)?.get;
const setSizeGetter = Object.getOwnPropertyDescriptor(
  Set.prototype,
  'size'
)?.get;
const weakMapHas = WeakMap.prototype.has;
const weakSetHas = WeakSet.prototype.has;
const arrayBufferByteLengthGetter = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'byteLength'
)?.get;
const sharedArrayBufferProto = (
  globalThis as { SharedArrayBuffer?: { prototype: object } }
).SharedArrayBuffer?.prototype;
const sharedArrayBufferByteLengthGetter = sharedArrayBufferProto
  ? Object.getOwnPropertyDescriptor(sharedArrayBufferProto, 'byteLength')?.get
  : undefined;
const numberValueOf = Number.prototype.valueOf;
const stringValueOf = String.prototype.valueOf;
const booleanValueOf = Boolean.prototype.valueOf;
const symbolValueOf = Symbol.prototype.valueOf;
const bigIntValueOf =
  typeof BigInt === 'function' ? BigInt.prototype.valueOf : undefined;
const rawErrorIsError = (
  Error as unknown as { isError?: (value: unknown) => boolean }
).isError;
const errorIsError =
  typeof rawErrorIsError === 'function' ? rawErrorIsError : undefined;
const BRAND_PROBE = {};
const nonExoticObjects = new WeakSet<object>();

function createNullProtoObject(): Record<string, unknown> {
  const obj = Object.create(null) as Record<string, unknown>;
  nonExoticObjects.add(obj);
  return obj;
}

export async function openReflexSessionV1(
  imageBytes: Uint8Array,
  config: ReflexRuntimeConfig
): Promise<ReflexSessionV1> {
  if (!isRecord(config))
    throw new Error('Reflex runtime namespace is required.');
  const namespace = config.namespace;
  if (typeof namespace !== 'string' || !namespace.trim())
    throw new Error('Reflex runtime namespace is required.');
  assertWellFormedString(
    namespace,
    'Reflex runtime namespace must be well-formed UTF-16.'
  );
  const productVersion = config.productVersion;
  const locale = config.locale;
  for (const [name, value] of [
    ['productVersion', productVersion],
    ['locale', locale],
  ] as const) {
    if (value !== undefined) {
      if (typeof value !== 'string' || !value.trim()) {
        throw new Error(`Reflex runtime ${name} must be a non-empty string.`);
      }
      assertWellFormedString(
        value,
        `Reflex runtime ${name} must be well-formed UTF-16.`
      );
    }
  }
  const countTokens = config.countTokens;
  const tokenizerId = config.tokenizerId;
  if (countTokens !== undefined) {
    if (typeof countTokens !== 'function')
      throw new Error('Reflex runtime countTokens must be a function.');
    if (typeof tokenizerId !== 'string' || !tokenizerId.trim())
      throw new Error(
        'Reflex runtime tokenizerId is required with a custom countTokens function.'
      );
    assertWellFormedString(
      tokenizerId,
      'Reflex runtime tokenizerId must be well-formed UTF-16.'
    );
  } else if (tokenizerId !== undefined) {
    if (typeof tokenizerId !== 'string' || !tokenizerId.trim()) {
      throw new Error('Reflex runtime tokenizerId must be a non-empty string.');
    }
    assertWellFormedString(
      tokenizerId,
      'Reflex runtime tokenizerId must be well-formed UTF-16.'
    );
  }
  const rawAvailableInputs = config.availableInputs;
  let availableInputs: string[] | undefined;
  if (rawAvailableInputs !== undefined) {
    if (!isArraySafe(rawAvailableInputs)) {
      throw new Error(
        'Reflex runtime availableInputs must be an array of strings.'
      );
    }
    const copiedInputs: string[] = [];
    const inputCount = rawAvailableInputs.length;
    for (let index = 0; index < inputCount; index++) {
      if (!hasOwn(rawAvailableInputs, String(index))) {
        throw new Error(
          'Reflex runtime availableInputs must be an array of strings.'
        );
      }
      const item = rawAvailableInputs[index];
      if (typeof item !== 'string') {
        throw new Error(
          'Reflex runtime availableInputs must be an array of strings.'
        );
      }
      assertWellFormedString(
        item,
        'Reflex runtime availableInputs must contain well-formed UTF-16 strings.'
      );
      copiedInputs.push(item);
    }
    availableInputs = copiedInputs;
  }
  const topK = config.topK;
  if (
    topK !== undefined &&
    (typeof topK !== 'number' || !Number.isSafeInteger(topK) || topK < 1)
  ) {
    throw new Error('Reflex runtime topK must be a positive safe integer.');
  }
  const maxContextAtoms = config.maxContextAtoms;
  const maxInputTokens = config.maxInputTokens;
  for (const [name, value] of [
    ['maxContextAtoms', maxContextAtoms],
    ['maxInputTokens', maxInputTokens],
  ] as const) {
    if (
      value !== undefined &&
      (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0)
    )
      throw new Error(
        `Reflex runtime ${name} must be a non-negative safe integer.`
      );
  }
  const rawMrs = config.mrs;
  const normalizedMrs =
    rawMrs !== undefined ? cloneAndValidateRuntimeMRSConfig(rawMrs) : undefined;
  const rawMrsFrontier = config.mrsFrontier;
  let mrsFrontier: ReflexMRSFrontierV1 | undefined;
  if (rawMrsFrontier !== undefined) {
    if (!normalizedMrs)
      throw new Error('Reflex runtime mrs is required with mrsFrontier.');
    mrsFrontier = cloneAndValidateRuntimeMRSFrontier(rawMrsFrontier);
  }

  // Verify the behavior root before any untrusted object is used to construct
  // the lexical runtime.
  verifyReflexImageV1(imageBytes);
  const reader = openKnowledgeImageV5(imageBytes);
  const image = reader.materialize();
  const manifestObject = image.objects.find(
    (object) => object.meta.reflex_role === 'manifest'
  );
  if (!manifestObject) throw new Error('Reflex manifest object is missing.');
  const manifestValue = decodeCanonicalCbor(manifestObject.bytes);
  validateReflexManifestV1(manifestValue);

  const atoms = new Map<string, ReflexAtomV1>();
  for (const atomId of manifestValue.atomIds) {
    const object = image.objects.find((candidate) => candidate.id === atomId);
    if (!object) throw new Error('Reflex manifest references a missing atom.');
    const atomValue = decodeCanonicalCbor(object.bytes);
    validateReflexAtomV1(atomValue);
    if (atomValue.scope.namespace !== namespace)
      throw new Error(
        `Reflex atom outside runtime namespace: ${atomValue.key}`
      );
    atoms.set(atomId, atomValue);
  }

  const bundles = new Map<string, ReflexBundleV1>();
  for (const bundleId of manifestValue.bundleIds) {
    const object = image.objects.find((candidate) => candidate.id === bundleId);
    if (!object)
      throw new Error('Reflex manifest references a missing bundle.');
    const decoded = decodeCanonicalCbor(object.bytes);
    validateReflexBundleV1(decoded);
    const bundleValue = normalizeLoadedBundle(decoded);
    if (bundleValue.namespace !== namespace)
      throw new Error(
        `Reflex bundle outside runtime namespace: ${bundleValue.key}`
      );
    validateBundleAtomReferences(bundleValue, atoms);
    bundles.set(bundleId, bundleValue);
  }

  const projections = new Map<string, { atomId: string; text: string }>();
  const projectionDocs: Array<{ id: string; namespace: string; text: string }> =
    [];
  for (const projectionId of manifestValue.projectionIds) {
    const object = image.objects.find(
      (candidate) => candidate.id === projectionId
    );
    if (!object || typeof object.meta.reflex_atom !== 'string') {
      throw new Error('Reflex manifest contains an invalid projection.');
    }
    const atomId = object.meta.reflex_atom;
    if (!atoms.has(atomId))
      throw new Error('Reflex projection references an unknown atom.');
    const text = new TextDecoder('utf-8', { fatal: true }).decode(object.bytes);
    projections.set(projectionId, { atomId, text });
    projectionDocs.push({
      id: projectionId,
      namespace,
      text,
    });
  }
  const lexicalBytes = await buildPack(projectionDocs, {
    format: 4,
    graph: { enabled: false },
  });
  const lexicalPack = mountPackFromBuffer(lexicalBytes.slice().buffer);
  return {
    reader,
    manifest: manifestValue,
    atoms,
    bundles,
    projections,
    lexicalPack,
    config: {
      namespace,
      productVersion,
      locale,
      availableInputs,
      topK: topK ?? 8,
      maxContextAtoms:
        maxContextAtoms !== undefined ? normalizeZero(maxContextAtoms) : 8,
      maxInputTokens:
        maxInputTokens !== undefined ? normalizeZero(maxInputTokens) : 512,
      tokenizerId: tokenizerId ?? 'reflex-whitespace-tokenizer-v1',
      countTokens,
      mrs: normalizedMrs,
      mrsFrontier,
    },
  };
}

export function selectReflexContextV1(
  session: ReflexSessionV1,
  query: string
): ReflexSelectionResult {
  if (!isSession(session)) throw new Error('Invalid Reflex session.');
  if (typeof query !== 'string' || !query.trim())
    throw new Error('Reflex query is required.');
  assertWellFormedString(query, 'Reflex query must be well-formed UTF-16.');
  const result = queryWithPlan(session.lexicalPack, query, {
    topK: session.config.topK,
    namespace: session.config.namespace,
    queryExpansion: { enabled: false },
    graph: { expand: false },
  });
  const candidateProjectionIds = result.hits
    .map((hit) => hit.source)
    .filter(
      (id): id is string =>
        typeof id === 'string' && session.projections.has(id)
    );
  const candidateAtomIds: string[] = [];
  for (const projectionId of candidateProjectionIds) {
    const atomId = session.projections.get(projectionId)?.atomId;
    if (
      !atomId ||
      !session.atoms.has(atomId) ||
      !isApplicable(session, atomId) ||
      candidateAtomIds.includes(atomId)
    )
      continue;
    candidateAtomIds.push(atomId);
  }
  const candidateSet = new Set(candidateAtomIds);
  let selectedBundleId: string | null = null;
  let selectedBundle: ReflexBundleV1 | null = null;
  let attemptedAtomIds: string[] = [];
  let conflictDetected = false;
  let selectedFrontierEntryDigest: string | null = null;

  for (const [bundleId, bundle] of [...session.bundles.entries()].sort(
    (left, right) =>
      compareBytes(left[1].key, right[1].key) || compareBytes(left[0], right[0])
  )) {
    const requiredAtomIds = getRequiredAtomIds(bundle);
    const triggerAtomIds = getTriggerAtomIds(bundle);
    const triggerMatched =
      triggerAtomIds.length > 0 &&
      (bundle.triggerMode === 'any'
        ? triggerAtomIds.some((atomId) => candidateSet.has(atomId))
        : triggerAtomIds.every((atomId) => candidateSet.has(atomId)));
    if (
      !triggerMatched ||
      !requiredAtomIds.every((atomId) => isClosureApplicable(session, atomId))
    )
      continue;
    const selected: string[] = [];
    let frontierEntryDigest: string | null = null;
    try {
      for (const atomId of requiredAtomIds)
        addWithClosure(session, atomId, selected);
      for (const projectionId of candidateProjectionIds) {
        const atomId = session.projections.get(projectionId)?.atomId;
        if (
          !atomId ||
          !bundle.optionalAtomIds?.includes(atomId) ||
          !isClosureApplicable(session, atomId) ||
          selected.length >= session.config.maxContextAtoms
        )
          continue;
        const candidate = selected.slice();
        addWithClosure(session, atomId, candidate);
        if (candidate.length <= session.config.maxContextAtoms)
          selected.splice(0, selected.length, ...candidate);
      }
      if (session.config.mrs) {
        const candidateIds = selected.slice();
        for (const atomId of bundle.optionalAtomIds ?? []) {
          if (!isClosureApplicable(session, atomId)) continue;
          addWithClosure(session, atomId, candidateIds);
        }
        const problem = buildRuntimeMRSProblem(
          session,
          candidateIds,
          requiredAtomIds
        );
        if (session.config.mrsFrontier) {
          if (
            computeReflexMRSProblemDigestV1(problem) !==
              session.config.mrsFrontier.problemDigest ||
            session.config.mrsFrontier.threshold !== problem.successThreshold ||
            !sameStringSet(
              session.config.mrsFrontier.candidateAtomIds,
              candidateIds
            ) ||
            !sameStringSet(
              session.config.mrsFrontier.requiredAtomIds,
              requiredAtomIds
            )
          )
            continue;
          const frontierEntry = lookupReflexMRSFrontierV1(
            session.config.mrsFrontier,
            candidateIds,
            {
              maxContextAtoms: session.config.maxContextAtoms,
              maxInputTokens: session.config.maxInputTokens,
            }
          );
          if (!frontierEntry) continue;
          selected.splice(0, selected.length, ...frontierEntry.selectedAtomIds);
          frontierEntryDigest =
            computeReflexMRSFrontierEntryDigestV1(frontierEntry);
        } else {
          const optimized = optimizeMinimumReflexSetV1({
            ...problem,
            maxTokenCost: session.config.maxInputTokens,
          });
          if (optimized.status === 'infeasible') continue;
          if (optimized.status === 'search_limit') continue;
          selected.splice(0, selected.length, ...optimized.selectedAtomIds);
        }
      }
      assertClosedSelection(session, selected);
      assertNoConflicts(session, selected);
    } catch (error) {
      if (error instanceof ReflexConflictError) {
        conflictDetected = true;
        continue;
      }
      throw error;
    }
    selectedBundleId = bundleId;
    selectedBundle = bundle;
    attemptedAtomIds = selected;
    selectedFrontierEntryDigest = frontierEntryDigest;
    break;
  }

  const renderer = selectedBundle?.renderer ?? REFLEX_RENDERER_V1;
  const attemptedContext = renderAtoms(session, attemptedAtomIds, renderer);
  const countTokens = session.config.countTokens ?? defaultCountTokens;
  const inputTokens = measureTokens(
    countTokens,
    `${query}\n\n${attemptedContext}`
  );
  const disposition: ReflexSelectionDisposition = selectedBundleId
    ? attemptedAtomIds.length > session.config.maxContextAtoms ||
      inputTokens > session.config.maxInputTokens
      ? 'budget_exceeded'
      : 'ready'
    : conflictDetected
      ? 'conflict_detected'
      : 'no_applicable_bundle';
  const deliveredAtomIds = disposition === 'ready' ? attemptedAtomIds : [];
  const deliveredContext = renderAtoms(session, deliveredAtomIds, renderer);
  const receipt: ReflexSelectionReceiptV1 = {
    schema: 'knolo.reflex.selection-receipt/v1',
    behaviorRoot: session.manifest.behaviorRoot,
    stateRoot: session.reader.stateRoot,
    commitDigest: session.reader.commitDigest,
    queryCommitment: digestDomain(
      'reflex-query',
      canonicalCbor({ query } as never)
    ),
    candidateProjectionIds,
    selectedBundleId,
    selectedAtomIds: deliveredAtomIds,
    attemptedAtomIds,
    deliveredAtomIds,
    attemptedContextDigest: contextDigest(attemptedContext),
    renderedContextDigest: contextDigest(deliveredContext),
    inputTokens,
    tokenizerId: session.config.tokenizerId,
    renderer,
    selectionPolicyDigest: computeReflexSelectionPolicyDigestV1(session),
    mrsFrontierDigest: session.config.mrsFrontier?.frontierDigest ?? null,
    mrsFrontierEntryDigest: selectedFrontierEntryDigest,
    disposition,
  };
  if (disposition === 'ready') {
    return {
      disposition,
      context: deliveredContext,
      selectedBundleId: selectedBundleId as string,
      selectedAtomIds: deliveredAtomIds,
      outputSchema: selectedBundle?.outputSchema as Record<string, unknown>,
      receipt,
    };
  }
  return {
    disposition,
    context: '',
    selectedBundleId,
    selectedAtomIds: [],
    outputSchema: null,
    receipt,
  };
}

export function verifyReflexSelectionReceiptV1(
  session: ReflexSessionV1,
  receipt: ReflexSelectionReceiptV1,
  query: string
): void;
/** @deprecated Pass the session to replay the complete selection decision. */
export function verifyReflexSelectionReceiptV1(
  receipt: ReflexSelectionReceiptV1,
  query: string,
  context: string
): void;
export function verifyReflexSelectionReceiptV1(
  first: ReflexSessionV1 | ReflexSelectionReceiptV1,
  second: ReflexSelectionReceiptV1 | string,
  third: string
): void {
  if (isSession(first)) {
    const expected = selectReflexContextV1(first, third);
    if (!sameReceipt(expected.receipt, second as ReflexSelectionReceiptV1))
      throw new Error('Reflex selection receipt replay mismatch.');
    return;
  }
  const receipt = first;
  const query = second;
  if (
    !isPlainObject(receipt) ||
    getOwnDataProperty(receipt, 'schema') !==
      'knolo.reflex.selection-receipt/v1'
  )
    throw new Error('Unsupported Reflex receipt schema.');
  if (typeof query !== 'string')
    throw new Error('Reflex receipt query must be a string.');
  assertWellFormedString(
    query,
    'Reflex receipt query must be well-formed UTF-16.'
  );
  if (typeof third !== 'string')
    throw new Error('Reflex receipt context must be a string.');
  assertWellFormedString(
    third,
    'Reflex receipt context must be well-formed UTF-16.'
  );
  const queryCommitment = digestDomain(
    'reflex-query',
    canonicalCbor({ query } as never)
  );
  if (getOwnDataProperty(receipt, 'queryCommitment') !== queryCommitment)
    throw new Error('Reflex receipt query commitment mismatch.');
  if (
    getOwnDataProperty(receipt, 'renderedContextDigest') !==
    contextDigest(third)
  )
    throw new Error('Reflex receipt context digest mismatch.');
}

export function validateReflexOutputV1(
  output: unknown,
  options: {
    schema?: ReflexOutputSchemaV1;
    requiredFields?: string[];
  } = {}
): ReflexOutputValidation {
  if (!isRecord(options))
    throw new Error('Reflex output validation options must be an object.');
  let rawSchema: unknown;
  let rawRequiredFields: unknown;
  try {
    rawSchema = hasOwn(options, 'schema') ? options.schema : undefined;
    rawRequiredFields =
      rawSchema === undefined && hasOwn(options, 'requiredFields')
        ? options.requiredFields
        : undefined;
  } catch {
    throw new Error('Reflex output validation options must be an object.');
  }
  if (rawSchema !== undefined && !isPlainObject(rawSchema))
    throw new Error('Invalid Reflex output schema.');
  const errors: string[] = [];
  let schemaInput: Record<string, unknown>;
  if (rawSchema !== undefined) {
    schemaInput = rawSchema;
  } else {
    schemaInput = createNullProtoObject();
    schemaInput.type = 'object';
    schemaInput.required =
      rawRequiredFields !== undefined ? rawRequiredFields : [];
  }
  const snapshot = snapshotBoundedAcyclicSchema(schemaInput);
  validateReflexOutputSchemaV1(snapshot);
  const validationBudget: ValidationBudget = {
    remaining: MAX_VALIDATION_STEPS,
    exhausted: false,
  };
  validateAgainstSchema(output, snapshot, '$', errors, validationBudget);
  return { valid: errors.length === 0, errors };
}

function normalizeLoadedBundle(bundle: ReflexBundleV1): ReflexBundleV1 {
  const requiredAtomIds = getRequiredAtomIds(bundle);
  const triggerAtomIds = getTriggerAtomIds(bundle);
  return {
    schema: bundle.schema,
    key: bundle.key,
    namespace: bundle.namespace,
    requiredAtomIds,
    triggerAtomIds,
    ...(bundle.optionalAtomIds
      ? { optionalAtomIds: bundle.optionalAtomIds.slice() }
      : {}),
    ...(bundle.triggerMode ? { triggerMode: bundle.triggerMode } : {}),
    outputSchema: bundle.outputSchema,
    renderer: bundle.renderer,
  };
}

function getRequiredAtomIds(bundle: ReflexBundleV1): string[] {
  return (bundle.requiredAtomIds ?? bundle.atomIds ?? []).slice();
}

function getTriggerAtomIds(bundle: ReflexBundleV1): string[] {
  return (bundle.triggerAtomIds ?? getRequiredAtomIds(bundle)).slice();
}

function validateBundleAtomReferences(
  bundle: ReflexBundleV1,
  atoms: Map<string, ReflexAtomV1>
): void {
  for (const atomId of [
    ...getRequiredAtomIds(bundle),
    ...getTriggerAtomIds(bundle),
    ...(bundle.optionalAtomIds ?? []),
  ]) {
    if (!atoms.has(atomId))
      throw new Error(`Reflex bundle references a missing atom: ${bundle.key}`);
  }
}

function isApplicable(session: ReflexSessionV1, atomId: string): boolean {
  const atom = session.atoms.get(atomId);
  if (!atom) return false;
  if (
    atom.scope.productVersion !== undefined &&
    atom.scope.productVersion !== session.config.productVersion
  )
    return false;
  if (
    atom.scope.locale !== undefined &&
    atom.scope.locale !== session.config.locale
  )
    return false;
  const available = new Set(session.config.availableInputs ?? []);
  return (atom.scope.requiredInputs ?? []).every((input) =>
    available.has(input)
  );
}

function isClosureApplicable(
  session: ReflexSessionV1,
  atomId: string,
  visiting = new Set<string>()
): boolean {
  if (visiting.has(atomId)) return false;
  const atom = session.atoms.get(atomId);
  if (!atom || !isApplicable(session, atomId)) return false;
  visiting.add(atomId);
  try {
    for (const dependency of resolveRelations(session, atom.requires, atom)) {
      if (!isClosureApplicable(session, dependency, visiting)) return false;
    }
    return true;
  } finally {
    visiting.delete(atomId);
  }
}

function addWithClosure(
  session: ReflexSessionV1,
  atomId: string,
  selected: string[],
  visiting = new Set<string>()
): void {
  if (selected.includes(atomId)) return;
  if (visiting.has(atomId))
    throw new Error('Reflex atom dependency cycle at runtime.');
  const atom = session.atoms.get(atomId);
  if (!atom) throw new Error('Reflex bundle references a missing atom.');
  if (!isApplicable(session, atomId))
    throw new ReflexConflictError('Reflex atom is outside the active scope.');
  visiting.add(atomId);
  for (const dependency of resolveRelations(session, atom.requires, atom))
    addWithClosure(session, dependency, selected, visiting);
  visiting.delete(atomId);
  if (!selected.includes(atomId)) selected.push(atomId);
}

function buildRuntimeMRSProblem(
  session: ReflexSessionV1,
  candidateIds: string[],
  requiredAtomIds: string[]
): ReflexMRSProblemV1 {
  const count = session.config.countTokens ?? defaultCountTokens;
  const mrs = session.config.mrs as ReflexRuntimeMRSConfigV1;
  const candidateSet = new Set(candidateIds);
  return {
    atoms: candidateIds.map((atomId) => {
      const atom = session.atoms.get(atomId) as ReflexAtomV1;
      return {
        id: atomId,
        tokenCost: measureTokens(count, renderAtom(atom)),
        contribution: hasOwn(mrs.contributionByAtomKey, atom.key)
          ? mrs.contributionByAtomKey[atom.key]
          : 0,
        requires: resolveRelations(session, atom.requires, atom),
        conflicts: resolveRelations(session, atom.conflicts, atom).filter(
          (conflictId) => candidateSet.has(conflictId)
        ),
      };
    }),
    requiredAtomIds,
    intercept: mrs.intercept ?? 0,
    successThreshold: mrs.successThreshold,
    maxTokenCost: session.config.maxInputTokens,
    maxSearchAtoms: mrs.maxSearchAtoms,
  };
}

function assertClosedSelection(
  session: ReflexSessionV1,
  selected: string[]
): void {
  const selectedSet = new Set(selected);
  for (const atomId of selected) {
    const atom = session.atoms.get(atomId);
    if (!atom) throw new Error('Reflex selection references a missing atom.');
    if (!isApplicable(session, atomId))
      throw new ReflexConflictError('Reflex atom is outside the active scope.');
    for (const dependency of resolveRelations(session, atom.requires, atom)) {
      if (!selectedSet.has(dependency))
        throw new ReflexConflictError(
          `Missing dependency for selected atom: ${atom.key}`
        );
    }
  }
}

function sameStringSet(left: string[], right: string[]): boolean {
  const leftSet = new Set(left);
  const rightSet = new Set(right);
  return (
    leftSet.size === rightSet.size &&
    [...leftSet].every((value) => rightSet.has(value))
  );
}

function assertNoConflicts(session: ReflexSessionV1, selected: string[]): void {
  const selectedSet = new Set(selected);
  for (const atomId of selected) {
    const atom = session.atoms.get(atomId);
    if (!atom) throw new Error('Reflex selection references a missing atom.');
    for (const conflictId of resolveRelations(session, atom.conflicts, atom)) {
      if (selectedSet.has(conflictId))
        throw new ReflexConflictError(`Conflicting atom selected: ${atom.key}`);
    }
  }
}

function resolveRelations(
  session: ReflexSessionV1,
  relations: string[],
  owner: ReflexAtomV1
): string[] {
  const idByKey = new Map(
    [...session.atoms.entries()].map(([id, atom]) => [atom.key, id] as const)
  );
  return relations.map((relation) => {
    if (session.atoms.has(relation)) return relation;
    const id = idByKey.get(relation);
    if (!id)
      throw new Error(
        `Atom ${owner.key} references missing relation: ${relation}`
      );
    return id;
  });
}

function renderAtoms(
  session: ReflexSessionV1,
  atomIds: string[],
  renderer: string
): string {
  if (renderer !== REFLEX_RENDERER_V1)
    throw new Error(`Unsupported Reflex renderer: ${renderer}.`);
  return atomIds
    .map((atomId) => renderAtom(session.atoms.get(atomId) as ReflexAtomV1))
    .join('\n\n');
}

function renderAtom(atom: ReflexAtomV1): string {
  return `${atom.type}: ${atom.key}\n${stableStringify(atom.body)}`;
}

type SchemaBudget = { remaining: number };
type ValidationBudget = {
  remaining: number;
  exhausted: boolean;
  reported?: boolean;
};

function consumeSchemaNode(budget: SchemaBudget, count = 1): void {
  budget.remaining -= count;
  if (budget.remaining < 0) {
    throw new Error(
      'Reflex output schema exceeds maximum depth, size, or contains a cycle.'
    );
  }
}

function consumeValidationStep(
  budget: ValidationBudget,
  path: string,
  errors: string[]
): boolean {
  if (budget.exhausted) return false;
  budget.remaining -= 1;
  if (budget.remaining < 0) {
    budget.exhausted = true;
    if (!budget.reported) {
      budget.reported = true;
      errors.push(`${path} exceeds maximum validation complexity.`);
    }
    return false;
  }
  return true;
}

function snapshotBoundedAcyclicSchema(
  schema: unknown,
  depth = 0,
  active = new Set<object>(),
  budget: SchemaBudget = { remaining: MAX_SCHEMA_NODES }
): Record<string, unknown> {
  consumeSchemaNode(budget);
  if (!isPlainObject(schema)) throw new Error('Invalid Reflex output schema.');
  if (depth > MAX_SCHEMA_DEPTH || active.has(schema)) {
    throw new Error(
      'Reflex output schema exceeds maximum depth, size, or contains a cycle.'
    );
  }
  active.add(schema);
  try {
    let ownKeys: Array<string | symbol>;
    try {
      ownKeys = Reflect.ownKeys(schema);
    } catch {
      throw new Error('Invalid Reflex output schema.');
    }
    if (ownKeys.length > budget.remaining) {
      throw new Error(
        'Reflex output schema exceeds maximum depth, size, or contains a cycle.'
      );
    }
    const snapshot = createNullProtoObject();
    for (const key of ownKeys) {
      if (typeof key !== 'string') {
        throw new Error('Invalid Reflex output schema.');
      }
      const prop = readOwnEnumerableDataProperty(schema, key);
      if (!prop.ok) {
        throw new Error('Invalid Reflex output schema.');
      }
      if (!ALLOWED_SCHEMA_KEYWORDS.has(key)) {
        throw new Error(`Unsupported Reflex output schema keyword: ${key}.`);
      }
      const value = prop.value;
      if (key === 'type' || key === 'additionalProperties') {
        if (value !== undefined) snapshot[key] = value;
      } else if (key === 'required') {
        if (value !== undefined) {
          if (!isArraySafe(value))
            throw new Error('Invalid Reflex output schema required fields.');
          let length: number;
          let requiredKeys: Array<string | symbol>;
          try {
            length = value.length;
            if (length > budget.remaining) {
              throw new Error(
                'Reflex output schema exceeds maximum depth, size, or contains a cycle.'
              );
            }
            requiredKeys = Reflect.ownKeys(value);
          } catch (error) {
            if (
              error instanceof Error &&
              error.message.includes('maximum depth')
            )
              throw error;
            throw new Error('Invalid Reflex output schema required fields.');
          }
          if (requiredKeys.length !== length + 1) {
            throw new Error('Invalid Reflex output schema required fields.');
          }
          const copiedRequired: string[] = [];
          for (let index = 0; index < length; index++) {
            consumeSchemaNode(budget);
            const elem = readOwnEnumerableDataProperty(
              value as unknown as Record<string, unknown>,
              String(index)
            );
            if (!elem.ok || typeof elem.value !== 'string') {
              throw new Error('Invalid Reflex output schema required fields.');
            }
            copiedRequired.push(elem.value);
          }
          snapshot.required = copiedRequired;
        }
      } else if (key === 'properties') {
        if (value !== undefined) {
          if (!isPlainObject(value))
            throw new Error('Invalid Reflex output schema properties.');
          if (active.has(value)) {
            throw new Error(
              'Reflex output schema exceeds maximum depth, size, or contains a cycle.'
            );
          }
          active.add(value);
          try {
            let propKeys: Array<string | symbol>;
            try {
              propKeys = Reflect.ownKeys(value);
            } catch {
              throw new Error('Invalid Reflex output schema properties.');
            }
            if (propKeys.length > budget.remaining) {
              throw new Error(
                'Reflex output schema exceeds maximum depth, size, or contains a cycle.'
              );
            }
            const propsSnapshot = createNullProtoObject();
            for (const propKey of propKeys) {
              if (typeof propKey !== 'string') {
                throw new Error('Invalid Reflex output schema properties.');
              }
              const childProp = readOwnEnumerableDataProperty(value, propKey);
              if (!childProp.ok || !isPlainObject(childProp.value)) {
                throw new Error('Invalid Reflex output property schema.');
              }
              propsSnapshot[propKey] = snapshotBoundedAcyclicSchema(
                childProp.value,
                depth + 1,
                active,
                budget
              );
            }
            snapshot.properties = propsSnapshot;
          } finally {
            active.delete(value);
          }
        }
      } else if (key === 'items') {
        if (value !== undefined) {
          if (!isPlainObject(value))
            throw new Error('Invalid Reflex output array item schema.');
          snapshot.items = snapshotBoundedAcyclicSchema(
            value,
            depth + 1,
            active,
            budget
          );
        }
      } else if (key === 'const') {
        snapshot.const = snapshotBoundedAcyclicSchemaValue(
          value,
          depth + 1,
          active,
          budget
        );
      } else if (key === 'enum') {
        if (value !== undefined) {
          if (!isArraySafe(value))
            throw new Error('Invalid Reflex output enum.');
          if (active.has(value)) {
            throw new Error(
              'Reflex output schema exceeds maximum depth, size, or contains a cycle.'
            );
          }
          let length: number;
          let enumKeys: Array<string | symbol>;
          try {
            length = value.length;
            if (length > budget.remaining) {
              throw new Error(
                'Reflex output schema exceeds maximum depth, size, or contains a cycle.'
              );
            }
            enumKeys = Reflect.ownKeys(value);
          } catch (error) {
            if (
              error instanceof Error &&
              error.message.includes('maximum depth')
            )
              throw error;
            throw new Error('Invalid Reflex output enum.');
          }
          if (enumKeys.length !== length + 1) {
            throw new Error('Invalid Reflex output enum.');
          }
          active.add(value);
          try {
            const copiedEnum: unknown[] = [];
            for (let index = 0; index < length; index++) {
              const elem = readOwnEnumerableDataProperty(
                value as unknown as Record<string, unknown>,
                String(index)
              );
              if (!elem.ok) throw new Error('Invalid Reflex output enum.');
              copiedEnum.push(
                snapshotBoundedAcyclicSchemaValue(
                  elem.value,
                  depth + 1,
                  active,
                  budget
                )
              );
            }
            snapshot.enum = copiedEnum;
          } finally {
            active.delete(value);
          }
        }
      }
    }
    return snapshot;
  } finally {
    active.delete(schema);
  }
}

function snapshotBoundedAcyclicSchemaValue(
  value: unknown,
  depth: number,
  active: Set<object>,
  budget: SchemaBudget
): unknown {
  consumeSchemaNode(budget);
  if (depth > MAX_SCHEMA_DEPTH) {
    throw new Error(
      'Reflex output schema exceeds maximum depth, size, or contains a cycle.'
    );
  }
  if (isArraySafe(value)) {
    if (active.has(value)) {
      throw new Error(
        'Reflex output schema exceeds maximum depth, size, or contains a cycle.'
      );
    }
    let length: number;
    let keys: Array<string | symbol>;
    try {
      length = value.length;
      if (length > budget.remaining) {
        throw new Error(
          'Reflex output schema exceeds maximum depth, size, or contains a cycle.'
        );
      }
      keys = Reflect.ownKeys(value);
    } catch (error) {
      if (error instanceof Error && error.message.includes('maximum depth'))
        throw error;
      throw new Error('Invalid Reflex output schema.');
    }
    if (keys.length !== length + 1) {
      throw new Error('Invalid Reflex output schema.');
    }
    active.add(value);
    try {
      const copied: unknown[] = [];
      for (let index = 0; index < length; index++) {
        const elem = readOwnEnumerableDataProperty(
          value as unknown as Record<string, unknown>,
          String(index)
        );
        if (!elem.ok) throw new Error('Invalid Reflex output schema.');
        copied.push(
          snapshotBoundedAcyclicSchemaValue(
            elem.value,
            depth + 1,
            active,
            budget
          )
        );
      }
      return copied;
    } finally {
      active.delete(value);
    }
  }
  if (isPlainObject(value)) {
    if (active.has(value)) {
      throw new Error(
        'Reflex output schema exceeds maximum depth, size, or contains a cycle.'
      );
    }
    let keys: Array<string | symbol>;
    try {
      keys = Reflect.ownKeys(value);
    } catch {
      throw new Error('Invalid Reflex output schema.');
    }
    if (keys.length > budget.remaining) {
      throw new Error(
        'Reflex output schema exceeds maximum depth, size, or contains a cycle.'
      );
    }
    active.add(value);
    try {
      const copy = createNullProtoObject();
      for (const key of keys) {
        if (typeof key !== 'string') {
          throw new Error('Invalid Reflex output schema.');
        }
        const prop = readOwnEnumerableDataProperty(value, key);
        if (!prop.ok) {
          throw new Error('Invalid Reflex output schema.');
        }
        copy[key] = snapshotBoundedAcyclicSchemaValue(
          prop.value,
          depth + 1,
          active,
          budget
        );
      }
      return copy;
    } finally {
      active.delete(value);
    }
  }
  return value;
}

function validateAgainstSchema(
  value: unknown,
  schema: Record<string, unknown>,
  path: string,
  errors: string[],
  budget: ValidationBudget
): void {
  if (!consumeValidationStep(budget, path, errors)) return;
  if (hasOwn(schema, 'enum') && isArraySafe(schema.enum)) {
    const matched = schema.enum.some((item) =>
      sameSchemaValue(item, value, 0, new Set<object>(), budget, path, errors)
    );
    if (budget.exhausted) return;
    if (!matched) errors.push(`${path} must match one of the declared values.`);
  }
  if (hasOwn(schema, 'const')) {
    const matched = sameSchemaValue(
      schema.const,
      value,
      0,
      new Set<object>(),
      budget,
      path,
      errors
    );
    if (budget.exhausted) return;
    if (!matched) errors.push(`${path} must match the declared constant.`);
  }
  const declaredType = hasOwn(schema, 'type') ? schema.type : undefined;
  if (typeof declaredType === 'string' && !matchesType(value, declaredType)) {
    errors.push(`${path} must be a ${declaredType}.`);
    return;
  }
  if (isPlainObject(value)) {
    let ownKeys: Array<string | symbol>;
    try {
      ownKeys = Reflect.ownKeys(value);
    } catch {
      errors.push(`${path} must be a valid object.`);
      return;
    }
    const required =
      hasOwn(schema, 'required') && isArraySafe(schema.required)
        ? schema.required
        : [];
    const requiredSet = new Set<string>();
    for (const field of required) {
      if (!consumeValidationStep(budget, path, errors)) return;
      if (typeof field === 'string') {
        requiredSet.add(field);
        const prop = readOwnEnumerableDataProperty(value, field);
        if (!prop.ok) errors.push(`${path}.${field} is required.`);
      }
    }
    const properties =
      hasOwn(schema, 'properties') && isPlainObject(schema.properties)
        ? schema.properties
        : createNullProtoObject();
    const disallowAdditional =
      hasOwn(schema, 'additionalProperties') &&
      schema.additionalProperties === false;
    for (const key of ownKeys) {
      if (!consumeValidationStep(budget, path, errors)) return;
      if (typeof key === 'symbol') {
        errors.push(`${path} contains disallowed symbol property.`);
        continue;
      }
      const prop = readOwnEnumerableDataProperty(value, key);
      if (disallowAdditional && !hasOwn(properties, key)) {
        errors.push(`${path}.${key} is not allowed.`);
        continue;
      }
      if (key === 'toJSON' && (!prop.ok || typeof prop.value === 'function')) {
        errors.push(`${path}.toJSON is not allowed.`);
        continue;
      }
      if (hasOwn(properties, key)) {
        const childSchema = properties[key];
        if (!prop.ok) {
          if (!requiredSet.has(key)) {
            errors.push(`${path}.${key} must be an enumerable data property.`);
          }
        } else if (isPlainObject(childSchema)) {
          validateAgainstSchema(
            prop.value,
            childSchema,
            `${path}.${key}`,
            errors,
            budget
          );
          if (budget.exhausted) return;
        }
      }
    }
  }
  if (isArraySafe(value)) {
    let length: number;
    let arrOwnKeys: Array<string | symbol>;
    try {
      length = value.length;
      if (length > budget.remaining) {
        budget.remaining = 0;
        consumeValidationStep(budget, path, errors);
        return;
      }
      arrOwnKeys = Reflect.ownKeys(value);
    } catch {
      errors.push(`${path} must be a valid array.`);
      return;
    }
    for (const key of arrOwnKeys) {
      if (typeof key === 'symbol') {
        errors.push(`${path} contains disallowed symbol property.`);
      } else if (key === 'toJSON') {
        errors.push(`${path}.toJSON is not allowed.`);
      }
    }
    if (hasOwn(schema, 'items') && isPlainObject(schema.items)) {
      for (let index = 0; index < length; index++) {
        if (!consumeValidationStep(budget, path, errors)) return;
        const prop = readOwnEnumerableDataProperty(
          value as unknown as Record<string, unknown>,
          String(index)
        );
        validateAgainstSchema(
          prop.ok ? prop.value : undefined,
          schema.items,
          `${path}[${index}]`,
          errors,
          budget
        );
        if (budget.exhausted) return;
      }
    }
  }
}

function sameSchemaValue(
  left: unknown,
  right: unknown,
  depth = 0,
  seenRight = new Set<object>(),
  budget: ValidationBudget = {
    remaining: MAX_VALIDATION_STEPS,
    exhausted: false,
  },
  path = '$',
  errors: string[] = []
): boolean {
  if (!consumeValidationStep(budget, path, errors)) return false;
  if (depth > MAX_SCHEMA_DEPTH) return false;
  if (typeof left === 'number' && typeof right === 'number') {
    return Number.isFinite(left) && Number.isFinite(right) && left === right;
  }
  if (left === null || typeof left === 'string' || typeof left === 'boolean') {
    return left === right;
  }
  if (isArraySafe(left)) {
    if (!isArraySafe(right)) return false;
    let rightLength: number;
    let rightOwnKeys: Array<string | symbol>;
    try {
      rightLength = right.length;
      if (left.length !== rightLength) return false;
      rightOwnKeys = Reflect.ownKeys(right);
    } catch {
      return false;
    }
    if (rightOwnKeys.length !== rightLength + 1) return false;
    if (seenRight.has(right)) return false;
    seenRight.add(right);
    try {
      for (let index = 0; index < left.length; index++) {
        const prop = readOwnEnumerableDataProperty(
          right as unknown as Record<string, unknown>,
          String(index)
        );
        if (
          !hasOwn(left, String(index)) ||
          !prop.ok ||
          !sameSchemaValue(
            left[index],
            prop.value,
            depth + 1,
            seenRight,
            budget,
            path,
            errors
          )
        ) {
          return false;
        }
      }
      return true;
    } finally {
      seenRight.delete(right);
    }
  }
  if (isPlainObject(left)) {
    if (!isPlainObject(right)) return false;
    if (seenRight.has(right)) return false;
    const leftKeys = Object.keys(left);
    let rightOwnKeys: Array<string | symbol>;
    try {
      rightOwnKeys = Reflect.ownKeys(right);
    } catch {
      return false;
    }
    if (leftKeys.length !== rightOwnKeys.length) return false;
    seenRight.add(right);
    try {
      for (const key of leftKeys) {
        const prop = readOwnEnumerableDataProperty(right, key);
        if (
          !prop.ok ||
          !sameSchemaValue(
            left[key],
            prop.value,
            depth + 1,
            seenRight,
            budget,
            path,
            errors
          )
        ) {
          return false;
        }
      }
      return true;
    } finally {
      seenRight.delete(right);
    }
  }
  return false;
}

function matchesType(value: unknown, type: string): boolean {
  if (type === 'object') return isPlainObject(value);
  if (type === 'array') return isArraySafe(value);
  if (type === 'null') return value === null;
  if (type === 'number')
    return typeof value === 'number' && Number.isFinite(value);
  if (type === 'integer') return Number.isInteger(value);
  return typeof value === type;
}

function contextDigest(context: string): string {
  return digestDomain(
    'reflex-rendered-context',
    new TextEncoder().encode(context)
  );
}

export function computeReflexSelectionPolicyDigestV1(
  session: ReflexSessionV1
): string {
  const mrs = session.config.mrs;
  return digestDomain(
    'reflex-selection-policy',
    canonicalCbor({
      version: 1,
      namespace: session.config.namespace,
      locale: session.config.locale ?? null,
      productVersion: session.config.productVersion ?? null,
      availableInputs: [...(session.config.availableInputs ?? [])].sort(),
      topK: session.config.topK,
      maxContextAtoms: session.config.maxContextAtoms,
      maxInputTokens: session.config.maxInputTokens,
      tokenizerId: session.config.tokenizerId,
      renderer: REFLEX_RENDERER_V1,
      mrsFrontierDigest: session.config.mrsFrontier?.frontierDigest ?? null,
      mrs: mrs
        ? {
            successThreshold: String(mrs.successThreshold),
            intercept: String(mrs.intercept ?? 0),
            maxSearchAtoms: mrs.maxSearchAtoms ?? 20,
            coefficientDigest: digestDomain(
              'reflex-mrs-coefficients',
              canonicalCbor(
                Object.fromEntries(
                  Object.entries(mrs.contributionByAtomKey)
                    .sort(([a], [b]) => compareBytes(a, b))
                    .map(([key, value]) => [key, String(value)])
                ) as never
              )
            ),
          }
        : null,
    } as never)
  );
}

function cloneAndValidateRuntimeMRSConfig(
  mrs: unknown
): ReflexRuntimeMRSConfigV1 {
  if (!isRecord(mrs)) throw new Error('Reflex runtime mrs must be an object.');
  const successThreshold = mrs.successThreshold;
  if (
    typeof successThreshold !== 'number' ||
    !Number.isFinite(successThreshold) ||
    !(successThreshold > 0 && successThreshold < 1)
  ) {
    throw new Error(
      'Reflex runtime mrs.successThreshold must be between 0 and 1.'
    );
  }
  const intercept = mrs.intercept;
  if (
    intercept !== undefined &&
    (typeof intercept !== 'number' || !Number.isFinite(intercept))
  ) {
    throw new Error('Reflex runtime mrs.intercept must be finite.');
  }
  const maxSearchAtoms = mrs.maxSearchAtoms;
  if (
    maxSearchAtoms !== undefined &&
    (typeof maxSearchAtoms !== 'number' ||
      !Number.isInteger(maxSearchAtoms) ||
      maxSearchAtoms < 0 ||
      maxSearchAtoms > 30)
  ) {
    throw new Error(
      'Reflex runtime mrs.maxSearchAtoms must be an integer between 0 and 30.'
    );
  }
  const rawContributions = mrs.contributionByAtomKey;
  if (!isRecord(rawContributions)) {
    throw new Error(
      'Reflex runtime mrs.contributionByAtomKey must be an object.'
    );
  }
  const contributions: Array<[string, number]> = [];
  for (const [key, value] of Object.entries(rawContributions)) {
    assertWellFormedString(
      key,
      'Reflex runtime mrs contribution keys must be well-formed UTF-16.'
    );
    if (typeof value !== 'number' || !Number.isFinite(value)) {
      throw new Error(
        `Reflex runtime mrs contribution must be finite for atom: ${key}`
      );
    }
    contributions.push([key, normalizeZero(value)]);
  }
  return {
    contributionByAtomKey: Object.fromEntries(contributions),
    successThreshold,
    ...(intercept !== undefined ? { intercept: normalizeZero(intercept) } : {}),
    ...(maxSearchAtoms !== undefined
      ? { maxSearchAtoms: normalizeZero(maxSearchAtoms) }
      : {}),
  };
}

function cloneAndValidateRuntimeMRSFrontier(
  rawFrontier: unknown
): ReflexMRSFrontierV1 {
  if (!isRecord(rawFrontier))
    throw new Error('Invalid Reflex MRS frontier schema.');
  const schema = rawFrontier.schema;
  if (schema !== 'knolo.reflex.mrs-frontier/v1')
    throw new Error('Invalid Reflex MRS frontier schema.');
  for (const key of Object.keys(rawFrontier)) {
    if (!FRONTIER_ALLOWED_FIELDS.has(key))
      throw new Error(`Unknown Reflex frontier field: ${key}`);
  }
  const candidateAtomIds = cloneFrontierStringArray(
    rawFrontier.candidateAtomIds,
    'Invalid Reflex frontier candidateAtomIds.'
  );
  const requiredAtomIds = cloneFrontierStringArray(
    rawFrontier.requiredAtomIds,
    'Invalid Reflex frontier requiredAtomIds.'
  );
  const threshold = rawFrontier.threshold;
  const problemDigest = rawFrontier.problemDigest;
  const frontierDigest = rawFrontier.frontierDigest;
  const rawEntries = rawFrontier.entries;
  if (!isArraySafe(rawEntries))
    throw new Error('Reflex frontier entries are required.');
  const entriesLength = rawEntries.length;
  const entries: ReflexMRSFrontierV1['entries'] = [];
  for (let index = 0; index < entriesLength; index++) {
    if (!hasOwn(rawEntries, String(index)))
      throw new Error('Invalid Reflex frontier entry.');
    const rawEntry = rawEntries[index];
    if (!isRecord(rawEntry)) throw new Error('Invalid Reflex frontier entry.');
    for (const key of Object.keys(rawEntry)) {
      if (!FRONTIER_ENTRY_ALLOWED_FIELDS.has(key))
        throw new Error(`Unknown Reflex frontier entry field: ${key}`);
    }
    const rawSelectedAtomIds = rawEntry.selectedAtomIds;
    if (!isArraySafe(rawSelectedAtomIds))
      throw new Error('Invalid Reflex frontier entry.');
    const selectedAtomIds = cloneFrontierStringArray(
      rawSelectedAtomIds,
      'Invalid Reflex frontier entry atom IDs.'
    );
    const rawTokenCost = rawEntry.tokenCost;
    const rawPredictedSuccess = rawEntry.predictedSuccess;
    entries.push({
      selectedAtomIds,
      tokenCost:
        typeof rawTokenCost === 'number'
          ? normalizeZero(rawTokenCost)
          : (rawTokenCost as number),
      predictedSuccess:
        typeof rawPredictedSuccess === 'number'
          ? normalizeZero(rawPredictedSuccess)
          : (rawPredictedSuccess as number),
    });
  }
  const cloned = {
    schema,
    candidateAtomIds,
    requiredAtomIds,
    threshold,
    problemDigest,
    entries,
    frontierDigest,
  };
  validateReflexMRSFrontierV1(cloned);
  return cloned;
}

function cloneFrontierStringArray(
  raw: unknown,
  errorMessage: string
): string[] {
  if (!isArraySafe(raw)) throw new Error(errorMessage);
  const length = raw.length;
  const copied: string[] = [];
  for (let index = 0; index < length; index++) {
    if (!hasOwn(raw, String(index))) throw new Error(errorMessage);
    const item = raw[index];
    if (typeof item !== 'string' || !item) throw new Error(errorMessage);
    assertWellFormedString(
      item,
      'Reflex frontier strings must be well-formed UTF-16.'
    );
    copied.push(item);
  }
  return copied;
}

function measureTokens(
  countTokens: (text: string) => number,
  text: string
): number {
  const tokens = countTokens(text);
  if (
    typeof tokens !== 'number' ||
    !Number.isSafeInteger(tokens) ||
    tokens < 0
  ) {
    throw new Error(
      'Reflex runtime countTokens must return a non-negative safe integer.'
    );
  }
  return normalizeZero(tokens);
}

function sameReceipt(left: ReflexSelectionReceiptV1, right: unknown): boolean {
  try {
    if (!isPlainObject(right)) return false;
    const leftKeys = Object.keys(left) as Array<keyof ReflexSelectionReceiptV1>;
    const rightOwnKeys = Reflect.ownKeys(right);
    if (leftKeys.length !== rightOwnKeys.length) return false;
    for (const key of leftKeys) {
      const desc = Object.getOwnPropertyDescriptor(right, key);
      if (!desc || !desc.enumerable || !('value' in desc)) return false;
      const actual = desc.value;
      if (!Object.is(actual, right[key]) || !Object.is(actual, right[key])) {
        return false;
      }
      const expected = left[key];
      if (Array.isArray(expected)) {
        if (!samePlainStringArray(expected, actual)) return false;
      } else if (!Object.is(expected, actual)) {
        return false;
      }
    }
    return true;
  } catch {
    return false;
  }
}

function samePlainStringArray(expected: string[], actual: unknown): boolean {
  try {
    if (
      !isArraySafe(actual) ||
      Object.getPrototypeOf(actual) !== Array.prototype ||
      actual.length !== expected.length ||
      Reflect.ownKeys(actual).length !== expected.length + 1
    ) {
      return false;
    }
    const lenDesc = Object.getOwnPropertyDescriptor(actual, 'length');
    if (
      !lenDesc ||
      !('value' in lenDesc) ||
      lenDesc.value !== expected.length
    ) {
      return false;
    }
    for (let index = 0; index < expected.length; index++) {
      const desc = Object.getOwnPropertyDescriptor(actual, index);
      if (!desc || !desc.enumerable || !('value' in desc)) return false;
      if (
        desc.value !== expected[index] ||
        actual[index] !== expected[index] ||
        actual[index] !== expected[index]
      ) {
        return false;
      }
    }
    return true;
  } catch {
    return false;
  }
}

function isSession(value: unknown): value is ReflexSessionV1 {
  try {
    if (
      !isRecord(value) ||
      !hasOwn(value, 'lexicalPack') ||
      !hasOwn(value, 'manifest') ||
      !hasOwn(value, 'reader') ||
      !hasOwn(value, 'config')
    ) {
      return false;
    }
    const lexicalPack = value.lexicalPack;
    const manifest = value.manifest;
    const reader = value.reader;
    const config = value.config;
    if (
      lexicalPack === null ||
      typeof lexicalPack !== 'object' ||
      !isRecord(manifest) ||
      !isRecord(reader) ||
      !isRecord(config)
    ) {
      return false;
    }
    if (
      typeof manifest.behaviorRoot !== 'string' ||
      !isWellFormedString(manifest.behaviorRoot) ||
      typeof reader.stateRoot !== 'string' ||
      typeof reader.commitDigest !== 'string'
    ) {
      return false;
    }
    const namespace = config.namespace;
    const tokenizerId = config.tokenizerId;
    const topK = config.topK;
    const maxContextAtoms = config.maxContextAtoms;
    const maxInputTokens = config.maxInputTokens;
    return (
      typeof namespace === 'string' &&
      namespace.trim().length > 0 &&
      isWellFormedString(namespace) &&
      typeof tokenizerId === 'string' &&
      tokenizerId.trim().length > 0 &&
      isWellFormedString(tokenizerId) &&
      typeof topK === 'number' &&
      Number.isSafeInteger(topK) &&
      topK >= 1 &&
      typeof maxContextAtoms === 'number' &&
      Number.isSafeInteger(maxContextAtoms) &&
      maxContextAtoms >= 0 &&
      typeof maxInputTokens === 'number' &&
      Number.isSafeInteger(maxInputTokens) &&
      maxInputTokens >= 0 &&
      value.atoms instanceof Map &&
      value.bundles instanceof Map &&
      value.projections instanceof Map
    );
  } catch {
    return false;
  }
}

function defaultCountTokens(text: string): number {
  return text.trim() ? text.trim().split(/\s+/u).length : 0;
}

function compareBytes(left: string, right: string): number {
  const leftBytes = new TextEncoder().encode(left);
  const rightBytes = new TextEncoder().encode(right);
  const length = Math.min(leftBytes.length, rightBytes.length);
  for (let index = 0; index < length; index++) {
    if (leftBytes[index] !== rightBytes[index])
      return leftBytes[index] - rightBytes[index];
  }
  return leftBytes.length - rightBytes.length;
}

function stableStringify(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(',')}]`;
  if (value && typeof value === 'object') {
    const record = value as Record<string, unknown>;
    return `{${Object.keys(record)
      .sort()
      .map((key) => `${JSON.stringify(key)}:${stableStringify(record[key])}`)
      .join(',')}}`;
  }
  return JSON.stringify(value) ?? 'null';
}

function normalizeZero(value: number): number {
  return Object.is(value, -0) ? 0 : value;
}

function isWellFormedString(value: string): boolean {
  for (let index = 0; index < value.length; index++) {
    const code = value.charCodeAt(index);
    if (code >= 0xd800 && code <= 0xdbff) {
      if (index + 1 >= value.length) return false;
      const next = value.charCodeAt(index + 1);
      if (next < 0xdc00 || next > 0xdfff) return false;
      index++;
    } else if (code >= 0xdc00 && code <= 0xdfff) {
      return false;
    }
  }
  return true;
}

function assertWellFormedString(value: string, message: string): void {
  if (!isWellFormedString(value)) throw new Error(message);
}

function readOwnEnumerableDataProperty(
  record: Record<string, unknown>,
  key: string
): { ok: true; value: unknown } | { ok: false } {
  try {
    const desc = Object.getOwnPropertyDescriptor(record, key);
    if (!desc || !desc.enumerable || !('value' in desc)) return { ok: false };
    const actual = record[key];
    if (!Object.is(desc.value, actual) || !Object.is(desc.value, record[key])) {
      return { ok: false };
    }
    return { ok: true, value: actual };
  } catch {
    return { ok: false };
  }
}

function getOwnDataProperty(
  record: Record<string, unknown>,
  key: string
): unknown {
  const prop = readOwnEnumerableDataProperty(record, key);
  return prop.ok ? prop.value : undefined;
}

function hasExoticInternalSlot(value: object): boolean {
  try {
    dateGetTime.call(value);
    return true;
  } catch {
    // not a Date
  }
  if (regExpSourceGetter) {
    try {
      regExpSourceGetter.call(value);
      return true;
    } catch {
      // not a RegExp
    }
  }
  if (mapSizeGetter) {
    try {
      mapSizeGetter.call(value);
      return true;
    } catch {
      // not a Map
    }
  }
  if (setSizeGetter) {
    try {
      setSizeGetter.call(value);
      return true;
    } catch {
      // not a Set
    }
  }
  try {
    weakMapHas.call(value, BRAND_PROBE);
    return true;
  } catch {
    // not a WeakMap
  }
  try {
    weakSetHas.call(value, BRAND_PROBE);
    return true;
  } catch {
    // not a WeakSet
  }
  if (arrayBufferByteLengthGetter) {
    try {
      arrayBufferByteLengthGetter.call(value);
      return true;
    } catch {
      // not an ArrayBuffer
    }
  }
  if (sharedArrayBufferByteLengthGetter) {
    try {
      sharedArrayBufferByteLengthGetter.call(value);
      return true;
    } catch {
      // not a SharedArrayBuffer
    }
  }
  try {
    numberValueOf.call(value);
    return true;
  } catch {
    // not a boxed Number
  }
  try {
    stringValueOf.call(value);
    return true;
  } catch {
    // not a boxed String
  }
  try {
    booleanValueOf.call(value);
    return true;
  } catch {
    // not a boxed Boolean
  }
  try {
    symbolValueOf.call(value);
    return true;
  } catch {
    // not a boxed Symbol
  }
  if (bigIntValueOf) {
    try {
      bigIntValueOf.call(value);
      return true;
    } catch {
      // not a boxed BigInt
    }
  }
  return false;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  try {
    if (!isRecord(value)) return false;
    const proto = Object.getPrototypeOf(value);
    if (proto !== Object.prototype && proto !== null) return false;
    if (ArrayBuffer.isView(value)) return false;
    if (errorIsError?.(value)) return false;
    if (objectToString.call(value) !== '[object Object]') return false;
    if (nonExoticObjects.has(value)) return true;
    if (hasExoticInternalSlot(value)) return false;
    nonExoticObjects.add(value);
    return true;
  } catch {
    return false;
  }
}

function isArraySafe(value: unknown): value is unknown[] {
  try {
    return Array.isArray(value);
  } catch {
    return false;
  }
}

function hasOwn(record: object, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(record, key);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  try {
    return value !== null && typeof value === 'object' && !Array.isArray(value);
  } catch {
    return false;
  }
}

class ReflexConflictError extends Error {}
