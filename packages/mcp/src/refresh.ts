import { stat } from 'node:fs/promises';
import { types } from 'node:util';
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
const OBJ_GET_PROTO = Object.getPrototypeOf;
const OBJ_KEYS = Object.keys;
const IS_ARRAY = Array.isArray;
const REFLECT_APPLY = Reflect.apply;
const WEAKREF_DEREF =
  typeof WeakRef === 'function' ? WeakRef.prototype.deref : undefined;
const FINALIZATION_UNREGISTER =
  typeof FinalizationRegistry === 'function'
    ? FinalizationRegistry.prototype.unregister
    : undefined;
const URL_HREF =
  typeof URL === 'function'
    ? Object.getOwnPropertyDescriptor(URL.prototype, 'href')?.get
    : undefined;
const URL_SEARCH_PARAMS_HAS =
  typeof URLSearchParams === 'function'
    ? URLSearchParams.prototype.has
    : undefined;
const SENTINEL_OBJ: object = {};
type DomExceptionCtor = {
  new (message?: string): object;
  readonly prototype: object;
};
const WELL_KNOWN_SYMBOLS: ReadonlySet<symbol> = new Set(
  Object.getOwnPropertyNames(Symbol)
    .map((key) => (Symbol as unknown as Record<string, unknown>)[key])
    .filter((sym): sym is symbol => typeof sym === 'symbol')
);
const DOM_EXCEPTION_CTOR = (globalThis as { DOMException?: DomExceptionCtor })
  .DOMException;
const DOM_EXCEPTION_GETTER: (() => unknown) | undefined = (() => {
  if (typeof DOM_EXCEPTION_CTOR !== 'function') return undefined;
  let probeObj: object;
  try {
    probeObj = Object.setPrototypeOf(
      new DOM_EXCEPTION_CTOR(''),
      null
    ) as object;
  } catch {
    return undefined;
  }
  for (const prop of ['name', 'message', 'code'] as const) {
    const getter = Object.getOwnPropertyDescriptor(
      DOM_EXCEPTION_CTOR.prototype,
      prop
    )?.get;
    if (typeof getter !== 'function') continue;
    let threwOnPlain = false;
    try {
      REFLECT_APPLY(getter, {}, []);
    } catch {
      threwOnPlain = true;
    }
    if (!threwOnPlain) continue;
    try {
      REFLECT_APPLY(getter, probeObj, []);
      return getter;
    } catch {
      // try next property
    }
  }
  return undefined;
})();
const DOM_EXCEPTION_BRAND_SYMBOLS: readonly symbol[] = (() => {
  if (typeof DOM_EXCEPTION_CTOR !== 'function') return [];
  try {
    return Object.getOwnPropertySymbols(new DOM_EXCEPTION_CTOR('')).filter(
      (sym) => !WELL_KNOWN_SYMBOLS.has(sym)
    );
  } catch {
    return [];
  }
})();

function isArraySafe(value: unknown): value is unknown[] {
  try {
    return IS_ARRAY(value);
  } catch {
    return false;
  }
}

