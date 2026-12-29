import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

// The checks in this file implement the declaration rules stated in
// the pack notes under sources/: the entry ability named by
// mainElement must exist, every ability needs a srcEntry, permission
// names live in the ohos.permission.* namespace, duplicates are
// declaration bugs, and user-grant permissions need a reason string
// plus a usedScene before review will accept them.

// Permissions that need a runtime user decision. This is the small
// set the notes discuss, not the full platform catalogue; extend it
// as the app adopts more user-grant permissions.
const USER_GRANT = new Set([
  'ohos.permission.CAMERA',
  'ohos.permission.MICROPHONE',
  'ohos.permission.LOCATION',
  'ohos.permission.APPROXIMATELY_LOCATION',
  'ohos.permission.READ_MEDIA',
  'ohos.permission.WRITE_MEDIA',
]);

const PERMISSION_NAME =
  /^ohos\.permission\.[A-Z][A-Z0-9_]*(\.[A-Z][A-Z0-9_]*)*$/;

// module.json5 is JSON5: comments, trailing commas, unquoted keys,
// and single-quoted strings are legal. Normalise all four without
// changing string contents, then use JSON.parse.
export function parseJson5(text) {
  let out = '';
  let quote = null;
  let escaped = false;
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    const next = text[i + 1];
    if (quote) {
      if (escaped) {
        out += ch === quote && quote === "'" ? ch : `\\${ch}`;
        escaped = false;
      } else if (ch === '\\') {
        escaped = true;
      } else if (ch === quote) {
        out += '"';
        quote = null;
      } else if (ch === '"' && quote === "'") {
        out += '\\"';
      } else {
        out += ch;
      }
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      out += '"';
    } else if (ch === '/' && next === '/') {
      while (i < text.length && text[i] !== '\n') i += 1;
      out += '\n';
    } else if (ch === '/' && next === '*') {
      i += 2;
      while (i < text.length && !(text[i] === '*' && text[i + 1] === '/'))
        i += 1;
      i += 1;
    } else {
      out += ch;
    }
  }
  const quotedKeys = out.replace(
    /([{,]\s*)([A-Za-z_$][A-Za-z0-9_$]*)\s*:/g,
    '$1"$2":'
  );
  return JSON.parse(quotedKeys.replace(/,(\s*[}\]])/g, '$1'));
}

export function checkModuleConfig(text) {
  const root = parseJson5(text);
  const mod = root.module;
  if (!mod || typeof mod !== 'object')
    throw new Error('missing top-level "module" object');
  const abilities = Array.isArray(mod.abilities) ? mod.abilities : [];
  const permissions = Array.isArray(mod.requestPermissions)
    ? mod.requestPermissions
    : [];
  const summary = {
    moduleName: mod.name ?? null,
    moduleType: mod.type ?? null,
    deviceTypes: Array.isArray(mod.deviceTypes) ? mod.deviceTypes.length : 0,
    abilities: abilities.length,
    mainElementOk:
      typeof mod.mainElement === 'string' &&
      abilities.some((ability) => ability.name === mod.mainElement),
    missingSrcEntry: 0,
    permissions: permissions.length,
    duplicatePermissions: [],
    malformedPermissionNames: 0,
    userGrantMissingReason: 0,
    userGrantMissingUsedScene: 0,
  };
  for (const ability of abilities) {
    if (!ability.srcEntry) summary.missingSrcEntry += 1;
  }
  const seen = new Set();
  const duplicated = new Set();
  for (const permission of permissions) {
    const name = permission.name ?? '';
    if (!PERMISSION_NAME.test(name)) {
      summary.malformedPermissionNames += 1;
      continue;
    }
    if (seen.has(name)) duplicated.add(name);
    seen.add(name);
    if (USER_GRANT.has(name)) {
      if (!permission.reason) summary.userGrantMissingReason += 1;
      if (!permission.usedScene) summary.userGrantMissingUsedScene += 1;
    }
  }
  summary.duplicatePermissions = [...duplicated].sort();
  return summary;
}

function main() {
  const [file, ...flags] = process.argv.slice(2);
  if (!file) {
    console.error('usage: node check-module.mjs <module.json5> [--strict]');
    process.exit(2);
  }
  const summary = checkModuleConfig(readFileSync(file, 'utf8'));
  console.log(JSON.stringify(summary, null, 2));
  const problems =
    (summary.mainElementOk ? 0 : 1) +
    summary.missingSrcEntry +
    summary.duplicatePermissions.length +
    summary.malformedPermissionNames +
    summary.userGrantMissingReason +
    summary.userGrantMissingUsedScene;
  if (flags.includes('--strict') && problems > 0) process.exit(1);
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  main();
}
