# Combining licenses

Two questions come up when dependencies meet: can these two be distributed
together, and if not, which side gives way. The answers below follow the license
texts and the FSF's published compatibility position. They are about the
combined distribution, not about internal use, which raises no compatibility
question at all.

## The rule that prevents most mistakes

A combination is only a problem **at distribution**, and it is a problem only
when one side's terms cannot be met while the other side's terms are also met.
Nothing about running two dependencies side by side in a private repository is
a license conflict.

## Combinations that work

| Pair                              | Result                                                                                                                          |
| --------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| MIT + Apache-2.0                  | Fine. Keep both notices; Apache-2.0's patent and NOTICE terms also apply to its part.                                            |
| MIT + GPL-3.0-or-later            | Fine. MIT code may be distributed as part of a GPL-3.0-or-later work                                                             |
| Apache-2.0 + GPL-3.0-or-later     | Fine. GPL-3.0 is compatible with Apache-2.0 by design                                                                           |
| MPL-2.0 + GPL-3.0-or-later        | Fine. MPL-2.0 is compatible unless the MPL code is marked "Incompatible With Secondary Licenses"                                |
| LGPL-3.0 + GPL-3.0-or-later       | Fine; LGPL-3.0 is written as additional permissions on top of GPL-3.0                                                           |
| MIT + MPL-2.0                     | Fine. MPL's file-level duty applies to MPL files only                                                                          |
| ISC + MIT                         | Fine. Concatenate the notices                                                                                                   |

## Combinations that fail, and what to change

| Pair                                        | Why it fails                                                                  | Way out                                                                                                  |
| ------------------------------------------- | ----------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| Apache-2.0 into GPL-2.0-only                | Apache-2.0 adds terms GPL-2.0 does not allow (patent and indemnity clauses)   | Move the project to GPL-3.0-or-later, replace the dependency, or keep it out of the distributed artifact  |
| GPL-3.0-only code into a proprietary product | The combined work must be GPL-3.0-or-later                                   | Relicense the product, isolate the code so it is not a combined work, or replace it                       |
| AGPL-3.0-only as a network backend          | Network users are recipients for AGPL                                         | Offer source to those users, or use a non-AGPL component                                                 |
| GPL-2.0-only with GPL-3.0-only code         | Each version refuses the other's terms                                        | Use the `-or-later` form on both sides if the holders allowed it                                         |
| UNLICENSED dependency in a shipped build    | No license means no permission                                                | Get written permission, or remove the dependency                                                         |

## Isolating is a real answer, but only when it is real

A separate process reached over a documented interface, a plugin loaded at
runtime, or a command-line tool invoked through `exec` can keep a copyleft
component out of the combined work. It keeps the component out only if the
coupling matches that description: shared memory structures, a static link, or
a copy of source files into the project undoes the separation. Say which of
these the project actually does; do not offer "we call it over HTTP" as a
conclusion before checking what is linked into the same binary.

## What to put in the report

1. The two identifiers and the use mode.
2. Whether the pair is distributable as it stands.
3. If not, the three options and the trade-off each one carries.
4. The file or declaration that would settle any remaining doubt.
