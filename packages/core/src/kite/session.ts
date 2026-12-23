import {
  collapseKiteQuestion,
  parseKiteContract,
  resolveKiteBounds,
} from './contract.js';
import { certificateFromResult } from './certificate.js';
import { dependenciesFromDerivation } from './dependencies.js';
import { deriveKiteWorld } from './derivation.js';
import { discoverObligation, mountKiteImage } from './discover.js';
import { KiteError } from './errors.js';
import {
  parseAsOf,
  parseKiteChanges,
  parseKiteCompleteness,
  parseKiteRules,
  parseSemanticRoot,
} from './rules.js';
import {
  KITE_RESULT_FORMAT,
  KITE_WORLD_FORMAT,
  type KiteBounds,
  type KiteChangeSet,
  type KiteCompleteness,
  type KiteContract,
  type KiteRetrieval,
  type KiteRules,
  type KiteSessionResult,
  type KiteWorld,
} from './types.js';

const WEAK_REF_DEREF =
  typeof WeakRef === 'function' ? WeakRef.prototype.deref : undefined;
const FINALIZATION_REGISTRY_UNREGISTER =
  typeof FinalizationRegistry === 'function'
    ? FinalizationRegistry.prototype.unregister
    : undefined;

function isWeakRefOrFinalizationRegistry(value: object): boolean {
  if (WEAK_REF_DEREF) {
    try {
      WEAK_REF_DEREF.call(value);
      return true;
    } catch {
      /* not WeakRef */
    }
  }
  if (FINALIZATION_REGISTRY_UNREGISTER) {
    try {
      FINALIZATION_REGISTRY_UNREGISTER.call(value, {});
      return true;
    } catch {
      /* not FinalizationRegistry */
    }
  }
  return false;
}

export type KiteSession = {
  image: Uint8Array;
  contract: KiteContract;
  rules: KiteRules;
  completeness: KiteCompleteness;
  changes: KiteChangeSet;
  bounds: KiteBounds;
  semanticRoot: string | null;
};

const TYPED_ARRAY_PROTO = Object.getPrototypeOf(Uint8Array.prototype);
const TYPED_ARRAY_TO_STRING_TAG = Object.getOwnPropertyDescriptor(
  TYPED_ARRAY_PROTO,
  Symbol.toStringTag
)?.get;
const TYPED_ARRAY_BUFFER = Object.getOwnPropertyDescriptor(
  TYPED_ARRAY_PROTO,
  'buffer'
)?.get;
const TYPED_ARRAY_BYTE_OFFSET = Object.getOwnPropertyDescriptor(
  TYPED_ARRAY_PROTO,
  'byteOffset'
)?.get;
const TYPED_ARRAY_BYTE_LENGTH = Object.getOwnPropertyDescriptor(
  TYPED_ARRAY_PROTO,
  'byteLength'
)?.get;
const ARRAY_BUFFER_BYTE_LENGTH = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'byteLength'
)?.get;

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return (proto === Object.prototype || proto === null) && !isWeakRefOrFinalizationRegistry(value);
}

function ownField(record: Record<string, unknown>, key: string): unknown {
  return Object.prototype.hasOwnProperty.call(record, key)
    ? record[key]
    : undefined;
}

function snapshotRules(rules: KiteRules): KiteRules {
  return {
    format: rules.format,
    proposition: rules.proposition,
    support: [...rules.support],
    oppose: [...rules.oppose],
    require: [...rules.require],
    conflicts: rules.conflicts.map((pair) => ({
      left: pair.left,
      right: pair.right,
    })),
    completeness: rules.completeness.map((rule) => ({ ...rule })),
  };
}

function snapshotSession(session: KiteSession): KiteSession {
  if (!isPlainRecord(session)) {
    throw new KiteError(
      'KITE_CONTRACT_INVALID',
      'KITE session must be a plain object.',
      'session'
    );
  }
  const image = copyImage(ownField(session, 'image'));
  const contract = session.contract;
  const rules = session.rules;
  const completeness = session.completeness;
  const changes = session.changes;
  const bounds = session.bounds;
  return {
    image,
    contract: {
      format: contract.format,
      question: contract.question,
      obligations: contract.obligations.map((entry) => ({ ...entry })),
    },
    rules: snapshotRules(rules),
    completeness: {
      format: completeness.format,
      declarations: completeness.declarations.map((entry) => ({ ...entry })),
    },
    changes: {
      format: changes.format,
      changes: changes.changes.map((entry) => ({ ...entry })),
    },
    bounds: { ...bounds },
    semanticRoot: session.semanticRoot,
  };
}

export function createKiteSession(input: {
  image: Uint8Array | ArrayBuffer;
  graph?: unknown;
  contract: unknown;
  rules: unknown;
  completeness?: unknown;
  changes?: unknown;
  bounds?: unknown;
}): KiteSession {
  if (!isPlainRecord(input)) {
    throw new KiteError(
      'KITE_CONTRACT_INVALID',
      'Session input must be an object.',
      'input'
    );
  }
  const rawImage = ownField(input, 'image');
  const rawGraph = ownField(input, 'graph');
  const contract = parseKiteContract(ownField(input, 'contract'));
  const rules = parseKiteRules(ownField(input, 'rules'), contract);
  const completeness = parseKiteCompleteness(
    ownField(input, 'completeness'),
    rules
  );
  const changes = parseKiteChanges(ownField(input, 'changes'), contract);
  const bounds = resolveKiteBounds(ownField(input, 'bounds'));
  const image = copyImage(rawImage);
  mountKiteImage(image);
  return {
    image,
    contract,
    rules,
    completeness,
    changes,
    bounds,
    semanticRoot: parseSemanticRoot(rawGraph),
  };
}

