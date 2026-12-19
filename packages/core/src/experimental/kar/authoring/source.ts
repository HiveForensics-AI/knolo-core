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
          `${label} array length changed during merge.`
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
          `${label} array length changed during merge.`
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
        `${label} array length changed during merge.`
      )
    );
    return null;
  }
  return out;
}

type Draft = {
  concepts: { name: string; concept: CegConcept }[];
  evidence: { alias: string; selector: CegEvidenceSelector }[];
  relations: CegRelationSource[];
  bindings: CegBindingSource[];
  requirements: string[];
};

function cloneSelector(selector: CegEvidenceSelector): CegEvidenceSelector {
  if (!isObjectRecord(selector)) return {} as CegEvidenceSelector;
  const metaRes = readOwnProperty(selector, 'meta');
  if (metaRes.ok && metaRes.present && isObjectRecord(metaRes.value)) {
    const meta: Record<string, string> = {};
    const keys = safeEnumerableOwnKeys(metaRes.value) ?? [];
    for (const key of keys) {
      if (isReservedObjectKey(key)) continue;
      const valRes = readOwnProperty(metaRes.value, key);
      if (!valRes.ok || !valRes.present) continue;
      Object.defineProperty(meta, key, {
        value: valRes.value,
        enumerable: true,
        writable: true,
        configurable: true,
      });
    }
    return { meta };
  }
  const cloned: Record<string, unknown> = {};
  const keys = safeEnumerableOwnKeys(selector) ?? [];
  for (const key of keys) {
    if (isReservedObjectKey(key)) continue;
    const valRes = readOwnProperty(selector, key);
    if (!valRes.ok || !valRes.present) continue;
    Object.defineProperty(cloned, key, {
      value: valRes.value,
      enumerable: true,
      writable: true,
      configurable: true,
    });
  }
  return cloned as CegEvidenceSelector;
}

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
    });
  }

  concept(name: string, fields: CegConcept = {}): CegSourceBuilder {
    const concept: CegConcept = {};
    if (isObjectRecord(fields)) {
      const labelRes = readOwnProperty(fields, 'label');
      if (labelRes.ok && labelRes.present && labelRes.value !== undefined) {
        concept.label = labelRes.value as string;
      }
      const noteRes = readOwnProperty(fields, 'note');
      if (noteRes.ok && noteRes.present && noteRes.value !== undefined) {
        concept.note = noteRes.value as string;
      }
    }
    return new CegSourceBuilder({
      ...this.draft,
      concepts: [...this.draft.concepts, { name, concept }],
    });
  }

  evidence(alias: string, selector: CegEvidenceSelector): CegSourceBuilder {
    return new CegSourceBuilder({
      ...this.draft,
      evidence: [
        ...this.draft.evidence,
        { alias, selector: cloneSelector(selector) },
      ],
    });
  }

  relation(from: string, type: string, to: string): CegSourceBuilder {
    return new CegSourceBuilder({
      ...this.draft,
      relations: [...this.draft.relations, { from, type, to }],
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
    const rec = isObjectRecord(binding) ? binding : {};
    const evidenceRes = readOwnProperty(rec, 'evidence');
    const reqsRes = readOwnProperty(rec, 'requirements');
    const copiedReqs: string[] = [];
    if (reqsRes.ok && reqsRes.present && isArraySafe(reqsRes.value)) {
      const len = readArrayLength(reqsRes.value);
      if (len !== null) {
        for (let i = 0; i < len; i += 1) {
          const itemRes = readOwnProperty(reqsRes.value, i);
          if (itemRes.ok && itemRes.present)
            copiedReqs.push(itemRes.value as string);
        }
      }
    }
    const next: CegBindingSource = {
      concept,
      evidence: (evidenceRes.ok ? evidenceRes.value : undefined) as string,
      requirements: copiedReqs,
    };
    const authorityRes = readOwnProperty(rec, 'authority');
    if (
      authorityRes.ok &&
      authorityRes.present &&
      authorityRes.value !== undefined
    ) {
      next.authority = authorityRes.value as number;
    }
    const unauthorizedRes = readOwnProperty(rec, 'unauthorized');
    if (
      unauthorizedRes.ok &&
      unauthorizedRes.present &&
      unauthorizedRes.value === true
    ) {
      next.unauthorized = true;
    }
    const validFromRes = readOwnProperty(rec, 'validFrom');
    if (
      validFromRes.ok &&
      validFromRes.present &&
      validFromRes.value !== undefined
    ) {
      next.validFrom = validFromRes.value as string;
    }
    const validUntilRes = readOwnProperty(rec, 'validUntil');
    if (
      validUntilRes.ok &&
      validUntilRes.present &&
      validUntilRes.value !== undefined
    ) {
      next.validUntil = validUntilRes.value as string;
    }
    const provenanceRes = readOwnProperty(rec, 'provenance');
    if (
      provenanceRes.ok &&
      provenanceRes.present &&
      provenanceRes.value !== undefined
    ) {
      next.provenance = provenanceRes.value as string;
    }
    return new CegSourceBuilder({
      ...this.draft,
      bindings: [...this.draft.bindings, next],
    });
  }

  requirement(name: string): CegSourceBuilder {
    return new CegSourceBuilder({
      ...this.draft,
      requirements: [...this.draft.requirements, name],
    });
  }

  buildFrom(base: CegSourceV1): {
    source: CegSourceV1;
    diagnostics: CegDiagnostic[];
  } {
    const built = this.build();
    const diagnostics = [...built.diagnostics];
    const concepts = { ...base.concepts };
    for (const [name, concept] of Object.entries(built.source.concepts)) {
      if (Object.prototype.hasOwnProperty.call(concepts, name)) {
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
      concepts[name] = concept;
    }
    const evidence = { ...base.evidence };
    for (const [alias, selector] of Object.entries(built.source.evidence)) {
      if (Object.prototype.hasOwnProperty.call(evidence, alias)) {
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
      evidence[alias] = selector;
    }
    if (hasErrors(diagnostics))
      return { source: base, diagnostics: sortDiagnostics(diagnostics) };
    return {
      source: canonicalCegSource({
        format: CEG_SOURCE_VERSION,
        concepts,
        evidence,
        relations: [...base.relations, ...built.source.relations],
        bindings: [...base.bindings, ...built.source.bindings],
        requirements: [...base.requirements, ...built.source.requirements],
      }),
      diagnostics: [],
    };
  }

  build(): { source: CegSourceV1; diagnostics: CegDiagnostic[] } {
    const diagnostics: CegDiagnostic[] = [];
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
      if (Object.prototype.hasOwnProperty.call(concepts, entry.name)) {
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
      if (Object.prototype.hasOwnProperty.call(evidence, entry.alias)) {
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
  if (!isObjectRecord(source)) {
    return {
      source,
      diagnostics: [
        diagnostic(
          'error',
          'CEG_SOURCE_INVALID',
          'source',
          'CEG source must be an object.'
        ),
      ],
    };
  }
  const evRes = readOwnProperty(source, 'evidence');
  if (!evRes.ok || !isObjectRecord(evRes.value)) {
    return {
      source,
      diagnostics: [
        diagnostic(
          'error',
          'CEG_SOURCE_INVALID',
          'evidence',
          'CEG source evidence must be an object.'
        ),
      ],
    };
  }
  if (Object.prototype.hasOwnProperty.call(evRes.value, alias)) {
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
  return {
    source: canonicalCegSource({
      ...source,
      evidence: {
        ...(evRes.value as CegSourceV1['evidence']),
        [alias]: cloneSelector(selector),
      },
    }),
    diagnostics: [],
  };
}

export function addCegRelation(
  source: CegSourceV1,
  from: string,
  type: string,
  to: string
): { source: CegSourceV1; diagnostics: CegDiagnostic[] } {
  return {
    source: canonicalCegSource({
      ...source,
      relations: [...source.relations, { from, type, to }],
    }),
    diagnostics: [],
  };
}

export function addCegBinding(
  source: CegSourceV1,
  binding: CegBindingSource
): { source: CegSourceV1; diagnostics: CegDiagnostic[] } {
  return {
    source: canonicalCegSource({
      ...source,
      bindings: [...source.bindings, binding],
    }),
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
            if (Object.prototype.hasOwnProperty.call(conceptsMap, name)) {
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
            if (!entryRes.ok) {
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
            if (entryRes.value) {
              conceptsMap[name] = entryRes.value as CegConcept;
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
            if (Object.prototype.hasOwnProperty.call(evidenceMap, alias)) {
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
            if (!entryRes.ok) {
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
            if (entryRes.value) {
              evidenceMap[alias] = entryRes.value as CegEvidenceSelector;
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
      const relItems = readDenseArrayElements<CegRelationSource>(
        relRes.value,
        'relations',
        'CEG source part relations',
        diagnostics
      );
      if (relItems) {
        for (const item of relItems) relationsArr.push(item);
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
      const bindItems = readDenseArrayElements<CegBindingSource>(
        bindRes.value,
        'bindings',
        'CEG source part bindings',
        diagnostics
      );
      if (bindItems) {
        for (const item of bindItems) bindingsArr.push(item);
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
      const reqItems = readDenseArrayElements<string>(
        reqRes.value,
        'requirements',
        'CEG source part requirements',
        diagnostics
      );
      if (reqItems) {
        for (const item of reqItems) requirementsArr.push(item);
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
    /[\u0000-\u001f\u007f\u2028\u2029]|[:#{}[\],&*!|>'"%@`]|^\s|\s$|^(?:-|-s|\?(?:\s|$))/u.test(
      value
    )
  ) {
    return JSON.stringify(value);
  }
  return value;
}
