import { canonicalize } from '../canonicalize.js';
import { CEG_SOURCE_VERSION } from './constants.js';
import {
  diagnostic,
  hasErrors,
  isReservedObjectKey,
  sortDiagnostics,
  type CegDiagnostic,
} from './diagnostics.js';
import {
  canonicalCegSource,
  compareText,
  type CegBindingSource,
  type CegConcept,
  type CegEvidenceSelector,
  type CegRelationSource,
  type CegSourceFragment,
  type CegSourceV1,
} from './model.js';

type OwnReadResult =
  | { ok: true; present: false; value: undefined }
  | { ok: true; present: true; value: unknown }
  | { ok: false };

function readOwnProperty(target: object, key: PropertyKey): OwnReadResult {
  let desc: PropertyDescriptor | undefined;
  try {
    desc = Object.getOwnPropertyDescriptor(target, key);
  } catch {
    return { ok: false };
  }
  if (!desc) return { ok: true, present: false, value: undefined };
  if (Object.prototype.hasOwnProperty.call(desc, 'value')) {
    return { ok: true, present: true, value: desc.value };
  }
  if (typeof desc.get === 'function') {
    try {
      return {
        ok: true,
        present: true,
        value: Reflect.apply(desc.get, target, []),
      };
    } catch {
      return { ok: false };
    }
  }
  return { ok: true, present: true, value: undefined };
}

function hasOwnPropertySafe(target: object, key: PropertyKey): boolean | null {
  try {
    return Object.prototype.hasOwnProperty.call(target, key);
  } catch {
    return null;
  }
}

function isArraySafe(value: unknown): value is unknown[] {
  try {
    return Array.isArray(value);
  } catch {
    return false;
  }
}

function isObjectRecord(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object') return false;
  try {
    if (Array.isArray(value)) return false;
    // Touch prototype to fail closed on revoked Proxies.
    Object.getPrototypeOf(value);
    return true;
  } catch {
    return false;
  }
}

function readArrayLength(value: unknown[]): number | null {
  const res = readOwnProperty(value, 'length');
  if (!res.ok || !res.present) return null;
  const len = res.value;
  if (
    typeof len !== 'number' ||
    !Number.isSafeInteger(len) ||
    len < 0 ||
    Object.is(len, -0) ||
    len > 0xffffffff
  ) {
    return null;
  }
  return len;
}

function safeEnumerableOwnKeys(
  record: Record<string, unknown>
): string[] | null {
  try {
    return Object.keys(record);
  } catch {
    return null;
  }
}

function readDenseArrayElements<T>(
  raw: unknown,
  path: string,
  label: string,
  diagnostics: CegDiagnostic[]
): T[] | null {
  if (!isArraySafe(raw)) {
    diagnostics.push(
      diagnostic(
        'error',
        'CEG_SOURCE_INVALID',
        path,
        `${label} must be an array.`
      )
    );
    return null;
  }
  const len = readArrayLength(raw);
  if (len === null) {
    diagnostics.push(
      diagnostic(
        'error',
        'CEG_SOURCE_INVALID',
        path,
        `${label} has an invalid array length.`
      )
    );
    return null;
  }
  const out: T[] = [];
  for (let i = 0; i < len; i += 1) {
    if (readArrayLength(raw) !== len) {
      diagnostics.push(
        diagnostic(
          'error',
          'CEG_SOURCE_INVALID',
          path,
          `${label} array length changed during read.`
        )
      );
      return null;
    }
    const elem = readOwnProperty(raw, i);
    if (!elem.ok) {
      diagnostics.push(
        diagnostic(
          'error',
          'CEG_SOURCE_INVALID',
          `${path}[${i}]`,
          `${label}[${i}] could not be read.`
        )
      );
      return null;
    }
    if (!elem.present) {
      diagnostics.push(
        diagnostic(
          'error',
          'CEG_SOURCE_INVALID',
          `${path}[${i}]`,
          `${label}[${i}] must not be a sparse hole.`
        )
      );
      return null;
    }
    if (readArrayLength(raw) !== len) {
      diagnostics.push(
        diagnostic(
          'error',
          'CEG_SOURCE_INVALID',
          path,
          `${label} array length changed during read.`
        )
      );
      return null;
    }
    out.push(elem.value as T);
  }
  if (readArrayLength(raw) !== len) {
    diagnostics.push(
      diagnostic(
        'error',
        'CEG_SOURCE_INVALID',
        path,
        `${label} array length changed during read.`
      )
    );
    return null;
  }
  return out;
}

function cloneConcept(
  raw: unknown,
  path: string,
  diagnostics: CegDiagnostic[]
): CegConcept | null {
  if (!isObjectRecord(raw)) {
    diagnostics.push(
      diagnostic(
        'error',
        'CEG_SOURCE_INVALID',
        path,
        'CEG concept must be an object.'
      )
    );
    return null;
  }
  const concept: CegConcept = {};
  const labelRes = readOwnProperty(raw, 'label');
  if (!labelRes.ok) {
    diagnostics.push(
      diagnostic(
        'error',
        'CEG_SOURCE_INVALID',
        `${path}.label`,
        'Concept label could not be read.'
      )
    );
    return null;
  }
  if (labelRes.present && labelRes.value !== undefined) {
    if (typeof labelRes.value !== 'string') {
      diagnostics.push(
        diagnostic(
          'error',
          'CEG_SOURCE_INVALID',
          `${path}.label`,
          'Concept label must be a string.'
        )
      );
      return null;
    }
    concept.label = labelRes.value;
  }
  const noteRes = readOwnProperty(raw, 'note');
  if (!noteRes.ok) {
    diagnostics.push(
      diagnostic(
        'error',
        'CEG_SOURCE_INVALID',
        `${path}.note`,
        'Concept note could not be read.'
      )
    );
    return null;
  }
  if (noteRes.present && noteRes.value !== undefined) {
    if (typeof noteRes.value !== 'string') {
      diagnostics.push(
        diagnostic(
          'error',
          'CEG_SOURCE_INVALID',
          `${path}.note`,
          'Concept note must be a string.'
        )
      );
      return null;
    }
    concept.note = noteRes.value;
  }
  return concept;
}

