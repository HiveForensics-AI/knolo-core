---
name: client-spend-caps-and-payto-pinning
description: Enforce autonomous agent spend budgets, pinned asset allowlists, look-alike vanity-address checks, and redirect stripping.
---

# Autonomous Client Spend Caps, Asset Allowlists, and `payTo` Pinning

## Pin Allowed `(chainId, asset)` Pairs and Enforce Rolling Budgets

An autonomous buyer agent must never sign an EIP-3009 or ERC-20 permit solely
because a remote server returned HTTP `402`. Enforce an explicit client-side
allowlist of `(chainId, verifyingContract, decimals)` pairs alongside hard
per-call ceilings and rolling hourly/daily cumulative spend budgets persisted in
durable local storage.

## Guard Against Vanity-Address Phishing and Redirect Hijacking

Malicious relays and compromised proxies often substitute look-alike `payTo`
addresses sharing leading and trailing hex characters. Pin expected `payTo`
addresses per service origin or verify them against a signed `/.well-known/x402`
service manifest, and disable automatic cross-origin HTTP redirect following on
authenticated `X-PAYMENT` / `PAYMENT-SIGNATURE` retries.

## Require Substantive Terminal Delivery Before Subsequent Spend

Track per-origin fulfillment outcomes: if a verified payment returns an empty
payload, an error page, or a self-referential `402` loop for the same resource,
trip a per-origin circuit breaker immediately so runaway retry loops cannot
drain the agent's operational wallet.
