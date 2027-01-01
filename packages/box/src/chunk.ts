import { WINDOW_LINES } from './limits.js';

export type TextSlice = {
  startLine: number;
  endLine: number;
  text: string;
};

export function sliceText(
  text: string,
  markdown: boolean | 'mdx'
): TextSlice[] {
  const lines = text.split(/\r\n|[\r\n]/u);
  const breaks = [0];
  if (markdown) {
    let scanJsxComments = markdown === 'mdx';
    let fence: string | undefined;
    for (let index = 0; index < lines.length; index += 1) {
      const line = lines[index];
      if (scanJsxComments && !fence && /^\s*\{\s*\/\*/u.test(line)) {
        if (line.includes('*/', line.indexOf('/*') + 2)) continue;
        let end = index + 1;
        while (end < lines.length && !lines[end].includes('*/')) end += 1;
        if (end < lines.length) {
          index = end;
          continue;
        }
        // An unfinished comment must not hide headings or cause repeated scans to EOF.
        scanJsxComments = false;
      }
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
  const lines = [`source: ${input.source}`, `locator: ${input.locator}`];
  if (input.when) lines.push(`when: ${input.when}`);
  if (input.agent) lines.push(`agent: ${input.agent}`);
  return `${lines.join('\n')}\n\n${input.body}`;
}
