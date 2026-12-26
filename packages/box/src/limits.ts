export const FILE_BYTE_CAP = 256 * 1024;
export const CHAT_FILE_BYTE_CAP = 8 * 1024 * 1024;
// The session files of other agents hold tool results too.
export const AGENT_FILE_BYTE_CAP = 64 * 1024 * 1024;
export const TURN_BYTE_CAP = 8 * 1024;
export const SESSION_BYTE_CAP = 64 * 1024;
export const SESSION_COUNT_CAP = 2000;
export const WINDOW_LINES = 80;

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

export function turnTooLarge(text: string): boolean {
  if (typeof text !== 'string') return true;
  return Buffer.byteLength(text, 'utf8') > TURN_BYTE_CAP;
}
