# JSON Schema: formats, content, and references

This note is an original summary of the 2020-12 format, content, and referencing
vocabularies and how a validator is expected to use them.

## Format vocabulary

`format` is an annotation by default. Defined values include `date-time`,
`date`, `time`, `duration`, `email`, `hostname`, `ipv4`, `ipv6`, `uri`,
`uri-reference`, `uuid`, `json-pointer`, `regex`, `iri`, and `relative-json-pointer`.

A schema can require assertions with `$vocabulary`:
`https://json-schema.org/draft/2020-12/vocab/format-assertion`. A validator that does
not implement assertion must refuse the dialect rather than silently ignore it.

## Content vocabulary

`contentEncoding` (for example `base64`), `contentMediaType`, and
`contentSchema` describe an embedded document inside a string. They are
annotations: the string is still valid if the decoded content is garbage, unless the
application chooses to assert them.

## References

- `$ref: "#/$defs/address"` resolves against `$id`.
- `$id` changes the base URI, including for siblings inside that schema.
- A reference can cross files (`address.json#/$defs/zip`), so resolution needs a
  retrieval mechanism and a cache.
- `$dynamicRef` resolves at runtime to the outermost `$dynamicAnchor` with the same
  name, which is how recursive schemas such as a JSON tree are written.

## Cycles and recursion

Schemas can be recursive: a `person` schema whose `friends` items are `person`.
Validators must terminate by evaluating a finite instance, not by rejecting the
recursive schema. A `$ref` cycle with no data progress is the validator's problem to
detect.

## Meta-schemas

A meta-schema is a schema that validates schemas. Checking a schema against the
2020-12 meta-schema catches typos such as `minlength` instead of `minLength`, but it
does not catch a semantically wrong keyword.
