import type { CegLimits } from './constants.js';
import { diagnostic, type CegDiagnostic } from './diagnostics.js';

export type YamlParse =
  | { ok: true; value: unknown }
  | { ok: false; diagnostics: CegDiagnostic[] };

type Line = { indent: number; text: string; number: number };

/**
 * Block-YAML subset for CEG Source.
 * Flow collections, anchors, and tabs are rejected.
 * JSON remains available for the same object model.
 */
export function parseYamlSubset(text: string, limits: CegLimits): YamlParse {
  if (typeof text !== 'string') {
    return fail('CEG_PARSE', '', 'CEG source must be a string.');
  }
  const safeLimits = snapshotLimits(limits);
  if (!safeLimits) {
    return fail('CEG_LIMIT_EXCEEDED', '', 'Invalid CEG YAML limits.');
  }
  if (text.length > safeLimits.maxSourceBytes) {
    return fail('CEG_LIMIT_EXCEEDED', '', `Source exceeds ${safeLimits.maxSourceBytes} bytes.`);
  }
  if (text.includes('\0')) return fail('CEG_PARSE', '', 'Source contains a NUL byte.');
  const raw = text.split(/\r\n|\n|\r/);
  if (raw.length > safeLimits.maxLines) {
    return fail('CEG_LIMIT_EXCEEDED', '', `Source exceeds ${safeLimits.maxLines} lines.`);
  }
  const lines: Line[] = [];
  for (let index = 0; index < raw.length; index += 1) {
    const line = raw[index] ?? '';
    if (line.includes('\t')) {
      return fail('CEG_YAML_TAB', String(index + 1), 'Tabs are not allowed in CEG YAML. Use spaces.');
    }
    const stripped = stripComment(line);
    if (stripped.trim().length === 0) continue;
    const indent = leadingSpaces(stripped);
    lines.push({ indent, text: stripped.slice(indent).trimEnd(), number: index + 1 });
  }
  if (lines.length === 0) return fail('CEG_PARSE', '', 'CEG source is empty.');
  try {
    const parsed = parseNode(lines, 0, safeLimits, 0);
    if (parsed.index !== lines.length) {
      const extra = lines[parsed.index];
      return fail('CEG_PARSE', String(extra?.number ?? ''), 'Unexpected trailing YAML content.');
    }
    return { ok: true, value: parsed.value };
  } catch (error) {
    if (error instanceof YamlError) return { ok: false, diagnostics: [error.diagnostic] };
    throw error;
  }
}


const NOOP = (): void => {};
const OBJECT_TO_STRING = Object.prototype.toString;
const DATE_VALUE_OF = Date.prototype.valueOf;
const MAP_HAS = Map.prototype.has;
const SET_HAS = Set.prototype.has;
const WEAK_MAP_HAS = WeakMap.prototype.has;
const WEAK_SET_HAS = WeakSet.prototype.has;
const REGEXP_EXEC = RegExp.prototype.exec;
const PROMISE_THEN = Promise.prototype.then;
const ARRAY_BUFFER_BYTE_LENGTH_PROBE = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'byteLength'
)?.get;
const SHARED_ARRAY_BUFFER_BYTE_LENGTH_PROBE =
  typeof SharedArrayBuffer === 'function'
    ? Object.getOwnPropertyDescriptor(SharedArrayBuffer.prototype, 'byteLength')?.get
    : undefined;
const DATA_VIEW_BYTE_LENGTH_PROBE = Object.getOwnPropertyDescriptor(
  DataView.prototype,
  'byteLength'
)?.get;
const TYPED_ARRAY_TAG_PROBE = Object.getOwnPropertyDescriptor(
  Object.getPrototypeOf(Uint8Array.prototype),
  Symbol.toStringTag
)?.get;
const BOOLEAN_VALUE_OF = Boolean.prototype.valueOf;
const NUMBER_VALUE_OF = Number.prototype.valueOf;
const STRING_VALUE_OF = String.prototype.valueOf;
const SYMBOL_VALUE_OF = Symbol.prototype.valueOf;
const BIGINT_VALUE_OF =
  typeof BigInt === 'function' ? BigInt.prototype.valueOf : undefined;
