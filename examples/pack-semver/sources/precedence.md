# npm semver — pre-release and comparison precedence

A pre-release version such as `1.2.3-beta.2` is lower than the release
`1.2.3` and is excluded from a range unless that range itself names a
pre-release with the same major.minor.patch. Precedence compares major, then
minor, then patch numerically; a version with a pre-release is lower than
the same version without one; pre-release identifiers compare
dot-separated, numeric identifiers numerically and alphanumerics in ASCII
order. Build metadata after `+` is ignored in precedence.
