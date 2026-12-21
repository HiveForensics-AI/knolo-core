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

function closingBacktickFenceLength(line: string): number {
  const trimmed = line.trim();
  if (trimmed.length < 3) return 0;
  for (let i = 0; i < trimmed.length; i += 1) {
    if (trimmed[i] !== '`') return 0;
  }
  return trimmed.length;
}

function parseFromFencedBlock(text: string): ToolCallV1 | null {
  const lines = text.split(/\r?\n/);
  const lineCount = lines.length;
  const closingLen = new Int32Array(lineCount);
  const maxClosingAfter = new Int32Array(lineCount);
  for (let i = 0; i < lineCount; i += 1) {
    closingLen[i] = closingBacktickFenceLength(lines[i]);
  }
  let suffixMax = 0;
  for (let i = lineCount - 1; i >= 0; i -= 1) {
    maxClosingAfter[i] = suffixMax;
    if (closingLen[i] > suffixMax) {
      suffixMax = closingLen[i];
    }
  }

  // Shared linear work budget: every line scanned and every character sliced
  // or handed to JSON.parse is charged here, so hostile inputs such as
  // repeated opening fences cannot cause O(N^2) CPU or memory. Once the
  // budget is exhausted the fenced strategy fails closed.
  let workBudget = Math.max(text.length * 2, 65_536);
  for (let i = 0; i < lineCount; i += 1) {
    workBudget -= 1;
    if (workBudget <= 0) return null;
    const openMatch = /^\s*(`{3,})(?:json)?\s*$/i.exec(lines[i]);
    if (!openMatch) continue;
    const fenceLength = openMatch[1].length;
    if (fenceLength > maxClosingAfter[i]) continue;
    for (let j = i + 1; j < lineCount; j += 1) {
      workBudget -= 1;
      if (workBudget <= 0) return null;
      if (closingLen[j] >= fenceLength) {
        let sliceLen = 0;
        for (let k = i + 1; k < j; k += 1) sliceLen += lines[k].length + 1;
        workBudget -= sliceLen;
        if (workBudget <= 0) return null;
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
  const fencedRegex = /```(?:json)?([\s\S]*?)```/gi;
  let match: RegExpExecArray | null;
  while ((match = fencedRegex.exec(text)) !== null) {
    workBudget -= match[0].length;
    if (workBudget <= 0) return null;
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
    // Nested invalid outer groups (e.g. `{"a":{"a":...{bad}...}}`) would
    // otherwise hand the same inner bytes to JSON.parse once per nesting
    // level, which is O(N^2). Cap the total characters handed to JSON.parse in
    // this fallback to a linear budget so the worst case stays O(N).
    let parseBudget = Math.max(text.length * 4, 65_536);
    invalidOuterInnerCandidates.sort(
      (a, b) => a.start - b.start || b.end - a.end
    );
    let blockedEnd = -1;
    for (const candidate of invalidOuterInnerCandidates) {
      if (candidate.end <= blockedEnd) {
        continue;
      }
      const span = candidate.end - candidate.start;
      if (span > parseBudget) {
        // Fail closed: an enclosing group that could not be verified must
        // never let any of its descendants be extracted.
        if (candidate.end > blockedEnd) {
          blockedEnd = candidate.end;
        }
        continue;
      }
      parseBudget -= span;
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

function buildBraceMatchEnd(text: string): Int32Array {
  const matchEnd = new Int32Array(text.length).fill(-1);
  const stack: number[] = [];
  let inString = false;
  let escaped = false;

  for (let i = 0; i < text.length; i += 1) {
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
      matchEnd[start] = i + 1;
    }
  }

  return matchEnd;
}

// Same brace matching as buildBraceMatchEnd, but brace and string state are
// reset right after every `TOOL_CALL:` marker that is followed by `{`. An
// unclosed `{` or stray `"` earlier in prose (on the same line or not) can
// then no longer hide the marker's own JSON object, including multiline ones.
// Because the stack is cleared at each such marker, every object matched here
// ends before the next resetting marker, so the candidate spans are disjoint
// and parsing them costs O(N) in total.
function buildMarkerResetBraceMatchEnd(text: string): Int32Array {
  const matchEnd = new Int32Array(text.length).fill(-1);
  const resetAt = new Uint8Array(text.length + 1);
  const marker = 'TOOL_CALL:';
  let m = text.indexOf(marker, 0);
  while (m !== -1) {
    const after = m + marker.length;
    const next = skipWhitespace(text, after);
    if (next < text.length && text[next] === '{') resetAt[after] = 1;
    m = text.indexOf(marker, after);
  }
  const stack: number[] = [];
  let inString = false;
  let escaped = false;
  // True while the brace stack was opened by a marker reset and has not yet
  // closed back to depth 0. A `TOOL_CALL: {` that appears inside a JSON
  // string of such a candidate (e.g. `"q": "TOOL_CALL: { x }"`) is string
  // content and must not reset the scanner again.
  let inMarkerCandidate = false;

  for (let i = 0; i < text.length; i += 1) {
    if (resetAt[i] === 1 && !(inMarkerCandidate && inString)) {
      stack.length = 0;
      inString = false;
      escaped = false;
      inMarkerCandidate = true;
    }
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
      if (char === '{') stack.push(i);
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
      matchEnd[start] = i + 1;
      if (stack.length === 0) inMarkerCandidate = false;
    }
  }
  return matchEnd;
}

// Plain forward brace scan from `start` (which must be a `{`) with fresh
// string state and no marker resets. Used only when both precomputed match
// tables failed for a marker object; `budget.left` is shared across all
// markers of one call so the total extra work stays O(N).
function scanBraceEndFrom(
  text: string,
  start: number,
  budget: { left: number }
): number {
  let depth = 0;
  let inString = false;
  let escaped = false;
  for (let i = start; i < text.length; i += 1) {
    if (budget.left <= 0) return -1;
    budget.left -= 1;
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
      if (char === '"') inString = false;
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
      if (depth === 0) return i + 1;
    }
  }
  return -1;
}

function buildLineBraceMatchEnd(
  text: string,
  lineStart: number,
  lineEnd: number,
  initialInString: boolean
): Int32Array {
  const len = lineEnd - lineStart;
  const matchEnd = new Int32Array(len).fill(-1);
  const stack: number[] = [];
  let inString = initialInString;
  let escaped = false;

  for (let i = lineStart; i < lineEnd; i += 1) {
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

    if (char === '"') {
      inString = true;
      continue;
    }
    if (char === '{') {
      stack.push(i - lineStart);
      continue;
    }
    if (char === '}' && stack.length > 0) {
      const start = stack.pop()!;
      matchEnd[start] = i + 1;
    }
  }

  return matchEnd;
}

function skipWhitespace(text: string, startIndex: number): number {
  let idx = startIndex;
  while (idx < text.length && /\s/.test(text[idx])) {
    idx += 1;
  }
  return idx;
}

function parseFromMarkerLine(text: string): ToolCallV1 | null {
  let markerIndex = text.indexOf('TOOL_CALL:', 0);
  if (markerIndex === -1) return null;

  const matchEnd = buildBraceMatchEnd(text);
  const resetMatchEnd = buildMarkerResetBraceMatchEnd(text);
  const visitedObjectStarts = new Set<number>();
  const fallbackScanBudget = { left: Math.max(text.length * 2, 65_536) };
  let lastScannedLineEnd = -1;
  let cachedLineEnd = -1;
  let cachedLineStart = 0;
  let cachedLineMatches: [Int32Array, Int32Array] | null = null;

  while (markerIndex !== -1) {
    const afterMarker = markerIndex + 'TOOL_CALL:'.length;
    const lineEnd = text.indexOf('\n', afterMarker);
    const effectiveLineEnd = lineEnd === -1 ? text.length : lineEnd;
    const nextMarkerIndex = text.indexOf('TOOL_CALL:', afterMarker);

    if (effectiveLineEnd > lastScannedLineEnd) {
      const sameLineTail = text.slice(afterMarker, effectiveLineEnd).trim();
      if (sameLineTail && sameLineTail.includes('{')) {
        const parsed =
          parseFromJsonObjects(sameLineTail) ??
          parseToolCallCandidate(sameLineTail);
        if (parsed) return parsed;
      }
      lastScannedLineEnd = effectiveLineEnd;
    } else {
      const segmentEnd =
        nextMarkerIndex !== -1 && nextMarkerIndex < effectiveLineEnd
          ? nextMarkerIndex
          : effectiveLineEnd;
      const sameLineSegment = text.slice(afterMarker, segmentEnd).trim();
      if (sameLineSegment && sameLineSegment.includes('{')) {
        const parsed =
          parseFromJsonObjects(sameLineSegment) ??
          parseToolCallCandidate(sameLineSegment);
        if (parsed) return parsed;
      }
      if (nextMarkerIndex !== -1 && nextMarkerIndex < effectiveLineEnd) {
        const posOnLine = skipWhitespace(text, afterMarker);
        if (posOnLine < segmentEnd && text[posOnLine] === '{') {
          const afterOpen = skipWhitespace(text, posOnLine + 1);
          if (
            afterOpen < effectiveLineEnd &&
            (text[afterOpen] === '"' || text[afterOpen] === '}')
          ) {
            if (cachedLineEnd !== effectiveLineEnd) {
              const prevNewline = text.lastIndexOf('\n', markerIndex);
              cachedLineStart = prevNewline === -1 ? 0 : prevNewline + 1;
              cachedLineEnd = effectiveLineEnd;
              cachedLineMatches = [
                buildLineBraceMatchEnd(
                  text,
                  cachedLineStart,
                  effectiveLineEnd,
                  false
                ),
                buildLineBraceMatchEnd(
                  text,
                  cachedLineStart,
                  effectiveLineEnd,
                  true
                ),
              ];
            }
            const relPos = posOnLine - cachedLineStart;
            for (const lm of cachedLineMatches!) {
              const end = lm[relPos];
              if (end > segmentEnd) {
                const parsed = parseToolCallCandidate(
                  text.slice(posOnLine, end)
                );
                if (parsed) return parsed;
              }
            }
          }
        }
      }
    }

    let pos = skipWhitespace(text, afterMarker);
    while (
      pos < text.length &&
      text[pos] === '{' &&
      !visitedObjectStarts.has(pos)
    ) {
      visitedObjectStarts.add(pos);
      const primaryEnd = matchEnd[pos];
      const resetEnd = resetMatchEnd[pos];
      if (primaryEnd !== -1) {
        const parsed = parseToolCallCandidate(text.slice(pos, primaryEnd));
        if (parsed) return parsed;
      }
      if (resetEnd !== -1 && resetEnd !== primaryEnd) {
        const parsed = parseToolCallCandidate(text.slice(pos, resetEnd));
        if (parsed) return parsed;
      }
      let objectEnd = primaryEnd !== -1 ? primaryEnd : resetEnd;
      if (objectEnd === -1) {
        const freshEnd = scanBraceEndFrom(text, pos, fallbackScanBudget);
        if (freshEnd !== -1) {
          const parsed = parseToolCallCandidate(text.slice(pos, freshEnd));
          if (parsed) return parsed;
          objectEnd = freshEnd;
        }
      }
      if (objectEnd === -1) break;
      pos = skipWhitespace(text, objectEnd);
    }

    markerIndex = nextMarkerIndex;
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