function cloneSelector(
  selector: unknown,
  path: string,
  diagnostics: CegDiagnostic[]
): CegEvidenceSelector | null {
  if (!isObjectRecord(selector)) {
    diagnostics.push(
      diagnostic(
        'error',
        'CEG_SOURCE_INVALID',
        path,
        'Evidence selector must be an object.'
      )
    );
    return null;
  }
  const metaRes = readOwnProperty(selector, 'meta');
  if (!metaRes.ok) {
    diagnostics.push(
      diagnostic(
        'error',
        'CEG_SOURCE_INVALID',
        `${path}.meta`,
        'Evidence selector meta could not be read.'
      )
    );
    return null;
  }
  if (metaRes.present && metaRes.value !== undefined) {
    if (!isObjectRecord(metaRes.value)) {
      diagnostics.push(
        diagnostic(
          'error',
          'CEG_SOURCE_INVALID',
          `${path}.meta`,
          'Evidence selector meta must be an object.'
        )
      );
      return null;
    }
    const keys = safeEnumerableOwnKeys(metaRes.value);
    if (!keys) {
      diagnostics.push(
        diagnostic(
          'error',
          'CEG_SOURCE_INVALID',
          `${path}.meta`,
          'Evidence selector meta could not be inspected.'
        )
      );
      return null;
    }
    const meta: Record<string, string> = {};
    for (const key of keys) {
      if (isReservedObjectKey(key)) {
        diagnostics.push(
          diagnostic(
            'error',
            'CEG_INVALID_IDENTIFIER',
            `${path}.meta.${key}`,
            `Reserved evidence meta key "${key}".`
          )
        );
        return null;
      }
      const valRes = readOwnProperty(metaRes.value, key);
      if (!valRes.ok || !valRes.present) {
        diagnostics.push(
          diagnostic(
            'error',
            'CEG_SOURCE_INVALID',
            `${path}.meta.${key}`,
            `Evidence selector meta "${key}" could not be read.`
          )
        );
        return null;
      }
      if (typeof valRes.value !== 'string') {
        diagnostics.push(
          diagnostic(
            'error',
            'CEG_SOURCE_INVALID',
            `${path}.meta.${key}`,
            `Evidence selector meta "${key}" must be a string.`
          )
        );
        return null;
      }
      Object.defineProperty(meta, key, {
        value: valRes.value,
        enumerable: true,
        writable: true,
        configurable: true,
      });
    }
    return { meta };
  }
  const keys = safeEnumerableOwnKeys(selector);
  if (!keys) {
    diagnostics.push(
      diagnostic(
        'error',
        'CEG_SOURCE_INVALID',
        path,
        'Evidence selector could not be inspected.'
      )
    );
    return null;
  }
  const cloned: Record<string, unknown> = {};
  for (const key of keys) {
    if (key === 'meta') continue;
    if (isReservedObjectKey(key)) {
      diagnostics.push(
        diagnostic(
          'error',
          'CEG_INVALID_IDENTIFIER',
          `${path}.${key}`,
          `Reserved evidence selector key "${key}".`
        )
      );
      return null;
    }
    const valRes = readOwnProperty(selector, key);
    if (!valRes.ok || !valRes.present) {
      diagnostics.push(
        diagnostic(
          'error',
          'CEG_SOURCE_INVALID',
          `${path}.${key}`,
          `Evidence selector "${key}" could not be read.`
        )
      );
      return null;
    }
    if (valRes.value === undefined) continue;
    if (typeof valRes.value !== 'string') {
      diagnostics.push(
        diagnostic(
          'error',
          'CEG_SOURCE_INVALID',
          `${path}.${key}`,
          `Evidence selector "${key}" must be a string.`
        )
      );
      return null;
    }
    Object.defineProperty(cloned, key, {
      value: valRes.value,
      enumerable: true,
      writable: true,
      configurable: true,
    });
  }
  return cloned as CegEvidenceSelector;
}

function cloneRelation(
  raw: unknown,
  path: string,
  diagnostics: CegDiagnostic[]
): CegRelationSource | null {
  if (!isObjectRecord(raw)) {
    diagnostics.push(
      diagnostic(
        'error',
        'CEG_SOURCE_INVALID',
        path,
        'CEG relation must be an object.'
      )
    );
    return null;
  }
  const fromRes = readOwnProperty(raw, 'from');
  if (!fromRes.ok || !fromRes.present || typeof fromRes.value !== 'string') {
    diagnostics.push(
      diagnostic(
        'error',
        'CEG_SOURCE_INVALID',
        `${path}.from`,
        'CEG relation "from" must be a readable string.'
      )
    );
    return null;
  }
  const typeRes = readOwnProperty(raw, 'type');
  if (!typeRes.ok || !typeRes.present || typeof typeRes.value !== 'string') {
    diagnostics.push(
      diagnostic(
        'error',
        'CEG_SOURCE_INVALID',
        `${path}.type`,
        'CEG relation "type" must be a readable string.'
      )
    );
    return null;
  }
  const toRes = readOwnProperty(raw, 'to');
  if (!toRes.ok || !toRes.present || typeof toRes.value !== 'string') {
    diagnostics.push(
      diagnostic(
        'error',
        'CEG_SOURCE_INVALID',
        `${path}.to`,
        'CEG relation "to" must be a readable string.'
      )
    );
    return null;
  }
  return {
    from: fromRes.value,
    type: typeRes.value,
    to: toRes.value,
  };
}

