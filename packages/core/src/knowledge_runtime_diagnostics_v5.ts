import {
  inspectKnowledgeImageV5,
  mountKnowledgeImageV5,
  canonicalCbor,
  digestDomain,
  type CborValue,
  type Digest,
  type KnowledgeImageV5,
} from './knowledge_image_v5.js';
import { verifyKnowledgeQueryIndexV5, type KnowledgeQueryIndexV1 } from './knowledge_query_index_v5.js';
import { verifyKnowledgeQueryHistoryV5, type KnowledgeQueryHistoryV1 } from './knowledge_query_history_v5.js';
import { verifyKnowledgeRunV1, type KnowledgeRunV1 } from './knowledge_run_v5.js';
import { serializeKnowledgeSyncReplayStateV1, type KnowledgeSyncReplayStateV1 } from './knowledge_sync_exchange_v5.js';

export type KnowledgeRuntimeDiagnosticsInputV1 = {
  image: KnowledgeImageV5 | ArrayBufferLike | Uint8Array;
  queryIndex?: KnowledgeQueryIndexV1;
  queryHistory?: KnowledgeQueryHistoryV1;
  run?: KnowledgeRunV1;
  replayState?: KnowledgeSyncReplayStateV1;
};

export type KnowledgeRuntimeDiagnosticsV1 = {
  version: 1;
  valid: true;
  image: {
    stateRoot: Digest;
    commitDigest: Digest;
    sequence: number;
    objectCount: number;
    eventCount: number;
    segmentCount: number;
    activeSuperblock: 'A' | 'B';
  };
  queryIndex?: { stateRoot: Digest; indexRoot: Digest; objectCount: number };
  queryHistory?: { historyRoot: Digest; entryCount: number };
  run?: { runId: Digest; runRoot: Digest; imageStateRoot: Digest; status: KnowledgeRunV1['status']; sequence: number };
  replay?: { cacheRoot: Digest; entryCount: number; maxEntries: number };
  diagnosticsRoot: Digest;
};

export function inspectKnowledgeRuntimeV5(input: KnowledgeRuntimeDiagnosticsInputV1): KnowledgeRuntimeDiagnosticsV1 {
  if (!isPlainRecord(input) || !hasOwn(input, 'image')) throw new Error('Malformed V5 runtime diagnostics input.');
  const image = resolveVerifiedImage(input.image);
  const imageInspection = inspectKnowledgeImageV5(image.bytes);
  const diagnostics: Omit<KnowledgeRuntimeDiagnosticsV1, 'diagnosticsRoot'> = {
    version: 1,
    valid: true,
    image: {
      stateRoot: image.stateRoot,
      commitDigest: image.commitDigest,
      sequence: image.commit.sequence,
      objectCount: image.objects.length,
      eventCount: image.events.length,
      segmentCount: image.segments.length,
      activeSuperblock: imageInspection.activeSuperblock,
    },
  };
  if (hasOwn(input, 'queryIndex') && input.queryIndex !== undefined) {
    verifyKnowledgeQueryIndexV5(image, input.queryIndex);
    diagnostics.queryIndex = { stateRoot: input.queryIndex.stateRoot, indexRoot: input.queryIndex.indexRoot, objectCount: input.queryIndex.objectIds.length };
  }
  if (hasOwn(input, 'queryHistory') && input.queryHistory !== undefined) {
    verifyKnowledgeQueryHistoryV5(input.queryHistory);
    if (input.queryHistory.entries.some((entry) => entry.stateRoot !== imageInspection.stateRoot)) {
      throw new Error('V5 runtime diagnostic query history image root mismatch.');
    }
    diagnostics.queryHistory = { historyRoot: input.queryHistory.historyRoot, entryCount: input.queryHistory.entries.length };
  }
  if (hasOwn(input, 'run') && input.run !== undefined) {
    verifyKnowledgeRunV1(input.run);
    if (input.run.imageStateRoot !== image.stateRoot) throw new Error('V5 runtime diagnostic run image root mismatch.');
    diagnostics.run = { runId: input.run.runId, runRoot: input.run.runRoot, imageStateRoot: input.run.imageStateRoot, status: input.run.status, sequence: input.run.sequence };
  }
  if (hasOwn(input, 'replayState') && input.replayState !== undefined) {
    serializeKnowledgeSyncReplayStateV1(input.replayState);
    diagnostics.replay = { cacheRoot: input.replayState.cacheRoot, entryCount: input.replayState.entries.length, maxEntries: input.replayState.maxEntries };
  }
  return { ...diagnostics, diagnosticsRoot: diagnosticsRoot(diagnostics) };
}

