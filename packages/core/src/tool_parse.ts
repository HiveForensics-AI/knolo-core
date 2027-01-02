import { isToolCallV1, type ToolCallV1 } from './tools.js';

function tryParseJson(input: string): unknown | null {
  try {
    return JSON.parse(input);
  } catch {
    return null;
  }
}

function parseToolCallCandidate(candidate: string): ToolCallV1 | null {
  const value = tryParseJson(candidate);
  return isToolCallV1(value) ? value : null;
}

function splitLinesWithOffsets(
  text: string
): Array<{ text: string; start: number; end: number }> {
  const lines: Array<{ text: string; start: number; end: number }> = [];
  let start = 0;
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (ch === '\n' || ch === '\r') {
      lines.push({ text: text.slice(start, i), start, end: i });
      if (ch === '\r' && i + 1 < text.length && text[i + 1] === '\n') {
        i += 1;
      }
      start = i + 1;
    }
  }
  lines.push({ text: text.slice(start), start, end: text.length });
  return lines;
}

function findNextIndex(indices: number[], after: number): number {
  let lo = 0;
  let hi = indices.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (indices[mid] <= after) lo = mid + 1;
    else hi = mid;
  }
  return lo < indices.length ? indices[lo] : -1;
}

function overlapsSortedRanges(
  ranges: ReadonlyArray<{ start: number; end: number }>,
  start: number,
  end: number
): boolean {
  let lo = 0;
  let hi = ranges.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (ranges[mid].end <= start) lo = mid + 1;
    else hi = mid;
  }
  return lo < ranges.length && ranges[lo].start < end;
}

function isInsideRanges(
  ranges: ReadonlyArray<{ start: number; end: number }>,
  pos: number
): boolean {
  for (const range of ranges) {
    if (pos >= range.start && pos < range.end) return true;
  }
  return false;
}

function parseFromFencedBlock(text: string): ToolCallV1 | null {
  const lines = splitLinesWithOffsets(text);
  const closingLinesByFence = new Map<string, number[]>();
  for (let i = 0; i < lines.length; i += 1) {
    const trimmed = lines[i].text.trim();
    if (/^`{3,}$/.test(trimmed)) {
      const list = closingLinesByFence.get(trimmed);
      if (list) list.push(i);
      else closingLinesByFence.set(trimmed, [i]);
    }
  }

  const consumedRanges: Array<{ start: number; end: number }> = [];
  for (let i = 0; i < lines.length; i += 1) {
    const openMatch = /^\s*(`{3,})(?:json)?\s*$/i.exec(lines[i].text);
    if (!openMatch) continue;
    const fence = openMatch[1];
    const closings = closingLinesByFence.get(fence);
    if (!closings) continue;
    const j = findNextIndex(closings, i);
    if (j === -1) continue;
    consumedRanges.push({ start: lines[i].start, end: lines[j].end });
    const candidate = lines
      .slice(i + 1, j)
      .map((line) => line.text)
      .join('\n')
      .trim();
    const parsed = parseToolCallCandidate(candidate);
    if (parsed) return parsed;
    i = j;
  }

  const fencedRegex = /```(?:json)?\s*([\s\S]*?)```/gi;
  let match: RegExpExecArray | null;
  while ((match = fencedRegex.exec(text)) !== null) {
    const matchStart = match.index;
    const matchEnd = matchStart + match[0].length;
    if (overlapsSortedRanges(consumedRanges, matchStart, matchEnd)) {
      continue;
    }
    const parsed = parseToolCallCandidate(match[1].trim());
    if (parsed) return parsed;
  }
  return null;
}

