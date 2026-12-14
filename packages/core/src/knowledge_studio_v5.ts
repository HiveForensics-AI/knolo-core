import {
  canonicalCbor,
  digestBytes,
  digestDomain,
  type CborValue,
  type Digest,
} from './knowledge_image_v5.js';
import {
  inspectKnowledgeRuntimeV5,
  type KnowledgeRuntimeDiagnosticsInputV1,
  type KnowledgeRuntimeDiagnosticsV1,
} from './knowledge_runtime_diagnostics_v5.js';

const SNAPSHOT_KEYS = [
  'version',
  'surface',
  'valid',
  'readOnly',
  'diagnostics',
  'capabilities',
  'managementRoot',
] as const;

const SNAPSHOT_KEY_SET = new Set<string>(SNAPSHOT_KEYS);

export type KnowledgeStudioManagementInputV1 =
  KnowledgeRuntimeDiagnosticsInputV1;

export type KnowledgeStudioManagementV1 = {
  version: 1;
  surface: 'studio-management';
  valid: true;
  readOnly: true;
  diagnostics: KnowledgeRuntimeDiagnosticsV1;
  capabilities: {
    inspectImage: true;
    verifyImage: true;
    inspectQueryIndex: boolean;
    inspectQueryHistory: boolean;
    inspectRun: boolean;
    inspectReplay: boolean;
    mutateImage: false;
  };
  managementRoot: Digest;
};

export function inspectKnowledgeStudioManagementV5(
  input: KnowledgeStudioManagementInputV1
): KnowledgeStudioManagementV1 {
  const diagnostics = inspectKnowledgeRuntimeV5(input);
  const body: Omit<KnowledgeStudioManagementV1, 'managementRoot'> = {
    version: 1,
    surface: 'studio-management',
    valid: true,
    readOnly: true,
    diagnostics,
    capabilities: {
      inspectImage: true,
      verifyImage: true,
      inspectQueryIndex:
        hasOwn(input, 'queryIndex') && input.queryIndex !== undefined,
      inspectQueryHistory:
        hasOwn(input, 'queryHistory') && input.queryHistory !== undefined,
      inspectRun: hasOwn(input, 'run') && input.run !== undefined,
      inspectReplay:
        hasOwn(input, 'replayState') && input.replayState !== undefined,
      mutateImage: false,
    },
  };
  return { ...body, managementRoot: managementRoot(body) };
}

export function verifyKnowledgeStudioManagementV5(
  input: KnowledgeStudioManagementInputV1,
  snapshot: KnowledgeStudioManagementV1
): void {
  if (
    !isPlainRecord(snapshot) ||
    !hasExactSnapshotKeys(snapshot) ||
    snapshot.version !== 1 ||
    snapshot.surface !== 'studio-management' ||
    snapshot.valid !== true ||
    snapshot.readOnly !== true ||
    !isPlainRecord(snapshot.diagnostics) ||
    !isPlainRecord(snapshot.capabilities) ||
    typeof snapshot.managementRoot !== 'string'
  ) {
    throw new Error('Malformed V5 Studio management snapshot.');
  }
  try {
    digestBytes(snapshot.managementRoot);
  } catch {
    throw new Error('Malformed V5 Studio management snapshot.');
  }
  const expected = inspectKnowledgeStudioManagementV5(input);
  let snapshotRoot: Digest;
  let snapshotBytes: Uint8Array;
  try {
    snapshotRoot = managementRoot(snapshot);
    snapshotBytes = canonicalCbor(snapshot as unknown as CborValue);
  } catch {
    throw new Error('Malformed V5 Studio management snapshot.');
  }
  const expectedBytes = canonicalCbor(expected as unknown as CborValue);
  if (
    snapshotRoot !== snapshot.managementRoot ||
    !bytesEqual(expectedBytes, snapshotBytes)
  ) {
    throw new Error('V5 Studio management root mismatch.');
  }
}

function managementRoot(
  snapshot:
    | Omit<KnowledgeStudioManagementV1, 'managementRoot'>
    | KnowledgeStudioManagementV1
): Digest {
  const { managementRoot: _ignored, ...body } =
    snapshot as KnowledgeStudioManagementV1;
  return digestDomain(
    'studio-management',
    canonicalCbor(body as unknown as CborValue)
  );
}

function hasOwn(value: object, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(value, key);
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (
    !value ||
    typeof value !== 'object' ||
    Array.isArray(value) ||
    value instanceof Uint8Array
  ) {
    return false;
  }
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function hasExactSnapshotKeys(record: Record<string, unknown>): boolean {
  const keys = Object.keys(record);
  if (keys.length !== SNAPSHOT_KEYS.length) return false;
  for (const key of SNAPSHOT_KEYS) {
    if (!hasOwn(record, key)) return false;
  }
  for (const key of keys) {
    if (!SNAPSHOT_KEY_SET.has(key)) return false;
  }
  return true;
}

function bytesEqual(left: Uint8Array, right: Uint8Array): boolean {
  if (left.length !== right.length) return false;
  for (let i = 0; i < left.length; i += 1) {
    if (left[i] !== right[i]) return false;
  }
  return true;
}
