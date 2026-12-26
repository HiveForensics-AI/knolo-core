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

// Try each top-level `{...}` group in order, so an unrelated brace group such
// as `{query}` or `{"note":"hi"}` before the call does not end the search.
// String state is only tracked while inside a brace group, so a stray `"` in
// prose before the JSON (for example `12" pipe`) cannot hide a later object.
// If an earlier `{` in prose is never closed — or is closed later by prose
// text that is not valid JSON — fall back to balanced inner `{...}` groups
// discovered in the same O(N) pass, while still refusing to extract nested
// tool calls embedded inside a valid outer JSON object.
function parseFromJsonObjects(
  text: string,
  startOffset = 0,
  maxResumes = 8
): ToolCallV1 | null {
  const stack: number[] = [];
  const invalidOuterInnerCandidates: Array<{ start: number; end: number }> = [];
  const currentGroupInner: Array<{ start: number; end: number }> = [];
  const invalidOuterStarts: number[] = [];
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
    let skipUntil = 0;
    for (const candidate of invalidOuterInnerCandidates) {
      if (candidate.start < skipUntil) continue;
      const value = tryParseJson(text.slice(candidate.start, candidate.end));
      if (value !== null) {
        if (isToolCallV1(value)) return value;
        // Valid JSON object inside invalid outer braces must not leak nested tool calls.
        skipUntil = Math.max(skipUntil, candidate.end);
      }
    }
  }

  if (maxResumes > 0 && invalidOuterStarts.length > 0) {
    for (const badStart of invalidOuterStarts) {
      const quotePos = text.indexOf('"', badStart + 1);
      if (quotePos === -1) continue;
      const nextBrace = text.indexOf('{', quotePos + 1);
      if (nextBrace === -1) continue;
      const recovered = parseFromJsonObjects(text, nextBrace, maxResumes - 1);
      if (recovered) return recovered;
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