const ERROR_IS_ERROR = (
  Error as unknown as { isError?: (value: unknown) => boolean }
).isError;

function hasExoticBrand(value: object): boolean {
  if (Object.prototype.hasOwnProperty.call(value, Symbol.toStringTag)) return true;
  if (typeof ERROR_IS_ERROR === 'function') {
    if (ERROR_IS_ERROR(value)) return true;
  } else {
    try {
      if (OBJECT_TO_STRING.call(value) === '[object Error]') return true;
    } catch {
      return true;
    }
  }
  try {
    if (OBJECT_TO_STRING.call(value) !== '[object Object]') return true;
  } catch {
    return true;
  }
  if (TYPED_ARRAY_TAG_PROBE) {
    try {
      if (TYPED_ARRAY_TAG_PROBE.call(value) !== undefined) return true;
    } catch {
      // Non-TypedArray throws or returns undefined.
    }
  }
  try { DATE_VALUE_OF.call(value); return true; } catch { /* not Date */ }
  try { MAP_HAS.call(value, undefined); return true; } catch { /* not Map */ }
  try { SET_HAS.call(value, undefined); return true; } catch { /* not Set */ }
  try { WEAK_MAP_HAS.call(value, value); return true; } catch { /* not WeakMap */ }
  try { WEAK_SET_HAS.call(value, value); return true; } catch { /* not WeakSet */ }
  try { REGEXP_EXEC.call(value, ''); return true; } catch { /* not RegExp */ }
  try { PROMISE_THEN.call(value, NOOP, NOOP); return true; } catch { /* not Promise */ }
  if (ARRAY_BUFFER_BYTE_LENGTH_PROBE) {
    try { ARRAY_BUFFER_BYTE_LENGTH_PROBE.call(value); return true; } catch { /* not ArrayBuffer */ }
  }
  if (SHARED_ARRAY_BUFFER_BYTE_LENGTH_PROBE) {
    try { SHARED_ARRAY_BUFFER_BYTE_LENGTH_PROBE.call(value); return true; } catch { /* not SharedArrayBuffer */ }
  }
  if (DATA_VIEW_BYTE_LENGTH_PROBE) {
    try { DATA_VIEW_BYTE_LENGTH_PROBE.call(value); return true; } catch { /* not DataView */ }
  }
  try { BOOLEAN_VALUE_OF.call(value); return true; } catch { /* not Boolean */ }
  try { NUMBER_VALUE_OF.call(value); return true; } catch { /* not Number */ }
  try { STRING_VALUE_OF.call(value); return true; } catch { /* not String */ }
  try { SYMBOL_VALUE_OF.call(value); return true; } catch { /* not Symbol */ }
  if (BIGINT_VALUE_OF) {
    try { BIGINT_VALUE_OF.call(value); return true; } catch { /* not BigInt */ }
  }
  return false;
}

function snapshotLimits(limits: CegLimits): Pick<CegLimits, 'maxSourceBytes' | 'maxLines' | 'maxDepth'> | null {
  if (!limits || typeof limits !== 'object') return null;
  try {
    if (Array.isArray(limits)) return null;
    const proto = Object.getPrototypeOf(limits);
    if (proto !== Object.prototype && proto !== null) return null;
    if (hasExoticBrand(limits)) return null;
    const hasOwn = Object.prototype.hasOwnProperty;
    if (
      !hasOwn.call(limits, 'maxSourceBytes') ||
      !hasOwn.call(limits, 'maxLines') ||
      !hasOwn.call(limits, 'maxDepth')
    ) {
      return null;
    }
    const maxSourceBytes = limits.maxSourceBytes;
    const maxLines = limits.maxLines;
    const maxDepth = limits.maxDepth;
    if (!isPositiveSafeInt(maxSourceBytes) || !isPositiveSafeInt(maxLines) || !isNonNegativeSafeInt(maxDepth)) {
      return null;
    }
    return { maxSourceBytes, maxLines, maxDepth };
  } catch {
    return null;
  }
}

