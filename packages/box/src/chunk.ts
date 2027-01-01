import { WINDOW_LINES } from './limits.js';

export type TextSlice = {
  startLine: number;
  endLine: number;
  text: string;
};

export function sliceText(text: string, markdown: boolean): TextSlice[] {
  const lines = text.split(/\r\n|[\r\n]/u);
  const breaks = [0];
  if (markdown) {
    // Shell comments and example headings inside a fence belong to the code.
    let fence: string | undefined;
    let fenceQuoteDepth = 0;
    for (const [index, line] of lines.entries()) {
      const { content, quoteDepth } = stripBlockquotes(line);
      // A quoted fence ends when its blockquote container ends. This also
      // lets a following top-level heading start a new citation slice.
      if (fence && quoteDepth < fenceQuoteDepth) {
        fence = undefined;
        fenceQuoteDepth = 0;
      }
      const match = /^ {0,3}(`{3,}|~{3,})/u.exec(content);
      if (match?.[1]) {
        const marker = match[1];
        const tail = content.slice(match[0].length);
        if (fence) {
          if (marker.startsWith(fence) && /^[ \t]*$/u.test(tail)) {
            fence = undefined;
            fenceQuoteDepth = 0;
          }
        } else if (marker[0] === '~' || !tail.includes('`')) {
          fence = marker;
          fenceQuoteDepth = quoteDepth;
        }
        continue;
      }
      const headingLine = quoteDepth > 0 ? content : line;
      const headingPattern =
        quoteDepth > 0 ? /^ {0,3}#{1,6}\s+\S/u : /^#{1,6}\s+\S/u;
      if (!fence && index > 0 && headingPattern.test(headingLine))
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

function stripBlockquotes(line: string): {
  content: string;
  quoteDepth: number;
} {
  let content = line;
  let quoteDepth = 0;
  while (true) {
    const marker = /^ {0,3}>[ \t]?/u.exec(content);
    if (!marker) break;
    content = content.slice(marker[0].length);
    quoteDepth += 1;
  }
  return { content, quoteDepth };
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
