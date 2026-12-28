import { WINDOW_LINES } from './limits.js';

export type TextSlice = {
  startLine: number;
  endLine: number;
  text: string;
};

export function sliceText(text: string, markdown: boolean): TextSlice[] {
  // Track offsets rather than retaining every line and heading in the document.
  const source = text.includes('\r') ? text.replace(/\r\n?/gu, '\n') : text;
  const slices: TextSlice[] = [];
  let windowStart = 0;
  let startLine = 1;
  let lineNumber = 1;
  let fence: string | undefined;

  function flush(end: number) {
    const body = source.slice(windowStart, end).trim();
    if (body) slices.push({ startLine, endLine: lineNumber - 1, text: body });
    windowStart = end;
    startLine = lineNumber;
  }

  let offset = 0;
  while (true) {
    const newline = source.indexOf('\n', offset);
    if (lineNumber - startLine === WINDOW_LINES) flush(offset);
    // Only headings, fence markers and possible fence indentation need line text.
    if (markdown && ' #`~'.includes(source[offset])) {
      const line = source.slice(offset, newline === -1 ? undefined : newline);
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
      } else if (!fence && offset > windowStart && /^#{1,6}\s+\S/u.test(line)) {
        flush(offset);
      }
    }
    lineNumber += 1;
    if (newline === -1) break;
    offset = newline + 1;
  }
  flush(source.length);
  return slices;
}

export function citationHeader(input: {
  source: string;
  locator: string;
  when?: string;
  agent?: string;
  body: string;
}): string {
  const lines = [`source: ${input.source}`, `locator: ${input.locator}`];
  if (input.when) lines.push(`when: ${input.when}`);
  if (input.agent) lines.push(`agent: ${input.agent}`);
  return `${lines.join('\n')}\n\n${input.body}`;
}
