const PACK_SPEC_PATTERN =
  /^(?<publisher>[a-z0-9](?:[a-z0-9-]{0,62}[a-z0-9])?)\/(?<slug>[a-z0-9](?:[a-z0-9-]{0,62}[a-z0-9])?)(?:@(?<version>[^@]+))?$/;
const VERSION_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._+-]{0,127}$/;
const RESERVED_IDENTIFIERS = new Set(['__proto__', 'constructor', 'prototype']);

export function parsePackSpec(value) {
  if (typeof value !== 'string' || !value.trim())
    throw new Error('Pack spec must be publisher/slug[@version].');
  const match = PACK_SPEC_PATTERN.exec(value.trim());
  if (!match)
    throw new Error(
      `Invalid pack spec: ${value}. Expected publisher/slug[@version].`
    );
  const { publisher, slug, version } = match.groups;
  if (
    RESERVED_IDENTIFIERS.has(publisher) ||
    RESERVED_IDENTIFIERS.has(slug) ||
    (version !== undefined && RESERVED_IDENTIFIERS.has(version))
  ) {
    throw new Error(
      `Invalid pack spec: ${value}. Expected publisher/slug[@version].`
    );
  }
  if (
    version !== undefined &&
    (!VERSION_PATTERN.test(version) ||
      version.includes('..') ||
      version.endsWith('.'))
  ) {
    throw new Error(
      `Invalid pack spec: ${value}. Expected publisher/slug[@version].`
    );
  }

  return {
    publisher,
    slug,
    version: version || 'latest',
    name: `${publisher}/${slug}`,
  };
}

export function parsePackName(value) {
  const parsed = parsePackSpec(value);
  if (value.includes('@'))
    throw new Error(`Pack name must not include a version: ${value}`);
  return parsed;
}
