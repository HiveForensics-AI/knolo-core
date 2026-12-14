import { fileURLToPath } from 'node:url';
import { mountPackFromBuffer, toArrayBuffer } from './pack.runtime.js';
import type { MountOptions, Pack } from './pack.runtime.js';
export { hasSemantic } from './pack.runtime.js';
export type { MountOptions, PackMeta, Pack } from './pack.runtime.js';

export async function mountPack(opts: MountOptions): Promise<Pack> {
  const buf = await resolveToBuffer(opts.src);
  return mountPackFromBuffer(buf);
}

async function resolveToBuffer(src: MountOptions['src']): Promise<ArrayBuffer> {
  if (typeof src === 'string') {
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
    const res = await fetch(src);
    if (!res.ok) {
      const status = res.statusText
        ? `${res.status} ${res.statusText}`
        : String(res.status);
      throw new Error(`Failed to fetch pack: HTTP ${status}.`);
    }
    return await res.arrayBuffer();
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
  if (/^[A-Za-z]:[\\/]/.test(value)) return true;
  if (/^[A-Za-z][A-Za-z\d+.-]*:/.test(value)) return false;
  return true;
}
