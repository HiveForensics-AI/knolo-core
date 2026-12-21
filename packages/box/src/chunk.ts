import { WINDOW_LINES } from './limits.js';

export type TextSlice = {
  startLine: number;
  endLine: number;
  text: string;
};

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
    let inContainer = false;
    let comment = false;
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
        inContainer = false;
        continue;
      }
      if (fence) continue;
      const heading = /^#{1,6}\s+\S/u.test(line);
      const inComment: boolean = comment || /^ {0,3}<!--/u.test(line);
      comment = inComment && !line.includes('-->');
      if (heading || inComment || /^[ \t]*$/u.test(line)) {
        if (heading && index > 0) breaks.push(index);
        paragraph = undefined;
        inContainer = false;
      } else if (
        paragraph !== undefined &&
        /^ {0,3}(?:=+|-+)[ \t]*$/u.test(line)
      ) {
        // A standalone link definition cannot serve as the heading text.
        if (
          paragraph > 0 &&
          !lines
            .slice(paragraph, index)
            .every((part) => /^ {0,3}\[[^\]]+\]:[ \t]+\S/u.test(part))
        ) {
          breaks.push(paragraph);
          onSetextBreak?.(paragraph + 1);
        }
        paragraph = undefined;
      } else if (/^ {0,3}([-*_])(?:[ \t]*\1){2,}[ \t]*$/u.test(line)) {
        // A thematic break ends the block but a new title can follow immediately.
        inContainer = false;
        paragraph = undefined;
      } else if (/^ {0,3}(?:>|(?:[-+*]|\d{1,9}[.)])(?:[ \t]|$))/u.test(line)) {
        inContainer = true;
        paragraph = undefined;
      } else if (/^ {0,3}#{1,6}(?:[ \t]|$)/u.test(line)) {
        paragraph = undefined;
      } else if (!inContainer && !/^(?: {4}| {0,3}\t)/u.test(line)) {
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
