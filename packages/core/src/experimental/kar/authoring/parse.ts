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
  // Editors on Windows often save UTF-8 with a byte order mark. YAML already
  // reads past it; JSON.parse does not, so drop one leading U+FEFF for both.
  const source = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
  const trimmed = source.trimStart();
  return trimmed.startsWith('{') || trimmed.startsWith('[')
    ? parseJsonText(source, resolved)
    : parseYamlSubset(source, resolved);
}
