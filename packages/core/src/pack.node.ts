import { fileURLToPath } from 'node:url';
import { mountPackFromBuffer, toArrayBuffer } from './pack.runtime.js';
import type { MountOptions, Pack } from './pack.runtime.js';
export { hasSemantic } from './pack.runtime.js';
export type { MountOptions, PackMeta, Pack } from './pack.runtime.js';

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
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
    if (isFileURL || isLikelyLocalPath(src)) {
      const { readFile } = await import('node:fs/promises');
      const filePath = isFileURL ? fileURLToPath(src) : src;
      const data = await readFile(filePath);
      return data.buffer.slice(
        data.byteOffset,
        data.byteOffset + data.byteLength
      );
    }
    let parsed: URL;
    try {
      parsed = new URL(src);
    } catch {
      throw new Error(`Invalid mountPack URL: ${src}`);
    }
    if (parsed.protocol === 'javascript:' || parsed.protocol === 'data:') {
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
    return await res.arrayBuffer();
  }
  if (
    !(src instanceof Uint8Array) &&
    !(src instanceof ArrayBuffer) &&
    !(
      typeof SharedArrayBuffer !== 'undefined' &&
      src instanceof SharedArrayBuffer
    )
  ) {
    throw new TypeError(
      'mountPack src must be a string, Uint8Array, or ArrayBuffer.'
    );
  }
  return toArrayBuffer(src);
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
