import { canonicalize, digest } from '../canonicalize.js';
import { prepareGraph, semanticRootOf } from '../graph.js';
import type { EvidenceBinding, Graph, KarSidecarV1, Relation } from '../types.js';
import { openEvidenceCatalog, resolveEvidenceSelector, type EvidenceCatalog } from './catalog.js';
import {
  CEG_BUILD_FORMAT,
  CEG_COMPILER_ID,
  CEG_COMPILER_PRODUCER,
  CEG_SOURCE_VERSION,
  resolveLimits,
  type CegLimits,
} from './constants.js';
import { diagnostic, hasErrors, sortDiagnostics, type CegDiagnostic } from './diagnostics.js';
import { cegBindingId, cegNodeId, cegRelationId } from './ids.js';
import { lintCegSource } from './lint.js';
import { compareText, interpretCegSource, type CegSourceV1 } from './model.js';
import type { KarImageInput } from '../v5.js';

export type CegBuildRecord = {
  format: typeof CEG_BUILD_FORMAT;
  identity: {
    compiler: { id: typeof CEG_COMPILER_ID; version: typeof CEG_SOURCE_VERSION };
    configRoot: string;
    sourceRoot: string;
    image: {
      stateRoot: string;
      objectRoot: string;
      commitDigest: string;
      knowledgeRoot: string;
    };
    semanticRoot: string;
    sidecarDigest: string;
  };
};

export type CegCompilation = {
  ok: true;
  sidecar: KarSidecarV1;
  bytes: string;
  diagnostics: CegDiagnostic[];
  buildInfo: CegBuildRecord;
  semanticRoot: string;
} | {
  ok: false;
  diagnostics: CegDiagnostic[];
};

