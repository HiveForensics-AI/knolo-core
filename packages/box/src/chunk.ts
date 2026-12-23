import { WINDOW_LINES } from './limits.js';

export type TextSlice = {
  startLine: number;
  endLine: number;
  text: string;
};

export function sliceText(
  text: string,
  markdown: boolean,
  onListFence?: () => void
): TextSlice[] {
  const lines = text.split(/\r\n|[\r\n]/u);
  const breaks = [0];
  if (markdown) {
    // Shell comments and example headings inside a fence belong to the code.
    let fence: string | undefined;
    let itemIndent = '';
    for (const [index, line] of lines.entries()) {
      let content = line;
      if (itemIndent) {
        if (/^[ \t]*$/u.test(line)) continue;
        // Leaving the list also ends an unclosed fence in that item.
        content = line.replace(/^ {0,3}\t/u, '    ');
        if (content.startsWith(itemIndent)) {
          content = content.slice(itemIndent.length);
        } else {
          fence = undefined;
          itemIndent = '';
        }
      }
      const item =
        !fence &&
        /^ {0,3}(?:[-+*]|\d{1,9}[.)]) {1,4}(?=`{3,}|~{3,})/u.exec(content);
      if (item) content = content.slice(item[0].length);
      const match = /^ {0,3}(`{3,}|~{3,})/u.exec(content);
      if (match?.[1]) {
        const marker = match[1];
        const tail = content.slice(match[0].length);
        if (fence) {
          if (marker.startsWith(fence) && /^[ \t]*$/u.test(tail)) {
            fence = undefined;
            itemIndent = '';
          }
        } else if (marker[0] === '~' || !tail.includes('`')) {
          fence = marker;
          if (item) {
            itemIndent = ' '.repeat(item[0].length);
            onListFence?.();
          }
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
