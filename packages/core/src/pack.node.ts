import { constants as fsConstants } from 'node:fs';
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
  'ws:',
  'wss:',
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
const TYPED_ARRAY_BYTE_LENGTH_GETTER = Object.getOwnPropertyDescriptor(
  TYPED_ARRAY_PROTO,
  'byteLength'
)?.get;
const ARRAY_BUFFER_BYTE_LENGTH_GETTER = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'byteLength'
)?.get;
const SHARED_ARRAY_BUFFER_BYTE_LENGTH_GETTER =
  typeof SharedArrayBuffer !== 'undefined'
    ? Object.getOwnPropertyDescriptor(SharedArrayBuffer.prototype, 'byteLength')
        ?.get
    : undefined;

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function isDetachedArrayBuffer(buffer: unknown): boolean {
  if (!buffer || typeof buffer !== 'object') return false;
  try {
    new DataView(buffer as ArrayBufferLike);
    return false;
  } catch {
    return true;
  }
}

function isUint8ArrayLike(value: unknown): value is Uint8Array {
  if (!value || typeof value !== 'object') return false;
  if (value instanceof Uint8Array) return true;
  if (!ArrayBuffer.isView(value) || !TYPED_ARRAY_TAG_GETTER) return false;
  try {
    return TYPED_ARRAY_TAG_GETTER.call(value) === 'Uint8Array';
  } catch {
    return false;
  }
}

function isArrayBufferLike(value: unknown): value is ArrayBuffer {
  if (!value || typeof value !== 'object') return false;
  if (value instanceof ArrayBuffer) return true;
  if (!ARRAY_BUFFER_BYTE_LENGTH_GETTER) return false;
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
    typeof SharedArrayBuffer === 'undefined'
  ) {
    return false;
  }
  if (value instanceof SharedArrayBuffer) return true;
  if (!SHARED_ARRAY_BUFFER_BYTE_LENGTH_GETTER) return false;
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
      ? TYPED_ARRAY_BUFFER_GETTER.call(src)
      : src.buffer;
    if (isDetachedArrayBuffer(backing)) {
      throw new TypeError('mountPack src buffer is detached.');
    }
    const byteLength = TYPED_ARRAY_BYTE_LENGTH_GETTER
      ? Number(TYPED_ARRAY_BYTE_LENGTH_GETTER.call(src))
      : src.byteLength;
    const copy = new Uint8Array(byteLength);
    copy.set(src);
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
  const buf = await resolveToBuffer(opts.src);
  return mountPackFromBuffer(buf);
}

async function resolveToBuffer(src: MountOptions['src']): Promise<ArrayBuffer> {
  if (typeof src === 'string') {
    if (!src.trim() || src.includes('\0')) {
      throw new Error(
        'mountPack src path or URL must be a non-empty string without NUL bytes.'
      );
    }
    const isFileURL = /^file:\//i.test(src);
    if (isFileURL && /%00/i.test(src)) {
      throw new Error(
        'mountPack src path or URL must be a non-empty string without NUL bytes.'
      );
    }
    if (isFileURL || isLikelyLocalPath(src)) {
      let filePath = src;
      if (isFileURL) {
        if (CONTROL_CHAR_RE.test(src)) {
          throw new Error(`Invalid mountPack URL: ${src}`);
        }
        let parsedFileUrl: URL;
        try {
          parsedFileUrl = new URL(src);
        } catch {
          throw new Error(`Invalid mountPack URL: ${src}`);
        }
        if (parsedFileUrl.username || parsedFileUrl.password) {
          throw new Error(
            'mountPack URL must not include embedded credentials.'
          );
        }
        const host = parsedFileUrl.hostname.toLowerCase();
        if (host !== '' && host !== 'localhost') {
          throw new Error(
            `Unsupported mountPack file URL host: ${parsedFileUrl.hostname}.`
          );
        }
        filePath = fileURLToPath(parsedFileUrl);
      }
      if (filePath.includes('\0')) {
        throw new Error(
          'mountPack src path or URL must be a non-empty string without NUL bytes.'
        );
      }
      const { open } = await import('node:fs/promises');
      const flags = fsConstants.O_RDONLY | (fsConstants.O_NONBLOCK ?? 0);
      const handle = await open(filePath, flags);
      try {
        const stat = await handle.stat();
        if (!stat.isFile()) {
          throw new Error('mountPack src path must be a regular file.');
        }
        const data = await handle.readFile();
        return data.buffer.slice(
          data.byteOffset,
          data.byteOffset + data.byteLength
        );
      } finally {
        await handle.close();
      }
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
    const res = await fetch(src);
    if (!res.ok) {
      const status = res.statusText
        ? `${res.status} ${res.statusText}`
        : String(res.status);
      throw new Error(`Failed to fetch pack: HTTP ${status}.`);
    }
    if (typeof res.url === 'string' && res.url.length > 0) {
      let finalUrl: URL;
      try {
        finalUrl = new URL(res.url);
      } catch {
        throw new Error(`Invalid mountPack redirect URL: ${res.url}`);
      }
      if (BLOCKED_URL_PROTOCOLS.has(finalUrl.protocol)) {
        throw new Error(
          `Unsupported mountPack URL protocol: ${finalUrl.protocol}`
        );
      }
      if (finalUrl.username || finalUrl.password) {
        throw new Error('mountPack URL must not include embedded credentials.');
      }
    }
    return copyBinaryToArrayBuffer(await res.arrayBuffer());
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
