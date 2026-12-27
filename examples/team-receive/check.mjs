// Compare only the effective policy. Do not load keys or print local config.
import { readFileSync } from 'node:fs';
import { isDeepStrictEqual } from 'node:util';
import { loadExchangeConfig } from '@knolo/exchange';

function approvedPolicy(file) {
  const bytes = readFileSync(file);
  const json = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  const policy = JSON.parse(json);
  const { senders, namespaces, kinds, maxBytes } = policy.receive;
  if (
    policy.adopt !== 'deny' ||
    !Array.isArray(senders) ||
    !senders.length ||
    !Array.isArray(namespaces) ||
    !namespaces.length ||
    !senders.every(
      (s) => typeof s === 'string' && /^[\x21-\x7e]{1,256}$/.test(s)
    ) ||
    !namespaces.every((s) => typeof s === 'string' && s.trim()) ||
    !Number.isSafeInteger(maxBytes) ||
    maxBytes < 1 ||
    !isDeepStrictEqual(kinds, ['knowledge-image']) ||
    !isDeepStrictEqual(policy, {
      receive: { senders, namespaces, kinds, maxBytes },
      adopt: 'deny',
    })
  )
    throw new Error();
  return policy;
}

function differences(expected, actual) {
  const fields = [];
  if (actual.adopt !== expected.adopt) fields.push('adopt');
  for (const key of ['senders', 'kinds', 'namespaces']) {
    const a = [...actual.receive[key]].sort();
    const b = [...expected.receive[key]].sort();
    if (!isDeepStrictEqual(a, b)) fields.push('receive.' + key);
  }
  if (actual.receive.maxBytes !== expected.receive.maxBytes)
    fields.push('receive.maxBytes');
  return fields;
}

function main(args) {
  if (args.length !== 2) {
    console.error('Run node check.mjs <approved-policy.json> <exchange.json>');
    return 2;
  }
  let expected;
  try {
    expected = approvedPolicy(args[0]);
  } catch {
    console.error(
      'Cannot read a receive-only preset with named senders and namespaces.'
    );
    return 2;
  }
  let diff;
  try {
    diff = differences(expected, loadExchangeConfig(args[1]).policy);
  } catch {
    console.error('Cannot load the local Exchange config.');
    return 2;
  }
  if (diff.length) {
    console.error('Check ' + diff.join(', ') + '.');
    return 1;
  }
  console.log('Policy matches. Adoption is disabled.');
  return 0;
}

process.exitCode = main(process.argv.slice(2));