function hasExoticBrand(value: object): boolean {
  if (
    types.isNativeError(value) ||
    types.isDate(value) ||
    types.isMap(value) ||
    types.isSet(value) ||
    types.isRegExp(value) ||
    types.isPromise(value) ||
    types.isWeakMap(value) ||
    types.isWeakSet(value) ||
    types.isBoxedPrimitive(value) ||
    types.isArrayBuffer(value) ||
    types.isSharedArrayBuffer(value) ||
    types.isDataView(value) ||
    types.isTypedArray(value) ||
    types.isArgumentsObject(value) ||
    types.isGeneratorObject(value) ||
    types.isMapIterator(value) ||
    types.isSetIterator(value) ||
    types.isModuleNamespaceObject(value)
  ) {
    return true;
  }
  if (WEAKREF_DEREF) {
    try {
      REFLECT_APPLY(WEAKREF_DEREF, value, []);
      return true;
    } catch {
      // not a WeakRef
    }
  }
  if (FINALIZATION_UNREGISTER) {
    try {
      REFLECT_APPLY(FINALIZATION_UNREGISTER, value, [SENTINEL_OBJ]);
      return true;
    } catch {
      // not a FinalizationRegistry
    }
  }
  if (URL_HREF) {
    try {
      REFLECT_APPLY(URL_HREF, value, []);
      return true;
    } catch {
      // not a URL
    }
  }
  if (URL_SEARCH_PARAMS_HAS) {
    try {
      REFLECT_APPLY(URL_SEARCH_PARAMS_HAS, value, ['k']);
      return true;
    } catch {
      // not a URLSearchParams
    }
  }
  if (DOM_EXCEPTION_GETTER) {
    try {
      REFLECT_APPLY(DOM_EXCEPTION_GETTER, value, []);
      return true;
    } catch {
      // not a DOMException
    }
  }
  for (let i = 0; i < DOM_EXCEPTION_BRAND_SYMBOLS.length; i += 1) {
    try {
      if (REFLECT_APPLY(HAS_OWN, value, [DOM_EXCEPTION_BRAND_SYMBOLS[i]])) {
        return true;
      }
    } catch {
      return true;
    }
  }
  return false;
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object') return false;
  try {
    if (IS_ARRAY(value)) return false;
    if (hasExoticBrand(value)) return false;
    const proto = OBJ_GET_PROTO(value);
    if (proto !== Object.prototype && proto !== null) return false;
    if (REFLECT_APPLY(HAS_OWN, value, [Symbol.toStringTag])) return false;
    if (REFLECT_APPLY(OBJ_TO_STRING, value, []) !== '[object Object]') {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

function ownField(
  record: Record<string, unknown>,
  key: string,
  label: string
): unknown {
  try {
    return REFLECT_APPLY(HAS_OWN, record, [key]) ? record[key] : undefined;
  } catch {
    throw new KnoloPluginError(
      'IMAGE_INVALID',
      `${label} could not be read safely.`
    );
  }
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

function snapshotDenseArray(value: unknown, label: string): unknown[] {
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
  const out: unknown[] = [];
  for (let i = 0; i < len; i += 1) {
    let present: boolean;
    let entry: unknown;
    try {
      present = Boolean(REFLECT_APPLY(HAS_OWN, value, [i]));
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
    out.push(entry);
  }
  let endLen: number;
  try {
    endLen = value.length;
  } catch {
    throw new KnoloPluginError('IMAGE_INVALID', `${label} must be an array.`);
  }
  if (!Object.is(endLen, len)) {
    throw new KnoloPluginError(
      'IMAGE_INVALID',
      `${label} length changed during validation.`
    );
  }
  return out;
}

function snapshotStringArray(value: unknown, label: string): string[] {
  const raw = snapshotDenseArray(value, label);
  const out: string[] = [];
  for (let i = 0; i < raw.length; i += 1) {
    out.push(assertNonEmptyPath(raw[i], label));
  }
  return out;
}

function snapshotPluginConfig(value: unknown): {
  config: KnoloPluginConfig;
  policyPaths: string[];
} {
  if (!isPlainRecord(value)) {
    throw new KnoloPluginError(
      'IMAGE_INVALID',
      'pluginConfig must be a plain object with mounts.'
    );
  }
  let keys: string[];
  try {
    keys = OBJ_KEYS(value);
  } catch {
    throw new KnoloPluginError(
      'IMAGE_INVALID',
      'pluginConfig must be a plain object with mounts.'
    );
  }
  const copy: Record<string, unknown> = {};
  let rawMounts: unknown = undefined;
  let hasMounts = false;
  for (let i = 0; i < keys.length; i += 1) {
    const key = keys[i];
    const entry = ownField(value, key, `pluginConfig.${key}`);
    if (key === 'mounts') {
      rawMounts = entry;
      hasMounts = true;
    }
    Object.defineProperty(copy, key, {
      value: entry,
      writable: true,
      enumerable: true,
      configurable: true,
    });
  }
  if (!hasMounts) {
    rawMounts = ownField(value, 'mounts', 'pluginConfig.mounts');
  }
  const mounts = snapshotDenseArray(rawMounts, 'pluginConfig.mounts');
  const initialPolicies: string[] = [];
  for (let i = 0; i < mounts.length; i += 1) {
    const mount = mounts[i];
    if (!isPlainRecord(mount)) {
      throw new KnoloPluginError(
        'IMAGE_INVALID',
        'pluginConfig.mounts entries must be plain objects.'
      );
    }
    initialPolicies.push(
      assertNonEmptyPath(
        ownField(mount, 'policyPath', 'pluginConfig.mounts[].policyPath'),
        'pluginConfig.mounts[].policyPath'
      )
    );
  }
  copy.mounts = mounts;
  return {
    config: copy as unknown as KnoloPluginConfig,
    policyPaths: uniquePaths(initialPolicies),
  };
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
    ownField(options, 'configPath', 'configPath'),
    'configPath'
  );
  const agentId = assertNonEmptyPath(
    ownField(options, 'agentId', 'agentId'),
    'agentId'
  );
  const loadConfig = ownField(options, 'loadConfig', 'loadConfig');
  if (typeof loadConfig !== 'function') {
    throw new KnoloPluginError(
      'IMAGE_INVALID',
      'loadConfig must be a function.'
    );
  }
  const service = ownField(options, 'service', 'service') as
    KnoloOpenClawService | undefined;
  let mountedFilesFn: unknown;
  let reloadFn: unknown;
  try {
    mountedFilesFn =
      service && typeof service === 'object' ? service.mountedFiles : undefined;
    reloadFn =
      service && typeof service === 'object' ? service.reload : undefined;
  } catch {
    throw new KnoloPluginError(
      'IMAGE_INVALID',
      'service must provide mountedFiles and reload.'
    );
  }
  if (typeof mountedFilesFn !== 'function' || typeof reloadFn !== 'function') {
    throw new KnoloPluginError(
      'IMAGE_INVALID',
      'service must provide mountedFiles and reload.'
    );
  }
  const graphs = ownField(options, 'graphs', 'graphs');
  if (!types.isMap(graphs)) {
    throw new KnoloPluginError('IMAGE_INVALID', 'graphs must be a Map.');
  }
  const pluginSnap = snapshotPluginConfig(
    ownField(options, 'pluginConfig', 'pluginConfig')
  );
  const initialGraphPaths = snapshotStringArray(
    ownField(options, 'graphPaths', 'graphPaths'),
    'graphPaths'
  );

  // Stamps move only after the new files match the pins in the config.
  // A rejected reload leaves the previous image loaded and unserved.
  let loaded: LoadedFiles = {
    config: await stampFile(configPath),
    images: REFLECT_APPLY(
      mountedFilesFn as () => readonly FileStamp[],
      service,
      []
    ),
    policies: await stampFiles(pluginSnap.policyPaths),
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
      ...pluginSnap.config,
      mounts: next.mounts,
      maxImageBytes: next.maxImageBytes,
      maxExcerptBytes: next.maxExcerptBytes,
      maxQueryBytes: next.maxQueryBytes,
      maxAuditRecords: next.maxAuditRecords,
      maxAuditBytes: next.maxAuditBytes,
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
    await REFLECT_APPLY(
      reloadFn as (cfg: KnoloPluginConfig) => Promise<void>,
      service,
      [reloaded]
    );
    // Keep pinned graphs synchronized with the reloaded service even if a
    // post-reload fallback stat throws.
    (graphs as Map<string, PinnedKarGraph>).clear();
    for (const [id, graph] of pinned) {
      (graphs as Map<string, PinnedKarGraph>).set(id, graph);
    }
    const images = REFLECT_APPLY(
      mountedFilesFn as () => readonly FileStamp[],
      service,
      []
    );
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
