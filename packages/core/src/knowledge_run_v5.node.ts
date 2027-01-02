import {
  closeSync,
  constants as fsConstants,
  fstatSync,
  lstatSync,
  mkdirSync,
  openSync,
  readSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { dirname } from 'node:path';
import { types } from 'node:util';
import { writeFileDurablySync } from './durable_write.node.js';
import {
  V5_MAX_CBOR_DEPTH,
  canonicalCbor,
  type CborValue,
} from './knowledge_image_v5.js';
import {
  checkpointKnowledgeRunV1,
  completeKnowledgeRunV1,
  deserializeKnowledgeRunV1,
  failKnowledgeRunV1,
  ownKnowledgeRunStepV1,
  ownKnowledgeRunV1,
  recordKnowledgeRunToolCallV1,
  recordKnowledgeRunToolResultV1,
  resumeKnowledgeRunV1,
  serializeKnowledgeRunV1,
  startKnowledgeRunV1,
  type KnowledgeRunStateV1,
  type KnowledgeRunV1,
} from './knowledge_run_v5.js';

const MAX_RUN_STORE_BYTES = 64 * 1024 * 1024;
const READ_CHUNK_BYTES = 65536;
const MAX_SNAPSHOT_ARRAY_LEN = 1_000_000;
const MAX_SNAPSHOT_NODES = 100_000;

export class DurableKnowledgeRunStoreV5 {
  private readonly lockPath: string;
  private closed = false;

  private constructor(
    private readonly filePath: string,
    private current: KnowledgeRunV1
  ) {
    this.lockPath = `${filePath}.lock`;
  }

  static open(
    filePath: string,
    initial?: KnowledgeRunV1
  ): DurableKnowledgeRunStoreV5 {
    validateStoreFilePath(filePath, 'V5 durable run store');
    assertNotExistingNonRegularFile(filePath, 'V5 durable run store');
    const lockPath = `${filePath}.lock`;
    mkdirSync(dirname(filePath), { recursive: true });
    acquireLock(lockPath, filePath, 'V5 run store');
    try {
      const bytes = readRegularFileSync(filePath, 'V5 durable run store');
      const run = ownKnowledgeRunV1(deserializeKnowledgeRunV1(bytes));
      return new DurableKnowledgeRunStoreV5(filePath, run);
    } catch (error) {
      if (
        (error as NodeJS.ErrnoException).code !== 'ENOENT' ||
        initial === undefined
      ) {
        releaseLockQuietly(lockPath);
        throw error;
      }
      try {
        const verified = snapshotVerifiedRun(initial);
        const store = new DurableKnowledgeRunStoreV5(filePath, verified);
        store.persist(verified);
        return store;
      } catch (initialError) {
        releaseLockQuietly(lockPath);
        throw initialError;
      }
    }
  }

  snapshot(): KnowledgeRunV1 {
    this.assertOpen();
    return deserializeKnowledgeRunV1(serializeKnowledgeRunV1(this.current));
  }

  get runId(): string {
    this.assertOpen();
    return this.current.runId;
  }
  get runRoot(): string {
    this.assertOpen();
    return this.current.runRoot;
  }

  update(next: KnowledgeRunV1): KnowledgeRunV1 {
    this.assertOpen();
    const verified = snapshotVerifiedRun(next);
    if (
      verified.runId !== this.current.runId ||
      verified.sequence < this.current.sequence ||
      !hasEventPrefix(this.current, verified)
    ) {
      throw new Error(
        'V5 durable run update does not extend the current run journal.'
      );
    }
    return this.commit(verified);
  }

  start(at: number): KnowledgeRunV1 {
    return this.step(startKnowledgeRunV1(this.current, at));
  }
  checkpoint(state: KnowledgeRunStateV1, at: number): KnowledgeRunV1 {
    return this.step(checkpointKnowledgeRunV1(this.current, state, at));
  }
  resume(at: number): KnowledgeRunV1 {
    return this.step(resumeKnowledgeRunV1(this.current, at));
  }
  complete(result: KnowledgeRunStateV1 = {}, at: number): KnowledgeRunV1 {
    return this.step(completeKnowledgeRunV1(this.current, result, at));
  }
  fail(error: string, at: number): KnowledgeRunV1 {
    return this.step(failKnowledgeRunV1(this.current, error, at));
  }
  toolCall(
    event: { callId: string; tool: string; inputDigest: `sha256-${string}` },
    at: number
  ): KnowledgeRunV1 {
    return this.step(recordKnowledgeRunToolCallV1(this.current, event, at));
  }
  toolResult(
    event: {
      callId: string;
      outputDigest: `sha256-${string}`;
      status: 'ok' | 'error';
      errorCode?: string;
    },
    at: number
  ): KnowledgeRunV1 {
    return this.step(recordKnowledgeRunToolResultV1(this.current, event, at));
  }

  close(): void {
    if (this.closed) return;
    this.closed = true;
    rmSync(this.lockPath, { force: true });
  }

  /** `next` is what one of the functions above made from `current`. */
  private step(next: KnowledgeRunV1): KnowledgeRunV1 {
    this.assertOpen();
    return this.commit(ownKnowledgeRunStepV1(this.current, next));
  }

  private commit(run: KnowledgeRunV1): KnowledgeRunV1 {
    const bytes = serializeKnowledgeRunV1(run);
    // Reading the copy to return verifies the whole run before it is written.
    const copy = deserializeKnowledgeRunV1(bytes);
    writeFileDurablySync(this.filePath, bytes);
    this.current = run;
    return copy;
  }

  private persist(run: KnowledgeRunV1): void {
    writeFileDurablySync(this.filePath, serializeKnowledgeRunV1(run));
  }

  private assertOpen(): void {
    if (this.closed) throw new Error('V5 durable run store is closed.');
  }
}

function validateStoreFilePath(filePath: string, label: string): void {
  if (
    typeof filePath !== 'string' ||
    filePath.trim().length === 0 ||
    filePath.includes('\0')
  ) {
    throw new Error(
      `${label} filePath must be a non-empty string without NUL bytes.`
    );
  }
  if (
    filePath.endsWith('/') ||
    filePath.endsWith('\\') ||
    filePath === '.' ||
    filePath === '..' ||
    filePath.endsWith('/.') ||
    filePath.endsWith('\\.') ||
    filePath.endsWith('/..') ||
    filePath.endsWith('\\..')
  ) {
    throw new Error(
      `${label} filePath must name a file rather than a directory path.`
    );
  }
}

function assertNotExistingNonRegularFile(
  filePath: string,
  label: string
): void {
  let stat: ReturnType<typeof lstatSync>;
  try {
    stat = lstatSync(filePath, { bigint: true });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return;
    throw error;
  }
  if (stat.isSymbolicLink() || stat.isDirectory() || !stat.isFile()) {
    throw new Error(`${label} path is not a regular file: ${filePath}.`);
  }
}

function acquireLock(lockPath: string, filePath: string, label: string): void {
  let created = false;
  try {
    const lockFd = openSync(lockPath, 'wx');
    created = true;
    try {
      writeFileSync(lockFd, `${process.pid}\n`, 'utf8');
    } finally {
      closeSync(lockFd);
    }
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'EEXIST') {
      throw new Error(
        `${label} is already locked: ${filePath}. The lock file ${lockPath} names the process that opened the store. Delete it only if that process ended without closing the store.`
      );
    }
    if (created) releaseLockQuietly(lockPath);
    throw error;
  }
}

