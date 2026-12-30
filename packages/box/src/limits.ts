export const FILE_BYTE_CAP = 256 * 1024;
export const CHAT_FILE_BYTE_CAP = 8 * 1024 * 1024;
export const TURN_BYTE_CAP = 8 * 1024;
export const SESSION_BYTE_CAP = 64 * 1024;
export const SESSION_COUNT_CAP = 2000;
export const WINDOW_LINES = 80;

const STRING_CHAR_CODE_AT = String.prototype.charCodeAt;
const REFLECT_APPLY = Reflect.apply;

export function chatFileTooLarge(size: number): boolean {
  if (
    typeof size !== 'number' ||
    !Number.isFinite(size) ||
    size < 0 ||
    Object.is(size, -0)
  ) {
    return true;
  }
  return size > CHAT_FILE_BYTE_CAP;
}

function hasLoneSurrogate(value: string): boolean {
  for (let i = 0; i < value.length; i += 1) {
    const code = REFLECT_APPLY(STRING_CHAR_CODE_AT, value, [i]);
    if (code >= 0xd800 && code <= 0xdbff) {
      const next =
        i + 1 < value.length
          ? REFLECT_APPLY(STRING_CHAR_CODE_AT, value, [i + 1])
          : 0;
      if (next < 0xdc00 || next > 0xdfff) return true;
      i += 1;
    } else if (code >= 0xdc00 && code <= 0xdfff) {
      return true;
    }
  }
  return false;
}

export function turnTooLarge(text: string): boolean {
  if (typeof text !== 'string') return true;
  // Every UTF-16 code unit encodes to at least 1 UTF-8 byte; reject oversized
  // strings in O(1) before scanning the full buffer.
  if (text.length > TURN_BYTE_CAP) return true;
  if (hasLoneSurrogate(text)) return true;
  return Buffer.byteLength(text, 'utf8') > TURN_BYTE_CAP;
}