export function verifyKnowledgeRuntimeDiagnosticsV5(input: KnowledgeRuntimeDiagnosticsInputV1, diagnostics: KnowledgeRuntimeDiagnosticsV1): void {
  if (!isPlainRecord(diagnostics) || !hasOwn(diagnostics, 'version') || diagnostics.version !== 1 || !hasOwn(diagnostics, 'valid') || diagnostics.valid !== true || !hasOwn(diagnostics, 'diagnosticsRoot') || typeof diagnostics.diagnosticsRoot !== 'string' || !Object.keys(diagnostics).every((k) => DIAGNOSTICS_KEYS.has(k) && diagnostics[k as keyof KnowledgeRuntimeDiagnosticsV1] !== undefined)) throw new Error('Malformed V5 runtime diagnostics.');
  const expected = inspectKnowledgeRuntimeV5(input);
  let actualRoot: Digest;
  let actualEncoded: string;
  try {
    actualRoot = diagnosticsRoot(diagnostics);
    actualEncoded = encodeDiagnostics(diagnostics);
  } catch {
    throw new Error('Malformed V5 runtime diagnostics.');
  }
  if (actualRoot !== diagnostics.diagnosticsRoot || encodeDiagnostics(expected) !== actualEncoded) throw new Error('V5 runtime diagnostics root mismatch.');
}

function diagnosticsRoot(diagnostics: Omit<KnowledgeRuntimeDiagnosticsV1, 'diagnosticsRoot'> | KnowledgeRuntimeDiagnosticsV1): Digest {
  const { diagnosticsRoot: _ignored, ...body } = diagnostics as KnowledgeRuntimeDiagnosticsV1;
  return digestDomain('runtime-diagnostics', canonicalCbor(body as unknown as CborValue));
}
function encodeDiagnostics(diagnostics: KnowledgeRuntimeDiagnosticsV1): string { return Array.from(canonicalCbor(diagnostics as unknown as CborValue), (byte) => byte.toString(16).padStart(2, '0')).join(''); }
function resolveVerifiedImage(input: KnowledgeImageV5 | ArrayBufferLike | Uint8Array): KnowledgeImageV5 {
  if (!isImage(input)) return mountKnowledgeImageV5(input);
  if (
    !isPlainRecord(input) ||
    !hasOwn(input, 'bytes') ||
    !(input.bytes instanceof Uint8Array) ||
    !hasOwn(input, 'commitDigest') ||
    !hasOwn(input, 'commit') ||
    !isPlainRecord(input.commit) ||
    !hasOwn(input.commit, 'sequence') ||
    !hasOwn(input, 'events') ||
    !hasOwn(input, 'segments')
  ) {
    throw new Error('Malformed V5 runtime diagnostics image.');
  }
  const verified = mountKnowledgeImageV5(input.bytes);
  if (
    input.stateRoot !== verified.stateRoot ||
    input.commitDigest !== verified.commitDigest ||
    input.commit.sequence !== verified.commit.sequence ||
    !Array.isArray(input.objects) ||
    input.objects.length !== verified.objects.length ||
    !Array.isArray(input.events) ||
    input.events.length !== verified.events.length ||
    !Array.isArray(input.segments) ||
    input.segments.length !== verified.segments.length
  ) {
    throw new Error('V5 runtime diagnostics image mismatch.');
  }
  return verified;
}
function isImage(input: KnowledgeImageV5 | ArrayBufferLike | Uint8Array): input is KnowledgeImageV5 { return typeof input === 'object' && input !== null && !ArrayBuffer.isView(input) && !(input instanceof ArrayBuffer) && (typeof SharedArrayBuffer === 'undefined' || !(input instanceof SharedArrayBuffer)) && hasOwn(input, 'stateRoot') && hasOwn(input, 'objects'); }
function isPlainRecord(value: unknown): value is Record<string, unknown> { if (!value || typeof value !== 'object' || Array.isArray(value) || value instanceof Uint8Array) return false; const proto = Object.getPrototypeOf(value); return proto === Object.prototype || proto === null; }
function hasOwn(record: object, key: string): boolean { return Object.prototype.hasOwnProperty.call(record, key); }
const DIAGNOSTICS_KEYS = new Set(['version', 'valid', 'image', 'queryIndex', 'queryHistory', 'run', 'replay', 'diagnosticsRoot']);
