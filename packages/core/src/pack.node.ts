import { fileURLToPath } from 'node:url';
import { mountPackFromBuffer } from './pack.runtime.js';
import type { MountOptions, Pack } from './pack.runtime.js';
export { hasSemantic } from './pack.runtime.js';
export type { MountOptions, PackMeta, Pack } from './pack.runtime.js';

const CONTROL_CHAR_RE = /[\u0000-\u001f\u007f]/;
const BLOCKED_URL_PROTOCOLS = new Set([
  'javascript:',
  'data:',
  'blob:',
  'about:',
  'vbscript:',
  'file:',
  'ftp:',
  'ftps:',
  'ws:',
  'wss:',
  'gopher:',
  'mailto:',
]);

const TYPED_ARRAY_PROTO = Object.getPrototypeOf(Uint8Array.prototype);
const TYPED_ARRAY_TAG_GETTER = Object.getOwnPropertyDescriptor(
  TYPED_ARRAY_PROTO,
  Symbol.toStringTag
)?.get;
const TYPED_ARRAY_BUFFER_GETTER = Object.getOwnPropertyDescriptor(
  TYPED_ARRAY_PROTO,
  'buffer'
)?.get;
const TYPED_ARRAY_BYTE_OFFSET_GETTER = Object.getOwnPropertyDescriptor(
  TYPED_ARRAY_PROTO,
  'byteOffset'
)?.get;
const TYPED_ARRAY_BYTE_LENGTH_GETTER = Object.getOwnPropertyDescriptor(
  TYPED_ARRAY_PROTO,
  'byteLength'
)?.get;
const ARRAY_BUFFER_BYTE_LENGTH_GETTER = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'byteLength'
)?.get;
const ARRAY_BUFFER_DETACHED_GETTER = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'detached'
)?.get;
const SHARED_ARRAY_BUFFER_BYTE_LENGTH_GETTER =
  typeof SharedArrayBuffer !== 'undefined'
    ? Object.getOwnPropertyDescriptor(SharedArrayBuffer.prototype, 'byteLength')
        ?.get
    : undefined;

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object') return false;
  try {
    if (Array.isArray(value)) return false;
    const proto = Object.getPrototypeOf(value);
    return proto === Object.prototype || proto === null;
  } catch {
    return false;
  }
}

function isDetachedArrayBuffer(buffer: unknown): boolean {
  if (!buffer || typeof buffer !== 'object') return false;
  if (ARRAY_BUFFER_DETACHED_GETTER) {
    try {
      if (ARRAY_BUFFER_DETACHED_GETTER.call(buffer) === true) {
        return true;
      }
    } catch {
      return false;
    }
  }
  try {
    new DataView(buffer as ArrayBufferLike);
    return false;
  } catch {
    return true;
  }
}

function isUint8ArrayLike(value: unknown): value is Uint8Array {
  if (!value || typeof value !== 'object') return false;
  if (!ArrayBuffer.isView(value) || !TYPED_ARRAY_TAG_GETTER) return false;
  try {
    return TYPED_ARRAY_TAG_GETTER.call(value) === 'Uint8Array';
  } catch {
    return false;
  }
}

function isArrayBufferLike(value: unknown): value is ArrayBuffer {
  if (!value || typeof value !== 'object' || !ARRAY_BUFFER_BYTE_LENGTH_GETTER) {
    return false;
  }
  try {
    ARRAY_BUFFER_BYTE_LENGTH_GETTER.call(value);
    return true;
  } catch {
    return false;
  }
}

function isSharedArrayBufferLike(value: unknown): value is SharedArrayBuffer {
  if (
    !value ||
    typeof value !== 'object' ||
    typeof SharedArrayBuffer === 'undefined' ||
    !SHARED_ARRAY_BUFFER_BYTE_LENGTH_GETTER
  ) {
    return false;
  }
  try {
    SHARED_ARRAY_BUFFER_BYTE_LENGTH_GETTER.call(value);
    return true;
  } catch {
    return false;
  }
}

function copyBinaryToArrayBuffer(src: unknown): ArrayBuffer {
  if (isUint8ArrayLike(src)) {
    const backing = TYPED_ARRAY_BUFFER_GETTER
      ? (TYPED_ARRAY_BUFFER_GETTER.call(src) as ArrayBufferLike)
      : src.buffer;
    if (isDetachedArrayBuffer(backing)) {
      throw new TypeError('mountPack src buffer is detached.');
    }
    const byteOffset = TYPED_ARRAY_BYTE_OFFSET_GETTER
      ? Number(TYPED_ARRAY_BYTE_OFFSET_GETTER.call(src))
      : src.byteOffset;
    const byteLength = TYPED_ARRAY_BYTE_LENGTH_GETTER
      ? Number(TYPED_ARRAY_BYTE_LENGTH_GETTER.call(src))
      : src.byteLength;
    const copy = new Uint8Array(byteLength);
    copy.set(new Uint8Array(backing, byteOffset, byteLength));
    return copy.buffer;
  }
  if (isArrayBufferLike(src)) {
    if (isDetachedArrayBuffer(src)) {
      throw new TypeError('mountPack src buffer is detached.');
    }
    const view = new Uint8Array(src);
    const copy = new Uint8Array(view.byteLength);
    copy.set(view);
    return copy.buffer;
  }
  if (isSharedArrayBufferLike(src)) {
    const view = new Uint8Array(src);
    const copy = new Uint8Array(view.byteLength);
    copy.set(view);
    return copy.buffer;
  }
  throw new TypeError(
    'mountPack src must be a string, Uint8Array, or ArrayBuffer.'
  );
}

