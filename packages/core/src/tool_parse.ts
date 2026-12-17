import { isToolCallV1, type ToolCallV1 } from './tools.js';

function tryParseJson(input: string): unknown | null {
  try {
    return JSON.parse(input);
  } catch {
    return null;
  }
}

// Find the next top-level `{...}` group at or after `from`. String state is only
// tracked inside a group, so a stray `"` in the prose before the JSON (for
// example `12" pipe`) cannot hide a later object.
function findBalancedJsonObject(
  text: string,
  from = 0
): { start: number; end: number } | null {
  let depth = 0;
  let start = -1;
  let inString = false;
  let escaped = false;

  for (let i = from; i < text.length; i++) {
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

    if (depth === 0) {
      if (char === '{') {
        start = i;
        depth = 1;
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
      if (depth === 0) return { start, end: i + 1 };
    }
  }

  return null;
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

function parseFromMarkerLine(text: string): ToolCallV1 | null {
  const lines = text.split(/\r?\n/);
  for (const line of lines) {
    const markerIndex = line.indexOf('TOOL_CALL:');
    if (markerIndex === -1) continue;
    const tail = line.slice(markerIndex + 'TOOL_CALL:'.length).trim();
    if (!tail) continue;

    const found = findBalancedJsonObject(tail);
    const objectText = found ? tail.slice(found.start, found.end) : tail;
    const parsed = parseToolCallCandidate(objectText);
    if (parsed) return parsed;
  }
  return null;
}

// Try each top-level `{...}` group in order, so an unrelated brace group such
// as `{query}` or `{"note":"hi"}` before the call does not end the search.
function parseFromJsonObjects(text: string): ToolCallV1 | null {
  let from = 0;
  for (;;) {
    const found = findBalancedJsonObject(text, from);
    if (!found) return null;
    const parsed = parseToolCallCandidate(text.slice(found.start, found.end));
    if (parsed) return parsed;
    from = found.end;
  }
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
