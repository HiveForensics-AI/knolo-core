import { WINDOW_LINES } from './limits.js';

export type TextSlice = {
  startLine: number;
  endLine: number;
  text: string;
};

function startsOtherBlock(line: string): boolean {
  // These prefixes cannot start a plain top-level title. Leave containers,
  // lists, code and thematic breaks to the existing window splitter.
  const content = line.replace(/^ {0,3}/u, '');
  return (
    /^[ \t><]/u.test(content) ||
    /^(?:#{1,6}|[-+*]|\d{1,9}[.)])(?:[ \t]|$)/u.test(content) ||
    /^(?:-{3,}|_{3,}|\*{3,})[ \t]*$/u.test(content)
  );
}

export function sliceText(
  text: string,
  markdown: boolean,
  onSetextBreak?: (startLine: number) => void
): TextSlice[] {
  const lines = text.split(/\r\n|[\r\n]/u);
  const breaks = [0];
  if (markdown) {
    // Shell comments and example headings inside a fence belong to the code.
    let fence: string | undefined;
    // A Setext underline belongs to the preceding paragraph, including all
    // its title lines. Do not promote a list, quote or indented example.
    let paragraph: number | undefined;
    let otherBlock = false;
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
        paragraph = undefined;
        otherBlock = false;
        continue;
      }
      if (fence) continue;
      const heading = /^#{1,6}\s+\S/u.test(line);
      if (heading || /^[ \t]*$/u.test(line)) {
        if (heading && index > 0) breaks.push(index);
        paragraph = undefined;
        otherBlock = false;
      } else if (
        paragraph !== undefined &&
        /^ {0,3}(?:=+|-+)[ \t]*$/u.test(line)
      ) {
        if (paragraph > 0) {
          breaks.push(paragraph);
          onSetextBreak?.(paragraph + 1);
        }
        paragraph = undefined;
      } else if (startsOtherBlock(line)) {
        otherBlock = true;
        paragraph = undefined;
      } else if (!otherBlock) {
        paragraph ??= index;
      }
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
