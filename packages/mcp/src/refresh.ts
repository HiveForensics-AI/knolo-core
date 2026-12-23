import { stat } from 'node:fs/promises';
import {
  KnoloOpenClawService,
  KnoloPluginError,
  type KnoloPluginConfig,
} from '@knolo/tools';
import { knoloPluginConfig, type KnoloMcpConfig } from './config.js';
import { pinConfiguredGraphs, type PinnedKarGraph } from './graphs.js';

export type ImageRefresh = () => Promise<void>;

type FileStamp = {
  path: string;
  size: bigint;
  mtimeNs: bigint;
};

type LoadedFiles = {
  config: FileStamp;
  images: readonly FileStamp[];
  policies: readonly FileStamp[];
  graphs: readonly FileStamp[];
};

const HAS_OWN = Object.prototype.hasOwnProperty;
const OBJ_TO_STRING = Object.prototype.toString;
const ERROR_IS_ERROR =
  typeof (Error as { isError?: unknown }).isError === 'function'
    ? (Error as unknown as { isError: (value: unknown) => boolean }).isError
    : undefined;
const PROMISE_THEN = Promise.prototype.then;
const WEAKREF_DEREF =
  typeof WeakRef === 'function' ? WeakRef.prototype.deref : undefined;
const FINALIZATION_UNREGISTER =
  typeof FinalizationRegistry === 'function'
    ? FinalizationRegistry.prototype.unregister
    : undefined;
const SENTINEL_OBJ: object = {};
const NOOP = (): void => {};

function isArraySafe(value: unknown): value is unknown[] {
  try {
    return Array.isArray(value);
  } catch {
    return false;
  }
}

function hasExoticBrand(value: object): boolean {
  try {
    Reflect.apply(PROMISE_THEN, value, [NOOP, NOOP]);
    return true;
  } catch {
    // not a Promise
  }
  if (WEAKREF_DEREF) {
    try {
      Reflect.apply(WEAKREF_DEREF, value, []);
      return true;
    } catch {
      // not a WeakRef
    }
  }
  if (FINALIZATION_UNREGISTER) {
    try {
      Reflect.apply(FINALIZATION_UNREGISTER, value, [SENTINEL_OBJ]);
      return true;
    } catch {
      // not a FinalizationRegistry
    }
  }
  return false;
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object') return false;
  try {
    if (Array.isArray(value)) return false;
    if (ERROR_IS_ERROR && ERROR_IS_ERROR(value)) return false;
    if (value instanceof Error) return false;
    const proto = Object.getPrototypeOf(value);
    if (proto !== Object.prototype && proto !== null) {
      const grandProto = Object.getPrototypeOf(proto);
      if (grandProto !== null) return false;
      if (Reflect.apply(HAS_OWN, proto, [Symbol.toStringTag])) return false;
    }
    if (Reflect.apply(HAS_OWN, value, [Symbol.toStringTag])) return false;
    if (Reflect.apply(OBJ_TO_STRING, value, []) !== '[object Object]') {
      return false;
    }
    if (hasExoticBrand(value)) return false;
    return true;
  } catch {
    return false;
  }
}

function ownField(record: Record<string, unknown>, key: string): unknown {
  return Reflect.apply(HAS_OWN, record, [key]) ? record[key] : undefined;
}

function assertNonEmptyPath(value: unknown, label: string): string {
  if (
    typeof value !== 'string' ||
    value.trim().length === 0 ||
    value.includes('\0')
  ) {
    throw new KnoloPluginError(
      'IMAGE_INVALID',
      `${label} must be a non-empty NUL-free path.`
    );
  }
  return value;
}