function releaseLockQuietly(lockPath: string): void {
  try {
    rmSync(lockPath, { force: true });
  } catch {
    // Preserve the original failure.
  }
}

function readRegularFileSync(filePath: string, label: string): Uint8Array {
  const lstat = lstatSync(filePath, { bigint: true });
  if (lstat.isSymbolicLink() || !lstat.isFile()) {
    throw new Error(`${label} path is not a regular file: ${filePath}.`);
  }
  const flags =
    fsConstants.O_RDONLY |
    (fsConstants.O_NONBLOCK ?? 0) |
    (fsConstants.O_NOFOLLOW ?? 0);
  let fd: number;
  try {
    fd = openSync(filePath, flags);
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    if (code === 'ELOOP' || code === 'EISDIR') {
      throw new Error(`${label} path is not a regular file: ${filePath}.`);
    }
    throw error;
  }
  try {
    const stat = fstatSync(fd, { bigint: true });
    if (!stat.isFile()) {
      throw new Error(`${label} path is not a regular file: ${filePath}.`);
    }
    const sameDev =
      lstat.dev === 0n || stat.dev === 0n || lstat.dev === stat.dev;
    if (
      !sameDev ||
      (lstat.ino !== 0n && stat.ino !== 0n && lstat.ino !== stat.ino)
    ) {
      throw new Error(`${label} path changed during open: ${filePath}.`);
    }
    if (stat.size > BigInt(MAX_RUN_STORE_BYTES)) {
      throw new Error(`${label} exceeds ${MAX_RUN_STORE_BYTES} bytes.`);
    }
    const chunks: Uint8Array[] = [];
    let total = 0;
    const scratch = new Uint8Array(READ_CHUNK_BYTES);
    while (true) {
      const remaining = MAX_RUN_STORE_BYTES + 1 - total;
      const toRead = Math.min(remaining, scratch.byteLength);
      const bytesRead = readSync(fd, scratch, 0, toRead, null);
      if (bytesRead <= 0) break;
      total += bytesRead;
      if (total > MAX_RUN_STORE_BYTES) {
        throw new Error(`${label} exceeds ${MAX_RUN_STORE_BYTES} bytes.`);
      }
      const owned = new Uint8Array(bytesRead);
      owned.set(scratch.subarray(0, bytesRead));
      chunks.push(owned);
    }
    const out = new Uint8Array(total);
    let offset = 0;
    for (const chunk of chunks) {
      out.set(chunk, offset);
      offset += chunk.byteLength;
    }
    return out;
  } finally {
    closeSync(fd);
  }
}