function cloneBinding(
  raw: unknown,
  path: string,
  diagnostics: CegDiagnostic[],
  conceptOverride?: string
): CegBindingSource | null {
  if (!isObjectRecord(raw)) {
    diagnostics.push(
      diagnostic(
        'error',
        'CEG_SOURCE_INVALID',
        path,
        'CEG binding must be an object.'
      )
    );
    return null;
  }
  let conceptVal: string;
  if (conceptOverride !== undefined) {
    if (typeof conceptOverride !== 'string') {
      diagnostics.push(
        diagnostic(
          'error',
          'CEG_SOURCE_INVALID',
          `${path}.concept`,
          'CEG binding concept must be a string.'
        )
      );
      return null;
    }
    conceptVal = conceptOverride;
  } else {
    const conceptRes = readOwnProperty(raw, 'concept');
    if (
      !conceptRes.ok ||
      !conceptRes.present ||
      typeof conceptRes.value !== 'string'
    ) {
      diagnostics.push(
        diagnostic(
          'error',
          'CEG_SOURCE_INVALID',
          `${path}.concept`,
          'CEG binding concept must be a readable string.'
        )
      );
      return null;
    }
    conceptVal = conceptRes.value;
  }
  const evidenceRes = readOwnProperty(raw, 'evidence');
  if (
    !evidenceRes.ok ||
    !evidenceRes.present ||
    typeof evidenceRes.value !== 'string'
  ) {
    diagnostics.push(
      diagnostic(
        'error',
        'CEG_SOURCE_INVALID',
        `${path}.evidence`,
        'CEG binding evidence must be a readable string.'
      )
    );
    return null;
  }
  const reqsRes = readOwnProperty(raw, 'requirements');
  if (!reqsRes.ok) {
    diagnostics.push(
      diagnostic(
        'error',
        'CEG_SOURCE_INVALID',
        `${path}.requirements`,
        'CEG binding requirements could not be read.'
      )
    );
    return null;
  }
  const copiedReqs: string[] = [];
  if (reqsRes.present && reqsRes.value !== undefined) {
    const reqItems = readDenseArrayElements<unknown>(
      reqsRes.value,
      `${path}.requirements`,
      'CEG binding requirements',
      diagnostics
    );
    if (!reqItems) return null;
    for (let i = 0; i < reqItems.length; i += 1) {
      const item = reqItems[i];
      if (typeof item !== 'string') {
        diagnostics.push(
          diagnostic(
            'error',
            'CEG_SOURCE_INVALID',
            `${path}.requirements[${i}]`,
            'CEG binding requirement must be a string.'
          )
        );
        return null;
      }
      copiedReqs.push(item);
    }
  }
  const next: CegBindingSource = {
    concept: conceptVal,
    evidence: evidenceRes.value,
    requirements: copiedReqs,
  };
  const authorityRes = readOwnProperty(raw, 'authority');
  if (!authorityRes.ok) {
    diagnostics.push(
      diagnostic(
        'error',
        'CEG_SOURCE_INVALID',
        `${path}.authority`,
        'CEG binding authority could not be read.'
      )
    );
    return null;
  }
  if (authorityRes.present && authorityRes.value !== undefined) {
    if (
      typeof authorityRes.value !== 'number' ||
      !Number.isFinite(authorityRes.value)
    ) {
      diagnostics.push(
        diagnostic(
          'error',
          'CEG_SOURCE_INVALID',
          `${path}.authority`,
          'CEG binding authority must be a finite number.'
        )
      );
      return null;
    }
    next.authority = authorityRes.value;
  }
  const unauthorizedRes = readOwnProperty(raw, 'unauthorized');
  if (!unauthorizedRes.ok) {
    diagnostics.push(
      diagnostic(
        'error',
        'CEG_SOURCE_INVALID',
        `${path}.unauthorized`,
        'CEG binding unauthorized flag could not be read.'
      )
    );
    return null;
  }
  if (unauthorizedRes.present && unauthorizedRes.value !== undefined) {
    if (typeof unauthorizedRes.value !== 'boolean') {
      diagnostics.push(
        diagnostic(
          'error',
          'CEG_SOURCE_INVALID',
          `${path}.unauthorized`,
          'CEG binding unauthorized flag must be a boolean.'
        )
      );
      return null;
    }
    if (unauthorizedRes.value === true) {
      next.unauthorized = true;
    }
  }
  const validFromRes = readOwnProperty(raw, 'validFrom');
  if (!validFromRes.ok) {
    diagnostics.push(
      diagnostic(
        'error',
        'CEG_SOURCE_INVALID',
        `${path}.validFrom`,
        'CEG binding validFrom could not be read.'
      )
    );
    return null;
  }
  if (validFromRes.present && validFromRes.value !== undefined) {
    if (typeof validFromRes.value !== 'string') {
      diagnostics.push(
        diagnostic(
          'error',
          'CEG_SOURCE_INVALID',
          `${path}.validFrom`,
          'CEG binding validFrom must be a string.'
        )
      );
      return null;
    }
    next.validFrom = validFromRes.value;
  }
  const validUntilRes = readOwnProperty(raw, 'validUntil');
  if (!validUntilRes.ok) {
    diagnostics.push(
      diagnostic(
        'error',
        'CEG_SOURCE_INVALID',
        `${path}.validUntil`,
        'CEG binding validUntil could not be read.'
      )
    );
    return null;
  }
  if (validUntilRes.present && validUntilRes.value !== undefined) {
    if (typeof validUntilRes.value !== 'string') {
      diagnostics.push(
        diagnostic(
          'error',
          'CEG_SOURCE_INVALID',
          `${path}.validUntil`,
          'CEG binding validUntil must be a string.'
        )
      );
      return null;
    }
    next.validUntil = validUntilRes.value;
  }
  const provenanceRes = readOwnProperty(raw, 'provenance');
  if (!provenanceRes.ok) {
    diagnostics.push(
      diagnostic(
        'error',
        'CEG_SOURCE_INVALID',
        `${path}.provenance`,
        'CEG binding provenance could not be read.'
      )
    );
    return null;
  }
  if (provenanceRes.present && provenanceRes.value !== undefined) {
    if (typeof provenanceRes.value !== 'string') {
      diagnostics.push(
        diagnostic(
          'error',
          'CEG_SOURCE_INVALID',
          `${path}.provenance`,
          'CEG binding provenance must be a string.'
        )
      );
      return null;
    }
    next.provenance = provenanceRes.value;
  }
  return next;
}

