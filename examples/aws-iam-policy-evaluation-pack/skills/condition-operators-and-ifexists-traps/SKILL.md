# IAM `Condition` Traps: `ForAllValues`, `IfExists`, and `Null`

Subtle IAM condition operators evaluate to `true` on empty or missing context keys, silently turning restrictive rules into wide-open allows.

## High-risk condition pitfalls

- `ForAllValues:StringEquals`: vacuously returns **TRUE** when the request context key is absent or resolves to an empty set! Always pair `ForAllValues:` in an `Allow` statement with `"Null": { "<key>": "false" }` (or switch to `ForAnyValue:` when at least one allowed value must exist).
- `StringNotEquals` / `ArnNotEquals` inside a `Deny` statement: fails to match if the context key is missing unless you append `IfExists` (`StringNotEqualsIfExists`) — wait carefully on which direction you want: in a `Deny` requiring a tag/VPC (`Deny` when `aws:SourceVpc != vpc-123`), use `StringNotEquals` (WITHOUT `IfExists`) so requests missing `aws:SourceVpc` (like public internet calls) ARE denied!
- Prefer `aws:PrincipalOrgID`, `aws:PrincipalAccount`, and `aws:SourceArn` + `aws:SourceAccount` on service-principal resource policies to close confused-deputy vulnerabilities.
