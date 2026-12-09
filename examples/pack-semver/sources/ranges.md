# npm semver — caret and tilde ranges

`^1.2.3` allows any version from `1.2.3` up to but not including `2.0.0`:
the leftmost non-zero field may not change. `^0.2.3` allows up to but not
including `0.3.0`, and `^0.0.3` allows only `0.0.3`. `~1.2.3` allows patch
updates from `1.2.3` up to but not including `1.3.0`. A bare `1.2.3` pins
exactly that version.