function snapshotCegSource(
  source: unknown,
  path: string,
  diagnostics: CegDiagnostic[]
): CegSourceV1 | null {
  if (!isObjectRecord(source)) {
    diagnostics.push(
      diagnostic(
        'error',
        'CEG_SOURCE_INVALID',
        path,
        'CEG source must be an object.'
      )
    );
    return null;
  }

  const conceptsRes = readOwnProperty(source, 'concepts');
  if (
    !conceptsRes.ok ||
    !conceptsRes.present ||
    !isObjectRecord(conceptsRes.value)
  ) {
    diagnostics.push(
      diagnostic(
        'error',
        'CEG_SOURCE_INVALID',
        'concepts',
        'CEG source concepts must be an object.'
      )
    );
    return null;
  }
  const conceptNames = safeEnumerableOwnKeys(conceptsRes.value);
  if (!conceptNames) {
    diagnostics.push(
      diagnostic(
        'error',
        'CEG_SOURCE_INVALID',
        'concepts',
        'CEG source concepts could not be inspected.'
      )
    );
    return null;
  }
  const concepts: CegSourceV1['concepts'] = {};
  for (const name of conceptNames) {
    if (isReservedObjectKey(name)) {
      diagnostics.push(
        diagnostic(
          'error',
          'CEG_INVALID_IDENTIFIER',
          `concepts.${name}`,
          `Reserved concept identifier "${name}".`
        )
      );
      return null;
    }
    const entryRes = readOwnProperty(conceptsRes.value, name);
    if (!entryRes.ok || !entryRes.present) {
      diagnostics.push(
        diagnostic(
          'error',
          'CEG_SOURCE_INVALID',
          `concepts.${name}`,
          `Concept "${name}" could not be read.`
        )
      );
      return null;
    }
    const cloned = cloneConcept(
      entryRes.value,
      `concepts.${name}`,
      diagnostics
    );
    if (!cloned) return null;
    concepts[name] = cloned;
  }

  const evidenceRes = readOwnProperty(source, 'evidence');
  if (
    !evidenceRes.ok ||
    !evidenceRes.present ||
    !isObjectRecord(evidenceRes.value)
  ) {
    diagnostics.push(
      diagnostic(
        'error',
        'CEG_SOURCE_INVALID',
        'evidence',
        'CEG source evidence must be an object.'
      )
    );
    return null;
  }
  const evidenceAliases = safeEnumerableOwnKeys(evidenceRes.value);
  if (!evidenceAliases) {
    diagnostics.push(
      diagnostic(
        'error',
        'CEG_SOURCE_INVALID',
        'evidence',
        'CEG source evidence could not be inspected.'
      )
    );
    return null;
  }
  const evidence: CegSourceV1['evidence'] = {};
  for (const alias of evidenceAliases) {
    if (isReservedObjectKey(alias)) {
      diagnostics.push(
        diagnostic(
          'error',
          'CEG_INVALID_IDENTIFIER',
          `evidence.${alias}`,
          `Reserved evidence alias "${alias}".`
        )
      );
      return null;
    }
    const entryRes = readOwnProperty(evidenceRes.value, alias);
    if (!entryRes.ok || !entryRes.present) {
      diagnostics.push(
        diagnostic(
          'error',
          'CEG_SOURCE_INVALID',
          `evidence.${alias}`,
          `Evidence "${alias}" could not be read.`
        )
      );
      return null;
    }
    const cloned = cloneSelector(
      entryRes.value,
      `evidence.${alias}`,
      diagnostics
    );
    if (!cloned) return null;
    evidence[alias] = cloned;
  }

  const relRes = readOwnProperty(source, 'relations');
  if (!relRes.ok || !relRes.present) {
    diagnostics.push(
      diagnostic(
        'error',
        'CEG_SOURCE_INVALID',
        'relations',
        'CEG source relations could not be read.'
      )
    );
    return null;
  }
  const relItems = readDenseArrayElements<unknown>(
    relRes.value,
    'relations',
    'CEG source relations',
    diagnostics
  );
  if (!relItems) return null;
  const relations: CegRelationSource[] = [];
  for (let i = 0; i < relItems.length; i += 1) {
    const cloned = cloneRelation(relItems[i], `relations[${i}]`, diagnostics);
    if (!cloned) return null;
    relations.push(cloned);
  }

  const bindRes = readOwnProperty(source, 'bindings');
  if (!bindRes.ok || !bindRes.present) {
    diagnostics.push(
      diagnostic(
        'error',
        'CEG_SOURCE_INVALID',
        'bindings',
        'CEG source bindings could not be read.'
      )
    );
    return null;
  }
  const bindItems = readDenseArrayElements<unknown>(
    bindRes.value,
    'bindings',
    'CEG source bindings',
    diagnostics
  );
  if (!bindItems) return null;
  const bindings: CegBindingSource[] = [];
  for (let i = 0; i < bindItems.length; i += 1) {
    const cloned = cloneBinding(bindItems[i], `bindings[${i}]`, diagnostics);
    if (!cloned) return null;
    bindings.push(cloned);
  }

  const reqRes = readOwnProperty(source, 'requirements');
  if (!reqRes.ok || !reqRes.present) {
    diagnostics.push(
      diagnostic(
        'error',
        'CEG_SOURCE_INVALID',
        'requirements',
        'CEG source requirements could not be read.'
      )
    );
    return null;
  }
  const reqItems = readDenseArrayElements<unknown>(
    reqRes.value,
    'requirements',
    'CEG source requirements',
    diagnostics
  );
  if (!reqItems) return null;
  const requirements: string[] = [];
  for (let i = 0; i < reqItems.length; i += 1) {
    const item = reqItems[i];
    if (typeof item !== 'string') {
      diagnostics.push(
        diagnostic(
          'error',
          'CEG_SOURCE_INVALID',
          `requirements[${i}]`,
          'CEG source requirement must be a string.'
        )
      );
      return null;
    }
    requirements.push(item);
  }

  return {
    format: CEG_SOURCE_VERSION,
    concepts,
    evidence,
    relations,
    bindings,
    requirements,
  };
}

type Draft = {
  concepts: { name: string; concept: CegConcept }[];
  evidence: { alias: string; selector: CegEvidenceSelector }[];
  relations: CegRelationSource[];
  bindings: CegBindingSource[];
  requirements: string[];
  diagnostics: CegDiagnostic[];
};

/** Immutable authoring builder. Method order does not affect canonical output. */
export class CegSourceBuilder {
  private constructor(private readonly draft: Draft) {}

