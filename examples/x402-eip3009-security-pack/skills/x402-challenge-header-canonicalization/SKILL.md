---
name: x402-challenge-header-canonicalization
description: Validate HTTP 402 PAYMENT-REQUIRED headers, x402Version integer typing, CAIP-2 network identifiers, and integer base-unit amounts.
---

# x402 Challenge Header Canonicalization and Schema Validation

## Enforce Header-Body Parity on `HTTP 402` Responses

In x402 transport flows, servers emit payment terms in the base64-encoded
`PAYMENT-REQUIRED` response header and may mirror JSON metadata in the HTTP
body. Clients and gateway auditors must decode the `PAYMENT-REQUIRED` header
with strict base64 + UTF-8 JSON validation and reject challenges where the
header terms (`payTo`, `asset`, `network`, or `maxAmountRequired`) diverge from
the JSON body.

## Strict `x402Version` Integer and CAIP-2 Network Typing

Compliant x402 v1 parsers expect `x402Version: 1` as a JSON integer rather than
a version string such as `"x402/1"`. Network identifiers should match canonical
short names (`"base"`) or CAIP-2 chain IDs (`"eip155:8453"`), rejecting
ad-hoc labels like `"base-mainnet"` that cause compliant clients to abort
challenge parsing.

## Parse `maxAmountRequired` as Exact Integer Base Units

Token amounts in `accepts[i]` represent integer atomic units (for 6-decimal
stablecoins, `"10000"` equals `0.01` tokens). Parse amounts exclusively with
arbitrary-precision `BigInt` regex checks (`/^[0-9]+$/`), rejecting IEEE-754
floating-point numbers, negative signs, scientific notation, or zero-amount
challenges before constructing any authorization payload.
