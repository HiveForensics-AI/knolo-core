import { inflateRawSync } from 'node:zlib';

const END = 0x06054b50;
const ENTRY = 0x02014b50;
const ZIP64 = 1;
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
    const extraStart = nameStart + nameLength;
    const extraEnd = extraStart + bytes.readUInt16LE(offset + 30);
    const [, size, header] = readNumbers(
      [24, 20, 42].map((field) => bytes.readUInt32LE(offset + field)),
      bytes.subarray(extraStart, extraEnd)
    );
    // Some programs write names such as `xl\workbook.xml`.
    entries.set(name.toLowerCase().replaceAll('\\', '/'), {
      isEncrypted: (bytes.readUInt16LE(offset + 8) & 1) === 1,
      method: bytes.readUInt16LE(offset + 10),
      size,
      header,
    });
    offset = extraEnd + bytes.readUInt16LE(offset + 32);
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

/**
 * Replaces each number that is `ffffffff` with a 64-bit number from the extra
 * field. Some programs write even small files in this way.
 */
function readNumbers(numbers, extra) {
  let offset = 0;
  while (offset + 4 < extra.length && extra.readUInt16LE(offset) !== ZIP64)
    offset += 4 + extra.readUInt16LE(offset + 2);
  offset += 4;
  return numbers.map((number) => {
    if (number !== 0xffffffff || offset + 8 > extra.length) return number;
    offset += 8;
    return Number(extra.readBigUInt64LE(offset - 8));
  });
}
