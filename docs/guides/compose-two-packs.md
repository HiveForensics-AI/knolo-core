# Compose two open packs

A newcomer version of [Cite a derived pack](compose-packs.md). That page
cites one upstream image. Real packs usually rest on more than one source,
so this page builds **two** small packs, builds a third pack of your own,
and cites both sources from it. Neither source changes: each keeps its
own `stateRoot`, and the files on disk stay byte-identical from the
moment they are built. `knolo compose` writes a sidecar that names the
sources. `compositionRoot` is that sidecar. `knolo attest` then records
that the citation was made.

You need this checkout and Node. Compose does not open a port. Nothing
here calls a model, or signs anything. These steps run from this checkout with
`node packages/cli/bin/knolo.mjs` and `node packages/box/bin/knolo-box.mjs`.
`knolo compose` and `knolo attest` are in the published `@knolo/cli@6.2.11` tarball.
They have been there since `6.2.10`. This tree also names
`@knolo/box@0.1.2` and `@knolo/core@6.2.5`.

The statement in this walkthrough is `cited`. That means the record names
its sources. It does not mean the sources agree, and it does not mean a
claim in any pack is true. A receipt is an integrity check. `SATISFIED`
is not a result of this page. The contract is
[Composition](../composition/README.md).

The offline smoke is `node --test examples/compose-two-packs/smoke.mjs`.
It runs every step below in a temporary directory and checks that both
source files keep their hashes. It does not call the public registry.

Set one working variable before you start — `export
KNOLO_TWO_PACKS_WORK="$(mktemp -d)"` — every step below uses it. The
smoke sets it to its own temporary directory.

## Step 1: build the kitchen pack

`knolo-box init` and `build` write `skills.v5` for one skill file.
`knolo inspect` prints that image's `stateRoot`. Remember it: the
composition record must name exactly this root for the kitchen member.

```bash
# Step: pack-a
export HOME="$KNOLO_TWO_PACKS_WORK/pack-a-home"
export GROK_HOME="$HOME/grok"
mkdir -p "$HOME/skills/field-kitchen" "$HOME/grok"
cat > "$HOME/skills/field-kitchen/SKILL.md" <<'EOF'
The field kitchen pack says a two-person trail dinner needs 400 grams of dry food.
EOF
node packages/box/bin/knolo-box.mjs init \
  --config "$HOME/box.config.json" \
  --skills "$HOME/skills" \
  --tolerant
node packages/box/bin/knolo-box.mjs build --config "$HOME/box.config.json"
cp "$HOME/.knolo/box/skills.v5" "$KNOLO_TWO_PACKS_WORK/kitchen.v5"
node packages/cli/bin/knolo.mjs inspect "$KNOLO_TWO_PACKS_WORK/kitchen.v5"
```

## Step 2: build the weather pack

The same commands in a second home. The skill text differs, so this
image gets a different `stateRoot`. The kitchen file is not touched.

```bash
# Step: pack-b
export HOME="$KNOLO_TWO_PACKS_WORK/pack-b-home"
export GROK_HOME="$HOME/grok"
mkdir -p "$HOME/skills/weather-watch" "$HOME/grok"
cat > "$HOME/skills/weather-watch/SKILL.md" <<'EOF'
The weather watch pack says a falling barometer means rain within a day.
EOF
node packages/box/bin/knolo-box.mjs init \
  --config "$HOME/box.config.json" \
  --skills "$HOME/skills" \
  --tolerant
node packages/box/bin/knolo-box.mjs build --config "$HOME/box.config.json"
cp "$HOME/.knolo/box/skills.v5" "$KNOLO_TWO_PACKS_WORK/weather.v5"
node packages/cli/bin/knolo.mjs inspect "$KNOLO_TWO_PACKS_WORK/weather.v5"
```

## Step 3: build your derived pack

Your own pack is a third, separate image. It can say anything; here it
says it combines the two sources. Building it does not read or modify
either source file.

