import { WINDOW_LINES } from './limits.js';

export type TextSlice = {
  startLine: number;
  endLine: number;
  text: string;
};

const HAS_OWN = Object.prototype.hasOwnProperty;
const OBJ_TO_STRING = Object.prototype.toString;
const ERROR_IS_ERROR =
  typeof (Error as { isError?: unknown }).isError === 'function'
    ? (Error as unknown as { isError: (value: unknown) => boolean }).isError
    : undefined;

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  try {
    if (ERROR_IS_ERROR && ERROR_IS_ERROR(value)) return false;
    if (value instanceof Error) return false;
    const proto = Object.getPrototypeOf(value);
    if (proto !== Object.prototype && proto !== null) {
      const grandProto = Object.getPrototypeOf(proto);
      if (grandProto !== null) return false;
      if (Reflect.apply(HAS_OWN, proto, [Symbol.toStringTag])) return false;
    }
    if (Reflect.apply(HAS_OWN, value, [Symbol.toStringTag])) return false;
    return Reflect.apply(OBJ_TO_STRING, value, []) === '[object Object]';
  } catch {
    return false;
  }
}

function ownField(record: Record<string, unknown>, key: string): unknown {
  return Reflect.apply(HAS_OWN, record, [key]) ? record[key] : undefined;
}

export function sliceText(text: string, markdown: boolean): TextSlice[] {
  if (typeof text !== 'string') {
    throw new TypeError('sliceText text must be a string.');
  }
  if (typeof markdown !== 'boolean') {
    throw new TypeError('sliceText markdown flag must be a boolean.');
  }
  const lines = text.split(/\r\n|[\r\n]/u);
  const breaks = [0];
  if (markdown) {
    // Shell comments and example headings inside a fence belong to the code.
    let fence: string | undefined;
    for (const [index, line] of lines.entries()) {
      const match = /^ {0,3}(`{3,}|~{3,})/u.exec(line);
      if (match?.[1]) {
        const marker = match[1];
        const tail = line.slice(match[0].length);
        if (fence) {
          if (marker.startsWith(fence) && /^[ \t]*$/u.test(tail)) {
            fence = undefined;
          }
        } else if (marker[0] === '~' || !tail.includes('`')) {
          fence = marker;
        }
        continue;
      }
      if (!fence && index > 0 && /^#{1,6}\s+\S/u.test(line)) breaks.push(index);
    }
  }
  const slices: TextSlice[] = [];
  for (let index = 0; index < breaks.length; index += 1) {
    const start = breaks[index] ?? 0;
    const end = breaks[index + 1] ?? lines.length;
    for (let window = start; window < end; window += WINDOW_LINES) {
      const windowEnd = Math.min(window + WINDOW_LINES, end);
      const body = lines.slice(window, windowEnd).join('\n').trim();
      if (!body) continue;
      slices.push({
        startLine: window + 1,
        endLine: windowEnd,
        text: body,
      });
    }
  }
  return slices;
}

export function citationHeader(input: {
  source: string;
  locator: string;
  when?: string;
  agent?: string;
  body: string;
}): string {
  if (!isPlainRecord(input)) {
    throw new TypeError('citationHeader input must be a plain object.');
  }
  const source = ownField(input, 'source');
  const locator = ownField(input, 'locator');
  const when = ownField(input, 'when');
  const agent = ownField(input, 'agent');
  const body = ownField(input, 'body');
  if (
    typeof source !== 'string' ||
    typeof locator !== 'string' ||
    typeof body !== 'string'
  ) {
    throw new TypeError('citationHeader source, locator, and body must be strings.');
  }
  if (when !== undefined && typeof when !== 'string') {
    throw new TypeError('citationHeader when must be a string when present.');
  }
  if (agent !== undefined && typeof agent !== 'string') {
    throw new TypeError('citationHeader agent must be a string when present.');
  }
  const lines = [`source: ${source}`, `locator: ${locator}`];
  if (when) lines.push(`when: ${when}`);
  if (agent) lines.push(`agent: ${agent}`);
  return `${lines.join('\n')}\n\n${body}`;
}
