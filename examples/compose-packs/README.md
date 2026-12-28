# Compose two packs and attest the citation

A newcomer walkthrough that cites **two** upstream Knowledge Images from one
derived pack and attests the citation. It runs entirely offline from this
checkout. The same steps run as a test with
`node examples/compose-packs/demo.mjs`.

A derived pack is a second Knowledge Image. `knolo compose` writes a sidecar
that cites the upstream images. `compositionRoot` is that sidecar. The derived
image keeps its `stateRoot`. Each upstream image keeps its `stateRoot`. Paths
in `members.json` stay out of `compositionRoot`.

## What the demo builds

- `refund.v5` — a small Apache-2.0 pack whose skill says annual refunds stay
  within thirty days.
- `shipping.v5` — a second small Apache-2.0 pack whose skill says local
  delivery arrives within three days.
- `derived.v5` — a third image with its own local note, so its own
  `stateRoot`.
- `composition/` — the compose sidecar plus copies of both member images, and
  `attestation.json` after the attest step.

Run it:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/box
node examples/compose-packs/demo.mjs
```

## The steps by hand

Each upstream pack is built with `knolo-box` in its own isolated `HOME`, so
the two builds cannot see each other:

```bash
# 1. Build the refund pack.
export HOME="$WORK/refund-home" GROK_HOME="$HOME/grok"
mkdir -p "$HOME/skills/refund" "$HOME/grok"
cat > "$HOME/skills/refund/SKILL.md" <<'EOF'
<!-- Apache-2.0 -->
The refund pack says annual refunds stay within thirty days.
EOF
node packages/box/bin/knolo-box.mjs init --config "$HOME/box.config.json" \
  --skills "$HOME/skills" --tolerant
node packages/box/bin/knolo-box.mjs build --config "$HOME/box.config.json"
cp "$HOME/.knolo/box/skills.v5" "$WORK/refund.v5"
node packages/cli/bin/knolo.mjs inspect "$WORK/refund.v5"
```

```bash
# 2. Build the shipping pack the same way in its own HOME.
#    shipping.v5 gets its own stateRoot.
```

```bash
# 3. Build the derived pack with its own note.
#    derived.v5 gets a third stateRoot.
```

Cite both upstream images. `members.json` uses `composition-members-1` with
one entry per upstream image:

```json
{
  "format": "composition-members-1",
  "version": 1,
  "members": [
    { "alias": "refund", "kind": "v5-image", "path": "$WORK/refund.v5" },
    { "alias": "shipping", "kind": "v5-image", "path": "$WORK/shipping.v5" }
  ]
}
```

```bash
# 4. Compose and verify.
node packages/cli/bin/knolo.mjs compose create \
  --members "$WORK/members.json" \
  --host "$WORK/derived.v5" \
  --out "$WORK/composition"
node packages/cli/bin/knolo.mjs compose verify "$WORK/composition"
```

`composition.json` records the derived `stateRoot` on `host` and each
upstream `stateRoot` on its member entry. `compositionRoot` is a further
digest that is none of the three `stateRoot` values. `compose verify` prints
`VERIFIED` when the copied member bytes match the record.

```bash
# 5. Attest the citation and verify the attestation.
node packages/cli/bin/knolo.mjs attest create \
  --composition "$WORK/composition" \
  --subject composition \
  --statement cited \
  --out "$WORK/composition/attestation.json"
node packages/cli/bin/knolo.mjs attest verify \
  "$WORK/composition/attestation.json" \
  --composition "$WORK/composition"
```

`attest create` writes `statement` `cited` and the same `compositionRoot`.
`attest verify` recomputes that root from the composition directory.

## What to check

- The two upstream `stateRoot` values differ from each other and from the
  derived `stateRoot`.
- `compositionRoot` differs from all three `stateRoot` values.
- The upstream `.v5` files are byte-identical before and after composing. The
  demo asserts this.
- A changed byte inside `composition/members/` fails `compose verify` with
  `COMPOSITION_DIGEST_MISMATCH`.

## Notes

The statement in this walkthrough is `cited`: the record names its sources.
`mount` means the record references members. `used` means a composed query or
a KAR evaluation ran. `used` does not mean `SATISFIED`. `SATISFIED` still
means only that evidence requirements were met. The contract is
[Composition](../../docs/composition/README.md).

An Ed25519 envelope is optional. It needs `--sign-key`, `--issued-at`, and
`--expires-at`. The CLI does not read the clock. This walkthrough does not
sign.

Hub `attested: true` is a listing flag. It is not an attestation root. A
composition directory is not a V5 image. Hub verify rejects it. The sidecar
stays on this machine. Compose does not open a port. A receipt is an
integrity check. It does not mean a claim is proven.

The single-pack guide with the failure path is
[docs/guides/compose-packs.md](../../docs/guides/compose-packs.md); its
offline smoke is `node --test examples/compose-packs/smoke.mjs`.