function isPositiveSafeInt(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0;
}

function isNonNegativeSafeInt(value: unknown): value is number {
  return (
    typeof value === 'number' &&
    Number.isSafeInteger(value) &&
    value >= 0 &&
    !Object.is(value, -0)
  );
}

class YamlError extends Error {
  readonly diagnostic: CegDiagnostic;

  constructor(code: string, path: string, message: string) {
    super(message);
    this.diagnostic = diagnostic('error', code, path, message);
  }
}

type ParsedLimits = Pick<CegLimits, 'maxSourceBytes' | 'maxLines' | 'maxDepth'>;

function parseNode(
  lines: Line[],
  index: number,
  limits: ParsedLimits,
  depth: number,
): { value: unknown; index: number } {
  if (depth > limits.maxDepth) {
    throw new YamlError('CEG_LIMIT_EXCEEDED', String(lines[index]?.number ?? ''), 'YAML nesting is too deep.');
  }
  const line = lines[index];
  if (!line) throw new YamlError('CEG_PARSE', '', 'Expected a YAML value.');
  if (line.text === '-' || line.text.startsWith('- ')) return parseSequence(lines, index, limits, depth);
  return parseMap(lines, index, limits, depth);
}

function parseMap(
  lines: Line[],
  index: number,
  limits: ParsedLimits,
  depth: number,
): { value: Record<string, unknown>; index: number } {
  const indent = lines[index]?.indent ?? 0;
  const map: Record<string, unknown> = {};
  let cursor = index;
  while (cursor < lines.length) {
    const line = lines[cursor];
    if (!line || line.indent < indent) break;
    if (line.indent > indent) {
      throw new YamlError('CEG_PARSE', String(line.number), 'YAML indentation does not match an open map.');
    }
    if (line.text.startsWith('- ') || line.text === '-') break;
    const split = splitKey(line.text, line.number);
    if (Object.prototype.hasOwnProperty.call(map, split.key)) {
      throw new YamlError('CEG_DUPLICATE_KEY', `${line.number}`, `Duplicate YAML key "${split.key}".`);
    }
    if (split.rest === undefined) {
      const next = lines[cursor + 1];
      if (!next || next.indent <= indent) {
        map[split.key] = null;
        cursor += 1;
        continue;
      }
      const nested = parseNode(lines, cursor + 1, limits, depth + 1);
      map[split.key] = nested.value;
      cursor = nested.index;
      continue;
    }
    map[split.key] = parseScalar(split.rest, line.number);
    cursor += 1;
  }
  return { value: map, index: cursor };
}

