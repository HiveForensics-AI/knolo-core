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
// If an earlier `{` in prose is never closed, fall back to balanced inner
// `{...}` groups discovered in the same O(N) pass.
function parseFromJsonObjects(text: string): ToolCallV1 | null {
  const stack: number[] = [];
  const unclosedCandidates: Array<{ start: number; end: number }> = [];
  let inString = false;
  let escaped = false;

  for (let i = 0; i < text.length; i++) {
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
        const parsed = parseToolCallCandidate(text.slice(start, end));
        if (parsed) return parsed;
        unclosedCandidates.length = 0;
      } else {
        unclosedCandidates.push({ start, end });
      }
    }
  }

  if (stack.length > 0 && unclosedCandidates.length > 0) {
    unclosedCandidates.sort((a, b) => a.start - b.start || b.end - a.end);
    for (const candidate of unclosedCandidates) {
      const parsed = parseToolCallCandidate(
        text.slice(candidate.start, candidate.end)
      );
      if (parsed) return parsed;
    }
  }

  return null;
}

function parseFromMarkerLine(text: string): ToolCallV1 | null {
  const lines = text.split(/\r?\n/);
  for (const line of lines) {
    const markerIndex = line.indexOf('TOOL_CALL:');
    if (markerIndex === -1) continue;
    const tail = line.slice(markerIndex + 'TOOL_CALL:'.length).trim();
    if (!tail) continue;

    const parsed = parseFromJsonObjects(tail) ?? parseToolCallCandidate(tail);
    if (parsed) return parsed;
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
