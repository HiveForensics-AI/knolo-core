---
name: component-license-obligations
description: Work out what a third-party dependency's license requires of a project, from its SPDX identifier and the way the project uses or ships it, and say which obligations are triggered and which are not.
---

# Component license obligations

Use this when the question is what a dependency's license lets a project do with
it: whether it can be shipped in a closed-source app, whether a network service
that calls it has to publish anything, which notice files have to travel with a
build, or whether two dependencies can be combined at all.

Most wrong answers here come from one omission: the license is read on its own
and the **use mode** is not established first. MIT and GPL-3.0 can both be
"fine" in the same codebase, and the same GPL-3.0 dependency can require nothing
or a full source release, depending on whether the build leaves the company.

Two facts settle most questions: the **SPDX identifier** and the **distribution
trigger**. Produce both before stating an obligation.

## Rules

1. Name the license by its SPDX identifier, not by its marketing name. `MIT`,
   `ISC`, `BSD-2-Clause`, `BSD-3-Clause`, `Apache-2.0`, `CC0-1.0`,
   `Unlicense`, `MPL-2.0`, `LGPL-2.1`, `LGPL-3.0`, `GPL-2.0-only`,
   `GPL-2.0-or-later`, `GPL-3.0-only`, `GPL-3.0-or-later`, `AGPL-3.0-only`
   and `AGPL-3.0-or-later` are different obligations. `GPL-2.0-only` and
   `GPL-2.0-or-later` differ in exactly the case that usually matters, which is
   combining with Apache-2.0 code.
2. Establish the use mode before the obligation. Internal use, network service,
   and shipped artifact are three different triggers. Internal use is not
   distribution. A network service is not distribution for GPL, and is for
   AGPL.
3. An obligation belongs to the act that triggers it. "We use it" states
   nothing; "we ship a container image that contains it" does.
4. A license expression with OR gives a choice; AND requires both. `MIT OR
   Apache-2.0` lets the project pick one; `MIT AND GPL-2.0-only` requires both
   at once.
5. When the identifier is absent or ambiguous, stop and ask for the file that
   settles it (`LICENSE`, `LICENSE.txt`, `COPYING`, the package metadata, or
   the repository). Do not infer a license from a README sentence or from the
   project's reputation.
6. Never state that a license is "safe" or "unsafe" in general. State the use
   mode, the identifier, and the obligation that follows.
7. Keep the warning that this is not legal advice. A pack is not counsel, and
   an integrity check on an answer does not make the answer law.

## Procedure

1. Resolve the SPDX identifier from the package's own metadata: `license` in
   `package.json`, `license` in `pyproject.toml`, the `LICENSE` line in a
   `go.mod` module directory, or `<licenses>` in a Maven POM. A file that
   contradicts the metadata wins over the metadata and should be reported as a
   conflict.
2. Decide the use mode with one question: **does the artifact leave the
   organization, and how?** Nothing leaves (internal tool), a service answers
   requests (network), or a build is distributed (binary, image, app store,
   on-premise install, source drop).
3. Apply the trigger table. Notice duties attach to distribution for every
   license that has them. Source duties attach to distribution only for
   copyleft licenses, and to network use only for AGPL.
4. Assemble the notice set: the license text of each distributed component and
   the copyright lines it names, plus `NOTICE` where the license asks for it.
5. Flag combinations that cannot be satisfied at once, and say which side has
   to change: the project license, the dependency, or the linking.
6. Report in this shape: identifier, use mode, obligations triggered,
   obligations not triggered, open questions. The last line matters as much as
   the first.

## Trigger table