export async function mountPack(opts: MountOptions): Promise<Pack> {
  if (
    !isPlainObject(opts) ||
    !Object.prototype.hasOwnProperty.call(opts, 'src')
  ) {
    throw new TypeError('mountPack options must be a plain object with src.');
  }
  const src = opts.src;
  const buf = await resolveToBuffer(src);
  return withPackSource(src, () => mountPackFromBuffer(buf));
}

async function resolveToBuffer(src: MountOptions['src']): Promise<ArrayBuffer> {
  if (typeof src === 'string') {
    if (!src.trim() || src.includes('\0')) {
      throw new Error(
        'mountPack src path or URL must be a non-empty string without NUL bytes.'
      );
    }
    const trimmed = src.trim();
    const trimmedIsFileURL = /^file:\//i.test(trimmed);
    if (trimmed !== src && (trimmedIsFileURL || !isLikelyLocalPath(trimmed))) {
      throw new Error('Invalid mountPack URL.');
    }
    const isFileURL = /^file:\//i.test(src);
    if (isFileURL && /%00/i.test(src)) {
      throw new Error(
        'mountPack src path or URL must be a non-empty string without NUL bytes.'
      );
    }
    if (isFileURL || isLikelyLocalPath(src)) {
      const { readFile } = await import('node:fs/promises');
      let filePath: string;
      if (isFileURL) {
        if (CONTROL_CHAR_RE.test(src)) {
          throw new Error('Invalid mountPack URL.');
        }
        let parsedFileUrl: URL;
        try {
          parsedFileUrl = new URL(src);
        } catch {
          throw new Error('Invalid mountPack URL.');
        }
        if (parsedFileUrl.username || parsedFileUrl.password) {
          throw new Error(
            'mountPack URL must not include embedded credentials.'
          );
        }
        const host = parsedFileUrl.hostname.toLowerCase();
        if (host !== '' && host !== 'localhost') {
          throw new Error('mountPack file URL must reference the local host.');
        }
        filePath = fileURLToPath(parsedFileUrl);
      } else {
        filePath = src;
      }
      if (filePath.includes('\0')) {
        throw new Error(
          'mountPack src path or URL must be a non-empty string without NUL bytes.'
        );
      }
      const data = await withPackSource(src, () => readFile(filePath));
      return data.buffer.slice(
        data.byteOffset,
        data.byteOffset + data.byteLength
      );
    }
    if (CONTROL_CHAR_RE.test(src)) {
      throw new Error(`Invalid mountPack URL: ${src}`);
    }
    let parsed: URL;
    try {
      parsed = new URL(src);
    } catch {
      throw new Error(`Invalid mountPack URL: ${src}`);
    }
    if (BLOCKED_URL_PROTOCOLS.has(parsed.protocol)) {
      throw new Error(`Unsupported mountPack URL protocol: ${parsed.protocol}`);
    }
    if (parsed.username || parsed.password) {
      throw new Error('mountPack URL must not include embedded credentials.');
    }
    const res = await withPackSource(src, () => fetch(src));
    if (!res.ok) {
      const status = res.statusText
        ? `${res.status} ${res.statusText}`
        : String(res.status);
      throw new Error(
        `Failed to fetch pack: HTTP ${status}. The address is ${packSourceName(src)}.`
      );
    }
    return copyBinaryToArrayBuffer(
      await withPackSource(src, () => res.arrayBuffer())
    );
  }
  return copyBinaryToArrayBuffer(src);
}

function isLikelyLocalPath(value: string): boolean {
  if (
    value.startsWith('./') ||
    value.startsWith('../') ||
    value.startsWith('/') ||
    value.startsWith('~')
  )
    return true;
  if (/^[A-Za-z]:(?!\/\/)/.test(value)) return true;
  if (/^[A-Za-z][A-Za-z\d+.-]*:/.test(value)) return false;
  return true;
}

/**
 * Runs one step of opening a pack. An app often has several packs, and neither
 * the decoder nor `fetch` says which one it was working on, so an error of the
 * step also names the file or the address.
 */
async function withPackSource<T>(
  src: MountOptions['src'],
  step: () => T | Promise<T>
): Promise<T> {
  try {
    return await step();
  } catch (error) {
    throw typeof src === 'string' ? packSourceError(error, src) : error;
  }
}

function packSourceError(error: unknown, src: string): unknown {
  try {
    if (!(error instanceof Error)) return error;
    const { code, path } = error as NodeJS.ErrnoException;
    // An error about a file that cannot be opened names the file already.
    if (typeof path === 'string') return error;
    const named = new Error(
      `${error.message.replace(/\.?$/, '.')} The pack could not be opened from ${packSourceName(src)}.`
    );
    Object.defineProperty(named, 'cause', { configurable: true, value: error });
    return typeof code === 'string' ? Object.assign(named, { code }) : named;
  } catch {
    return error;
  }
}

/** The path as it was given, or the address without its query and hash. */
function packSourceName(src: string): string {
  if (isLikelyLocalPath(src)) return src;
  if (/^file:\//i.test(src)) return src.replace(/[?#].*$/s, '');
  const url = new URL(src);
  url.username = '';
  url.password = '';
  url.search = '';
  url.hash = '';
  return url.href;
}
