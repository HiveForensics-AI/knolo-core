import { inflateRawSync } from 'node:zlib';

const END = 0x06054b50;
const ENTRY = 0x02014b50;
const END_LENGTH = 22;
// A small file can be made to unpack to far more than memory can hold.
const MAX_FILE_BYTES = 256 * 1024 * 1024;

/**
 * Opens a ZIP archive. `read` returns the bytes of one of its files, or
 * undefined. Names are compared without case. Throws if the archive is
 * damaged, encrypted, or larger than 4 GiB.
 */
export function openZip(bytes) {
  const entries = new Map();
  let end = bytes.length - END_LENGTH;
  // A comment of up to 65,535 bytes can follow the end record.
  const first = Math.max(end - 0xffff, 0);
  while (end >= first && bytes.readUInt32LE(end) !== END) end -= 1;
  if (end < first) throw new Error('No ZIP end record.');
  let offset = bytes.readUInt32LE(end + 16);
  for (let left = bytes.readUInt16LE(end + 10); left > 0; left -= 1) {
    if (bytes.readUInt32LE(offset) !== ENTRY) throw new Error('No ZIP entry.');
    const nameLength = bytes.readUInt16LE(offset + 28);
    const nameStart = offset + 46;
    const name = bytes.toString('utf8', nameStart, nameStart + nameLength);
    entries.set(name.toLowerCase(), {
      isEncrypted: (bytes.readUInt16LE(offset + 8) & 1) === 1,
      method: bytes.readUInt16LE(offset + 10),
      size: bytes.readUInt32LE(offset + 20),
      header: bytes.readUInt32LE(offset + 42),
    });
    offset =
      nameStart +
      nameLength +
      bytes.readUInt16LE(offset + 30) +
      bytes.readUInt16LE(offset + 32);
  }
  return {
    read(name) {
      const entry = entries.get(name.toLowerCase());
      if (!entry) return undefined;
      const { isEncrypted, method, size, header } = entry;
      const start =
        header +
        30 +
        bytes.readUInt16LE(header + 26) +
        bytes.readUInt16LE(header + 28);
      if (isEncrypted || start + size > bytes.length)
        throw new Error('ZIP entry cannot be read.');
      const data = bytes.subarray(start, start + size);
      if (method === 0) return data;
      if (method !== 8) throw new Error('Unknown ZIP compression.');
      return inflateRawSync(data, { maxOutputLength: MAX_FILE_BYTES });
    },
  };
}
