# Cite a derived pack

A derived pack is a second Knowledge Image. Build it on its own. `knolo compose`
writes a sidecar that cites the upstream image. `compositionRoot` is that
sidecar. The derived image keeps its `stateRoot`. The upstream image keeps its
`stateRoot`. Paths in `members.json` stay out of `compositionRoot`.

These steps run from this checkout with `node packages/cli/bin/knolo.mjs` and
`node packages/box/bin/knolo-box.mjs`. `knolo compose` and `knolo attest` are
in the published `@knolo/cli@6.2.12` tarball. They have been there since
`6.2.10`. This tree also names `@knolo/box@0.1.3` and `@knolo/core@6.2.6`. Compose does not open a port. A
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
mkdir -p "$HOME/skills/billing" "$HOME/grok"
cat > "$HOME/skills/billing/SKILL.md" <<'EOF'
The upstream pack says annual refunds stay within thirty days.
EOF
node packages/box/bin/knolo-box.mjs init \
  --config "$HOME/box.config.json" \
  --skills "$HOME/skills" \
  --tolerant
node packages/box/bin/knolo-box.mjs build --config "$HOME/box.config.json"
cp "$HOME/.knolo/box/skills.v5" "$KNOLO_COMPOSE_WORK/upstream.v5"
node packages/cli/bin/knolo.mjs inspect "$KNOLO_COMPOSE_WORK/upstream.v5"
```

## Build the derived pack

The derived pack is a separate image. Its skill text differs, so its
`stateRoot` differs. The upstream file stays where the previous step left it.

```bash
# Step: derived
export HOME="$KNOLO_COMPOSE_WORK/derived-home"
export USERPROFILE="$HOME"
export GROK_HOME="$HOME/grok"
mkdir -p "$HOME/skills/billing" "$HOME/grok"
cat > "$HOME/skills/billing/SKILL.md" <<'EOF'
The derived pack adds a local note about the posted exception.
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

`members.json` uses `composition-members-1`. The member alias is `upstream`
and the kind is `v5-image`. The host is the derived image. `compose verify`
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

`composition.json` records the derived `stateRoot` on `host` and the upstream
`stateRoot` on the `upstream` member. `compositionRoot` is a third digest.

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
`compose verify` prints `COMPOSITION_DIGEST_MISMATCH` and exits non-zero. The
original `upstream.v5` file stays as it was built.

```bash
# This fails. A changed member byte is not the cited pack.
node --input-type=module -e 'import { readFileSync, writeFileSync } from "node:fs"; const file = process.env.KNOLO_COMPOSE_WORK + "/composition/members/upstream.knolo"; const bytes = readFileSync(file); bytes[bytes.length - 1] ^= 1; writeFileSync(file, bytes);'
node packages/cli/bin/knolo.mjs compose verify "$KNOLO_COMPOSE_WORK/composition"
```
