import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../../../schemas/receipts'
);
const files = [
  'openclaw-knolo-query-v1.schema.json',
  'knolo-mcp-evidence-receipt-v1.schema.json',
  'knolo-receipt-bundle-v1.schema.json',
];
const schemas = new Map();
const ids = new Set();

for (const file of files) {
  const filePath = path.join(root, file);
  assert.ok(existsSync(filePath), `missing receipt schema: ${file}`);
  const schema = JSON.parse(readFileSync(filePath, 'utf8'));
  assert.equal(
    schema.$schema,
    'https://json-schema.org/draft/2020-12/schema',
    `${file} must use JSON Schema 2020-12`
  );
  assert.equal(typeof schema.$id, 'string', `${file} must have a stable $id`);
  assert.ok(!ids.has(schema.$id), `duplicate schema id: ${schema.$id}`);
  ids.add(schema.$id);
  assert.equal(schema.type, 'object', `${file} must define an object`);
  assert.equal(
    schema.additionalProperties,
    false,
    `${file} must reject unknown top-level fields`
  );
  assert.ok(Array.isArray(schema.required) && schema.required.length > 0);
  schemas.set(file, schema);
}

function checkReferences(value, sourcePath) {
  if (Array.isArray(value)) {
    for (const entry of value) checkReferences(entry, sourcePath);
    return;
  }
  if (!value || typeof value !== 'object') return;
  if (typeof value.$ref === 'string' && !value.$ref.startsWith('#')) {
    const target = path.resolve(
      path.dirname(sourcePath),
      value.$ref.split('#')[0]
    );
    assert.ok(existsSync(target), `unresolved schema reference: ${value.$ref}`);
  }
  for (const child of Object.values(value)) checkReferences(child, sourcePath);
}

for (const file of files) {
  checkReferences(schemas.get(file), path.join(root, file));
}

const bundle = schemas.get('knolo-receipt-bundle-v1.schema.json');
assert.equal(bundle.properties.version.const, 1);
assert.ok(bundle.properties.type.enum.includes('openclaw-knolo-query-v1'));
assert.ok(
  bundle.properties.type.enum.includes('knolo-mcp-evidence-receipt-v1')
);
assert.ok(
  bundle.properties.receipt.oneOf.some(
    (entry) => entry.$ref === './openclaw-knolo-query-v1.schema.json'
  )
);
assert.ok(
  bundle.properties.receipt.oneOf.some(
    (entry) => entry.$ref === './knolo-mcp-evidence-receipt-v1.schema.json'
  )
);
assert.ok(
  bundle.allOf?.some((rule) => rule.if?.required?.includes('redaction'))
);
const query = schemas.get('openclaw-knolo-query-v1.schema.json');
assert.ok(query.required.includes('recordDigest'));
assert.ok(query.required.includes('queryResult'));
assert.ok(query.required.includes('authorization'));
assert.ok(!query.required.includes('caller'));
const evidence = schemas.get('knolo-mcp-evidence-receipt-v1.schema.json');
assert.equal(
  evidence.properties.version.const,
  'knolo-mcp-evidence-receipt-v1'
);

console.log(`checked ${schemas.size} receipt schemas`);