const HAS_OWN = Object.prototype.hasOwnProperty;
const OBJ_GET_PROTOTYPE_OF = Object.getPrototypeOf;
const OBJ_KEYS = Object.keys;
const OBJ_TO_STRING = Object.prototype.toString;
const OBJ_DEFINE_PROPERTY = Object.defineProperty;
const ARRAY_IS_ARRAY = Array.isArray;
const REFLECT_APPLY = Reflect.apply;
const WEAK_REF_DEREF =
  typeof WeakRef === 'function' ? WeakRef.prototype.deref : undefined;
const FINALIZATION_REGISTRY_UNREGISTER =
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
const WEAK_PROBE: object = {};
const WELL_KNOWN_SYMBOLS: ReadonlySet<symbol> = new Set(
  Object.getOwnPropertyNames(Symbol)
    .map((key) => (Symbol as unknown as Record<string, unknown>)[key])
    .filter((value): value is symbol => typeof value === 'symbol')
);
const DOM_EXCEPTION_GETTER: (() => unknown) | undefined = (() => {
  if (typeof DOMException !== 'function' || !DOMException.prototype) {
    return undefined;
  }
  for (const prop of ['name', 'message', 'code'] as const) {
    const getter = Object.getOwnPropertyDescriptor(
      DOMException.prototype,
      prop
    )?.get;
    if (typeof getter !== 'function') continue;
    try {
      let threwPlain = false;
      try {
        REFLECT_APPLY(getter, {}, []);
      } catch {
        threwPlain = true;
      }
      if (!threwPlain) continue;

      let threwFake = false;
      try {
        REFLECT_APPLY(getter, { name: 'x', message: 'y', code: 1 }, []);
      } catch {
        threwFake = true;
      }
      if (!threwFake) continue;

      REFLECT_APPLY(
        getter,
        Object.setPrototypeOf(new DOMException(''), null),
        []
      );
      REFLECT_APPLY(
        getter,
        Object.setPrototypeOf(new DOMException(''), Object.prototype),
        []
      );
      return getter;
    } catch {
      // Probe failed for this getter; try next.
    }
  }
  return undefined;
})();
const DOM_EXCEPTION_BRAND_SYMBOLS: readonly symbol[] = (() => {
  if (typeof DOMException !== 'function') return [];
  try {
    return Object.getOwnPropertySymbols(new DOMException('')).filter(
      (sym) => !WELL_KNOWN_SYMBOLS.has(sym)
    );
  } catch {
    return [];
  }
})();