export function compileCegSource(input: {
  source: CegSourceV1;
  image: KarImageInput;
  plan?: unknown;
  limits?: Partial<CegLimits>;
  catalog?: EvidenceCatalog;
}): CegCompilation {
  const limits = resolveLimits(input.limits);
  const interpreted = interpretCegSource(input.source, limits);
  if (!interpreted.ok) return { ok: false, diagnostics: interpreted.diagnostics };
  const source = interpreted.source;
  const opened = input.catalog !== undefined ? validateProvidedCatalog(input.catalog) : openEvidenceCatalog(input.image);
  if (!opened.ok) return { ok: false, diagnostics: opened.diagnostics };
  const diagnostics = lintCegSource(source, { catalog: opened.catalog, plan: input.plan });
  if (hasErrors(diagnostics)) return { ok: false, diagnostics };

  const resolved = new Map<string, string>();
  for (const alias of Object.keys(source.evidence)) {
    const selector = source.evidence[alias];
    if (!selector) continue;
    const match = resolveEvidenceSelector(selector, opened.catalog, `evidence.${alias}`);
    if (!match.ok) return { ok: false, diagnostics: sortDiagnostics([...diagnostics, match.diagnostic]) };
    resolved.set(alias, match.id);
  }

  const nodeIdByName = new Map<string, string>();
  const nodes: Array<{ id: string }> = [];
  for (const name of Object.keys(source.concepts).sort(compareText)) {
    if (hasInvalidIdChars(name)) {
      return {
        ok: false,
        diagnostics: [
          diagnostic('error', 'CEG_INVALID_IDENTIFIER', `concepts.${name}`, 'Concept name must not contain NUL bytes or lone UTF-16 surrogates.'),
        ],
      };
    }
    const id = cegNodeId(name);
    nodeIdByName.set(name, id);
    nodes.push({ id });
  }
  const relations: Relation[] = [];
  const relationIds = new Set<string>();
  for (const relation of source.relations) {
    const from = nodeIdByName.get(relation.from);
    const to = nodeIdByName.get(relation.to);
    if (!from || !to) {
      return { ok: false, diagnostics: [diagnostic('error', 'CEG_DANGLING_RELATION', 'relations', 'Relation endpoint was not compiled.')] };
    }
    if (hasInvalidIdChars(relation.type)) {
      return {
        ok: false,
        diagnostics: [
          diagnostic('error', 'CEG_INVALID_RELATION', 'relations', 'Relation type must not contain NUL bytes or lone UTF-16 surrogates.'),
        ],
      };
    }
    const id = cegRelationId(from, relation.type, to);
    if (relationIds.has(id)) {
      return { ok: false, diagnostics: [diagnostic('error', 'CEG_DUPLICATE_RELATION', 'relations', 'Compiled relation id collided.')] };
    }
    relationIds.add(id);
    relations.push({ id, from, relation: relation.type, to });
  }
  relations.sort((left, right) => compareText(left.id, right.id));

  const bindings: EvidenceBinding[] = [];
  const bindingIds = new Set<string>();
  for (const binding of source.bindings) {
    const nodeId = nodeIdByName.get(binding.concept);
    const evidenceId = resolved.get(binding.evidence);
    if (!nodeId || !evidenceId) {
      return { ok: false, diagnostics: [diagnostic('error', 'CEG_UNKNOWN_EVIDENCE', 'bindings', 'Binding could not be resolved.')] };
    }
    if (hasInvalidIdChars(evidenceId)) {
      return {
        ok: false,
        diagnostics: [
          diagnostic('error', 'CEG_UNKNOWN_EVIDENCE', 'bindings', 'Resolved evidence id must not contain NUL bytes or lone UTF-16 surrogates.'),
        ],
      };
    }
    const requirements = [...binding.requirements].sort(compareText);
    if (requirements.some(hasInvalidIdChars)) {
      return {
        ok: false,
        diagnostics: [
          diagnostic('error', 'CEG_INVALID_IDENTIFIER', 'bindings', 'Binding requirement must not contain NUL bytes or lone UTF-16 surrogates.'),
        ],
      };
    }
    const authority = binding.authority ?? null;
    const unauthorized = binding.unauthorized === true ? true : null;
    const validFrom = binding.validFrom ?? null;
    const validUntil = binding.validUntil ?? null;
    if (binding.provenance !== undefined && (binding.provenance.length === 0 || hasInvalidIdChars(binding.provenance))) {
      return {
        ok: false,
        diagnostics: [
          diagnostic(
            'error',
            'CEG_SOURCE_INVALID',
            'bindings',
            binding.provenance.length === 0
              ? 'Binding provenance must be a non-empty string.'
              : 'Binding provenance must not contain NUL bytes or lone UTF-16 surrogates.',
          ),
        ],
      };
    }
    const provenance = binding.provenance ?? null;
    const id = cegBindingId({ nodeId, evidenceId, requirements, authority, unauthorized, validFrom, validUntil, provenance });
    if (bindingIds.has(id)) {
      return { ok: false, diagnostics: [diagnostic('error', 'CEG_DUPLICATE_BINDING', 'bindings', 'Compiled binding id collided.')] };
    }
    bindingIds.add(id);
    const committed: EvidenceBinding = { id, nodeId, evidenceId, requirements };
    if (authority !== null) committed.authority = authority;
    if (unauthorized === true) committed.unauthorized = true;
    if (validFrom) committed.validFrom = validFrom;
    if (validUntil) committed.validUntil = validUntil;
    if (provenance !== null) committed.provenance = provenance;
    bindings.push(committed);
  }
  bindings.sort((left, right) => compareText(left.id, right.id));

  const graph: Graph = {
    version: 1,
    knowledgeRoot: opened.catalog.knowledgeRoot,
    provenance: { producer: CEG_COMPILER_PRODUCER },
    nodes,
    relations,
    bindings,
  };
  const prepared = prepareGraph(graph);
  if (!prepared) {
    return { ok: false, diagnostics: [diagnostic('error', 'CEG_SOURCE_INVALID', 'graph', 'The compiler produced a graph the frozen KAR parser rejected.')] };
  }
  const sidecar: KarSidecarV1 = {
    version: 1,
    stateRoot: opened.catalog.stateRoot,
    objectRoot: opened.catalog.objectRoot,
    commitDigest: opened.catalog.commitDigest,
    knowledgeRoot: opened.catalog.knowledgeRoot,
    graph: prepared,
  };
  const semanticRoot = semanticRootOf(prepared);
  const bytes = `${canonicalize(sidecar)}\n`;
  const buildInfo: CegBuildRecord = {
    format: CEG_BUILD_FORMAT,
    identity: {
      compiler: { id: CEG_COMPILER_ID, version: CEG_SOURCE_VERSION },
      configRoot: digest({
        format: 'ceg-build-config-1',
        compiler: CEG_COMPILER_ID,
        version: CEG_SOURCE_VERSION,
        producer: CEG_COMPILER_PRODUCER,
        limits,
      }),
      sourceRoot: digest({ format: CEG_SOURCE_VERSION, source }),
      image: {
        stateRoot: opened.catalog.stateRoot,
        objectRoot: opened.catalog.objectRoot,
        commitDigest: opened.catalog.commitDigest,
        knowledgeRoot: opened.catalog.knowledgeRoot,
      },
      semanticRoot,
      sidecarDigest: digest(sidecar),
    },
  };
  return {
    ok: true,
    sidecar,
    bytes,
    diagnostics: diagnostics.filter((item) => item.severity !== 'error'),
    buildInfo,
    semanticRoot,
  };
}

