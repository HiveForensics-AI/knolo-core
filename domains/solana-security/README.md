# `solana-security` Domain Pack (v1)

Source-level review vocabulary for Solana programs — Anchor (`#[derive(Accounts)]`,
`#[account(...)]`) and native instruction handlers.

The bundled packs in this tree are legal and operations prose (`contracts`, `policy`,
`operations`, `flight-ops`). This one covers the other half of what reviewers do all day:
reading a program's account constraints and settlement paths and asking *is this bound,
derived, checked, and closed the way the author thinks it is*.

Scope note, in the same spirit as the rest of Knolo: **a match is a prompt to look, not a
proof of a vulnerability.** `AUTO_ACCEPT` here means "the literal constraint is present in
the source", never "this code is safe".

## Concepts

| concept | kind | what it is |
| --- | --- | --- |
| `authority-binding` | constraint | `has_one = …` and other literal authority bindings |
| `signer-account` | constraint | `Signer<'info>` / `is_signer` |
| `unchecked-account` | constraint | `UncheckedAccount` / `AccountInfo<'info>` — review sites |
| `token-constraint` | constraint | `token::mint`, `token::authority`, `transfer_checked` |
| `pda-seeds` | derivation | `seeds = …`, `find_program_address` |
| `program-bump` | derivation | `bump = …`, `ctx.bumps` |
| `checked-arithmetic` | arithmetic | `checked_add` / `checked_sub` / `checked_mul` |
| `raw-arithmetic` | arithmetic | `wrapping_add` / `unchecked_add` — review sites |
| `account-close` | lifecycle | `close = …` |
| `account-realloc` | lifecycle | `init_if_needed`, `realloc` |
| `state-guard` | state | `is_active`, `paused` |
| `cpi-target` | external-call | `invoke(`, `invoke_signed` |
| `balance-reload` | external-call | `reload()` before reading a post-CPI balance |

Relations: `binds_to`, `derives_from`, `guards`, `mitigates`, `must_precede`, `requires`,
`violates`.

## Policy classes used

- `AUTO_ACCEPT` — the literal constraint token is present (`has_one =`, `Signer<'info>`,
  `token::mint`, `checked_add`, …). This is a *fact about the source*, not a judgement.
- `NEEDS_REVIEW` — presence of a construct that is correct in some programs and wrong in
  others: `UncheckedAccount`, `AccountInfo<'info>`, `wrapping_add`, `init_if_needed`, a
  `close =` site, `invoke_signed`, an off-chain `find_program_address`.
- `OBSERVATION_ONLY` — cheap coordinates for the reviewer: `seeds =` sites, `paused`,
  `is_active`, `transfer_checked`, `reload()`.

## What it deliberately does not do

- It does not parse Rust. Rules are literal and regex-bounded, so results are candidates.
- It does not know your program's invariants. `has_one = authority` on the wrong account is
  still `has_one = authority`; the pack cannot tell.
- It makes no claim about exploitable bugs. Pair it with an auditor, a test harness, or a
  fuzz target.

## Extending it

Add concepts to `domain.yaml` (`concepts:`), rules to `rules/rules.json` (one rule per
auditable pattern, stable `id`, `reason` code from the list above or a new one), then
recompute `domainPackRoot` and update `domains/v6-catalog.json` in the same pull request.
