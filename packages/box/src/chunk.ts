import { WINDOW_LINES } from './limits.js';

export type TextSlice = {
  startLine: number;
  endLine: number;
  text: string;
};

export function sliceText(
  text: string,
  markdown: boolean,
  onMaskedBoundary?: () => void
): TextSlice[] {
  const lines = text.split(/\r\n|[\r\n]/u);
  const breaks = [0];
  if (markdown) {
    // Shell comments and example headings inside a fence belong to the code.
    let fence: string | undefined;
    let inComment = false;
    let maskedBoundary = false;
    for (const [index, line] of lines.entries()) {
      const match = /^ {0,3}(`{3,}|~{3,})/u.exec(line);
      const marker = match?.[1];
      const tail = match ? line.slice(match[0].length) : '';
      const opensFence = marker && (marker[0] === '~' || !tail.includes('`'));
      const heading = index > 0 && /^#{1,6}\s+\S/u.test(line);
      // A Markdown HTML comment block lasts through the line containing -->.
      // Keep its source text, but never let a commented fence consume a section.
      if (!fence && (inComment || /^ {0,3}<!--/u.test(line))) {
        inComment = !line.includes('-->');
        if (heading || opensFence) maskedBoundary = true;
        continue;
      }
      if (marker) {
        if (fence) {
          if (marker.startsWith(fence) && /^[ \t]*$/u.test(tail)) {
            fence = undefined;
          }
        } else if (opensFence) {
          fence = marker;
        }
        continue;
      }
      if (!fence && heading) breaks.push(index);
    }
    if (maskedBoundary) onMaskedBoundary?.();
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