function hasExoticBrand(value: object): boolean {
  try {
    if (ArrayBuffer.isView(value)) return true;
    if (
      types.isNativeError(value) ||
      types.isPromise(value) ||
      types.isDate(value) ||
      types.isRegExp(value) ||
      types.isMap(value) ||
      types.isSet(value) ||
      types.isWeakMap(value) ||
      types.isWeakSet(value) ||
      types.isAnyArrayBuffer(value) ||
      types.isArrayBufferView(value) ||
      types.isBoxedPrimitive(value) ||
      types.isArgumentsObject(value) ||
      types.isGeneratorObject(value) ||
      types.isAsyncFunction(value) ||
      types.isMapIterator(value) ||
      types.isSetIterator(value) ||
      types.isModuleNamespaceObject(value) ||
      types.isExternal(value) ||
      types.isCryptoKey(value) ||
      types.isKeyObject(value)
    ) {
      return true;
    }
    if (value instanceof Error) return true;
    if (REFLECT_APPLY(HAS_OWN, value, [Symbol.toStringTag])) return true;
    if (REFLECT_APPLY(OBJ_TO_STRING, value, []) !== '[object Object]') {
      return true;
    }
  } catch {
    return true;
  }
  if (WEAK_REF_DEREF) {
    try {
      REFLECT_APPLY(WEAK_REF_DEREF, value, []);
      return true;
    } catch {
      /* not WeakRef */
    }
  }
  if (FINALIZATION_REGISTRY_UNREGISTER) {
    try {
      REFLECT_APPLY(FINALIZATION_REGISTRY_UNREGISTER, value, [WEAK_PROBE]);
      return true;
    } catch {
      /* not FinalizationRegistry */
    }
  }
  if (URL_HREF) {
    try {
      REFLECT_APPLY(URL_HREF, value, []);
      return true;
    } catch {
      /* not URL */
    }
  }
  if (URL_SEARCH_PARAMS_HAS) {
    try {
      REFLECT_APPLY(URL_SEARCH_PARAMS_HAS, value, ['']);
      return true;
    } catch {
      /* not URLSearchParams */
    }
  }
  if (DOM_EXCEPTION_GETTER) {
    try {
      REFLECT_APPLY(DOM_EXCEPTION_GETTER, value, []);
      return true;
    } catch {
      /* not DOMException */
    }
  }
  if (DOM_EXCEPTION_BRAND_SYMBOLS.length > 0) {
    try {
      for (const sym of DOM_EXCEPTION_BRAND_SYMBOLS) {
        if (REFLECT_APPLY(HAS_OWN, value, [sym])) return true;
      }
    } catch {
      return true;
    }
  }
  return false;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object') return false;
  try {
    if (ARRAY_IS_ARRAY(value) || ArrayBuffer.isView(value)) return false;
    const proto = OBJ_GET_PROTOTYPE_OF(value);
    if (proto !== Object.prototype && proto !== null) return false;
    return !hasExoticBrand(value);
  } catch {
    return false;
  }
}

const typedArrayPrototype = Object.getPrototypeOf(Uint8Array.prototype);
const typedArrayBufferGetter = Object.getOwnPropertyDescriptor(
  typedArrayPrototype,
  'buffer'
)?.get;
const typedArrayByteOffsetGetter = Object.getOwnPropertyDescriptor(
  typedArrayPrototype,
  'byteOffset'
)?.get;
const typedArrayByteLengthGetter = Object.getOwnPropertyDescriptor(
  typedArrayPrototype,
  'byteLength'
)?.get;
const arrayBufferSlice = ArrayBuffer.prototype.slice;

const typedArrayCopyWithin = typedArrayPrototype.copyWithin;

function copyUint8ArrayViaSlots(value: Uint8Array): Uint8Array {
  if (typeof typedArrayCopyWithin === 'function') {
    REFLECT_APPLY(typedArrayCopyWithin, value, [0, 0, 0]);
  }
  const buffer = typedArrayBufferGetter
    ? (REFLECT_APPLY(typedArrayBufferGetter, value, []) as ArrayBufferLike)
    : value.buffer;
  if (types.isArrayBuffer(buffer)) {
    REFLECT_APPLY(arrayBufferSlice, buffer, [0, 0]);
  } else if (!types.isSharedArrayBuffer(buffer)) {
    throw new Error('Malformed V5 durable run.');
  }
  const byteOffset = typedArrayByteOffsetGetter
    ? Number(REFLECT_APPLY(typedArrayByteOffsetGetter, value, []))
    : value.byteOffset;
  const byteLength = typedArrayByteLengthGetter
    ? Number(REFLECT_APPLY(typedArrayByteLengthGetter, value, []))
    : value.byteLength;
  const view = new Uint8Array(buffer, byteOffset, byteLength);
  const copy = new Uint8Array(byteLength);
  copy.set(view);
  return copy;
}

