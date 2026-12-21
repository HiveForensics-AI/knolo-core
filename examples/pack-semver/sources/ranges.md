# npm semver — caret and tilde ranges

For stable releases, `^1.2.3` accepts versions from `1.2.3` through the
rest of major version 1. The caret keeps the leftmost non-zero field
fixed. Thus `^0.2.3` accepts later patches in minor version 2, and
`^0.0.3` accepts only patch 3 of `0.0`. The tilde in `~1.2.3` allows
patch updates within `1.2`. A bare `1.2.3` pins the release and also
matches `1.2.3+ci.7` because build metadata does not affect comparison.

With npm's default range options, `^1.2.3` accepts `1.3.0` and excludes
`1.3.0-beta.1`. To select those beta releases as well, one possible range
is `^1.2.3 || >=1.3.0-beta.1 <1.3.0`.