  static empty(): CegSourceBuilder {
    return new CegSourceBuilder({
      concepts: [],
      evidence: [],
      relations: [],
      bindings: [],
      requirements: [],
      diagnostics: [],
    });
  }

  concept(name: string, fields: CegConcept = {}): CegSourceBuilder {
    const nextDiagnostics = [...this.draft.diagnostics];
    if (typeof name !== 'string') {
      nextDiagnostics.push(
        diagnostic(
          'error',
          'CEG_INVALID_IDENTIFIER',
          'concepts',
          'Concept identifier must be a string.'
        )
      );
      return new CegSourceBuilder({
        ...this.draft,
        diagnostics: nextDiagnostics,
      });
    }
    const concept = cloneConcept(fields, `concepts.${name}`, nextDiagnostics);
    if (!concept) {
      return new CegSourceBuilder({
        ...this.draft,
        diagnostics: nextDiagnostics,
      });
    }
    return new CegSourceBuilder({
      ...this.draft,
      concepts: [...this.draft.concepts, { name, concept }],
      diagnostics: nextDiagnostics,
    });
  }

  evidence(alias: string, selector: CegEvidenceSelector): CegSourceBuilder {
    const nextDiagnostics = [...this.draft.diagnostics];
    if (typeof alias !== 'string') {
      nextDiagnostics.push(
        diagnostic(
          'error',
          'CEG_INVALID_IDENTIFIER',
          'evidence',
          'Evidence alias must be a string.'
        )
      );
      return new CegSourceBuilder({
        ...this.draft,
        diagnostics: nextDiagnostics,
      });
    }
    const cloned = cloneSelector(
      selector,
      `evidence.${alias}`,
      nextDiagnostics
    );
    if (!cloned) {
      return new CegSourceBuilder({
        ...this.draft,
        diagnostics: nextDiagnostics,
      });
    }
    return new CegSourceBuilder({
      ...this.draft,
      evidence: [...this.draft.evidence, { alias, selector: cloned }],
      diagnostics: nextDiagnostics,
    });
  }

  relation(from: string, type: string, to: string): CegSourceBuilder {
    const nextDiagnostics = [...this.draft.diagnostics];
    if (
      typeof from !== 'string' ||
      typeof type !== 'string' ||
      typeof to !== 'string'
    ) {
      nextDiagnostics.push(
        diagnostic(
          'error',
          'CEG_SOURCE_INVALID',
          'relations',
          'CEG relation fields must be strings.'
        )
      );
      return new CegSourceBuilder({
        ...this.draft,
        diagnostics: nextDiagnostics,
      });
    }
    return new CegSourceBuilder({
      ...this.draft,
      relations: [...this.draft.relations, { from, type, to }],
      diagnostics: nextDiagnostics,
    });
  }

  bind(
    concept: string,
    binding: {
      evidence: string;
      evidenceId?: string;
      requirements?: string[];
      authority?: number;
      unauthorized?: boolean;
      validFrom?: string;
      validUntil?: string;
      provenance?: string;
    }
  ): CegSourceBuilder {
    const nextDiagnostics = [...this.draft.diagnostics];
    if (typeof concept !== 'string') {
      nextDiagnostics.push(
        diagnostic(
          'error',
          'CEG_SOURCE_INVALID',
          'bindings',
          'CEG binding concept must be a string.'
        )
      );
      return new CegSourceBuilder({
        ...this.draft,
        diagnostics: nextDiagnostics,
      });
    }
    const next = cloneBinding(binding, 'bindings', nextDiagnostics, concept);
    if (!next) {
      return new CegSourceBuilder({
        ...this.draft,
        diagnostics: nextDiagnostics,
      });
    }
    return new CegSourceBuilder({
      ...this.draft,
      bindings: [...this.draft.bindings, next],
      diagnostics: nextDiagnostics,
    });
  }

  requirement(name: string): CegSourceBuilder {
    const nextDiagnostics = [...this.draft.diagnostics];
    if (typeof name !== 'string') {
      nextDiagnostics.push(
        diagnostic(
          'error',
          'CEG_SOURCE_INVALID',
          'requirements',
          'CEG requirement must be a string.'
        )
      );
      return new CegSourceBuilder({
        ...this.draft,
        diagnostics: nextDiagnostics,
      });
    }
    return new CegSourceBuilder({
      ...this.draft,
      requirements: [...this.draft.requirements, name],
      diagnostics: nextDiagnostics,
    });
  }

  buildFrom(base: CegSourceV1): {
    source: CegSourceV1;
    diagnostics: CegDiagnostic[];
  } {
    const built = this.build();
    const diagnostics = [...built.diagnostics];
    const baseSnap = snapshotCegSource(base, 'base', diagnostics);
    if (!baseSnap) {
      return { source: base, diagnostics: sortDiagnostics(diagnostics) };
    }
    for (const [name, concept] of Object.entries(built.source.concepts)) {
      if (hasOwnPropertySafe(baseSnap.concepts, name) === true) {
        diagnostics.push(
          diagnostic(
            'error',
            'CEG_DUPLICATE_CONCEPT',
            `concepts.${name}`,
            `Duplicate concept "${name}".`
          )
        );
        continue;
      }
      baseSnap.concepts[name] = concept;
    }
    for (const [alias, selector] of Object.entries(built.source.evidence)) {
      if (hasOwnPropertySafe(baseSnap.evidence, alias) === true) {
        diagnostics.push(
          diagnostic(
            'error',
            'CEG_DUPLICATE_EVIDENCE',
            `evidence.${alias}`,
            `Duplicate evidence alias "${alias}".`
          )
        );
        continue;
      }
      baseSnap.evidence[alias] = selector;
    }
    if (hasErrors(diagnostics))
      return { source: base, diagnostics: sortDiagnostics(diagnostics) };
    return {
      source: canonicalCegSource({
        format: CEG_SOURCE_VERSION,
        concepts: baseSnap.concepts,
        evidence: baseSnap.evidence,
        relations: [...baseSnap.relations, ...built.source.relations],
        bindings: [...baseSnap.bindings, ...built.source.bindings],
        requirements: [...baseSnap.requirements, ...built.source.requirements],
      }),
      diagnostics: [],
    };
  }

