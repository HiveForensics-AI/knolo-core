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

function parseFromFencedBlock(text: string): ToolCallV1 | null {
  const lines = text.split(/\r?\n/);
  for (let i = 0; i < lines.length; i += 1) {
    const openMatch = /^\s*(`{3,})(?:json)?\s*$/i.exec(lines[i]);
    if (!openMatch) continue;
    const fence = openMatch[1];
    for (let j = i + 1; j < lines.length; j += 1) {
      if (lines[j].trim() === fence) {
        const candidate = lines
          .slice(i + 1, j)
          .join('\n')
          .trim();
        const parsed = parseToolCallCandidate(candidate);
        if (parsed) return parsed;
        i = j;
        break;
      }
    }
  }
  const fencedRegex = /```(?:json)?\s*([\s\S]*?)```/gi;
  let match: RegExpExecArray | null;
  while ((match = fencedRegex.exec(text)) !== null) {
    const parsed = parseToolCallCandidate(match[1].trim());
    if (parsed) return parsed;
  }
  return null;
}

type JsonObjectScans = {
  /** Every `{` that a scan has read outside a string. */
  seen: Set<number>;
  /** Start of the first brace group that is not valid JSON, or -1. */
  invalidOuterStart: number;
  /** Offset at which the latest scan stopped. */
  end: number;
};

// Try each top-level `{...}` group in order, so an unrelated brace group such
// as `{query}` or `{"note":"hi"}` before the call does not end the search.
// String state is only tracked while inside a brace group, so a stray `"` in
// prose before the JSON (for example `12" pipe`) cannot hide a later object.
// If an earlier `{` in prose is never closed — or is closed later by prose
// text that is not valid JSON — fall back to balanced inner `{...}` groups
// discovered in the same O(N) pass, while still refusing to extract nested
// tool calls embedded inside a valid outer JSON object.
//
// A `{` in `scans.seen` was already tried, or refused because a valid object
// wraps it. A later scan does not try it again, and stops at the first one that
// starts a group: from there on it would read the same groups once more.
function scanJsonObjects(
  text: string,
  startOffset: number,
  scans: JsonObjectScans
): ToolCallV1 | null {
  const { seen } = scans;
  const stack: number[] = [];
  const invalidOuterInnerCandidates: Array<{ start: number; end: number }> = [];
  const currentGroupInner: Array<{ start: number; end: number }> = [];
  let inString = false;
  let escaped = false;
  scans.end = text.length;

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
        if (seen.has(i)) {
          scans.end = i;
          break;
        }
        seen.add(i);
        stack.push(i);
      }
      continue;
    }

    if (char === '"') {
      inString = true;
      continue;
    }

    if (char === '{') {
      stack.push(seen.has(i) ? -1 : i);
      seen.add(i);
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
          currentGroupInner.length = 0;
        } else {
          if (scans.invalidOuterStart === -1) scans.invalidOuterStart = start;
          if (currentGroupInner.length > 0) {
            for (const inner of currentGroupInner) {
              invalidOuterInnerCandidates.push(inner);
            }
            currentGroupInner.length = 0;
          }
        }
      } else if (start !== -1) {
        currentGroupInner.push({ start, end });
      }
    }
  }

  if (stack.length > 0) {
    if (scans.invalidOuterStart === -1) scans.invalidOuterStart = stack[0];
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
    for (const candidate of invalidOuterInnerCandidates) {
      const parsed = parseToolCallCandidate(
        text.slice(candidate.start, candidate.end)
      );
      if (parsed) return parsed;
    }
  }

  return null;
}

// A stray `"` in a brace group that is not JSON (`{ 12" pipe`) swaps what is
// inside and outside a string for the text after it, and can hide the call.
// After such a group, scan again from each `{` that was only ever read inside a
// string. All scans together read at most about nine times the text.
function parseFromJsonObjects(text: string): ToolCallV1 | null {
  const scans: JsonObjectScans = {
    seen: new Set(),
    invalidOuterStart: -1,
    end: 0,
  };
  const direct = scanJsonObjects(text, 0, scans);
  if (direct || scans.invalidOuterStart === -1) return direct;

  let budget = text.length * 8;
  let brace = text.indexOf('{', scans.invalidOuterStart + 1);
  while (brace !== -1 && budget > 0) {
    if (!scans.seen.has(brace)) {
      const recovered = scanJsonObjects(text, brace, scans);
      if (recovered) return recovered;
      budget -= scans.end - brace;
    }
    brace = text.indexOf('{', brace + 1);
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
