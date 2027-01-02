# Cite a derived pack

This walkthrough builds two independent Apache-2.0 sample packs, a separate
derived image, and a composition that cites both source images. Compose writes
a sidecar: `compositionRoot` identifies that composition without changing the
`stateRoot` of the derived host or either source pack. Paths in `members.json`
stay out of `compositionRoot`. The sample policies are synthetic fixtures, not
merchant policies or legal advice.

These steps run from this checkout with `node packages/cli/bin/knolo.mjs` and
`node packages/box/bin/knolo-box.mjs`. `knolo compose` and `knolo attest` are
in the published `@knolo/cli@6.2.14` tarball. They have been there since
`6.2.10`. This tree also names `@knolo/box@0.1.4` and `@knolo/core@6.2.8`. Compose does not open a port. A
receipt is an integrity check. `SATISFIED` is not a result of this page.

The statement in this walkthrough is `cited`. That means the record names its
sources. `mount` means the record references members. `used` means a composed
query or a KAR evaluation ran. `used` does not mean `SATISFIED`. `SATISFIED`
still means only that evidence requirements were met. The contract is
[Composition](../composition/README.md).

An Ed25519 envelope is optional. It needs `--sign-key`, `--issued-at`, and
`--expires-at`. The CLI does not read the clock. This page does not sign.

Hub `attested: true` is a listing flag. It is not an attestation root. A
composition directory is not a V5 image. Hub verify rejects it. The sidecar
stays on this machine.

The newcomer README is [examples/compose-packs/README.md](../../examples/compose-packs/README.md).
The offline smoke is `node --test examples/compose-packs/smoke.mjs`.
It does not call the public registry. On Windows, Node reads `USERPROFILE`
instead of `HOME`, so each step sets both. Give `KNOLO_COMPOSE_WORK` forward
slashes there, such as `C:/work`, because the path is written into JSON.

## Build the upstream pack

`knolo-box init` and `build` write `skills.v5` for one skill file. `knolo
inspect` prints that image's `stateRoot`.

```bash
# Step: upstream
export HOME="$KNOLO_COMPOSE_WORK/upstream-home"
export USERPROFILE="$HOME"
export GROK_HOME="$HOME/grok"
mkdir -p "$HOME/skills/refund-policy" "$HOME/grok"
cp examples/compose-packs/packs/refund-policy/SKILL.md \
  "$HOME/skills/refund-policy/SKILL.md"
node packages/box/bin/knolo-box.mjs init \
  --config "$HOME/box.config.json" \
  --skills "$HOME/skills" \
  --tolerant
node packages/box/bin/knolo-box.mjs build --config "$HOME/box.config.json"
cp "$HOME/.knolo/box/skills.v5" "$KNOLO_COMPOSE_WORK/upstream.v5"
node packages/cli/bin/knolo.mjs inspect "$KNOLO_COMPOSE_WORK/upstream.v5"
```

## Build the second source pack

The support pack is an independent source image, licensed under Apache-2.0
like the refund policy pack. It is also a synthetic example fixture.

```bash
# Step: second
export HOME="$KNOLO_COMPOSE_WORK/second-home"
export GROK_HOME="$HOME/grok"
mkdir -p "$HOME/skills/support-escalation" "$HOME/grok"
cp examples/compose-packs/packs/support-escalation/SKILL.md \
  "$HOME/skills/support-escalation/SKILL.md"
node packages/box/bin/knolo-box.mjs init \
  --config "$HOME/box.config.json" \
  --skills "$HOME/skills" \
  --tolerant
node packages/box/bin/knolo-box.mjs build --config "$HOME/box.config.json"
cp "$HOME/.knolo/box/skills.v5" "$KNOLO_COMPOSE_WORK/second.v5"
node packages/cli/bin/knolo.mjs inspect "$KNOLO_COMPOSE_WORK/second.v5"
```

## Build the derived pack

The derived pack is a separate image. Its skill text differs, so its
`stateRoot` differs. The upstream file stays where the previous step left it.

```bash
# Step: derived
export HOME="$KNOLO_COMPOSE_WORK/derived-home"
export USERPROFILE="$HOME"
export GROK_HOME="$HOME/grok"
mkdir -p "$HOME/skills/combined-review" "$HOME/grok"
cat > "$HOME/skills/combined-review/SKILL.md" <<'EOF'
---
name: Sample combined review checklist
license: Apache-2.0
---

Synthetic demo only: review the refund-window source and escalation source together. Preserve each source's original identity and apply real merchant terms before taking action.
EOF
node packages/box/bin/knolo-box.mjs init \
  --config "$HOME/box.config.json" \
  --skills "$HOME/skills" \
  --tolerant
node packages/box/bin/knolo-box.mjs build --config "$HOME/box.config.json"
cp "$HOME/.knolo/box/skills.v5" "$KNOLO_COMPOSE_WORK/derived.v5"
node packages/cli/bin/knolo.mjs inspect "$KNOLO_COMPOSE_WORK/derived.v5"
```

## Cite the upstream image

`members.json` uses `composition-members-1` and lists both source images as
`v5-image` members. The host is the independent derived image. `compose verify`
prints `VERIFIED` when the copied bytes match the record.

```bash
# Step: cite
cat > "$KNOLO_COMPOSE_WORK/members.json" <<EOF
{
  "format": "composition-members-1",
  "version": 1,
  "members": [
    {
      "alias": "upstream",
      "kind": "v5-image",
      "path": "$KNOLO_COMPOSE_WORK/upstream.v5"
    },
    {
      "alias": "support",
      "kind": "v5-image",
      "path": "$KNOLO_COMPOSE_WORK/second.v5"
    }
  ]
}
EOF
node packages/cli/bin/knolo.mjs compose create \
  --members "$KNOLO_COMPOSE_WORK/members.json" \
  --host "$KNOLO_COMPOSE_WORK/derived.v5" \
  --out "$KNOLO_COMPOSE_WORK/composition"
node packages/cli/bin/knolo.mjs compose verify "$KNOLO_COMPOSE_WORK/composition"
```

`composition.json` records the derived `stateRoot` on `host` and both original
source `stateRoot` values on the `upstream` and `support` members.
`compositionRoot` is a third digest, distinct from each image state root.

## Attest the citation

`attest create` writes `statement` `cited` and the same `compositionRoot`.
`attest verify` recomputes that root from the composition directory.

```bash
# Step: attest
node packages/cli/bin/knolo.mjs attest create \
  --composition "$KNOLO_COMPOSE_WORK/composition" \
  --subject composition \
  --statement cited \
  --out "$KNOLO_COMPOSE_WORK/composition/attestation.json"
node packages/cli/bin/knolo.mjs attest verify \
  "$KNOLO_COMPOSE_WORK/composition/attestation.json" \
  --composition "$KNOLO_COMPOSE_WORK/composition"
```

## A changed byte fails closed

Flip one byte of the copied member `composition/members/upstream.knolo`.
`compose verify` prints `COMPOSITION_DIGEST_MISMATCH` and exits non-zero. Both
original source image files stay as they were built.

```bash
# This fails. A changed member byte is not the cited pack.
node --input-type=module -e 'import { readFileSync, writeFileSync } from "node:fs"; const file = process.env.KNOLO_COMPOSE_WORK + "/composition/members/upstream.knolo"; const bytes = readFileSync(file); bytes[bytes.length - 1] ^= 1; writeFileSync(file, bytes);'
node packages/cli/bin/knolo.mjs compose verify "$KNOLO_COMPOSE_WORK/composition"
```
