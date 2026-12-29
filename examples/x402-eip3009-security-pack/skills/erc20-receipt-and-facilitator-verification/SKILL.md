---
name: erc20-receipt-and-facilitator-verification
description: Verify on-chain ERC-20 Transfer logs against reverted receipts, counterfeit token contracts, and facilitator routing mismatches.
---

# On-Chain ERC-20 Receipt and Facilitator Log Verification

## Bind `receipt.status` and Emitter `log.address` Before Summing Transfers

An `eth_getTransactionReceipt` verifier must first assert `receipt.status ===
"0x1"` (succeeded) and filter logs to the exact lowercase `asset` contract
address before checking topic0 against `Transfer(address,address,uint256)`.
Skipping the `log.address` equality check lets an attacker deploy a worthless
counterfeit contract that emits identical `Transfer` topics and unlock paid
resources for zero real value.

## Decode ABI Topics Canonically and Sum Exact Recipient Credits

In standard ERC-20 `Transfer` events, `topics[1]` is the 32-byte left-padded
`from` address, `topics[2]` is the 32-byte left-padded `to` address, and `data`
is the 32-byte unsigned `uint256` amount. Validate that `topics.length === 3`,
that the upper 12 bytes of `topics[2]` are all zero bytes, and compare the
lower 20 bytes case-insensitively to `payTo` before adding `BigInt(log.data)`.

## Handle Facilitator Settlement Contracts Explicitly

When settlement routes through an escrow or batch facilitator contract, verify
both the underlying token `Transfer` into the facilitator or recipient and the
facilitator's own domain-bound settlement event naming the exact `resource` or
`paymentId`, preventing cross-merchant receipt substitution on shared
facilitators.
