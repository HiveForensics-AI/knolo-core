import { getTextEncoder } from '../../../utils/utf8.js';
import { CEG_LIMITS, type CegLimits } from './constants.js';
import { diagnostic, type CegDiagnostic } from './diagnostics.js';
import { parseJsonText } from './json.js';
import { interpretCegSource, type InterpretedSource } from './model.js';
import { parseYamlSubset } from './yaml.js';

type AuthoringDocumentParse =
  { ok: true; value: unknown } | { ok: false; diagnostics: CegDiagnostic[] };

const DEFAULT_LIMITS: Readonly<CegLimits> = Object.freeze({ ...CEG_LIMITS });
const LIMIT_KEYS = Object.keys(DEFAULT_LIMITS) as Array<keyof CegLimits>;
const LIMIT_KEY_SET: ReadonlySet<string> = new Set<string>(LIMIT_KEYS);

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function sanitizeLimits(
  limits: Partial<CegLimits> | undefined
):
  { ok: true; value: CegLimits } | { ok: false; diagnostics: CegDiagnostic[] } {
  if (limits === undefined) return { ok: true, value: { ...DEFAULT_LIMITS } };
  if (!isPlainRecord(limits)) {
    return {
      ok: false,
      diagnostics: [
        diagnostic(
          'error',
          'CEG_LIMIT_INVALID',
          '',
          'CEG limits must be a plain object.'
        ),
      ],
    };
  }
  const resolved: CegLimits = { ...DEFAULT_LIMITS };
  for (const key of Reflect.ownKeys(limits)) {
    if (typeof key !== 'string' || !LIMIT_KEY_SET.has(key)) {
      const label = typeof key === 'string' ? key : String(key);
      return {
        ok: false,
        diagnostics: [
          diagnostic(
            'error',
            'CEG_LIMIT_INVALID',
            label,
            `Unknown CEG limit "${label}".`
          ),
        ],
      };
    }
    const limitKey = key as keyof CegLimits;
    let raw: unknown;
    try {
      raw = limits[limitKey];
    } catch {
      return {
        ok: false,
        diagnostics: [
          diagnostic(
            'error',
            'CEG_LIMIT_INVALID',
            key,
            `CEG limit "${key}" threw while reading.`
          ),
        ],
      };
    }
    if (raw === undefined) continue;
    if (
      typeof raw !== 'number' ||
      !Number.isSafeInteger(raw) ||
      raw < 0 ||
      Object.is(raw, -0)
    ) {
      return {
        ok: false,
        diagnostics: [
          diagnostic(
            'error',
            'CEG_LIMIT_INVALID',
            key,
            `CEG limit "${key}" must be a non-negative safe integer.`
          ),
        ],
      };
    }
    resolved[limitKey] = raw;
  }
  return { ok: true, value: resolved };
}

function parseAuthoringDocumentWithLimits(
  text: string,
  resolved: CegLimits
): AuthoringDocumentParse {
  if (typeof text !== 'string') {
    return {
      ok: false,
      diagnostics: [
        diagnostic('error', 'CEG_PARSE', '', 'CEG source must be a string.'),
      ],
    };
  }
  if (
    text.length > resolved.maxSourceBytes ||
    getTextEncoder().encode(text).byteLength > resolved.maxSourceBytes
  ) {
    return {
      ok: false,
      diagnostics: [
        diagnostic(
          'error',
          'CEG_LIMIT_EXCEEDED',
          '',
          `Source exceeds ${resolved.maxSourceBytes} bytes.`
        ),
      ],
    };
  }
  const trimmed = text.trimStart();
  if (!trimmed.startsWith('{') && !trimmed.startsWith('['))
    return parseYamlSubset(text, resolved);
  // Editors on Windows often save UTF-8 with a byte order mark. trimStart skips
  // it and the YAML parser reads past it, but JSON.parse rejects it, so drop one
  // leading U+FEFF on the JSON path only. The size limit still counts the text
  // as given, as it does for YAML.
  if (text.charCodeAt(0) !== 0xfeff) return parseJsonText(text, resolved);
  return parseJsonText(text.slice(1), resolved);
}

export function parseCegSource(
  text: string,
  limits?: Partial<CegLimits>
): InterpretedSource {
  const sanitized = sanitizeLimits(limits);
  if (!sanitized.ok) return sanitized;
  const parsed = parseAuthoringDocumentWithLimits(text, sanitized.value);
  if (!parsed.ok) return parsed;
  return interpretCegSource(parsed.value, sanitized.value);
}

/** JSON or block YAML, without interpreting the value as CEG Source. */
export function parseAuthoringDocument(
  text: string,
  limits?: Partial<CegLimits>
): AuthoringDocumentParse {
  const sanitized = sanitizeLimits(limits);
  if (!sanitized.ok) return sanitized;
  return parseAuthoringDocumentWithLimits(text, sanitized.value);
}
