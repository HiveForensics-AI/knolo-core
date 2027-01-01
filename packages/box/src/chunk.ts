import { WINDOW_LINES } from './limits.js';

export type TextSlice = {
  startLine: number;
  endLine: number;
  text: string;
};

// Require a closed block with a mapping key so an opening horizontal rule
// alone cannot turn a Markdown heading into a YAML comment.
function frontMatterEnd(lines: string[]): number {
  if (!/^\uFEFF?---[ \t]*$/u.test(lines[0] ?? '')) return 0;
  let hasKey = false;
  for (let i = 1; i < lines.length; i += 1) {
    const line = lines[i] ?? '';
    if (/^---[ \t]*$/u.test(line)) return hasKey ? i + 1 : 0;
    if (!line.trim() || line.startsWith('#')) continue;
    if (hasKey && /^[ \t]/u.test(line)) continue;
    if (!/^[\w.-]+:(?:[ \t]|$)/u.test(line)) return 0;
    hasKey = true;
  }
  return 0;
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
    const bodyStart = frontMatterEnd(lines);
    // Shell comments and example headings inside a fence belong to the code.
    let fence: string | undefined;
    for (const [index, line] of lines.entries()) {
      if (index < bodyStart) continue;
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

function ownStringField(
  record: Record<string, unknown>,
  key: string,
  required: boolean
): string | undefined {
  if (!Object.prototype.hasOwnProperty.call(record, key)) {
    if (required)
      throw new TypeError(`citationHeader ${key} must be an own string.`);
    return undefined;
  }
  const val = record[key];
  if (val === undefined && !required) return undefined;
  if (typeof val !== 'string') {
    throw new TypeError(`citationHeader ${key} must be a string.`);
  }
  return val;
}

export function citationHeader(input: {
  source: string;
  locator: string;
  when?: string;
  agent?: string;
  body: string;
}): string {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    throw new TypeError('citationHeader input must be a plain object.');
  }
  const proto = Object.getPrototypeOf(input);
  if (proto !== Object.prototype && proto !== null) {
    throw new TypeError('citationHeader input must be a plain object.');
  }
  const record = input as unknown as Record<string, unknown>;
  const source = ownStringField(record, 'source', true)!;
  const locator = ownStringField(record, 'locator', true)!;
  const body = ownStringField(record, 'body', true)!;
  const when = ownStringField(record, 'when', false);
  const agent = ownStringField(record, 'agent', false);
  const lines = [`source: ${source}`, `locator: ${locator}`];
  if (when) lines.push(`when: ${when}`);
  if (agent) lines.push(`agent: ${agent}`);
  return `${lines.join('\n')}\n\n${body}`;
}
