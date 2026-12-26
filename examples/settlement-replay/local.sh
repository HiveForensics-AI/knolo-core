#!/bin/sh
set -eu
umask 077
scratch=$(mktemp -d)
trap 'rm -rf "$scratch"' EXIT
export HOME="$scratch"
mkdir -p "$HOME/managed"
cp cases.json ledger.mjs smoke.mjs verify.mjs "$HOME/"
cd "$HOME"
node ledger.mjs write
knolo-box init --config "$HOME/box.json" --skills "$HOME/skills" --managed-skills "$HOME/managed" --agent publisher >/dev/null
knolo-box build --config "$HOME/box.json" >/dev/null
mkdir out
cp "$HOME/.knolo/box/skills.v5" "$HOME/.knolo/box/policy.json" out/
node -e 'let {sha256,stateRoot}=require(process.env.HOME+"/.knolo/box/pins.json").scopes.skills;require("fs").writeFileSync("out/pin.json",JSON.stringify({sha256,stateRoot},null,2)+"\n")'
node smoke.mjs
node verify.mjs
cat out/pin.json