function snapshotValue(
  value: unknown,
  depth: number,
  active: Set<object>,
  budget: { count: number }
): unknown {
  if (
    value === null ||
    value === undefined ||
    typeof value === 'boolean' ||
    typeof value === 'bigint' ||
    typeof value === 'string'
  ) {
    return value;
  }
  if (typeof value === 'number') {
    if (!Number.isFinite(value) || Object.is(value, -0)) {
      throw new Error('Malformed V5 durable run.');
    }
    return value;
  }
  if (typeof value !== 'object') {
    throw new Error('Malformed V5 durable run.');
  }
  try {
    if (types.isUint8Array(value)) {
      return copyUint8ArrayViaSlots(value);
    }
  } catch {
    throw new Error('Malformed V5 durable run.');
  }
  if (depth > V5_MAX_CBOR_DEPTH + 8) {
    throw new Error('Malformed V5 durable run.');
  }
  budget.count += 1;
  if (budget.count > MAX_SNAPSHOT_NODES) {
    throw new Error('Malformed V5 durable run.');
  }
  if (active.has(value)) {
    throw new Error('Malformed V5 durable run.');
  }
  active.add(value);
  try {
    let isArr: boolean;
    try {
      isArr = ARRAY_IS_ARRAY(value);
    } catch {
      throw new Error('Malformed V5 durable run.');
    }
    if (isArr) {
      let len: unknown;
      try {
        len = (value as unknown[]).length;
      } catch {
        throw new Error('Malformed V5 durable run.');
      }
      if (
        typeof len !== 'number' ||
        !Number.isSafeInteger(len) ||
        Object.is(len, -0) ||
        len < 0 ||
        len > MAX_SNAPSHOT_ARRAY_LEN
      ) {
        throw new Error('Malformed V5 durable run.');
      }
      if (len > 0) {
        let hasEdge: boolean;
        try {
          hasEdge =
            REFLECT_APPLY(HAS_OWN, value, [0]) &&
            REFLECT_APPLY(HAS_OWN, value, [len - 1]);
        } catch {
          throw new Error('Malformed V5 durable run.');
        }
        if (!hasEdge) {
          throw new Error('Malformed V5 durable run.');
        }
      }
      const copy: unknown[] = [];
      for (let i = 0; i < len; i += 1) {
        let elem: unknown;
        try {
          if (!REFLECT_APPLY(HAS_OWN, value, [i])) {
            throw new Error('Malformed V5 durable run.');
          }
          elem = (value as unknown[])[i];
        } catch {
          throw new Error('Malformed V5 durable run.');
        }
        copy.push(snapshotValue(elem, depth + 1, active, budget));
      }
      let endLen: unknown;
      try {
        endLen = (value as unknown[]).length;
      } catch {
        throw new Error('Malformed V5 durable run.');
      }
      if (!Object.is(endLen, len)) {
        throw new Error('Malformed V5 durable run.');
      }
      return copy;
    }
    if (!isPlainObject(value)) {
      throw new Error('Malformed V5 durable run.');
    }
    let keys: string[];
    try {
      keys = OBJ_KEYS(value);
    } catch {
      throw new Error('Malformed V5 durable run.');
    }
    const copy: Record<string, unknown> = {};
    for (const key of keys) {
      let propVal: unknown;
      try {
        if (!REFLECT_APPLY(HAS_OWN, value, [key])) {
          throw new Error('Malformed V5 durable run.');
        }
        propVal = value[key];
      } catch {
        throw new Error('Malformed V5 durable run.');
      }
      OBJ_DEFINE_PROPERTY(copy, key, {
        value: snapshotValue(propVal, depth + 1, active, budget),
        enumerable: true,
        writable: true,
        configurable: true,
      });
    }
    return copy;
  } finally {
    active.delete(value);
  }
}

function snapshotVerifiedRun(input: unknown): KnowledgeRunV1 {
  if (!isPlainObject(input)) {
    throw new Error('Malformed V5 durable run.');
  }
  const snapped = snapshotValue(input, 0, new Set<object>(), {
    count: 0,
  }) as KnowledgeRunV1;
  return ownKnowledgeRunV1(
    deserializeKnowledgeRunV1(serializeKnowledgeRunV1(snapped))
  );
}

function hasEventPrefix(
  current: KnowledgeRunV1,
  next: KnowledgeRunV1
): boolean {
  return current.events.every((event, index) =>
    bytesEqual(
      canonicalCbor(event as unknown as CborValue),
      canonicalCbor(next.events[index] as unknown as CborValue)
    )
  );
}

function bytesEqual(left: Uint8Array, right: Uint8Array): boolean {
  return (
    left.length === right.length &&
    left.every((byte, index) => byte === right[index])
  );
}
