---
name: adyen-braintree-idempotency-and-3ds2
description: Eliminate double charges and currency rounding bugs in Adyen/Braintree with Idempotency-Key headers, integer minor units, and complete 3DS2 browser metadata.
---
# Idempotency, Amounts & 3DS2 SCA

## Checkout Correctness
- Always store and transmit monetary amounts as **integer minor units** (e.g. `1999` cents for `$19.99 USD`, `1000` for `¥1000 JPY` zero-decimal currencies—never binary floats!).
- Attach a unique `Idempotency-Key` (UUID per payment attempt/capture/refund) on every Adyen API request so network timeouts can be retried safely without double-charging customers.
- Send complete `browserInfo`, billing address, and `threeDS2RequestData` fields on European/PSD2 checkouts to maximize frictionless 3DS2 authentication rates and shift chargeback liability cleanly.