function parseSequence(
  lines: Line[],
  index: number,
  limits: ParsedLimits,
  depth: number,
): { value: unknown[]; index: number } {
  const indent = lines[index]?.indent ?? 0;
  const items: unknown[] = [];
  let cursor = index;
  while (cursor < lines.length) {
    const line = lines[cursor];
    if (!line || line.indent < indent) break;
    if (line.indent > indent) {
      throw new YamlError('CEG_PARSE', String(line.number), 'YAML indentation does not match an open list.');
    }
    if (!(line.text === '-' || line.text.startsWith('- '))) break;
    const rest = line.text === '-' ? '' : line.text.slice(2).trim();
    if (rest.length === 0) {
      const next = lines[cursor + 1];
      if (!next || next.indent <= indent) {
        items.push(null);
        cursor += 1;
        continue;
      }
      const nested = parseNode(lines, cursor + 1, limits, depth + 1);
      items.push(nested.value);
      cursor = nested.index;
      continue;
    }
    if (isKeyLine(rest)) {
      const inline = splitKey(rest, line.number);
      const item: Record<string, unknown> = {};
      const itemIndent = indent + 2;
      if (inline.rest === undefined) {
        const next = lines[cursor + 1];
        if (
          next &&
          (next.indent > itemIndent ||
            (next.indent === itemIndent && (next.text === '-' || next.text.startsWith('- '))))
        ) {
          const nested = parseNode(lines, cursor + 1, limits, depth + 1);
          item[inline.key] = nested.value;
          cursor = nested.index;
        } else {
          item[inline.key] = null;
          cursor += 1;
        }
      } else {
        item[inline.key] = parseScalar(inline.rest, line.number);
        cursor += 1;
      }
      while (cursor < lines.length) {
        const follow = lines[cursor];
        if (!follow || follow.indent < itemIndent) break;
        if (follow.text.startsWith('- ') || follow.text === '-') break;
        if (follow.indent > itemIndent) {
          throw new YamlError('CEG_PARSE', String(follow.number), 'YAML indentation does not match a list item.');
        }
        const field = splitKey(follow.text, follow.number);
        if (Object.prototype.hasOwnProperty.call(item, field.key)) {
          throw new YamlError('CEG_DUPLICATE_KEY', String(follow.number), `Duplicate YAML key "${field.key}".`);
        }
        if (field.rest === undefined) {
          const next = lines[cursor + 1];
          if (!next || next.indent <= follow.indent) {
            item[field.key] = null;
            cursor += 1;
            continue;
          }
          const nested = parseNode(lines, cursor + 1, limits, depth + 1);
          item[field.key] = nested.value;
          cursor = nested.index;
          continue;
        }
        item[field.key] = parseScalar(field.rest, follow.number);
        cursor += 1;
      }
      items.push(item);
      continue;
    }
    items.push(parseScalar(rest, line.number));
    cursor += 1;
  }
  return { value: items, index: cursor };
}

function splitKey(text: string, line: number): { key: string; rest: string | undefined } {
  if (text.startsWith('-') || text.startsWith('{') || text.startsWith('[')) {
    throw new YamlError('CEG_YAML_UNSUPPORTED', String(line), 'Flow YAML and nested dashes in keys are not accepted.');
  }
  let quote: '"' | "'" | null = null;
  for (let index = 0; index < text.length; index += 1) {
    const ch = text[index];
    if (quote) {
      if (ch === '\\' && quote === '"') {
        index += 1;
        continue;
      }
      if (ch === quote) quote = null;
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      continue;
    }
    if (ch === ':') {
      const key = text.slice(0, index).trim();
      const after = text.slice(index + 1);
      if (key.length === 0) throw new YamlError('CEG_PARSE', String(line), 'YAML key is empty.');
      if (after.length === 0) return { key: guardKey(unquoteKey(key, line), line), rest: undefined };
      if (!after.startsWith(' ')) throw new YamlError('CEG_PARSE', String(line), 'YAML keys require ": " before a value.');
      return { key: guardKey(unquoteKey(key, line), line), rest: after.trim() };
    }
  }
  throw new YamlError('CEG_PARSE', String(line), 'Expected a YAML key.');
}

function guardKey(key: string, line: number): string {
  if (key === '__proto__' || key === 'prototype' || key === 'constructor') {
    throw new YamlError('CEG_PARSE', String(line), `YAML key "${key}" is not allowed.`);
  }
  return key;
}

function unquoteKey(key: string, line: number): string {
  if (key.startsWith('"') || key.startsWith("'")) {
    const value = parseScalar(key, line);
    if (typeof value !== 'string' || value.length === 0) {
      throw new YamlError('CEG_PARSE', String(line), 'YAML key is empty.');
    }
    return value;
  }
  if (key.includes('#')) throw new YamlError('CEG_PARSE', String(line), 'Unquoted YAML key contains "#".');
  return key;
}