export async function evaluateKiteSession(
  session: KiteSession,
  options: { question?: string; asOf?: string | null } = {}
): Promise<KiteSessionResult> {
  if (!isPlainRecord(options)) {
    throw new KiteError(
      'KITE_CONTRACT_INVALID',
      'Session evaluation options must be an object.',
      'options'
    );
  }
  // Compare in the contract's own whitespace form, so the question text from
  // the contract file is accepted even when parseKiteContract collapsed it.
  // Read once, so a getter cannot pass the type check with one value and be
  // collapsed from another.
  const snapped = snapshotSession(session);
  const rawQuestion = ownField(options, 'question');
  const question =
    typeof rawQuestion === 'string'
      ? collapseKiteQuestion(rawQuestion)
      : (rawQuestion ?? snapped.contract.question);
  if (question !== snapped.contract.question) {
    throw new KiteError(
      'KITE_CONTRACT_INVALID',
      'Question does not match the contract.',
      'question'
    );
  }
  const asOf = parseAsOf(ownField(options, 'asOf'));
  const mounted = mountKiteImage(snapped.image);
  const objectCount = mounted.v5?.objects.length ?? mounted.byId.size;
  if (objectCount > snapped.bounds.maxGraphNodes) {
    throw new KiteError(
      'BOUND_EXCEEDED',
      'Image object count exceeds maxGraphNodes.',
      'bounds.maxGraphNodes'
    );
  }
  if (snapped.contract.obligations.length > snapped.bounds.maxRetrievals) {
    throw new KiteError(
      'BOUND_EXCEEDED',
      'Obligation count exceeds the retrieval bound.',
      'bounds.maxRetrievals'
    );
  }
  const met = [];
  const unmet = [];
  const retrievals: KiteRetrieval[] = [];
  const obligations = [];
  for (const obligation of snapped.contract.obligations) {
    const found = await discoverObligation(mounted, obligation);
    const row = {
      id: obligation.id,
      kind: obligation.kind,
      hitIds: found.hitIds,
    };
    obligations.push({
      id: obligation.id,
      kind: obligation.kind,
      met: found.hitIds.length > 0,
      hitIds: found.hitIds,
      sources: found.sources,
    });
    if (found.hitIds.length > 0) {
      met.push(row);
      continue;
    }
    unmet.push({ id: row.id, kind: row.kind, hitIds: [] });
    retrievals.push(found.retrieval);
  }
  const world: KiteWorld = {
    format: KITE_WORLD_FORMAT,
    question,
    asOf,
    stateRoot: mounted.image.stateRoot,
    semanticRoot: snapped.semanticRoot,
    obligations,
    rules: snapped.rules,
    completeness: snapped.completeness,
    changes: snapped.changes.changes,
    bounds: snapped.bounds,
  };
  const derivation = deriveKiteWorld(world);
  const dependencies = dependenciesFromDerivation(derivation);
  const result: KiteSessionResult = {
    format: KITE_RESULT_FORMAT,
    verdict: derivation.verdict,
    question,
    asOf,
    stateRoot: world.stateRoot,
    semanticRoot: world.semanticRoot,
    met,
    unmet,
    retrievals,
    worldsChecked: derivation.worldsChecked,
    agrees: derivation.agrees,
    witness: derivation.witness ? { changeIds: [...derivation.witness] } : null,
    bounds: {
      ...snapped.bounds,
      variantsChecked: derivation.variantsChecked,
      counterfactualChanges: derivation.counterfactualChanges,
    },
    certificate: null,
    dependencies,
  };
  result.certificate = certificateFromResult(result, derivation);
  return result;
}

function copyImage(image: unknown): Uint8Array {
  if (!image || typeof image !== 'object') {
    throw new KiteError(
      'KITE_IMAGE_INVALID',
      'Image must be a Uint8Array or ArrayBuffer.',
      'image'
    );
  }
  if (
    TYPED_ARRAY_TO_STRING_TAG &&
    TYPED_ARRAY_BUFFER &&
    TYPED_ARRAY_BYTE_OFFSET &&
    TYPED_ARRAY_BYTE_LENGTH &&
    TYPED_ARRAY_TO_STRING_TAG.call(image) === 'Uint8Array'
  ) {
    try {
      const view = new Uint8Array(
        TYPED_ARRAY_BUFFER.call(image),
        TYPED_ARRAY_BYTE_OFFSET.call(image),
        TYPED_ARRAY_BYTE_LENGTH.call(image)
      );
      return view.slice();
    } catch {
      throw new KiteError(
        'KITE_IMAGE_INVALID',
        'Image must be a non-detached Uint8Array or ArrayBuffer.',
        'image'
      );
    }
  }
  if (ARRAY_BUFFER_BYTE_LENGTH) {
    try {
      ARRAY_BUFFER_BYTE_LENGTH.call(image);
      return new Uint8Array(image as ArrayBuffer).slice();
    } catch {
      // Fall through to unified KITE_IMAGE_INVALID error.
    }
  }
  throw new KiteError(
    'KITE_IMAGE_INVALID',
    'Image must be a Uint8Array or ArrayBuffer.',
    'image'
  );
}
