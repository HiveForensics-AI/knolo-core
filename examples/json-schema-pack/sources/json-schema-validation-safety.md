# Validating untrusted data with JSON Schema

A schema is a filter, not a proof of safety. This note collects the rules that follow
from using JSON Schema at a trust boundary.

## Validate, then narrow

A schema that says `type: "string"` does not say the string is safe for a shell, a
file path, or HTML. Validate structure with the schema, then apply a second,
purpose-specific check for the destination.

## Numbers

- JSON has one number type. `integer` accepts `1.0` in most validators because the
  mathematical value is integral; do not assume the JSON text lacked a decimal point.
- `multipleOf` with floats is exact in the spec but hard to implement; a value near
  the boundary can pass or fail per implementation.
- Large integers lose precision when parsed as IEEE doubles. If you need 64-bit ids,
  validate the string form, or parse with a big-number JSON reader.

## Strings and patterns

- `pattern` is an ECMA-262 regex, applied unanchored. Anchor it yourself if you mean
  the whole string.
- Catastrophic backtracking: a schema regex like `(a+)+$` on attacker input is a DoS.
  Keep patterns simple, or use a validator with a linear-time engine.
- `format` is annotation-only unless the dialect asserts it; do not rely on it for
  `email` or `uri` validation by default.
- `maxLength` counts Unicode code points, not bytes or UTF-16 units. A byte limit
  for storage is a separate check.

## Objects and arrays

- `additionalProperties: false` is the only way to reject unknown keys; without it
  extra fields pass through.
- `uniqueItems` is O(n^2) naive and compares deep equality; cap `maxItems`.
- Duplicate keys in JSON text are resolved by the parser (usually last wins) before
  the schema sees the object, so a schema cannot detect them.

## References

- `$ref` to a remote URI is a fetch: an untrusted schema can make your validator
  contact an attacker-chosen host (SSRF) or load a huge document. Resolve against a
  pinned, local registry.
- `$id` inside a subschema changes the base URI; do not let input data choose it.

## Non-validating keywords

`default` does not fill values. `readOnly` and `writeOnly` do not enforce anything.
`deprecated` is documentation. A pipeline that assumes `default` is applied will see
`undefined` instead.

## Practical checklist

1. Pin the dialect with `$schema` and use a validator that supports it.
2. Validate against a schema you control, not one supplied by the same untrusted input.
3. Cap instance size and depth before validating.
4. Treat `format` and content keywords as annotations unless asserted.
5. Re-check the validated value for its destination.