| Use mode                                  | Permissive (MIT, ISC, BSD-3-Clause, Apache-2.0) | Weak copyleft (MPL-2.0, LGPL-3.0)                      | Strong copyleft (GPL-3.0)                | Network copyleft (AGPL-3.0)               |
| ----------------------------------------- | ----------------------------------------------- | ----------------------------------------------------- | ---------------------------------------- | ----------------------------------------- |
| Internal use, artifact never leaves        | No obligation beyond keeping the license file   | None                                                  | None                                     | None                                      |
| Modified, still internal                   | Keep the license file                           | Keep the license file                                 | None                                     | None                                      |
| Network service built on unmodified code   | Attribution where the service shows it          | None, unless the library itself is modified           | None, unless the service distributes the code | Source must be offered to network users   |
| Distributed binary, image or app           | Notices travel with the artifact                | Notices travel; MPL files stay open; LGPL must stay replaceable | Whole work under GPL-3.0 and source offered | Same as GPL-3.0, plus network users       |
| Distributed source drop                    | Notices and license text                        | Notices and license text                              | Source and build scripts under GPL-3.0   | Same as GPL-3.0                           |

Anything in the table assumes an unmodified dependency unless the row says
otherwise. Modification moves every weak-copyleft row toward the obligation on
the files that were changed.

## Worked examples

Every name and version below is synthetic. The obligations are not.

### 1. An MIT library in a shipped desktop app

Settings screen of a closed-source desktop app embeds `widget-kit` 2.4.1,
`license: "MIT"`. Use mode: distributed binary.

Obligations: include the MIT text and the copyright line from the package's
`LICENSE` in the app's third-party notices. That is the whole obligation. The
app stays closed source, and no source offer is needed.

Not triggered: source disclosure. Wrong answer to avoid: "MIT means we must
publish our code."

### 2. An AGPL service behind a public API

An internal-facing product queries `search-node`, `AGPL-3.0-only`, and customers
reach that product over HTTPS. Use mode: network service.

Obligations: AGPL treats users who interact with the program over a network as
recipients, so the corresponding source of the AGPL program, including
modifications, has to be offered to those users. If the dependency is used
unmodified and is a separate process reachable only through its own API, the
analysis turns on whether the product is a single combined program or two
programs; that is the point to state explicitly rather than assume.

Not triggered by GPL-3.0 alone: the same architecture under plain GPL-3.0
creates no source duty while nothing is distributed.

### 3. Static linking against an LGPL library

A C application links `codec-lib` 3.1.0 statically. Identifier:
`LGPL-3.0-only`. Use mode: distributed binary.

Obligations: the application may stay under its own license, but recipients
must be able to relink the library. With static linking that means shipping the
application's object files or a mechanism that reproduces the link. Shipping
only the LGPL license text is not enough.

### 4. Apache-2.0 dependency in a GPL-2.0-only project

Project is `GPL-2.0-only`; a new dependency is `Apache-2.0`. Both are already
in the tree. Use mode: distributed binary, an on-premise install that ships the
dependency.

Obligations: the combination cannot be distributed as it stands. Apache-2.0's
patent and indemnity terms add restrictions that GPL-2.0 does not allow, so the
FSF treats Apache-2.0 as incompatible with GPL-2.0-only. Options: move the
project to `GPL-3.0-or-later` where the two are compatible, replace the
dependency, or keep the dependency out of the distributed artifact.

Not triggered: nothing, if the artifact is never distributed. The incompatibility
only bites at distribution.

### 5. MPL-2.0 file-level copyleft

A web front end imports `viz-render` 0.9.3, `MPL-2.0`, and patches two of its
source files before building. Use mode: distributed bundle.

Obligations: the two modified MPL files must be made available in source form
under MPL-2.0. The rest of the bundle may stay under its own license. If the
files were not modified, only the license text and notices are needed.

## Reporting template

```
component:      name@version
identifier:     SPDX id as declared, or "conflict: metadata says X, LICENSE says Y"
use mode:       internal | network | distributed (binary/image/source)
triggered:      one line per obligation, each tied to the trigger
not triggered:  the obligations a reader will wrongly expect
open questions: what is still unknown, and which file would settle it
```

## What this pack does not do

It does not give legal advice, it does not decide fair use, and it does not
cover patent or trademark questions beyond the patent grants written into the
licenses. Compatibility statements here follow the license texts and the FSF's
published position; a project with real exposure should confirm with counsel
before a release.

A receipt proves the pack was used. It does not prove the answer is law.
