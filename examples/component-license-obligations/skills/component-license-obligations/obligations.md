# License obligations by identifier

One entry per identifier an agent will meet in package metadata. Each entry says
what the license asks for, what triggers it, and the mistake that gets made
with it. License texts are canonical at `spdx.org/licenses/<identifier>.html`
and at the FSF's license list; where this file and the license text disagree,
the license text wins.

## Permissive

### MIT

- Asks: keep the copyright line and the permission notice with any copy or
  substantial portion of the software.
- Trigger: distribution of the software or of a derivative.
- Also grants: right to use, copy, modify, merge, publish, distribute,
  sublicense, sell, with no condition beyond the notice.
- Does not grant: any patent license, any warranty, any trademark right.
- Common mistake: treating "permissive" as "no obligations". The notice is
  cheap but it is an obligation, and it is the one auditors check first.

### ISC

- Same shape as MIT in fewer words: keep the copyright line and the permission
  notice.
- Used widely by npm packages that say `license: "ISC"` and ship a `LICENSE`
  file with two sentences.

### BSD-2-Clause and BSD-3-Clause

- Ask: keep the copyright line, the list of conditions and the disclaimer.
- BSD-3-Clause adds one clause: the names of the copyright holder and
  contributors may not be used to endorse or promote derived products without
  written permission.
- Common mistake: dropping the non-endorsement clause when copying the notice
  text into a consolidated `THIRD-PARTY-NOTICES` file.

### Apache-2.0

- Asks: give recipients a copy of the license; keep any `NOTICE` file contents
  and carry them into the distribution; mark files you changed; retain all
  copyright, patent, trademark and attribution notices from the source.
- Grants: an express patent license from each contributor, which terminates if
  the recipient sues over patents covering the work.
- Compatibility: compatible with GPL-3.0; not compatible with GPL-2.0-only.
- Common mistake: shipping the license text but dropping `NOTICE`, or
  distributing a modified file without a change statement.

### CC0-1.0 and Unlicense

- Public-domain dedications: no notice duty in practice, no attribution
  condition.
- Does not grant: a patent license. CC0 states this explicitly; a patent that
  reads on the code is still a problem.
- Common mistake: treating a CC0 dependency as if it carried an express patent
  grant like Apache-2.0 does.

## Weak copyleft

### MPL-2.0

- Asks: source of files you modify must be made available under MPL-2.0 when
  you distribute; the license text and notices travel.
- Scope: file level. Other files, and the larger work they are combined into,
  can be licensed however the project chooses.
- Common mistake: assuming MPL is "like GPL" and releasing the whole product,
  or assuming it is "like MIT" and never publishing the changed files.

### LGPL-2.1 and LGPL-3.0

- Asks: if the library is modified, the modified library stays under LGPL and
  its source is offered; the recipient must be able to replace or relink the
  library.
- Scope: the library, not the application that uses it, provided the
  application is not a derivative work of the library.
- Static linking: the relink duty is usually met by shipping object files or a
  documented build that reproduces the link.
- Common mistake: static linking into a closed binary and shipping only the
  license text.

## Strong copyleft

### GPL-2.0-only, GPL-2.0-or-later

- Asks: distribute the whole work under GPL-2.0 and offer the corresponding
  source, including build and install scripts needed to build it.
- Trigger: distribution only. Internal use and network services do not trigger
  it.
- `-or-later` matters: it permits the GPL-3.0 terms, which is what makes
  Apache-2.0 code combinable with it.
- Common mistake: distributing a GPL-2.0-only binary with a written offer for
  "our source" that omits the dependency's source or its build scripts.

### GPL-3.0-only, GPL-3.0-or-later

- Adds to GPL-2.0: an express patent grant, anti-tivoization terms for user
  products, and compatibility with Apache-2.0.
- Asks: complete corresponding source for the work as distributed, including
  installation information where the product is a user product.
- Common mistake: shipping a locked device image and calling the source offer
  complete while the keys needed to install a modified build are withheld.

### AGPL-3.0-only, AGPL-3.0-or-later

- Asks: everything GPL-3.0 asks, and additionally offers the corresponding
  source to users who interact with the program over a network.
- Trigger: network interaction counts as the relevant act, so a SaaS deployment
  can create a source duty that plain GPL-3.0 would not.
- Common mistake: assuming "we never distribute, so copyleft does not apply"
  while running unmodified or modified AGPL code as the backend of a public
  service.

## Identifier forms an agent will meet

- `SEE LICENSE IN <file>`: the metadata points at a file; read that file and
  report the identifier it contains, or report that it is not a recognized
  license.
- `UNLICENSED`: no license granted. Absence of a license is not permission;
  nothing may be redistributed without the holder's agreement.
- `(MIT OR Apache-2.0)`: dual licensed; pick one and state which.
- `GPL-2.0-or-later WITH Classpath-exception-2.0`: the exception removes part
  of the copyleft scope for the named linking case; quote the exception, do not
  summarize it away.
- A `LICENSE` file that differs from the metadata: the file governs what the
  recipient received. Report the conflict instead of picking one.

## Notice assembly

A distributed artifact needs, at minimum, for each component whose license asks
for it: the license text, the copyright lines, and any `NOTICE` content. Three
practical rules:

1. Generate the notice file from the lockfile and the installed packages, not
   from memory. A hand-written notice goes stale at the next dependency bump.
2. Keep the file inside the artifact, not only on a website, when the artifact
   can travel without the site.
3. Do not rewrite or trim license texts. A consolidated notice file may
   concatenate them; it may not paraphrase them.
