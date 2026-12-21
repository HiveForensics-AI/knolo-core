# Timelock Bypass, Role Over-Granting & Proxy Upgradeability

## Hazard

Upgradeable DeFi routers and vault factories often separate `DEFAULT_ADMIN_ROLE` (behind a 48-hour timelock) from operational roles (`CALLER_ROLE`, `PAUSER_ROLE`, `RELAYER_ROLE`). If onboarding a route or token unconditionally grants an operational role that can mutate fee parameters, disable redemptions, or invoke privileged callbacks, any compromised or third-party contract bypasses the governance timelock completely. Uninitialized UUPS/Transparent implementation contracts similarly allow an attacker to claim ownership and brick proxies.

## Checklist

1. Trace every `grantRole(...)` call inside non-governance flows (such as route registration or factory deployment): ensure external token contracts or untrusted modules never receive roles capable of mutating protocol-wide parameters or bypassing timelocks.
2. Verify every UUPS (`UUPSUpgradeable`) and Transparent proxy implementation invokes `_disableInitializers()` in its `constructor()`, and check that `_authorizeUpgrade` strictly requires the timelocked governance role.
3. Confirm storage layout safety across upgrades using ERC-7201 namespaced storage structs (`@custom:storage-location`) or verified `__gap` arrays, and check for storage collisions between inherited base contracts.
4. Audit two-step ownership transfers (`Ownable2Step` / `AccessControlDefaultAdminRules`) and ensure critical parameter setters enforce explicit upper/lower bounds (`MAX_FEE_BPS`, `MIN_DELAY`) so even a compromised key cannot brick user withdrawals.
