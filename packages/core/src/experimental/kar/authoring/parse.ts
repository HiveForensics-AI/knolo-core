import { resolveLimits, type CegLimits } from './constants.js';
import { parseJsonText } from './json.js';
import { interpretCegSource, type InterpretedSource } from './model.js';
import { parseYamlSubset } from './yaml.js';

export function parseCegSource(text: string, limits?: Partial<CegLimits>): InterpretedSource {
  const parsed = parseAuthoringDocument(text, limits);
  if (!parsed.ok) return parsed;
  return interpretCegSource(parsed.value, resolveLimits(limits));
}

/** JSON or block YAML, without interpreting the value as CEG Source. */
export function parseAuthoringDocument(text: string, limits?: Partial<CegLimits>) {
  const resolved = resolveLimits(limits);
  const trimmed = text.trimStart();
  if (!trimmed.startsWith('{') && !trimmed.startsWith('[')) return parseYamlSubset(text, resolved);
  // Editors on Windows often save UTF-8 with a byte order mark. trimStart skips
  // it and the YAML parser reads past it, but JSON.parse rejects it, so drop one
  // leading U+FEFF on the JSON path only. The size limit still counts the text
  // as given, as it does for YAML.
  if (text.charCodeAt(0) !== 0xfeff || text.length > resolved.maxSourceBytes) return parseJsonText(text, resolved);
  return parseJsonText(text.slice(1), resolved);
}
