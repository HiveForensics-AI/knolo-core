# Breaking Schema Changes in OpenAPI 3.1

Use this checklist when reviewing OpenAPI 3.1 request and response schema diffs before shipping an API change.

## Request schemas (contravariant)

Clients already send payloads that match the old schema. Any change that rejects a previously valid request is breaking.

- Adding a new field to `required` on a request body breaks existing clients unless it is optional with a server-side default.
- Narrowing constraints breaks clients: lowering `maxLength`, `maximum`, or `maxItems`, raising `minLength`, `minimum`, or `minItems`, tightening a `pattern` regex, or removing an allowed value from an `enum`.
- Changing a property type (for example `string` to `integer`, or `["string", "null"]` to `"string"`) breaks clients sending the old type or `null`.
- Changing `additionalProperties` from `true` (or omitted) to `false` breaks clients that forward unknown fields.
- Adding a new required variant to `oneOf` or `allOf`, or removing a branch from `anyOf` / `oneOf` in a request schema, rejects valid old payloads.

Safe request changes include making a required field optional, adding a new optional property, adding a new enum value, widening numeric/string bounds, or allowing `null` in addition to the existing type.

## Response schemas (covariant)

Clients already parse payloads that match the old schema. Any change that returns data old parsers cannot handle is breaking.

- Removing or renaming a response property breaks clients that read that key.
- Making a previously non-null field nullable (`type: ["string", "null"]`) breaks clients that assume a non-null value.
- Adding a new value to a closed response `enum` breaks generated strict enum parsers unless the contract documents open enums and unknown-value fallbacks.
- Widening a response type (for example `integer` to `number`, or `string` to `object`) or changing a format (`date-time` to Unix epoch) breaks deserializers.
- Adding a new branch to a response `oneOf` or changing a `discriminator.propertyName` / `mapping` breaks exhaustive union switches.

Safe response changes include adding new optional fields when clients ignore unknown properties, narrowing response bounds, or making an optional response field always present.

## OpenAPI 3.1 JSON Schema notes

- OpenAPI 3.1 uses JSON Schema Draft 2020-12: `nullable: true` from 3.0 is replaced by type arrays such as `type: ["string", "null"]`.
- `exclusiveMinimum` and `exclusiveMaximum` are numbers in 3.1, not booleans as in 3.0. Mixing 3.0 and 3.1 keywords causes silent validator mismatches across code generators.
- When updating shared components under `components.schemas`, check whether the schema is referenced by both requests and responses. A change that is safe for a request can break a response (and the reverse). Split input and output schemas before changing shared types.