  build(): { source: CegSourceV1; diagnostics: CegDiagnostic[] } {
    const diagnostics: CegDiagnostic[] = [...this.draft.diagnostics];
    const concepts: CegSourceV1['concepts'] = {};
    for (const entry of this.draft.concepts) {
      if (isReservedObjectKey(entry.name)) {
        diagnostics.push(
          diagnostic(
            'error',
            'CEG_INVALID_IDENTIFIER',
            `concepts.${entry.name}`,
            `Reserved concept identifier "${entry.name}".`
          )
        );
        continue;
      }
      if (hasOwnPropertySafe(concepts, entry.name) === true) {
        diagnostics.push(
          diagnostic(
            'error',
            'CEG_DUPLICATE_CONCEPT',
            `concepts.${entry.name}`,
            `Duplicate concept "${entry.name}".`
          )
        );
        continue;
      }
      concepts[entry.name] = entry.concept;
    }
    const evidence: CegSourceV1['evidence'] = {};
    for (const entry of this.draft.evidence) {
      if (isReservedObjectKey(entry.alias)) {
        diagnostics.push(
          diagnostic(
            'error',
            'CEG_INVALID_IDENTIFIER',
            `evidence.${entry.alias}`,
            `Reserved evidence alias "${entry.alias}".`
          )
        );
        continue;
      }
      if (hasOwnPropertySafe(evidence, entry.alias) === true) {
        diagnostics.push(
          diagnostic(
            'error',
            'CEG_DUPLICATE_EVIDENCE',
            `evidence.${entry.alias}`,
            `Duplicate evidence alias "${entry.alias}".`
          )
        );
        continue;
      }
      evidence[entry.alias] = entry.selector;
    }
    const source = canonicalCegSource({
      format: CEG_SOURCE_VERSION,
      concepts,
      evidence,
      relations: this.draft.relations,
      bindings: this.draft.bindings,
      requirements: this.draft.requirements,
    });
    return { source, diagnostics: sortDiagnostics(diagnostics) };
  }
}

export function createCegSource(): CegSourceBuilder {
  return CegSourceBuilder.empty();
}

export function addCegConcept(
  source: CegSourceV1,
  name: string,
  fields: CegConcept = {}
): { source: CegSourceV1; diagnostics: CegDiagnostic[] } {
  return createCegSource().concept(name, fields).buildFrom(source);
}

export function addCegEvidence(
  source: CegSourceV1,
  alias: string,
  selector: CegEvidenceSelector
): { source: CegSourceV1; diagnostics: CegDiagnostic[] } {
  if (typeof alias !== 'string') {
    return {
      source,
      diagnostics: [
        diagnostic(
          'error',
          'CEG_INVALID_IDENTIFIER',
          'evidence',
          'Evidence alias must be a string.'
        ),
      ],
    };
  }
  if (isReservedObjectKey(alias)) {
    return {
      source,
      diagnostics: [
        diagnostic(
          'error',
          'CEG_INVALID_IDENTIFIER',
          `evidence.${alias}`,
          `Reserved evidence alias "${alias}".`
        ),
      ],
    };
  }
  const diagnostics: CegDiagnostic[] = [];
  const snap = snapshotCegSource(source, 'source', diagnostics);
  if (!snap) {
    return {
      source,
      diagnostics: sortDiagnostics(diagnostics),
    };
  }
  const hasAlias = hasOwnPropertySafe(snap.evidence, alias);
  if (hasAlias === null) {
    return {
      source,
      diagnostics: [
        diagnostic(
          'error',
          'CEG_SOURCE_INVALID',
          'evidence',
          'CEG source evidence could not be inspected.'
        ),
      ],
    };
  }
  if (hasAlias) {
    return {
      source,
      diagnostics: [
        diagnostic(
          'error',
          'CEG_DUPLICATE_EVIDENCE',
          `evidence.${alias}`,
          `Duplicate evidence alias "${alias}".`
        ),
      ],
    };
  }
  const clonedSelector = cloneSelector(
    selector,
    `evidence.${alias}`,
    diagnostics
  );
  if (!clonedSelector) {
    return {
      source,
      diagnostics: sortDiagnostics(diagnostics),
    };
  }
  snap.evidence[alias] = clonedSelector;
  return {
    source: canonicalCegSource(snap),
    diagnostics: [],
  };
}

export function addCegRelation(
  source: CegSourceV1,
  from: string,
  type: string,
  to: string
): { source: CegSourceV1; diagnostics: CegDiagnostic[] } {
  const diagnostics: CegDiagnostic[] = [];
  const snap = snapshotCegSource(source, 'source', diagnostics);
  if (!snap) {
    return {
      source,
      diagnostics: sortDiagnostics(diagnostics),
    };
  }
  if (
    typeof from !== 'string' ||
    typeof type !== 'string' ||
    typeof to !== 'string'
  ) {
    return {
      source,
      diagnostics: [
        diagnostic(
          'error',
          'CEG_SOURCE_INVALID',
          'relations',
          'CEG relation fields must be strings.'
        ),
      ],
    };
  }
  snap.relations.push({ from, type, to });
  return {
    source: canonicalCegSource(snap),
    diagnostics: [],
  };
}

export function addCegBinding(
  source: CegSourceV1,
  binding: CegBindingSource
): { source: CegSourceV1; diagnostics: CegDiagnostic[] } {
  const diagnostics: CegDiagnostic[] = [];
  const snap = snapshotCegSource(source, 'source', diagnostics);
  if (!snap) {
    return {
      source,
      diagnostics: sortDiagnostics(diagnostics),
    };
  }
  const cloned = cloneBinding(binding, 'bindings', diagnostics);
  if (!cloned) {
    return {
      source,
      diagnostics: sortDiagnostics(diagnostics),
    };
  }
  snap.bindings.push(cloned);
  return {
    source: canonicalCegSource(snap),
    diagnostics: [],
  };
}

