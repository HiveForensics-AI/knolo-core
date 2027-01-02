const PACK_SPEC_PATTERN =
  /^(?<publisher>[a-z0-9-]+)\/(?<slug>[a-z0-9-]+)(?:@(?<version>[^@]+))?$/;
const VERSION_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._+-]{0,127}$/;

export function parsePackSpec(value) {
  if (typeof value !== 'string' || !value.trim())
    throw new Error('Pack spec must be publisher/slug[@version].');
  if (/[\x00-\x1f\x7f]/.test(value))
    throw new Error(
      `Invalid pack spec: ${value}. Expected publisher/slug[@version].`
    );
  const match = PACK_SPEC_PATTERN.exec(value.trim());
  if (!match)
    throw new Error(
      `Invalid pack spec: ${value}. Expected publisher/slug[@version].`
    );
  const version = match.groups.version;
  if (
    version !== undefined &&
    (!VERSION_PATTERN.test(version) || version.includes('..'))
  ) {
    throw new Error(
      `Invalid pack spec: ${value}. Expected publisher/slug[@version].`
    );
  }

  return {
    publisher: match.groups.publisher,
    slug: match.groups.slug,
    version: version || 'latest',
    name: `${match.groups.publisher}/${match.groups.slug}`,
  };
}

export function parsePackName(value) {
  const parsed = parsePackSpec(value);
  if (value.trim().includes('@'))
    throw new Error(`Pack name must not include a version: ${value}`);
  return parsed;
}
