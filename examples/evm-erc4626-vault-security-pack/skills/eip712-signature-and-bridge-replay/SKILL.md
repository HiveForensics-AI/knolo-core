# EIP-712 Signature Replay, Malleability & Bridge Verification

## Hazard

Meta-transactions, ERC-2612 permits, and cross-chain bridge relayers frequently suffer from cross-chain signature replay, `ecrecover` zero-address acceptance, malleable `s`-values, or broken EIP-1271 smart-account validation. A single missing domain field allows an attacker to replay a valid testnet or L2 authorization directly on Ethereum mainnet to mint or withdraw funds.

## Checklist

1. Verify the EIP-712 `DOMAIN_SEPARATOR` binds `block.chainid` dynamically (recomputing if `block.chainid != CACHED_CHAIN_ID` after a fork) alongside `address(this)` (`verifyingContract`), `name`, and `version`.
2. Ensure every single-use signature consumes a monotonic or bitmap nonce *before* external calls (Checks-Effects-Interactions) and enforces `block.timestamp <= deadline`.
3. Never use raw `ecrecover` without checking `signer != address(0)` and enforcing lower-half `s` (`uint256(s) <= 0x7FFFFFFFFFFFFFFFFFFFFFFFFFFFFFFF5D576E7357A4501DDFE92F46681B20A0`); prefer OpenZeppelin `ECDSA.recover` or `SignatureChecker.isValidSignatureNow` for EIP-1271 smart wallet support.
4. For multi-signer bridge consortia, verify signer uniqueness (strictly ascending signer addresses or a seen-bitmap) so a single validator signature cannot be submitted `threshold` times to satisfy quorum.