export function mergeCegSources(
  parts: Array<CegSourceV1 | CegSourceFragment>
): { source: CegSourceV1; diagnostics: CegDiagnostic[] } {
  const conceptsMap: CegSourceV1['concepts'] = {};
  const evidenceMap: CegSourceV1['evidence'] = {};
  const relationsArr: CegSourceV1['relations'] = [];
  const bindingsArr: CegSourceV1['bindings'] = [];
  const requirementsArr: CegSourceV1['requirements'] = [];
  const emptySource = (): CegSourceV1 => ({
    format: CEG_SOURCE_VERSION,
    concepts: conceptsMap,
    evidence: evidenceMap,
    relations: relationsArr,
    bindings: bindingsArr,
    requirements: requirementsArr,
  });
  const diagnostics: CegDiagnostic[] = [];
  const partList = readDenseArrayElements<unknown>(
    parts,
    'parts',
    'CEG source parts',
    diagnostics
  );
  if (!partList) {
    return {
      source: canonicalCegSource(emptySource()),
      diagnostics: sortDiagnostics(diagnostics),
    };
  }
  for (let pIndex = 0; pIndex < partList.length; pIndex += 1) {
    const part = partList[pIndex];
    if (!isObjectRecord(part)) {
      diagnostics.push(
        diagnostic(
          'error',
          'CEG_SOURCE_INVALID',
          'parts',
          'Each CEG source part must be an object.'
        )
      );
      continue;
    }
    const conceptsRes = readOwnProperty(part, 'concepts');
    if (!conceptsRes.ok) {
      diagnostics.push(
        diagnostic(
          'error',
          'CEG_SOURCE_INVALID',
          'concepts',
          'CEG source part concepts could not be read.'
        )
      );
    } else if (conceptsRes.present && conceptsRes.value !== undefined) {
      if (!isObjectRecord(conceptsRes.value)) {
        diagnostics.push(
          diagnostic(
            'error',
            'CEG_SOURCE_INVALID',
            'concepts',
            'CEG source part concepts must be an object.'
          )
        );
      } else {
        const names = safeEnumerableOwnKeys(conceptsRes.value);
        if (!names) {
          diagnostics.push(
            diagnostic(
              'error',
              'CEG_SOURCE_INVALID',
              'concepts',
              'CEG source part concepts could not be inspected.'
            )
          );
        } else {
          for (const name of names.sort(compareText)) {
            if (isReservedObjectKey(name)) {
              diagnostics.push(
                diagnostic(
                  'error',
                  'CEG_INVALID_IDENTIFIER',
                  `concepts.${name}`,
                  `Reserved concept identifier "${name}".`
                )
              );
              continue;
            }
            if (hasOwnPropertySafe(conceptsMap, name) === true) {
              diagnostics.push(
                diagnostic(
                  'error',
                  'CEG_DUPLICATE_CONCEPT',
                  `concepts.${name}`,
                  `Duplicate concept "${name}".`
                )
              );
              continue;
            }
            const entryRes = readOwnProperty(conceptsRes.value, name);
            if (!entryRes.ok || !entryRes.present) {
              diagnostics.push(
                diagnostic(
                  'error',
                  'CEG_SOURCE_INVALID',
                  `concepts.${name}`,
                  `Concept "${name}" could not be read.`
                )
              );
              continue;
            }
            if (entryRes.present && entryRes.value !== undefined) {
              const cloned = cloneConcept(
                entryRes.value,
                `concepts.${name}`,
                diagnostics
              );
              if (cloned) {
                conceptsMap[name] = cloned;
              }
            }
          }
        }
      }
    }

    const evidenceRes = readOwnProperty(part, 'evidence');
    if (!evidenceRes.ok) {
      diagnostics.push(
        diagnostic(
          'error',
          'CEG_SOURCE_INVALID',
          'evidence',
          'CEG source part evidence could not be read.'
        )
      );
    } else if (evidenceRes.present && evidenceRes.value !== undefined) {
      if (!isObjectRecord(evidenceRes.value)) {
        diagnostics.push(
          diagnostic(
            'error',
            'CEG_SOURCE_INVALID',
            'evidence',
            'CEG source part evidence must be an object.'
          )
        );
      } else {
        const aliases = safeEnumerableOwnKeys(evidenceRes.value);
        if (!aliases) {
          diagnostics.push(
            diagnostic(
              'error',
              'CEG_SOURCE_INVALID',
              'evidence',
              'CEG source part evidence could not be inspected.'
            )
          );
        } else {
          for (const alias of aliases.sort(compareText)) {
            if (isReservedObjectKey(alias)) {
              diagnostics.push(
                diagnostic(
                  'error',
                  'CEG_INVALID_IDENTIFIER',
                  `evidence.${alias}`,
                  `Reserved evidence alias "${alias}".`
                )
              );
              continue;
            }
            if (hasOwnPropertySafe(evidenceMap, alias) === true) {
              diagnostics.push(
                diagnostic(
                  'error',
                  'CEG_DUPLICATE_EVIDENCE',
                  `evidence.${alias}`,
                  `Duplicate evidence alias "${alias}".`
                )
              );
              continue;
            }
            const entryRes = readOwnProperty(evidenceRes.value, alias);
            if (!entryRes.ok || !entryRes.present) {
              diagnostics.push(
                diagnostic(
                  'error',
                  'CEG_SOURCE_INVALID',
                  `evidence.${alias}`,
                  `Evidence "${alias}" could not be read.`
                )
              );
              continue;
            }
            if (entryRes.present && entryRes.value !== undefined) {
              const cloned = cloneSelector(
                entryRes.value,
                `evidence.${alias}`,
                diagnostics
              );
              if (cloned) {
                evidenceMap[alias] = cloned;
              }
            }
          }
        }
      }
    }

    const relRes = readOwnProperty(part, 'relations');
    if (!relRes.ok) {
      diagnostics.push(
        diagnostic(
          'error',
          'CEG_SOURCE_INVALID',
          'relations',
          'CEG source part relations could not be read.'
        )
      );
    } else if (relRes.present && relRes.value !== undefined) {
      const relItems = readDenseArrayElements<unknown>(
        relRes.value,
        'relations',
        'CEG source part relations',
        diagnostics
      );
      if (relItems) {
        for (let i = 0; i < relItems.length; i += 1) {
          const cloned = cloneRelation(
            relItems[i],
            `relations[${i}]`,
            diagnostics
          );
          if (cloned) relationsArr.push(cloned);
        }
      }
    }

    const bindRes = readOwnProperty(part, 'bindings');
    if (!bindRes.ok) {
      diagnostics.push(
        diagnostic(
          'error',
          'CEG_SOURCE_INVALID',
          'bindings',
          'CEG source part bindings could not be read.'
        )
      );
    } else if (bindRes.present && bindRes.value !== undefined) {
      const bindItems = readDenseArrayElements<unknown>(
        bindRes.value,
        'bindings',
        'CEG source part bindings',
        diagnostics
      );
      if (bindItems) {
        for (let i = 0; i < bindItems.length; i += 1) {
          const cloned = cloneBinding(
            bindItems[i],
            `bindings[${i}]`,
            diagnostics
          );
          if (cloned) bindingsArr.push(cloned);
        }
      }
    }

    const reqRes = readOwnProperty(part, 'requirements');
    if (!reqRes.ok) {
      diagnostics.push(
        diagnostic(
          'error',
          'CEG_SOURCE_INVALID',
          'requirements',
          'CEG source part requirements could not be read.'
        )
      );
    } else if (reqRes.present && reqRes.value !== undefined) {
      const reqItems = readDenseArrayElements<unknown>(
        reqRes.value,
        'requirements',
        'CEG source part requirements',
        diagnostics
      );
      if (reqItems) {
        for (let i = 0; i < reqItems.length; i += 1) {
          const item = reqItems[i];
          if (typeof item !== 'string') {
            diagnostics.push(
              diagnostic(
                'error',
                'CEG_SOURCE_INVALID',
                `requirements[${i}]`,
                'CEG source part requirement must be a string.'
              )
            );
            continue;
          }
          requirementsArr.push(item);
        }
      }
    }
  }
  const merged = emptySource();
  if (hasErrors(diagnostics)) {
    return {
      source: canonicalCegSource(merged),
      diagnostics: sortDiagnostics(diagnostics),
    };
  }
  return { source: canonicalCegSource(merged), diagnostics: [] };
}

