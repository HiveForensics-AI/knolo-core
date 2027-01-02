/** `null` stands for any number of items, a function for one item. */
type Pattern<T> = Array<((item: T) => boolean) | null>;

export type IgnoreRule = {
  /** Path of the folder that holds the `.gitignore`, as segments. */
  base: readonly string[];
  negated: boolean;
  directoryOnly: boolean;
  /** Matches the path below `base`, as segments. */
  segments: Pattern<string>;
};

/** Reads the rules of one `.gitignore`. A line that git would never match is left out. */
export function parseIgnoreRules(
  text: string,
  base: readonly string[]
): IgnoreRule[] {
  const rules: IgnoreRule[] = [];
  for (const raw of text.replace(/^\uFEFF/u, '').split('\n')) {
    let line = trimEnd(raw.replace(/\r$/u, ''));
    if (line === '' || line.startsWith('#')) continue;
    const negated = line.startsWith('!');
    if (negated) line = line.slice(1);
    const directoryOnly = line.endsWith('/');
    if (directoryOnly) line = line.slice(0, -1);
    const segments = parseGlob(line);
    if (segments) rules.push({ base, negated, directoryOnly, segments });
  }
  return rules;
}

/** The last rule that matches decides, as in git. */
export function isIgnored(
  rules: readonly IgnoreRule[],
  path: readonly string[],
  isDirectory: boolean
): boolean {
  for (let index = rules.length - 1; index >= 0; index -= 1) {
    const rule = rules[index] as IgnoreRule;
    if (rule.directoryOnly && !isDirectory) continue;
    if (matches(rule.segments, path.slice(rule.base.length)))
      return !rule.negated;
  }
  return false;
}

function trimEnd(line: string): string {
  let end = line.length;
  while (line[end - 1] === ' ' && line[end - 2] !== '\\') end -= 1;
  return line.slice(0, end);
}

function parseGlob(glob: string): Pattern<string> | undefined {
  // A glob without a slash matches a name in any folder below.
  const anchored = glob.includes('/');
  const parts = (glob.startsWith('/') ? glob.slice(1) : glob).split('/');
  if (parts.includes('')) return undefined;
  const segments: Pattern<string> = anchored ? [] : [null];
  for (const [index, part] of parts.entries()) {
    if (part === '**' && anchored) {
      // `a/**` is everything below `a`, but not `a` itself.
      if (index === parts.length - 1) segments.push(() => true);
      segments.push(null);
      continue;
    }
    const name = parseName(part);
    if (!name) return undefined;
    segments.push((segment) => matches(name, [...segment]));
  }
  return segments;
}

function parseName(part: string): Pattern<string> | undefined {
  const chars = [...part];
  const pattern: Pattern<string> = [];
  for (let index = 0; index < chars.length; index += 1) {
    const char = chars[index];
    if (char === '*') pattern.push(null);
    else if (char === '?') pattern.push(() => true);
    else if (char === '[') {
      const set = parseSet(chars, index + 1);
      if (!set) return undefined;
      pattern.push(set.matches);
      index = set.end;
    } else {
      const literal = char === '\\' ? chars[(index += 1)] : char;
      if (literal === undefined) return undefined;
      pattern.push((item) => item === literal);
    }
  }
  return pattern;
}

/** Reads `[a-z]`, `[!a-z]` or `[^a-z]` from the character after the bracket. */
function parseSet(
  chars: readonly string[],
  start: number
): { matches: (item: string) => boolean; end: number } | undefined {
  const negated = chars[start] === '!' || chars[start] === '^';
  const first = negated ? start + 1 : start;
  const ranges: Array<[number, number]> = [];
  const read = (index: number): [number, number] | undefined => {
    const at = chars[index] === '\\' ? index + 1 : index;
    const point = chars[at]?.codePointAt(0);
    return point === undefined ? undefined : [point, at];
  };
  let index = first;
  while (index < chars.length) {
    if (chars[index] === ']' && index > first) {
      return {
        matches: (item) => {
          const point = item.codePointAt(0) as number;
          const found = ranges.some(
            ([low, high]) => low <= point && point <= high
          );
          return found !== negated;
        },
        end: index,
      };
    }
    const low = read(index);
    if (!low) return undefined;
    let high = low;
    if (chars[low[1] + 1] === '-' && chars[low[1] + 2] !== ']') {
      const after = read(low[1] + 2);
      if (!after) return undefined;
      high = after;
    }
    ranges.push([low[0], high[0]]);
    index = high[1] + 1;
  }
  return undefined;
}

/** Goes back to the last wildcard only, so a long pattern cannot make this slow. */
function matches<T>(pattern: Pattern<T>, items: readonly T[]): boolean {
  let at = 0;
  let index = 0;
  let wildcard = -1;
  let retry = 0;
  while (index < items.length) {
    const token = pattern[at];
    if (token === null) {
      wildcard = at;
      retry = index;
      at += 1;
    } else if (token?.(items[index] as T)) {
      at += 1;
      index += 1;
    } else if (wildcard >= 0) {
      retry += 1;
      index = retry;
      at = wildcard + 1;
    } else return false;
  }
  while (pattern[at] === null) at += 1;
  return at === pattern.length;
}