// Try each top-level `{...}` group in order, so an unrelated brace group such
// as `{query}` or `{"note":"hi"}` before the call does not end the search.
// String state is only tracked while inside a brace group, so a stray `"` in
// prose before the JSON (for example `12" pipe`) cannot hide a later object.
// If an earlier `{` in prose is never closed -- or is closed later by prose
// text that is not valid JSON -- fall back to balanced inner `{...}` groups
// discovered in the same O(N) pass, while still refusing to extract nested
// tool calls embedded inside any valid outer JSON object.
function parseFromJsonObjects(
  text: string,
  startOffset = 0,
  resumeBudget: { remaining: number } = { remaining: 8 }
): ToolCallV1 | null {
  const stack: number[] = [];
  const invalidOuterInnerCandidates: Array<{ start: number; end: number }> = [];
  const currentGroupInner: Array<{ start: number; end: number }> = [];
  const invalidOuterStarts: number[] = [];
  const excludedRanges: Array<{ start: number; end: number }> = [];
  let inString = false;
  let escaped = false;

  for (let i = startOffset; i < text.length; i++) {
    const char = text[i];

    if (inString) {
      if (escaped) {
        escaped = false;
        continue;
      }
      if (char === '\\') {
        escaped = true;
        continue;
      }
      if (char === '"') {
        inString = false;
      }
      continue;
    }

    if (stack.length === 0) {
      if (char === '{') {
        stack.push(i);
      }
      continue;
    }

    if (char === '"') {
      inString = true;
      continue;
    }

    if (char === '{') {
      stack.push(i);
      continue;
    }

    if (char === '}') {
      const start = stack.pop()!;
      const end = i + 1;
      if (stack.length === 0) {
        const value = tryParseJson(text.slice(start, end));
        if (value !== null) {
          if (isToolCallV1(value)) return value;
          // Valid outer JSON object that merely wraps a nested object must not
          // leak inner tool calls.
          excludedRanges.push({ start, end });
          currentGroupInner.length = 0;
        } else {
          invalidOuterStarts.push(start);
          if (currentGroupInner.length > 0) {
            for (const inner of currentGroupInner) {
              invalidOuterInnerCandidates.push(inner);
            }
            currentGroupInner.length = 0;
          }
        }
      } else {
        currentGroupInner.push({ start, end });
      }
    }
  }

  if (stack.length > 0) {
    invalidOuterStarts.push(stack[0]);
    if (currentGroupInner.length > 0) {
      for (const inner of currentGroupInner) {
        invalidOuterInnerCandidates.push(inner);
      }
    }
  }

  if (invalidOuterInnerCandidates.length > 0) {
    invalidOuterInnerCandidates.sort(
      (a, b) => a.start - b.start || b.end - a.end
    );
    let excludedEnd = -1;
    for (const candidate of invalidOuterInnerCandidates) {
      if (candidate.start < excludedEnd && candidate.end <= excludedEnd) {
        continue;
      }
      const value = tryParseJson(text.slice(candidate.start, candidate.end));
      if (value !== null) {
        if (isToolCallV1(value)) return value;
        excludedRanges.push({ start: candidate.start, end: candidate.end });
        if (candidate.end > excludedEnd) {
          excludedEnd = candidate.end;
        }
      }
    }
  }

  if (resumeBudget.remaining > 0 && invalidOuterStarts.length > 0) {
    for (const badStart of invalidOuterStarts) {
      if (resumeBudget.remaining <= 0) break;
      const quotePos = text.indexOf('"', badStart + 1);
      if (quotePos === -1) continue;
      let searchFrom = quotePos + 1;
      while (searchFrom < text.length && resumeBudget.remaining > 0) {
        const nextBrace = text.indexOf('{', searchFrom);
        if (nextBrace === -1) break;
        if (isInsideRanges(excludedRanges, nextBrace)) {
          searchFrom = nextBrace + 1;
          continue;
        }
        resumeBudget.remaining -= 1;
        const recovered = parseFromJsonObjects(text, nextBrace, resumeBudget);
        if (recovered) return recovered;
        break;
      }
    }
  }

  return null;
}

function parseFromMarkerLine(text: string): ToolCallV1 | null {
  let searchFrom = 0;
  while (searchFrom < text.length) {
    const markerIndex = text.indexOf('TOOL_CALL:', searchFrom);
    if (markerIndex === -1) break;
    const afterMarker = markerIndex + 'TOOL_CALL:'.length;
    const lineEnd = text.indexOf('\n', afterMarker);
    const sameLineTail = (
      lineEnd === -1
        ? text.slice(afterMarker)
        : text.slice(afterMarker, lineEnd)
    ).trim();
    if (sameLineTail) {
      const parsed =
        parseFromJsonObjects(sameLineTail) ??
        parseToolCallCandidate(sameLineTail);
      if (parsed) return parsed;
    }
    const rest = text.slice(afterMarker).trimStart();
    if (rest.startsWith('{')) {
      const parsed = parseFromJsonObjects(rest);
      if (parsed) return parsed;
    }
    searchFrom = afterMarker;
  }
  return null;
}

export function parseToolCallV1FromText(text: string): ToolCallV1 | null {
  if (typeof text !== 'string' || !text.trim()) return null;

  const whole = parseToolCallCandidate(text.trim());
  if (whole) return whole;

  const fenced = parseFromFencedBlock(text);
  if (fenced) return fenced;

  const marker = parseFromMarkerLine(text);
  if (marker) return marker;

  return parseFromJsonObjects(text);
}