export function emitCegSourceJson(source: CegSourceV1): string {
  return `${canonicalize(canonicalCegSource(source))}\n`;
}

export function emitCegSourceYaml(source: CegSourceV1): string {
  const canonical = canonicalCegSource(source);
  const lines = [`format: ${CEG_SOURCE_VERSION}`];
  const conceptNames = Object.keys(canonical.concepts);
  if (conceptNames.length > 0) lines.push('concepts:');
  for (const name of conceptNames) {
    const concept = canonical.concepts[name] ?? {};
    lines.push(`  ${yamlKey(name)}:`);
    if (concept.label !== undefined)
      lines.push(`    label: ${yamlScalar(concept.label)}`);
    if (concept.note !== undefined)
      lines.push(`    note: ${yamlScalar(concept.note)}`);
  }
  const aliases = Object.keys(canonical.evidence);
  if (aliases.length > 0) lines.push('evidence:');
  for (const alias of aliases) {
    const selector = canonical.evidence[alias];
    lines.push(`  ${yamlKey(alias)}:`);
    if (!selector) continue;
    if ('objectId' in selector)
      lines.push(`    objectId: ${yamlScalar(selector.objectId)}`);
    if ('source' in selector) {
      lines.push(`    source: ${yamlScalar(selector.source)}`);
      if (selector.namespace !== undefined)
        lines.push(`    namespace: ${yamlScalar(selector.namespace)}`);
    }
    if ('locator' in selector)
      lines.push(`    locator: ${yamlScalar(selector.locator)}`);
    if ('meta' in selector) {
      lines.push('    meta:');
      for (const key of Object.keys(selector.meta).sort(compareText)) {
        lines.push(
          `      ${yamlKey(key)}: ${yamlScalar(selector.meta[key] ?? '')}`
        );
      }
    }
  }
  if (canonical.relations.length > 0) lines.push('relations:');
  for (const relation of canonical.relations) {
    lines.push(`  - from: ${yamlScalar(relation.from)}`);
    lines.push(`    type: ${yamlScalar(relation.type)}`);
    lines.push(`    to: ${yamlScalar(relation.to)}`);
  }
  if (canonical.bindings.length > 0) lines.push('bindings:');
  for (const binding of canonical.bindings) {
    lines.push(`  - concept: ${yamlScalar(binding.concept)}`);
    lines.push(`    evidence: ${yamlScalar(binding.evidence)}`);
    if (binding.requirements.length > 0) lines.push('    requirements:');
    for (const requirement of binding.requirements)
      lines.push(`      - ${yamlScalar(requirement)}`);
    if (binding.authority !== undefined)
      lines.push(`    authority: ${binding.authority}`);
    if (binding.unauthorized === true) lines.push('    unauthorized: true');
    if (binding.validFrom !== undefined)
      lines.push(`    validFrom: ${yamlScalar(binding.validFrom)}`);
    if (binding.validUntil !== undefined)
      lines.push(`    validUntil: ${yamlScalar(binding.validUntil)}`);
    if (binding.provenance !== undefined)
      lines.push(`    provenance: ${yamlScalar(binding.provenance)}`);
  }
  if (canonical.requirements.length > 0) lines.push('requirements:');
  for (const requirement of canonical.requirements)
    lines.push(`  - ${yamlScalar(requirement)}`);
  return `${lines.join('\n')}\n`;
}

function yamlKey(value: string): string {
  return /^[A-Za-z0-9_./][A-Za-z0-9_./-]*$/u.test(value)
    ? value
    : JSON.stringify(value);
}

function yamlScalar(value: string): string {
  if (value.length === 0) return '""';
  if (
    /^(true|false|null|~)$/iu.test(value) ||
    /^-?(0|[1-9][0-9]*)$/.test(value)
  )
    return JSON.stringify(value);
  if (
    /[\u0000-\u001f\u007f\u2028\u2029]|[:#{}[\],&*!|>'"%@`]|^\s|\s$|^(?:-|-\s|\?(?:\s|$))/u.test(
      value
    )
  ) {
    return JSON.stringify(value);
  }
  return value;
}
