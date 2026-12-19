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

function isClosingFence(line: string, minLength: number): boolean {
  const trimmed = line.trim();
  if (trimmed.length < minLength) return false;
  for (let i = 0; i < trimmed.length; i += 1) {
    if (trimmed[i] !== '`') return false;
  }
  return true;
}

function parseFromFencedBlock(text: string): ToolCallV1 | null {
  const lines = text.split(/\r?\n/);
  for (let i = 0; i < lines.length; i += 1) {
    const openMatch = /^\s*(`{3,})(?:json)?\s*$/i.exec(lines[i]);
    if (!openMatch) continue;
    const fenceLength = openMatch[1].length;
    for (let j = i + 1; j < lines.length; j += 1) {
      if (isClosingFence(lines[j], fenceLength)) {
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
// String state is only tracked while inside a brace group, and resets on raw
// newlines (illegal inside RFC 8259 JSON strings), so a stray `"` in prose
// cannot hide a later object. If an earlier `{` in prose is never closed — or
// is closed later by prose text that is not valid JSON — fall back to balanced
// inner `{...}` groups discovered in the same O(N) pass, while still refusing
// to extract nested tool calls embedded inside any valid outer JSON object.
function parseFromJsonObjects(text: string): ToolCallV1 | null {
  const stack: number[] = [];
  const invalidOuterInnerCandidates: Array<{ start: number; end: number }> = [];
  const currentGroupInner: Array<{ start: number; end: number }> = [];
  let inString = false;
  let escaped = false;

  for (let i = 0; i < text.length; i++) {
    const char = text[i];

    if (inString) {
      if (char === '\n' || char === '\r') {
        inString = false;
        escaped = false;
        continue;
      }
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
        } else if (currentGroupInner.length > 0) {
          for (const inner of currentGroupInner) {
            invalidOuterInnerCandidates.push(inner);
          }
          currentGroupInner.length = 0;
        }
      } else {
        currentGroupInner.push({ start, end });
      }
    }
  }

  if (stack.length > 0 && currentGroupInner.length > 0) {
    for (const inner of currentGroupInner) {
      invalidOuterInnerCandidates.push(inner);
    }
  }

  if (invalidOuterInnerCandidates.length > 0) {
    invalidOuterInnerCandidates.sort(
      (a, b) => a.start - b.start || b.end - a.end
    );
    let blockedEnd = -1;
    for (const candidate of invalidOuterInnerCandidates) {
      if (candidate.end <= blockedEnd) {
        continue;
      }
      const value = tryParseJson(text.slice(candidate.start, candidate.end));
      if (value !== null) {
        if (isToolCallV1(value)) return value;
        if (candidate.end > blockedEnd) {
          blockedEnd = candidate.end;
        }
      }
    }
  }

  return null;
}

function findBalancedJsonObjectEnd(text: string, startIndex: number): number {
  let depth = 0;
  let inString = false;
  let escaped = false;

  for (let i = startIndex; i < text.length; i += 1) {
    const char = text[i];
    if (inString) {
      if (char === '\n' || char === '\r') {
        inString = false;
        escaped = false;
        continue;
      }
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

    if (char === '"') {
      inString = true;
      continue;
    }
    if (char === '{') {
      depth += 1;
      continue;
    }
    if (char === '}') {
      depth -= 1;
      if (depth === 0) {
        return i + 1;
      }
    }
  }

  return -1;
}

function skipWhitespace(text: string, startIndex: number): number {
  let idx = startIndex;
  while (idx < text.length && /\s/.test(text[idx])) {
    idx += 1;
  }
  return idx;
}

function parseFromMarkerLine(text: string): ToolCallV1 | null {
  let searchFrom = 0;
  let lastScannedLineEnd = -1;
  let maxScannedObjectEnd = -1;

  while (searchFrom < text.length) {
    const markerIndex = text.indexOf('TOOL_CALL:', searchFrom);
    if (markerIndex === -1) break;
    const afterMarker = markerIndex + 'TOOL_CALL:'.length;
    const lineEnd = text.indexOf('\n', afterMarker);
    const effectiveLineEnd = lineEnd === -1 ? text.length : lineEnd;

    if (effectiveLineEnd > lastScannedLineEnd) {
      const sameLineTail = text.slice(afterMarker, effectiveLineEnd).trim();
      if (sameLineTail && sameLineTail.includes('{')) {
        const parsed =
          parseFromJsonObjects(sameLineTail) ??
          parseToolCallCandidate(sameLineTail);
        if (parsed) return parsed;
      }
      lastScannedLineEnd = effectiveLineEnd;
    }

    const restStart = skipWhitespace(text, afterMarker);
    if (
      restStart < text.length &&
      text[restStart] === '{' &&
      restStart >= maxScannedObjectEnd
    ) {
      const objectEnd = findBalancedJsonObjectEnd(text, restStart);
      if (objectEnd !== -1) {
        const parsed = parseToolCallCandidate(text.slice(restStart, objectEnd));
        if (parsed) return parsed;
        maxScannedObjectEnd = objectEnd;
      } else {
        maxScannedObjectEnd = text.length;
      }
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