export function serializeCegBuild(record: CegBuildRecord): string {
  return `${canonicalize(record)}\n`;
}

const SHA256_DIGEST_RE = /^sha256-[0-9a-f]{64}$/;

function hasLoneSurrogate(value: string): boolean {
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);
    if (code >= 0xd800 && code <= 0xdbff) {
      if (i + 1 >= value.length) return true;
      const next = value.charCodeAt(i + 1);
      if (next < 0xdc00 || next > 0xdfff) return true;
      i += 1;
    } else if (code >= 0xdc00 && code <= 0xdfff) {
      return true;
    }
  }
  return false;
}

function hasInvalidIdChars(value: string): boolean {
  return value.includes('\u0000') || hasLoneSurrogate(value);
}

function validateProvidedCatalog(
  catalog: unknown,
): { ok: true; catalog: EvidenceCatalog } | { ok: false; diagnostics: CegDiagnostic[] } {
  try {
    if (!catalog || typeof catalog !== 'object' || Array.isArray(catalog)) {
      return {
        ok: false,
        diagnostics: [diagnostic('error', 'CEG_IMAGE_REJECTED', 'image', 'Evidence catalog must be an object.')],
      };
    }
    const record = catalog as Record<string, unknown>;
    const hasOwn = Object.prototype.hasOwnProperty;
    const objects = hasOwn.call(record, 'objects') ? record.objects : undefined;
    if (!Array.isArray(objects)) {
      return {
        ok: false,
        diagnostics: [diagnostic('error', 'CEG_IMAGE_REJECTED', 'image', 'Evidence catalog must provide an objects array.')],
      };
    }
    const objectsSnapshot = [...objects] as EvidenceCatalog['objects'];
    const roots = {} as Record<'stateRoot' | 'objectRoot' | 'commitDigest' | 'knowledgeRoot', string>;
    for (const field of ['stateRoot', 'objectRoot', 'commitDigest', 'knowledgeRoot'] as const) {
      const value = hasOwn.call(record, field) ? record[field] : undefined;
      if (typeof value !== 'string' || !SHA256_DIGEST_RE.test(value)) {
        return {
          ok: false,
          diagnostics: [
            diagnostic('error', 'CEG_IMAGE_REJECTED', `image.${field}`, `Evidence catalog ${field} must be a valid sha256 digest.`),
          ],
        };
      }
      roots[field] = value;
    }
    return {
      ok: true,
      catalog: {
        objects: objectsSnapshot,
        stateRoot: roots.stateRoot,
        objectRoot: roots.objectRoot,
        commitDigest: roots.commitDigest,
        knowledgeRoot: roots.knowledgeRoot,
      },
    };
  } catch {
    return {
      ok: false,
      diagnostics: [diagnostic('error', 'CEG_IMAGE_REJECTED', 'image', 'Evidence catalog could not be read.')],
    };
  }
}
