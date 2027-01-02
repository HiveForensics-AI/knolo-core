import { createHash } from 'node:crypto';

const HEX_64 = /^[a-f0-9]{64}$/;

export function sha256Hex(bytes: Uint8Array): string {
  return createHash('sha256').update(bytes).digest('hex');
}

export function assertFileSha256(value: string): string {
  if (!HEX_64.test(value))
    throw new Error('File SHA-256 must be 64 lowercase hex characters.');
  return value;
}

export function formatLocatorString(locator: {
  fileSha256: string;
  page: number;
  lineStart: number;
  lineEnd: number;
  charStart: number;
  charEnd: number;
}): string {
  return `pdf:sha256:${locator.fileSha256}:page:${locator.page}:lines:${locator.lineStart}-${locator.lineEnd}:chars:${locator.charStart}-${locator.charEnd}`;
}

export function parseLocatorString(value: string): {
  fileSha256: string;
  page: number;
  lineStart: number;
  lineEnd: number;
  charStart: number;
  charEnd: number;
} {
  const match =
    /^pdf:sha256:([a-f0-9]{64}):page:(\d+):lines:(\d+)-(\d+):chars:(\d+)-(\d+)$/.exec(
      value
    );
  if (!match) throw new Error(`Invalid PDF locator string: ${value}`);
  return {
    fileSha256: match[1],
    page: Number(match[2]),
    lineStart: Number(match[3]),
    lineEnd: Number(match[4]),
    charStart: Number(match[5]),
    charEnd: Number(match[6]),
  };
}

export function utf8ByteLength(text: string): number {
  return new TextEncoder().encode(text).length;
}

export function utf8Slice(text: string, start: number, end: number): string {
  const bytes = new TextEncoder().encode(text);
  if (
    !Number.isSafeInteger(start) ||
    !Number.isSafeInteger(end) ||
    start < 0 ||
    end < start ||
    end > bytes.length
  )
    throw new Error('Character offsets are outside the page text.');
  return new TextDecoder('utf-8', { fatal: true }).decode(
    bytes.slice(start, end)
  );
}
