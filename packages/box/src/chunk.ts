import { WINDOW_LINES } from './limits.js';

export type TextSlice = {
  startLine: number;
  endLine: number;
  text: string;
};

export function sliceText(text: string, markdown: boolean): TextSlice[] {
  return sliceWindows(text, markdown, true);
}

export function preChangesCitations(
  text: string,
  slices: TextSlice[]
): boolean {
  if (!/<pre\b/iu.test(text)) return false;
  // A masked heading can already coincide with an 80-line window boundary.
  const prior = sliceWindows(text, true, false);
  return (
    prior.length !== slices.length ||
    prior.some(
      ({ startLine, endLine }, i) =>
        startLine !== slices[i].startLine || endLine !== slices[i].endLine
    )
  );
}

function sliceWindows(
  text: string,
  markdown: boolean,
  recognizePre: boolean
): TextSlice[] {
  const lines = text.split(/\r\n|[\r\n]/u);
  const breaks = [0];
  if (markdown) {
    // Shell comments and example headings inside a fence belong to the code.
    let fence: string | undefined;
    let inPre = false;
    for (const [index, line] of lines.entries()) {
      const match = /^ {0,3}(`{3,}|~{3,})/u.exec(line);
      if (recognizePre && !fence) {
        const start = index === 0 ? line.replace(/^\uFEFF/u, '') : line;
        if (inPre || /^ {0,3}<pre(?=[ \t>]|$)/iu.test(start)) {
          inPre = !/<\/pre>/iu.test(line);
          continue;
        }
      }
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
