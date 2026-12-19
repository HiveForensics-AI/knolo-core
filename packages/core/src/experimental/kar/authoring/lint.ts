import type { Plan } from '../types.js';
import { validatePlan } from '../plan.js';
import { FRONTIERS, type Frontier } from '../types.js';
import type { EvidenceCatalog } from './catalog.js';
import { resolveEvidenceSelector } from './catalog.js';
import { diagnostic, sortDiagnostics, type CegDiagnostic } from './diagnostics.js';
import { cegNodeId } from './ids.js';
import { compareText, type CegSourceV1 } from './model.js';

function hasOwn(record: object, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(record, key);
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function isStringArray(value: unknown): value is string[] {
  if (!Array.isArray(value)) return false;
  for (let index = 0; index < value.length; index += 1) {
    if (!hasOwn(value, String(index)) || typeof value[index] !== 'string') return false;
  }
  return true;
}

function ownOptionalNumber(record: Record<string, unknown>, key: string): { ok: true; value: string } | { ok: false } {
  if (!hasOwn(record, key)) return { ok: true, value: '' };
  const value = record[key];
  if (value === undefined) return { ok: true, value: '' };
  if (typeof value !== 'number' || !Number.isFinite(value)) return { ok: false };
  return { ok: true, value: String(Object.is(value, -0) ? 0 : value) };
}

function ownOptionalString(record: Record<string, unknown>, key: string): { ok: true; value: string } | { ok: false } {
  if (!hasOwn(record, key)) return { ok: true, value: '' };
  const value = record[key];
  if (value === undefined) return { ok: true, value: '' };
  if (typeof value !== 'string') return { ok: false };
  return { ok: true, value };
}

export function lintCegSource(
  source: CegSourceV1,
  options: { catalog?: EvidenceCatalog; plan?: unknown } = {},
): CegDiagnostic[] {
  if (
    !isPlainRecord(source) ||
    !hasOwn(source, 'format') ||
    source.format !== 'ceg-source-1' ||
    !hasOwn(source, 'concepts') ||
    !isPlainRecord(source.concepts) ||
    !hasOwn(source, 'evidence') ||
    !isPlainRecord(source.evidence) ||
    !hasOwn(source, 'relations') ||
    !Array.isArray(source.relations) ||
    !hasOwn(source, 'bindings') ||
    !Array.isArray(source.bindings)
  ) {
    return [diagnostic('error', 'CEG_SOURCE_INVALID', '', 'CEG Source is not a ceg-source-1 object.')];
  }
  const diagnostics: CegDiagnostic[] = [];
  const concepts = new Set(Object.keys(source.concepts));
  const relationKey = new Set<string>();
  const validRelations: CegSourceV1['relations'] = [];
  for (let index = 0; index < source.relations.length; index += 1) {
    const path = `relations[${index}]`;
    const relation = hasOwn(source.relations, String(index)) ? source.relations[index] : undefined;
    if (
      !isPlainRecord(relation) ||
      !hasOwn(relation, 'from') ||
      typeof relation.from !== 'string' ||
      !hasOwn(relation, 'type') ||
      typeof relation.type !== 'string' ||
      !hasOwn(relation, 'to') ||
      typeof relation.to !== 'string'
    ) {
      diagnostics.push(diagnostic('error', 'CEG_INVALID_RELATION', path, 'Relation is missing from, type, or to.'));
      continue;
    }
    const typedRelation = relation as unknown as CegSourceV1['relations'][number];
    validRelations.push(typedRelation);
    if (!concepts.has(typedRelation.from)) {
      diagnostics.push(diagnostic('error', 'CEG_DANGLING_RELATION', `${path}.from`, `Unknown concept "${typedRelation.from}".`));
    }
    if (!concepts.has(typedRelation.to)) {
      diagnostics.push(diagnostic('error', 'CEG_DANGLING_RELATION', `${path}.to`, `Unknown concept "${typedRelation.to}".`));
    }
    const key = JSON.stringify([typedRelation.from, typedRelation.type, typedRelation.to]);
    if (relationKey.has(key)) {
      diagnostics.push(diagnostic('error', 'CEG_DUPLICATE_RELATION', path, `Duplicate relation ${typedRelation.from} ${typedRelation.type} ${typedRelation.to}.`));
    }
    relationKey.add(key);
  }

  const bindingKey = new Set<string>();
  const evidenceConcepts = new Map<string, Set<string>>();
  const validBindings: CegSourceV1['bindings'] = [];
  for (let index = 0; index < source.bindings.length; index += 1) {
    const path = `bindings[${index}]`;
    const binding = hasOwn(source.bindings, String(index)) ? source.bindings[index] : undefined;
    if (
      !isPlainRecord(binding) ||
      !hasOwn(binding, 'concept') ||
      typeof binding.concept !== 'string' ||
      !hasOwn(binding, 'evidence') ||
      typeof binding.evidence !== 'string' ||
      !hasOwn(binding, 'requirements') ||
      !isStringArray(binding.requirements)
    ) {
      diagnostics.push(diagnostic('error', 'CEG_SOURCE_INVALID', path, 'Binding is missing concept, evidence, or requirements.'));
      continue;
    }
    const authority = ownOptionalNumber(binding, 'authority');
    const validFrom = ownOptionalString(binding, 'validFrom');
    const validUntil = ownOptionalString(binding, 'validUntil');
    const provenance = ownOptionalString(binding, 'provenance');
    const rawUnauthorized = hasOwn(binding, 'unauthorized') ? binding.unauthorized : undefined;
    if (
      !authority.ok ||
      !validFrom.ok ||
      !validUntil.ok ||
      !provenance.ok ||
      (rawUnauthorized !== undefined && typeof rawUnauthorized !== 'boolean')
    ) {
      diagnostics.push(diagnostic('error', 'CEG_SOURCE_INVALID', path, 'Binding has invalid applicability metadata.'));
      continue;
    }
    const typedBinding = binding as unknown as CegSourceV1['bindings'][number];
    validBindings.push(typedBinding);
    if (!concepts.has(typedBinding.concept)) {
      diagnostics.push(diagnostic('error', 'CEG_UNKNOWN_CONCEPT', `${path}.concept`, `Unknown concept "${typedBinding.concept}".`));
    }
    if (!hasOwn(source.evidence, typedBinding.evidence)) {
      diagnostics.push(diagnostic('error', 'CEG_UNKNOWN_EVIDENCE', `${path}.evidence`, `Unknown evidence alias "${typedBinding.evidence}".`));
    }
    if (typedBinding.requirements.length === 0) {
      diagnostics.push(diagnostic('warning', 'CEG_BINDING_WITHOUT_REQUIREMENTS', path, 'Binding has no requirements.'));
    }
    const sortedRequirements = [...typedBinding.requirements].sort(compareText);
    const key = JSON.stringify([
      typedBinding.concept,
      typedBinding.evidence,
      sortedRequirements,
      authority.value,
      rawUnauthorized === true ? '1' : '0',
      validFrom.value,
      validUntil.value,
      provenance.value,
    ]);
    if (bindingKey.has(key)) {
      diagnostics.push(diagnostic('error', 'CEG_DUPLICATE_BINDING', path, 'Duplicate binding for the same concept, evidence, and applicability.'));
    }
    bindingKey.add(key);
    const used = evidenceConcepts.get(typedBinding.evidence) ?? new Set<string>();
    used.add(typedBinding.concept);
    evidenceConcepts.set(typedBinding.evidence, used);
  }

  const bound = new Set(validBindings.map((binding) => binding.concept));
  const incident = new Set<string>();
  for (const relation of validRelations) {
    incident.add(relation.from);
    incident.add(relation.to);
  }
  for (const name of [...concepts].sort(compareText)) {
    if (!incident.has(name) && !bound.has(name)) {
      diagnostics.push(diagnostic('warning', 'CEG_UNUSED_CONCEPT', `concepts.${name}`, `Concept "${name}" is unused.`));
    } else if (!bound.has(name)) {
      diagnostics.push(diagnostic('warning', 'CEG_UNBOUND_CONCEPT', `concepts.${name}`, `Concept "${name}" has no evidence binding.`));
    }
  }

  const usedRequirements = new Set(validBindings.flatMap((binding) => binding.requirements));
  const rawRequirements = hasOwn(source, 'requirements') ? source.requirements : undefined;
  if (rawRequirements !== undefined) {
    if (!Array.isArray(rawRequirements)) {
      diagnostics.push(diagnostic('error', 'CEG_SOURCE_INVALID', 'requirements', 'Source requirements must be an array of strings.'));
    } else {
      for (let index = 0; index < rawRequirements.length; index += 1) {
        const name = hasOwn(rawRequirements, String(index)) ? rawRequirements[index] : undefined;
        if (typeof name !== 'string') {
          diagnostics.push(diagnostic('error', 'CEG_SOURCE_INVALID', `requirements[${index}]`, 'Requirement name must be a string.'));
          continue;
        }
        if (!usedRequirements.has(name)) {
          diagnostics.push(diagnostic('warning', 'CEG_UNUSED_REQUIREMENT', `requirements`, `Requirement "${name}" is never bound.`));
        }
      }
    }
  }

  for (const [alias, names] of evidenceConcepts) {
    if (names.size > 1) {
      diagnostics.push(diagnostic(
        'warning',
        'CEG_EVIDENCE_MANY_CONCEPTS',
        `evidence.${alias}`,
        `Evidence "${alias}" is bound to ${names.size} concepts.`,
      ));
    }
  }

  const validSource: CegSourceV1 = { ...(source as unknown as CegSourceV1), relations: validRelations, bindings: validBindings };
  if (hasCycle(validSource)) {
    diagnostics.push(diagnostic('info', 'CEG_CYCLE_PRESENT', 'relations', 'The relation graph contains a cycle. Cycles are allowed.'));
  }
  const components = componentCount(validSource);
  if (components > 1) {
    diagnostics.push(diagnostic(
      'warning',
      'CEG_UNREACHABLE_COMPONENT',
      'concepts',
      `The graph has ${components} weakly connected components.`,
    ));
  }

  if (options !== undefined) {
    if (!isPlainRecord(options)) {
      diagnostics.push(diagnostic('error', 'CEG_SOURCE_INVALID', 'options', 'Lint options must be an object.'));
    } else {
      const catalog = hasOwn(options, 'catalog') ? options.catalog : undefined;
      if (catalog !== undefined) {
        if (!isPlainRecord(catalog) || !hasOwn(catalog, 'objects') || !Array.isArray(catalog.objects)) {
          diagnostics.push(diagnostic('error', 'CEG_SOURCE_INVALID', 'catalog', 'Evidence catalog must be an object with an objects array.'));
        } else {
          for (const alias of Object.keys(source.evidence).sort(compareText)) {
            const selector = (source.evidence as Record<string, unknown>)[alias];
            if (!selector) continue;
            const resolved = resolveEvidenceSelector(selector as CegSourceV1['evidence'][string], catalog as unknown as EvidenceCatalog, `evidence.${alias}`);
            if (!resolved.ok) diagnostics.push(resolved.diagnostic);
          }
        }
      }
      const plan = hasOwn(options, 'plan') ? options.plan : undefined;
      if (plan !== undefined) lintPlan(validSource, plan, diagnostics);
    }
  }
  return sortDiagnostics(diagnostics);
}

function lintPlan(source: CegSourceV1, planInput: unknown, diagnostics: CegDiagnostic[]): void {
  const plan = validatePlan(planInput);
  if (!plan) {
    diagnostics.push(diagnostic('warning', 'CEG_PLAN_INVALID', 'plan', 'The supplied plan is not a valid KAR plan. Readiness was not checked.'));
    return;
  }
  const symbols = new Set(source.relations.map((relation) => relation.type));
  for (const symbol of [...symbols].sort(compareText)) {
    if (!Object.prototype.hasOwnProperty.call(plan.frontierMap, symbol)) {
      diagnostics.push(diagnostic('warning', 'CEG_PLAN_UNMAPPED_RELATION', `relations.${symbol}`, `Relation "${symbol}" is not mapped by the plan.`));
    }
  }
  const byFrontier = new Map<Frontier, number>();
  for (const frontier of FRONTIERS) byFrontier.set(frontier, 0);
  for (const [symbol, frontier] of Object.entries(plan.frontierMap)) {
    const count = source.relations.filter((relation) => relation.type === symbol).length;
    byFrontier.set(frontier, (byFrontier.get(frontier) ?? 0) + count);
  }
  for (const frontier of FRONTIERS) {
    if ((byFrontier.get(frontier) ?? 0) > 0) continue;
    const mapped = Object.values(plan.frontierMap).includes(frontier);
    if (!mapped) continue;
    diagnostics.push(diagnostic('warning', emptyFrontierCode(frontier), `plan.${frontier}`, emptyFrontierMessage(frontier)));
  }
  for (const frontier of FRONTIERS) {
    for (const requirement of plan.requirements[frontier]) {
      const present = source.bindings.some((binding) => binding.requirements.includes(requirement));
      if (!present) {
        diagnostics.push(diagnostic(
          'warning',
          'CEG_PLAN_REQUIREMENT_UNBOUND',
          `plan.${frontier}.${requirement}`,
          `Requirement "${requirement}" is not carried by any binding.`,
        ));
      }
    }
  }
  void (plan satisfies Plan);
}

function emptyFrontierCode(frontier: Frontier): string {
  if (frontier === 'F_O') return 'CEG_PLAN_EMPTY_OPPOSITION';
  if (frontier === 'F_Q') return 'CEG_PLAN_EMPTY_QUALIFICATION';
  return 'CEG_PLAN_EMPTY_FRONTIER';
}

function emptyFrontierMessage(frontier: Frontier): string {
  if (frontier === 'F_O') return 'The plan maps opposition, and the graph has no relation of that type.';
  if (frontier === 'F_Q') return 'The plan maps qualification, and the graph has no relation of that type.';
  return `The plan maps ${frontier}, and the graph has no relation of that type.`;
}

function hasCycle(source: CegSourceV1): boolean {
  const outgoing = new Map<string, string[]>();
  for (const name of Object.keys(source.concepts)) outgoing.set(name, []);
  for (const relation of source.relations) {
    if (relation.from === relation.to) return true;
    outgoing.get(relation.from)?.push(relation.to);
  }
  const color = new Map<string, 0 | 1 | 2>();
  for (const start of outgoing.keys()) {
    if ((color.get(start) ?? 0) !== 0) continue;
    const stack: { name: string; next: number }[] = [{ name: start, next: 0 }];
    color.set(start, 1);
    while (stack.length > 0) {
      const frame = stack[stack.length - 1];
      if (!frame) break;
      const edges = outgoing.get(frame.name) ?? [];
      if (frame.next >= edges.length) {
        color.set(frame.name, 2);
        stack.pop();
        continue;
      }
      const next = edges[frame.next] ?? '';
      frame.next += 1;
      const state = color.get(next) ?? 0;
      if (state === 1) return true;
      if (state === 0) {
        color.set(next, 1);
        stack.push({ name: next, next: 0 });
      }
    }
  }
  return false;
}

function componentCount(source: CegSourceV1): number {
  const names = Object.keys(source.concepts);
  if (names.length === 0) return 0;
  const index = new Map(names.map((name, position) => [name, position]));
  const parent = names.map((_, position) => position);
  const find = (value: number): number => {
    let cursor = value;
    while (parent[cursor] !== cursor) {
      parent[cursor] = parent[parent[cursor] ?? cursor] ?? cursor;
      cursor = parent[cursor] ?? cursor;
    }
    return cursor;
  };
  const unite = (left: string, right: string) => {
    const a = index.get(left);
    const b = index.get(right);
    if (a === undefined || b === undefined) return;
    const ra = find(a);
    const rb = find(b);
    if (ra !== rb) parent[rb] = ra;
  };
  for (const relation of source.relations) unite(relation.from, relation.to);
  const roots = new Set<number>();
  names.forEach((_, position) => roots.add(find(position)));
  return roots.size;
}

export function conceptNodeIds(source: CegSourceV1): Record<string, string> {
  const ids: Record<string, string> = {};
  if (!isPlainRecord(source) || !hasOwn(source, 'concepts') || !isPlainRecord(source.concepts)) {
    return ids;
  }
  for (const name of Object.keys(source.concepts).sort(compareText)) {
    Object.defineProperty(ids, name, {
      value: cegNodeId(name),
      enumerable: true,
      writable: true,
      configurable: true,
    });
  }
  return ids;
}
