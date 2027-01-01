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
      if (!fence && index > 0 && /^ {0,3}#{1,6}\s+\S/u.test(line))
        breaks.push(index);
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
