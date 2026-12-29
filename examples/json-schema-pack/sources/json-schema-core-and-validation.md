# JSON Schema 2020-12: core and validation

JSON Schema describes the shape of JSON data. The 2020-12 release splits the
specification into a core vocabulary plus optional vocabularies. This note is an
original summary of the core and validation keywords.

## The schema

A schema is itself a JSON value: an object with keywords, or the boolean `true`
(always valid) or `false` (never valid). `$schema` names the dialect,
`https://json-schema.org/draft/2020-12/schema`.

## Core keywords

| Keyword | Meaning |
| --- | --- |
| `$id` | Base URI for references in this schema |
| `$ref` | Reference to another schema |
| `$defs` | Reusable subschemas |
| `$anchor` | Named fragment target |
| `$dynamicRef` / `$dynamicAnchor` | Recursive extension point |
| `$vocabulary` | Which vocabularies a meta-schema requires |

`$ref` in 2020-12 is an ordinary applicator: siblings of `$ref` are also evaluated
(in older drafts they were ignored).

## Validation keywords

- **Type**: `type` (`"object"`, `"array"`, `"string"`, `"number"`, `"integer"`,
  `"boolean"`, `"null"`).
- **Numbers**: `minimum`, `maximum`, `exclusiveMinimum`, `exclusiveMaximum`,
  `multipleOf`.
- **Strings**: `minLength`, `maxLength`, `pattern` (ECMA-262 regex), `format`
  (annotation by default).
- **Arrays**: `items`, `prefixItems`, `contains`, `minContains`, `maxContains`,
  `minItems`, `maxItems`, `uniqueItems`.
- **Objects**: `properties`, `patternProperties`, `additionalProperties`,
  `propertyNames`, `required`, `minProperties`, `maxProperties`,
  `dependentRequired`, `dependentSchemas`.
- **Combinators**: `allOf`, `anyOf`, `oneOf`, `not`, `if`/`then`/`else`.
- **Constants**: `const`, `enum`.

## Annotations

`title`, `description`, `default`, `examples`, `deprecated`, `readOnly`,
`writeOnly`, `contentMediaType` do not affect validation by default. A validator
that treats `format` as an assertion changes the result, so the dialect decides.

## Evaluation order

Object keywords apply independently: `properties`, `patternProperties`, and
`additionalProperties` all evaluate, and `additionalProperties` sees only the
properties not matched by the other two. `unevaluatedProperties` then sees what no
applicator evaluated, which is why annotation collection matters.