function isKeyLine(text: string): boolean {
  if (text.startsWith('"') || text.startsWith("'")) return false;
  const colon = text.indexOf(':');
  return colon > 0 && (text.length === colon + 1 || text[colon + 1] === ' ');
}

function parseScalar(text: string, line: number): unknown {
  if (text.startsWith('{') || text.startsWith('[')) {
    throw new YamlError('CEG_YAML_UNSUPPORTED', String(line), 'Flow YAML collections are not accepted. Use block YAML or JSON.');
  }
  if (text.startsWith('|') || text.startsWith('>')) {
    throw new YamlError('CEG_YAML_UNSUPPORTED', String(line), 'Multiline YAML scalars are not accepted.');
  }
  if (text.startsWith('"')) return parseDouble(text, line);
  if (text.startsWith("'")) return parseSingle(text, line);
  if (text === 'null' || text === '~' || text === 'Null' || text === 'NULL') return null;
  if (text === 'true' || text === 'True' || text === 'TRUE') return true;
  if (text === 'false' || text === 'False' || text === 'FALSE') return false;
  if (/^-?(0|[1-9][0-9]*)$/.test(text)) {
    const value = Number(text);
    if (!Number.isSafeInteger(value)) {
      throw new YamlError('CEG_LIMIT_EXCEEDED', String(line), 'Integer is outside the safe integer range.');
    }
    return value;
  }
  return text;
}

function parseDouble(text: string, line: number): string {
  if (!text.startsWith('"') || text.length < 2) {
    throw new YamlError('CEG_PARSE', String(line), 'Unclosed double quote.');
  }
  let out = '';
  for (let index = 1; index < text.length; index += 1) {
    const ch = text[index];
    if (ch === '"') {
      if (index !== text.length - 1) {
        throw new YamlError('CEG_PARSE', String(line), 'Unexpected characters after closing double quote.');
      }
      return out;
    }
    if (ch === '\\') {
      const next = text[index + 1];
      if (next === undefined) {
        throw new YamlError('CEG_PARSE', String(line), 'Unclosed escape sequence.');
      }
      if (next === '"' || next === '\\' || next === '/') out += next;
      else if (next === 'n') out += '\n';
      else if (next === 't') out += '\t';
      else throw new YamlError('CEG_PARSE', String(line), 'Unsupported string escape.');
      index += 1;
      continue;
    }
    out += ch ?? '';
  }
  throw new YamlError('CEG_PARSE', String(line), 'Unclosed double quote.');
}

function parseSingle(text: string, line: number): string {
  if (!text.startsWith("'") || text.length < 2) {
    throw new YamlError('CEG_PARSE', String(line), 'Unclosed single quote.');
  }
  let out = '';
  for (let index = 1; index < text.length; index += 1) {
    const ch = text[index];
    if (ch === "'") {
      if (text[index + 1] === "'") {
        out += "'";
        index += 1;
        continue;
      }
      if (index !== text.length - 1) {
        throw new YamlError('CEG_PARSE', String(line), 'Unescaped single quote.');
      }
      return out;
    }
    out += ch ?? '';
  }
  throw new YamlError('CEG_PARSE', String(line), 'Unclosed single quote.');
}

function stripComment(line: string): string {
  let quote: '"' | "'" | null = null;
  for (let index = 0; index < line.length; index += 1) {
    const ch = line[index];
    if (quote) {
      if (ch === '\\' && quote === '"') {
        index += 1;
        continue;
      }
      if (ch === quote) quote = null;
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      continue;
    }
    if (ch === '#') return line.slice(0, index);
  }
  return line;
}

function leadingSpaces(line: string): number {
  let count = 0;
  while (line[count] === ' ') count += 1;
  return count;
}

function fail(code: string, path: string, message: string): YamlParse {
  return { ok: false, diagnostics: [diagnostic('error', code, path, message)] };
}
