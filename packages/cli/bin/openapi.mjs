// Project the documentation in a single OpenAPI file into searchable units.
// No reference resolution, schema expansion or network access.
const METHODS = [
  'get',
  'put',
  'post',
  'delete',
  'options',
  'head',
  'patch',
  'trace',
];

function containerKind(value) {
  if (value === null || typeof value !== 'object') return null;
  try {
    return Array.isArray(value) ? 'array' : 'object';
  } catch {
    // An unknown shape must satisfy neither the object nor the array check.
    return null;
  }
}

export function openapiDocuments(bytes, source, namespace) {
  function fail(detail) {
    throw new Error(`${source}: OpenAPI source ${detail}.`);
  }

  let spec;
  try {
    spec = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
  } catch {
    fail('must be UTF-8 JSON');
  }
  if (
    containerKind(spec) !== 'object' ||
    typeof spec.openapi !== 'string' ||
    !/^3\.[01]\.\d+$/u.test(spec.openapi) ||
    containerKind(spec.paths) !== 'object'
  ) {
    fail('needs version 3.0.x or 3.1.x and a paths object');
  }

  const docs = [];
  for (const [route, item] of Object.entries(spec.paths)) {
    if (route.startsWith('x-')) continue;
    if (!route.startsWith('/') || containerKind(item) !== 'object')
      fail('contains an invalid path item');
    if (Object.hasOwn(item, '$ref')) fail('requires inline path items');
    const pointer = route.replaceAll('~', '~0').replaceAll('/', '~1');
    for (const method of METHODS) {
      if (!Object.hasOwn(item, method)) continue;
      const operation = item[method];
      const heading = `${method.toUpperCase()} ${route}`;
      if (containerKind(operation) !== 'object')
        fail(`requires an object for ${heading}`);
      const lines = [heading];
      for (const key of ['operationId', 'summary', 'description']) {
        const value = operation[key];
        if (value === undefined) continue;
        if (typeof value !== 'string')
          fail(`requires a string for ${heading} ${key}`);
        if (value.trim()) lines.push(value);
      }
      const { tags, responses } = operation;
      if (tags !== undefined) {
        if (
          containerKind(tags) !== 'array' ||
          tags.some((tag) => typeof tag !== 'string')
        ) {
          fail(`requires string tags for ${heading}`);
        }
        if (tags.length) lines.push(`Tags: ${tags.join(', ')}`);
      }
      if (responses !== undefined) {
        if (containerKind(responses) !== 'object')
          fail(`requires an object for ${heading} responses`);
        for (const code of Object.keys(responses).sort()) {
          if (!/^(?:default|[1-5](?:\d{2}|XX))$/u.test(code)) continue;
          const response = responses[code];
          if (containerKind(response) !== 'object')
            fail(`requires an object for ${heading} response ${code}`);
          if (typeof response.description === 'string')
            lines.push(`${code} ${response.description}`);
        }
      }
      docs.push({
        id: `${source}#/paths/${pointer}/${method}`,
        namespace,
        heading,
        text: lines.join('\n'),
      });
    }
  }
  if (!docs.length) fail('has no inline operations under paths');
  return docs;
}
