import { WINDOW_LINES } from './limits.js';

export type TextSlice = {
  startLine: number;
  endLine: number;
  text: string;
};

export function sliceText(text: string, markdown: boolean) {
  const lines = text.split(/\r?\n/u);
  const breaks = [0];
  let hasFencedHeading = false;
  if (markdown) {
    // A fence can start on line one and span several line windows.
    let fence: string | undefined;
    for (const [index, line] of lines.entries()) {
      const run = /^ {0,3}(`{3,}|~{3,})/u.exec(line);
      if (run) {
        const marker = run[1];
        const rest = line.slice(run[0].length);
        if (!fence) {
          // A backtick fence cannot contain a backtick in its info string.
          if (marker[0] !== '`' || !rest.includes('`')) fence = marker;
        } else if (
          marker[0] === fence[0] &&
          marker.length >= fence.length &&
          /^[ \t]*$/u.test(rest)
        ) {
          fence = undefined;
        }
      } else if (index > 0 && /^#{1,6}\s+\S/u.test(line)) {
        if (fence) hasFencedHeading = true;
        else breaks.push(index);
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
  return { slices, hasFencedHeading };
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
