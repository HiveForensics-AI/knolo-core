# KITE conformance v1

Small synthetic images. They lock verdicts and `InvarianceRoot` values.
They do not replace the V5 `stateRoot` or a `KARRoot`.

```bash
node conformance/kite/v1/run.mjs
```

`WARRANTED_IN_SCOPE` in this set is the one closed fixture. A tampered
certificate does not verify. `BOUND_EXCEEDED` has no certificate.

`rule-references.json` lists rules that name an unknown obligation, repeat an id
or repeat a conflict. `parseKiteRules` in TypeScript and `derive_kite_world` in
Rust have to accept and reject the same ones.
