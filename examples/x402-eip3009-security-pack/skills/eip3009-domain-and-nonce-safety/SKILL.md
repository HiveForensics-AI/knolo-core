---
name: eip3009-domain-and-nonce-safety
description: Prevent caller front-running, EIP-712 domain separator mismatches, and clock-skew failures in EIP-3009 gasless token authorizations.
---

# EIP-3009 Domain Separator, Caller Binding, and Nonce Safety

## Prefer `receiveWithAuthorization` Over `transferWithAuthorization`

`transferWithAuthorization` allows any mempool observer to submit the signed
payload and trigger the transfer, whereas `receiveWithAuthorization` checks
`require(msg.sender == to)` inside the token contract. Whenever a facilitator
or payee contract settles directly to `to`, require `ReceiveWithAuthorization`
in the EIP-712 primary type so third-party mempool relays cannot race the
settlement coordinator or grief gas accounting.

## Read EIP-712 Domain Fields From the Token Contract, Not Hardcoded Defaults

EIP-3009 signatures bind `(name, version, chainId, verifyingContract)`. Common
production failures occur when clients hardcode `name: "USDC"` instead of
reading `name()` and `version()` (for example `"USD Coin"` and `"2"` on Base
and Ethereum mainnet, while bridged deployments may report `"1"`). Verify both
`chainId` and `verifyingContract` checksummed addresses against an allowlisted
asset registry before signing.

## Random 32-Byte Nonces and Bounded Validity Windows

EIP-3009 uses non-sequential `bytes32` nonces (`authorizationState(authorizer,
nonce)`), not monotonic counters. Generate 32 cryptographically random bytes per
authorization attempt, set `validAfter` at least 60 seconds behind the current
UTC clock to tolerate L2 sequencer drift, and cap `validBefore` to a tight
settlement horizon (typically 120 to 300 seconds) so abandoned quotes expire
promptly on-chain.