```bash
# Step: derived
export HOME="$KNOLO_TWO_PACKS_WORK/derived-home"
export GROK_HOME="$HOME/grok"
mkdir -p "$HOME/skills/trip-planner" "$HOME/grok"
cat > "$HOME/skills/trip-planner/SKILL.md" <<'EOF'
The trip planner pack combines the field kitchen and weather watch notes into one route plan.
EOF
node packages/box/bin/knolo-box.mjs init \
  --config "$HOME/box.config.json" \
  --skills "$HOME/skills" \
  --tolerant
node packages/box/bin/knolo-box.mjs build --config "$HOME/box.config.json"
cp "$HOME/.knolo/box/skills.v5" "$KNOLO_TWO_PACKS_WORK/derived.v5"
node packages/cli/bin/knolo.mjs inspect "$KNOLO_TWO_PACKS_WORK/derived.v5"
```

You now have three images with three different state roots:
`kitchen.v5`, `weather.v5`, and `derived.v5`.

## Step 4: cite both sources

`members.json` uses `composition-members-1`. Each member has an alias
(`kitchen`, `weather`) and the kind `v5-image`. The host is your derived
image. `compose create` copies the member bytes next to the record;
`compose verify` prints `VERIFIED` when the copies still match.

```bash
# Step: cite
cat > "$KNOLO_TWO_PACKS_WORK/members.json" <<EOF
{
  "format": "composition-members-1",
  "version": 1,
  "members": [
    {
      "alias": "kitchen",
      "kind": "v5-image",
      "path": "$KNOLO_TWO_PACKS_WORK/kitchen.v5"
    },
    {
      "alias": "weather",
      "kind": "v5-image",
      "path": "$KNOLO_TWO_PACKS_WORK/weather.v5"
    }
  ]
}
EOF
node packages/cli/bin/knolo.mjs compose create \
  --members "$KNOLO_TWO_PACKS_WORK/members.json" \
  --host "$KNOLO_TWO_PACKS_WORK/derived.v5" \
  --out "$KNOLO_TWO_PACKS_WORK/composition"
node packages/cli/bin/knolo.mjs compose verify "$KNOLO_TWO_PACKS_WORK/composition"
```

`composition.json` records the derived `stateRoot` on `host` and each
source `stateRoot` on its member. `compositionRoot` is a fourth digest:
it names the citation, not any of the three images.

## Step 5: attest the citation

`attest create` writes `statement` `cited` and the same
`compositionRoot`. `attest verify` recomputes that root from the
composition directory.

```bash
# Step: attest
node packages/cli/bin/knolo.mjs attest create \
  --composition "$KNOLO_TWO_PACKS_WORK/composition" \
  --subject composition \
  --statement cited \
  --out "$KNOLO_TWO_PACKS_WORK/composition/attestation.json"
node packages/cli/bin/knolo.mjs attest verify \
  "$KNOLO_TWO_PACKS_WORK/composition/attestation.json" \
  --composition "$KNOLO_TWO_PACKS_WORK/composition"
```

## Step 6: a changed byte fails closed

Flip one byte of the copied member `composition/members/kitchen.knolo`.
`compose verify` prints `COMPOSITION_DIGEST_MISMATCH` and exits non-zero.
The original `kitchen.v5` stays exactly as it was built — only the copy
inside the composition directory was changed.

```bash
# This fails. A changed member byte is not the cited pack.
node --input-type=module -e 'import { readFileSync, writeFileSync } from "node:fs"; const file = process.env.KNOLO_TWO_PACKS_WORK + "/composition/members/kitchen.knolo"; const bytes = readFileSync(file); bytes[bytes.length - 1] ^= 1; writeFileSync(file, bytes);'
node packages/cli/bin/knolo.mjs compose verify "$KNOLO_TWO_PACKS_WORK/composition"
```

That is the whole demo: two sources cited by one derived pack, an
attestation over the citation, and a tampered copy caught by verify. To
cite one source instead, see [Cite a derived pack](compose-packs.md).