function snapshotStringArray(value: unknown, label: string): string[] {
  if (!isArraySafe(value)) {
    throw new KnoloPluginError('IMAGE_INVALID', `${label} must be an array.`);
  }
  let len: number;
  try {
    len = value.length;
  } catch {
    throw new KnoloPluginError('IMAGE_INVALID', `${label} must be an array.`);
  }
  if (!Number.isSafeInteger(len) || len < 0 || Object.is(len, -0)) {
    throw new KnoloPluginError('IMAGE_INVALID', `${label} must be an array.`);
  }
  const out: string[] = [];
  for (let i = 0; i < len; i += 1) {
    let present: boolean;
    let entry: unknown;
    try {
      present = Reflect.apply(HAS_OWN, value, [i]) as boolean;
      entry = present ? value[i] : undefined;
    } catch {
      throw new KnoloPluginError('IMAGE_INVALID', `${label} must be an array.`);
    }
    if (!present) {
      throw new KnoloPluginError(
        'IMAGE_INVALID',
        `${label} must not be sparse.`
      );
    }
    out.push(assertNonEmptyPath(entry, label));
  }
  let endLen: number;
  try {
    endLen = value.length;
  } catch {
    throw new KnoloPluginError(
      'IMAGE_INVALID',
      `${label} must not mutate during validation.`
    );
  }
  if (endLen !== len) {
    throw new KnoloPluginError(
      'IMAGE_INVALID',
      `${label} must not mutate during validation.`
    );
  }
  return out;
}

export async function createImageRefresh(options: {
  configPath: string;
  agentId: string;
  loadConfig: () => Promise<KnoloMcpConfig>;
  service: KnoloOpenClawService;
  graphs: Map<string, PinnedKarGraph>;
  pluginConfig: KnoloPluginConfig;
  graphPaths: readonly string[];
}): Promise<ImageRefresh> {
  if (!isPlainRecord(options)) {
    throw new KnoloPluginError(
      'IMAGE_INVALID',
      'Image refresh options must be a plain object.'
    );
  }
  const configPath = assertNonEmptyPath(
    ownField(options, 'configPath'),
    'configPath'
  );
  const agentId = assertNonEmptyPath(ownField(options, 'agentId'), 'agentId');
  const loadConfig = ownField(options, 'loadConfig');
  if (typeof loadConfig !== 'function') {
    throw new KnoloPluginError(
      'IMAGE_INVALID',
      'loadConfig must be a function.'
    );
  }
  const service = ownField(options, 'service') as
    KnoloOpenClawService | undefined;
  if (
    !service ||
    typeof service !== 'object' ||
    typeof service.mountedFiles !== 'function' ||
    typeof service.reload !== 'function'
  ) {
    throw new KnoloPluginError(
      'IMAGE_INVALID',
      'service must provide mountedFiles and reload.'
    );
  }
  const graphs = ownField(options, 'graphs');
  if (!(graphs instanceof Map)) {
    throw new KnoloPluginError('IMAGE_INVALID', 'graphs must be a Map.');
  }
  const pluginConfig = ownField(options, 'pluginConfig') as
    KnoloPluginConfig | undefined;
  if (
    !isPlainRecord(pluginConfig) ||
    !isArraySafe(ownField(pluginConfig, 'mounts'))
  ) {
    throw new KnoloPluginError(
      'IMAGE_INVALID',
      'pluginConfig must be a plain object with mounts.'
    );
  }
  const initialGraphPaths = snapshotStringArray(
    ownField(options, 'graphPaths'),
    'graphPaths'
  );

  // Stamps move only after the new files match the pins in the config.
  // A rejected reload leaves the previous image loaded and unserved.
  let loaded: LoadedFiles = {
    config: await stampFile(configPath),
    images: service.mountedFiles(),
    policies: await stampFiles(
      uniquePaths(pluginConfig.mounts.map((mount) => mount.policyPath))
    ),
    graphs: await stampFiles(uniquePaths(initialGraphPaths)),
  };
  let tail: Promise<void> = Promise.resolve();

  const refreshOnce = async (): Promise<void> => {
    if (
      !(await filesDrifted([loaded.config])) &&
      !(await filesDrifted(loaded.images)) &&
      !(await filesDrifted(loaded.policies)) &&
      !(await filesDrifted(loaded.graphs))
    ) {
      return;
    }
    const configBefore = await tryStampFile(configPath);
    const config = await (loadConfig as () => Promise<KnoloMcpConfig>)();
    const next = knoloPluginConfig(config);
    const reloaded = {
      ...pluginConfig,
      mounts: next.mounts,
    };
    if (next.grokHome === undefined) {
      delete reloaded.grokHome;
    } else {
      reloaded.grokHome = next.grokHome;
    }
    const policyFiles = policyPaths(config);
    const graphFiles = karPaths(config, agentId);
    const policiesBefore = await tryStampFiles(policyFiles);
    const graphsBefore = await tryStampFiles(graphFiles);
    let pinned: Map<string, PinnedKarGraph>;
    if (graphFiles.length > 0) {
      const candidate = await KnoloOpenClawService.create(reloaded);
      pinned = await pinConfiguredGraphs(config, candidate, agentId);
    } else {
      pinned = new Map();
    }
    await service.reload(reloaded);
    // Keep pinned graphs synchronized with the reloaded service even if a
    // post-reload fallback stat throws.
    graphs.clear();
    for (const [id, graph] of pinned) graphs.set(id, graph);
    const images = service.mountedFiles();
    const policies = policiesBefore ?? (await stampFiles(policyFiles));
    const graphStamps = graphsBefore ?? (await stampFiles(graphFiles));
    const configStamp = configBefore ?? (await stampFile(configPath));
    loaded = { config: configStamp, images, policies, graphs: graphStamps };
  };

  return () => {
    const run = tail.then(refreshOnce);
    tail = run.then(
      () => undefined,
      () => undefined
    );
    return run;
  };
}

function uniquePaths(paths: readonly string[]): string[] {
  return [...new Set(paths)];
}

function policyPaths(config: KnoloMcpConfig): string[] {
  return uniquePaths(config.mounts.map((mount) => mount.policyPath));
}

function karPaths(config: KnoloMcpConfig, agentId: string): string[] {
  return uniquePaths(
    config.mounts.flatMap((mount) =>
      mount.kar && mount.agents.includes(agentId) ? [mount.kar.graphPath] : []
    )
  );
}

async function tryStampFile(filePath: string): Promise<FileStamp | null> {
  try {
    return await stampFile(filePath);
  } catch {
    return null;
  }
}

async function tryStampFiles(
  paths: readonly string[]
): Promise<FileStamp[] | null> {
  try {
    return await stampFiles(paths);
  } catch {
    return null;
  }
}

async function filesDrifted(files: readonly FileStamp[]): Promise<boolean> {
  for (const file of files) {
    try {
      const metadata = await stat(file.path, { bigint: true });
      if (
        !metadata.isFile() ||
        metadata.size !== file.size ||
        metadata.mtimeNs !== file.mtimeNs
      ) {
        return true;
      }
    } catch {
      return true;
    }
  }
  return false;
}

async function stampFile(filePath: string): Promise<FileStamp> {
  const [stamp] = await stampFiles([filePath]);
  return stamp;
}

async function stampFiles(paths: readonly string[]): Promise<FileStamp[]> {
  const stamps: FileStamp[] = [];
  for (const filePath of paths) {
    try {
      const metadata = await stat(filePath, { bigint: true });
      if (!metadata.isFile()) {
        throw new Error('not a file');
      }
      stamps.push({
        path: filePath,
        size: metadata.size,
        mtimeNs: metadata.mtimeNs,
      });
    } catch (error) {
      throw new KnoloPluginError(
        'IMAGE_UNAVAILABLE',
        `Could not stat ${filePath}: ${
          error instanceof Error ? error.message : 'unknown error'
        }`
      );
    }
  }
  return stamps;
}
