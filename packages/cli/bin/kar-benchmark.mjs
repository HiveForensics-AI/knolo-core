import { writeFileSync } from 'node:fs';
import { types } from 'node:util';
import { readBoundedJson, resolveUserPath } from './kar-limits.mjs';

const USAGE = `Usage: knolo kar benchmark <annotate|adjudicate|agreement> [options]

Blind human gold tooling. Semantics stay kar-1-research-1.
This command does not read producer output, Domain Pack hits, or KAR results.

  knolo kar benchmark annotate --packet packet.json --decisions decisions.json --out labels.json --role human --reviewer-id <id>
  knolo kar benchmark adjudicate --packet packet.json --a pass-a.json --b pass-b.json --decisions decisions.json --out gold.json --role human-adjudicator --reviewer-id <id>
  knolo kar benchmark agreement --a pass-a.json --b pass-b.json [--json]

Roles: human, domain-expert, human-adjudicator, model-assistant.
A model id cannot use a human role.
`;

const ROLES = [
  'human',
  'domain-expert',
  'human-adjudicator',
  'model-assistant',
];
const HUMAN_ROLES = new Set(['human', 'domain-expert', 'human-adjudicator']);
const MODEL_ID =
  /llama|gpt|openai|claude|grok|openchat|mistral|qwen|ollama|model/i;

const RELATIONS = [
  'supports',
  'permits',
  'requires',
  'prohibits',
  'contradicts',
  'qualifies',
  'excepts',
  'overrides',
  'supersedes',
  'applies_to',
  'valid_before',
  'valid_after',
];

const KINDS = {
  contracts: [
    'agreement',
    'party',
    'right',
    'obligation',
    'restriction',
    'payment',
    'termination',
    'renewal',
    'exception',
    'amendment',
    'scope',
    'condition',
    'effective-date',
  ],
  policy: [
    'policy',
    'role',
    'requirement',
    'prohibition',
    'control',
    'exception',
    'scope',
    'condition',
    'effective-date',
  ],
  operations: [
    'procedure',
    'role',
    'step',
    'precondition',
    'prohibition',
    'exception',
    'equipment',
    'scope',
    'condition',
    'effective-date',
  ],
};

const TOKENS = [
  'termination-right',
  'termination-barred',
  'renewal-duty',
  'payment-duty',
  'stated-obligation',
  'stated-restriction',
  'stated-exception',
  'amendment-effect',
  'party-scope',
  'requirement-duty',
  'control-duty',
  'prohibition-bar',
  'stated-permission',
  'role-scope',
  'stated-scope',
  'required-step',
  'precondition',
  'prohibited-state',
  'equipment-used',
  'temporal-bound',
  'stated-replacement',
  'stated-support',
];

const FORBIDDEN_FLAGS = [
  'proposals',
  'gold',
  'graph',
  'domain',
  'pack',
  'other',
  'kar',
  'result',
];

const HAS_OWN = Object.prototype.hasOwnProperty;
const OBJ_TO_STRING = Object.prototype.toString;
const WEAKREF_DEREF =
  typeof WeakRef === 'function' ? WeakRef.prototype.deref : undefined;
const FINALIZATION_UNREGISTER =
  typeof FinalizationRegistry === 'function'
    ? FinalizationRegistry.prototype.unregister
    : undefined;
const URL_HREF_GET =
  typeof URL === 'function'
    ? Object.getOwnPropertyDescriptor(URL.prototype, 'href')?.get
    : undefined;
const URL_SEARCH_PARAMS_HAS =
  typeof URLSearchParams === 'function'
    ? URLSearchParams.prototype.has
    : undefined;
const SENTINEL_OBJ = {};

function isArraySafe(value) {
  try {
    return Array.isArray(value);
  } catch {
    return false;
  }
}

function readOwnSafe(record, key) {
  if (!record || typeof record !== 'object') {
    return { ok: false, has: false, value: undefined };
  }
  try {
    const has = Object.hasOwn(record, key);
    const value = has ? record[key] : undefined;
    return { ok: true, has, value };
  } catch {
    return { ok: false, has: false, value: undefined };
  }
}

function hasExoticBrand(value) {
  if (
    types.isNativeError(value) ||
    types.isDate(value) ||
    types.isRegExp(value) ||
    types.isMap(value) ||
    types.isSet(value) ||
    types.isWeakMap(value) ||
    types.isWeakSet(value) ||
    types.isPromise(value) ||
    types.isBoxedPrimitive(value) ||
    types.isAnyArrayBuffer(value) ||
    types.isArrayBufferView(value) ||
    types.isArgumentsObject(value) ||
    types.isGeneratorObject(value) ||
    types.isMapIterator(value) ||
    types.isSetIterator(value) ||
    types.isModuleNamespaceObject(value) ||
    types.isExternal(value)
  ) {
    return true;
  }
  if (WEAKREF_DEREF) {
    try {
      Reflect.apply(WEAKREF_DEREF, value, []);
      return true;
    } catch {
      // not a WeakRef
    }
  }
  if (FINALIZATION_UNREGISTER) {
    try {
      Reflect.apply(FINALIZATION_UNREGISTER, value, [SENTINEL_OBJ]);
      return true;
    } catch {
      // not a FinalizationRegistry
    }
  }
  if (URL_HREF_GET) {
    try {
      Reflect.apply(URL_HREF_GET, value, []);
      return true;
    } catch {
      // not a URL
    }
  }
  if (URL_SEARCH_PARAMS_HAS) {
    try {
      Reflect.apply(URL_SEARCH_PARAMS_HAS, value, ['a']);
      return true;
    } catch {
      // not a URLSearchParams
    }
  }
  return false;
}

function snapshotArgs(args) {
  if (!isArraySafe(args)) {
    throw new Error('Benchmark arguments must be an array.');
  }
  let len;
  try {
    len = args.length;
  } catch {
    throw new Error('Benchmark arguments must be an array.');
  }
  if (
    typeof len !== 'number' ||
    !Number.isSafeInteger(len) ||
    len < 0 ||
    Object.is(len, -0)
  ) {
    throw new Error('Benchmark arguments must be an array.');
  }
  if (len > 0) {
    let hasEnds;
    try {
      hasEnds = Object.hasOwn(args, 0) && Object.hasOwn(args, len - 1);
    } catch {
      throw new Error('Benchmark arguments must be an array.');
    }
    if (!hasEnds) {
      throw new Error('Benchmark arguments must be an array.');
    }
  }
  const snapshot = [];
  for (let i = 0; i < len; i += 1) {
    let hasArg;
    let arg;
    try {
      hasArg = Object.hasOwn(args, i);
      arg = hasArg ? args[i] : undefined;
    } catch {
      throw new Error('Benchmark arguments must be an array.');
    }
    if (!hasArg || typeof arg !== 'string') {
      throw new Error('Benchmark arguments must be an array.');
    }
    snapshot.push(arg);
  }
  let endLen;
  try {
    endLen = args.length;
  } catch {
    throw new Error('Benchmark arguments must be an array.');
  }
  if (!Object.is(endLen, len)) {
    throw new Error('Benchmark arguments must be an array.');
  }
  return snapshot;
}

export function runKarBenchmark(args, flags) {
  const safeArgs = snapshotArgs(args);
  if (!isRecord(flags)) throw new Error('Benchmark flags must be an object.');
  for (const name of FORBIDDEN_FLAGS) {
    const entry = readOwnSafe(flags, name);
    if (!entry.ok) throw new Error('Benchmark flags must be an object.');
    if (entry.has && entry.value !== undefined) {
      throw new Error(
        `Refusing --${name}. Independent annotation cannot see producer output or another answer key.`
      );
    }
  }
  const helpEntry = readOwnSafe(flags, 'help');
  if (!helpEntry.ok) throw new Error('Benchmark flags must be an object.');
  const sub = safeArgs[0];
  if (!sub || sub === 'help' || (helpEntry.has && helpEntry.value)) {
    console.log(USAGE.trim());
    return;
  }
  if (sub === 'annotate') return annotate(flags);
  if (sub === 'adjudicate') return adjudicate(flags);
  if (sub === 'agreement') return agreementCommand(flags);
  throw new Error(`Unknown benchmark command "${sub}".\n${USAGE}`);
}

function annotate(flags) {
  const packet = readPacket(required(flags, 'packet'));
  const decisions = readDecisions(required(flags, 'decisions'));
  const role = roleOf(flags);
  const reviewerId = required(flags, 'reviewer-id');
  assertRole(role, reviewerId);
  const items = [];
  const incomplete = [];
  for (const decision of decisions.items) {
    const block = blockOf(packet, decision.evidenceId);
    if (decision.action === 'skip') continue;
    if (decision.action === 'incomplete') {
      const quote = quoteOf(decision, block);
      incomplete.push({
        evidenceId: block.evidenceId,
        quote,
        code: 'INCOMPLETE_REFERENCE',
      });
      continue;
    }
    if (decision.action !== 'label') {
      throw new Error(`Unknown annotation action "${decision.action ?? ''}".`);
    }
    items.push(labelOf(packet.domain, decision, block));
  }
  const record = {
    format: 'kar-annotation-pass-1',
    role,
    reviewerId,
    human: HUMAN_ROLES.has(role),
    blind: true,
    sawProducerOutput: false,
    documentId: packet.documentId,
    domain: packet.domain,
    items,
    incomplete,
  };
  writeJson(required(flags, 'out'), record);
  const jsonFlag = readOwnSafe(flags, 'json');
  if (jsonFlag.ok && jsonFlag.value)
    console.log(JSON.stringify(record, null, 2));
  else
    console.log(
      `ANNOTATION PASS\nrole             ${role}\nitems            ${items.length}\nincomplete       ${incomplete.length}\nhuman            ${record.human}`
    );
}

function adjudicate(flags) {
  const packet = readPacket(required(flags, 'packet'));
  const left = readPass(required(flags, 'a'));
  const right = readPass(required(flags, 'b'));
  if (
    left.documentId !== packet.documentId ||
    right.documentId !== packet.documentId
  ) {
    throw new Error(
      'Annotation passes and the packet must name the same document.'
    );
  }
  const role = roleOf(flags);
  const reviewerId = required(flags, 'reviewer-id');
  assertRole(role, reviewerId);
  if (
    role !== 'human-adjudicator' &&
    role !== 'domain-expert' &&
    role !== 'model-assistant'
  ) {
    throw new Error(
      'Adjudication requires role human-adjudicator, domain-expert, or model-assistant.'
    );
  }
  const decisions = readDecisions(required(flags, 'decisions'));
  const items = [];
  for (const decision of decisions.items) {
    const block = blockOf(packet, decision.evidenceId);
    if (decision.action === 'skip' || decision.action === 'incomplete')
      continue;
    if (decision.action !== undefined && decision.action !== 'label') {
      throw new Error(`Unknown annotation action "${decision.action}".`);
    }
    items.push(labelOf(packet.domain, { ...decision, action: 'label' }, block));
  }
  const record = {
    format: 'kar-adjudicated-gold-1',
    role,
    reviewerId,
    humanAdjudicator: role === 'human-adjudicator' || role === 'domain-expert',
    releaseGold: role === 'human-adjudicator' || role === 'domain-expert',
    sawProducerOutput: false,
    documentId: packet.documentId,
    domain: packet.domain,
    passA: {
      role: left.role,
      reviewerId: left.reviewerId,
      human: isVerifiedHuman(left),
    },
    passB: {
      role: right.role,
      reviewerId: right.reviewerId,
      human: isVerifiedHuman(right),
    },
    items,
    grounding: items.length === 0 ? null : 1,
  };
  writeJson(required(flags, 'out'), record);
  const jsonFlag = readOwnSafe(flags, 'json');
  if (jsonFlag.ok && jsonFlag.value)
    console.log(JSON.stringify(record, null, 2));
  else
    console.log(
      `ADJUDICATION\nrole             ${role}\nitems            ${items.length}\nrelease gold     ${record.releaseGold}`
    );
}

function agreementCommand(flags) {
  const left = readPass(required(flags, 'a'));
  const right = readPass(required(flags, 'b'));
  const report = comparePasses(left, right);
  const jsonFlag = readOwnSafe(flags, 'json');
  if (jsonFlag.ok && jsonFlag.value)
    console.log(JSON.stringify(report, null, 2));
  else {
    const lines = [
      'ANNOTATION AGREEMENT',
      `documents        ${report.documents}`,
      `evidence         ${formatMetric(report.evidence)}`,
      `relation         ${formatMetric(report.relation)}`,
      `concept kind     ${formatMetric(report.conceptKind)}`,
      `strict endpoint  ${formatMetric(report.strictEndpoint)}`,
      `requirements     ${formatMetric(report.requirements)}`,
      `binding          ${formatMetric(report.binding)}`,
      `stable           ${report.gates.stable}`,
    ];
    console.log(lines.join('\n'));
  }
}

export function comparePasses(left, right) {
  if (!isRecord(left) || !isRecord(right)) {
    throw new Error('Annotation passes must be objects.');
  }
  const leftItems = validateItems(left);
  const rightItems = validateItems(right);
  const relation = metric(leftItems, rightItems, ['evidenceId', 'relation']);
  const conceptKind = metric(leftItems, rightItems, [
    'evidenceId',
    'relation',
    'fromKind',
    'toKind',
  ]);
  const stable =
    relation.agreement !== null &&
    conceptKind.agreement !== null &&
    relation.agreement >= 0.9 &&
    conceptKind.agreement >= 0.9;
  const leftDocEntry = readOwnSafe(left, 'documentId');
  const rightDocEntry = readOwnSafe(right, 'documentId');
  const leftDoc =
    leftDocEntry.ok &&
    leftDocEntry.has &&
    typeof leftDocEntry.value === 'string'
      ? leftDocEntry.value
      : '';
  const rightDoc =
    rightDocEntry.ok &&
    rightDocEntry.has &&
    typeof rightDocEntry.value === 'string'
      ? rightDocEntry.value
      : '';
  return {
    format: 'kar-annotation-agreement-3',
    documents: leftDoc && leftDoc === rightDoc ? 1 : 0,
    sameModelFamily: false,
    humanA: isVerifiedHuman(left),
    humanB: isVerifiedHuman(right),
    evidence: metric(leftItems, rightItems, ['evidenceId']),
    relation,
    conceptKind,
    strictEndpoint: metric(leftItems, rightItems, [
      'evidenceId',
      'relation',
      'from',
      'to',
    ]),
    requirements: metric(leftItems, rightItems, [
      'evidenceId',
      'relation',
      'requirements',
    ]),
    binding: metric(leftItems, rightItems, [
      'evidenceId',
      'relation',
      'from',
      'to',
      'requirements',
    ]),
    gates: {
      evidenceRelationAgreement: 0.9,
      conceptKindAgreement: 0.9,
      stable,
    },
  };
}

function normalizeKeyField(value) {
  if (value === undefined || value === null) return '';
  if (typeof value === 'string') return value;
  if (typeof value === 'number') {
    if (!Number.isFinite(value) || Object.is(value, -0)) {
      throw new Error('Each annotation item field must be a JSON primitive.');
    }
    return String(value);
  }
  if (typeof value === 'boolean' || typeof value === 'bigint') {
    return String(value);
  }
  throw new Error('Each annotation item field must be a JSON primitive.');
}

function readItemField(item, key) {
  const entry = readOwnSafe(item, key);
  if (!entry.ok) {
    throw new Error('Each annotation item field must be a JSON primitive.');
  }
  return normalizeKeyField(entry.has ? entry.value : undefined);
}

function validateItems(pass) {
  const itemsEntry = readOwnSafe(pass, 'items');
  if (!itemsEntry.ok || !itemsEntry.has || !isArraySafe(itemsEntry.value)) {
    throw new Error('Annotation pass must include an items array.');
  }
  const rawItems = itemsEntry.value;
  let len;
  try {
    len = rawItems.length;
  } catch {
    throw new Error('Annotation pass must include an items array.');
  }
  if (
    typeof len !== 'number' ||
    !Number.isSafeInteger(len) ||
    len < 0 ||
    Object.is(len, -0)
  ) {
    throw new Error('Annotation pass must include an items array.');
  }
  if (len > 0) {
    let hasEnds;
    try {
      hasEnds = Object.hasOwn(rawItems, 0) && Object.hasOwn(rawItems, len - 1);
    } catch {
      throw new Error(
        'Each annotation item must be a JSON object with string requirements.'
      );
    }
    if (!hasEnds) {
      throw new Error(
        'Each annotation item must be a JSON object with string requirements.'
      );
    }
  }
  const items = [];
  for (let index = 0; index < len; index += 1) {
    let hasItem;
    let item;
    try {
      hasItem = Object.hasOwn(rawItems, index);
      item = hasItem ? rawItems[index] : undefined;
    } catch {
      throw new Error(
        'Each annotation item must be a JSON object with string requirements.'
      );
    }
    if (!hasItem || !isRecord(item)) {
      throw new Error(
        'Each annotation item must be a JSON object with string requirements.'
      );
    }
    const reqsEntry = readOwnSafe(item, 'requirements');
    if (!reqsEntry.ok) {
      throw new Error(
        'Each annotation item must be a JSON object with string requirements.'
      );
    }
    const rawReqs = reqsEntry.has ? reqsEntry.value : undefined;
    const requirements = [];
    if (rawReqs !== undefined) {
      if (!isArraySafe(rawReqs)) {
        throw new Error(
          'Each annotation item must be a JSON object with string requirements.'
        );
      }
      let reqLen;
      try {
        reqLen = rawReqs.length;
      } catch {
        throw new Error(
          'Each annotation item must be a JSON object with string requirements.'
        );
      }
      if (
        typeof reqLen !== 'number' ||
        !Number.isSafeInteger(reqLen) ||
        reqLen < 0 ||
        Object.is(reqLen, -0)
      ) {
        throw new Error(
          'Each annotation item must be a JSON object with string requirements.'
        );
      }
      if (reqLen > 0) {
        let hasReqEnds;
        try {
          hasReqEnds =
            Object.hasOwn(rawReqs, 0) && Object.hasOwn(rawReqs, reqLen - 1);
        } catch {
          throw new Error(
            'Each annotation item must be a JSON object with string requirements.'
          );
        }
        if (!hasReqEnds) {
          throw new Error(
            'Each annotation item must be a JSON object with string requirements.'
          );
        }
      }
      for (let r = 0; r < reqLen; r += 1) {
        let hasReq;
        let req;
        try {
          hasReq = Object.hasOwn(rawReqs, r);
          req = hasReq ? rawReqs[r] : undefined;
        } catch {
          throw new Error(
            'Each annotation item must be a JSON object with string requirements.'
          );
        }
        if (!hasReq || typeof req !== 'string') {
          throw new Error(
            'Each annotation item must be a JSON object with string requirements.'
          );
        }
        requirements.push(req);
      }
      let endReqLen;
      try {
        endReqLen = rawReqs.length;
      } catch {
        throw new Error(
          'Each annotation item must be a JSON object with string requirements.'
        );
      }
      if (!Object.is(endReqLen, reqLen)) {
        throw new Error(
          'Each annotation item must be a JSON object with string requirements.'
        );
      }
    }
    const snapshot = Object.create(null);
    snapshot.evidenceId = readItemField(item, 'evidenceId');
    snapshot.relation = readItemField(item, 'relation');
    snapshot.from = readItemField(item, 'from');
    snapshot.to = readItemField(item, 'to');
    snapshot.fromKind = readItemField(item, 'fromKind');
    snapshot.toKind = readItemField(item, 'toKind');
    snapshot.requirements = requirements.sort();
    items.push(snapshot);
  }
  let endLen;
  try {
    endLen = rawItems.length;
  } catch {
    throw new Error('Annotation pass items must not mutate during comparison.');
  }
  if (!Object.is(endLen, len)) {
    throw new Error('Annotation pass items must not mutate during comparison.');
  }
  return items;
}

function isVerifiedHuman(pass) {
  const humanEntry = readOwnSafe(pass, 'human');
  const roleEntry = readOwnSafe(pass, 'role');
  const reviewerEntry = readOwnSafe(pass, 'reviewerId');
  if (!humanEntry.ok || !roleEntry.ok || !reviewerEntry.ok) return false;
  const human = humanEntry.has ? humanEntry.value : undefined;
  const role = roleEntry.has ? roleEntry.value : undefined;
  const reviewerId = reviewerEntry.has ? reviewerEntry.value : undefined;
  return (
    human === true &&
    typeof role === 'string' &&
    HUMAN_ROLES.has(role) &&
    typeof reviewerId === 'string' &&
    reviewerId.trim().length > 0 &&
    !MODEL_ID.test(reviewerId)
  );
}

function metric(leftItems, rightItems, fields) {
  const left = new Set(leftItems.map((item) => keyOf(item, fields)));
  const right = new Set(rightItems.map((item) => keyOf(item, fields)));
  let hit = 0;
  for (const key of left) if (right.has(key)) hit += 1;
  const union = new Set([...left, ...right]).size;
  return {
    hit,
    left: left.size,
    right: right.size,
    agreement: union === 0 ? null : hit / union,
    precision: right.size === 0 ? null : hit / right.size,
    recall: left.size === 0 ? null : hit / left.size,
  };
}

function keyOf(item, fields) {
  return JSON.stringify(fields.map((field) => item[field]));
}

function labelOf(domain, decision, block) {
  const quote = quoteOf(decision, block);
  if (!RELATIONS.includes(decision.relation)) {
    throw new Error(
      `Relation "${decision.relation ?? ''}" is not in Annotation Guide v3.`
    );
  }
  const kinds =
    typeof domain === 'string' && Object.hasOwn(KINDS, domain)
      ? KINDS[domain]
      : undefined;
  if (!kinds)
    throw new Error(`Domain "${domain}" is not in Annotation Guide v3.`);
  if (!kinds.includes(decision.fromKind) || !kinds.includes(decision.toKind)) {
    throw new Error('Concept kind is not in the domain taxonomy.');
  }
  if (!isToken(decision.from) || !isToken(decision.to)) {
    throw new Error('Concept ids must be short identifiers.');
  }
  const requirements = isArraySafe(decision.requirements)
    ? [...decision.requirements]
    : [];
  if (requirements.length !== 1 || !TOKENS.includes(requirements[0])) {
    throw new Error(
      'A label needs one requirement token from Annotation Guide v3.'
    );
  }
  const item = {
    evidenceId: block.evidenceId,
    quote,
    relation: decision.relation,
    from: decision.from,
    fromKind: decision.fromKind,
    to: decision.to,
    toKind: decision.toKind,
    requirements,
  };
  if (decision.validFrom !== undefined) {
    if (!isoInQuote(decision.validFrom, quote)) {
      throw new Error('validFrom must be an ISO date written in the quote.');
    }
    item.validFrom = decision.validFrom;
  }
  if (decision.validUntil !== undefined) {
    if (!isoInQuote(decision.validUntil, quote)) {
      throw new Error('validUntil must be an ISO date written in the quote.');
    }
    item.validUntil = decision.validUntil;
  }
  if (decision.authority !== undefined) {
    if (!authorityInQuote(decision.authority, quote)) {
      throw new Error(
        'Numeric authority must be an integer labeled as authority in the quote.'
      );
    }
    item.authority = decision.authority;
  }
  return item;
}

function quoteOf(decision, block) {
  if (typeof decision.quote !== 'string' || decision.quote.length === 0) {
    throw new Error('Each decision needs an exact quote.');
  }
  if (!block.text.includes(decision.quote)) {
    throw new Error(
      `Quote is not an exact substring of evidence ${block.evidenceId}.`
    );
  }
  return decision.quote;
}

function isValidIsoDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return false;
  }
  const [year, month, day] = value.split('-').map(Number);
  if (month < 1 || month > 12 || day < 1 || day > 31) return false;
  const parsed = new Date(0);
  parsed.setUTCFullYear(year, month - 1, day);
  return (
    parsed.getUTCFullYear() === year &&
    parsed.getUTCMonth() + 1 === month &&
    parsed.getUTCDate() === day
  );
}

function isoInQuote(value, quote) {
  return (
    isValidIsoDate(value) && new RegExp(`(?<!\\d)${value}(?!\\d)`).test(quote)
  );
}

function authorityInQuote(value, quote) {
  return (
    Number.isSafeInteger(value) &&
    value >= 0 &&
    !Object.is(value, -0) &&
    new RegExp(`(?:^|[^a-z0-9_])authority\\s+${value}(?!\\d)`, 'i').test(quote)
  );
}

function isToken(value) {
  return typeof value === 'string' && /^[a-z][a-z0-9-]{0,80}$/.test(value);
}

function isRecord(value) {
  if (!value || typeof value !== 'object') return false;
  try {
    if (Array.isArray(value)) return false;
    if (value instanceof Error) return false;
    const proto = Object.getPrototypeOf(value);
    if (proto !== Object.prototype && proto !== null) return false;
    if (Reflect.apply(HAS_OWN, value, [Symbol.toStringTag])) return false;
    if (Reflect.apply(OBJ_TO_STRING, value, []) !== '[object Object]') {
      return false;
    }
    if (hasExoticBrand(value)) return false;
    return true;
  } catch {
    return false;
  }
}

function readDecisions(file) {
  const decisions = readJson(file);
  if (!isRecord(decisions) || !isArraySafe(decisions.items)) {
    throw new Error(
      'Decisions file must be a JSON object with an items array.'
    );
  }
  for (const decision of decisions.items) {
    if (!isRecord(decision)) {
      throw new Error('Each decision must be a JSON object.');
    }
  }
  return decisions;
}

function readPacket(file) {
  const packet = readJson(file);
  if (!isRecord(packet) || packet.format !== 'kar-annotation-packet-1') {
    throw new Error('Packet format must be kar-annotation-packet-1.');
  }
  if (
    ['proposals', 'gold', 'producer', 'kar'].some((key) =>
      Object.hasOwn(packet, key)
    )
  ) {
    throw new Error('Packet contains producer or answer-key fields.');
  }
  if (
    !isToken(packet.documentId) ||
    typeof packet.domain !== 'string' ||
    !Object.hasOwn(KINDS, packet.domain)
  ) {
    throw new Error('Packet document id or domain is invalid.');
  }
  if (!isArraySafe(packet.blocks) || packet.blocks.length === 0) {
    throw new Error('Packet has no evidence blocks.');
  }
  const seen = new Set();
  for (const block of packet.blocks) {
    if (
      !isRecord(block) ||
      !isToken(block.evidenceId) ||
      typeof block.text !== 'string' ||
      block.text.length === 0
    ) {
      throw new Error('Each evidence block needs an id and text.');
    }
    if (seen.has(block.evidenceId)) {
      throw new Error(`Duplicate evidence id ${block.evidenceId}.`);
    }
    seen.add(block.evidenceId);
  }
  return packet;
}

function blockOf(packet, evidenceId) {
  const block = packet.blocks.find((item) => item.evidenceId === evidenceId);
  if (!block)
    throw new Error(`Evidence ${evidenceId ?? ''} is not in the packet.`);
  return block;
}

function readPass(file) {
  const pass = readJson(file);
  if (
    !isRecord(pass) ||
    (pass.format !== 'kar-annotation-pass-1' &&
      pass.format !== 'kar-adjudicated-gold-1')
  ) {
    throw new Error('Annotation file format is not recognized.');
  }
  if (!isArraySafe(pass.items)) {
    throw new Error('Annotation file has no items.');
  }
  for (const item of pass.items) {
    if (
      !isRecord(item) ||
      (item.requirements !== undefined &&
        (!isArraySafe(item.requirements) ||
          item.requirements.some((req) => typeof req !== 'string')))
    ) {
      throw new Error(
        'Each annotation item must be a JSON object with string requirements.'
      );
    }
  }
  return pass;
}

function roleOf(flags) {
  const role = required(flags, 'role');
  if (!ROLES.includes(role)) {
    throw new Error(`Role must be one of ${ROLES.join(', ')}.`);
  }
  return role;
}

function assertRole(role, reviewerId) {
  if (HUMAN_ROLES.has(role) && MODEL_ID.test(reviewerId)) {
    throw new Error(
      `Reviewer id "${reviewerId}" is a model. Use role model-assistant.`
    );
  }
}

function formatMetric(metricValue) {
  if (metricValue.agreement === null) return 'n/a';
  return `${(metricValue.agreement * 100).toFixed(1)}% (${metricValue.hit}/${metricValue.left} vs ${metricValue.right})`;
}

function required(flags, name) {
  const entry = readOwnSafe(flags, name);
  if (
    !entry.ok ||
    !entry.has ||
    typeof entry.value !== 'string' ||
    entry.value.trim().length === 0
  ) {
    throw new Error(`Missing --${name}`);
  }
  return entry.value;
}

function readJson(file) {
  return readBoundedJson(file);
}

function writeJson(file, value) {
  writeFileSync(resolveUserPath(file), `${JSON.stringify(value, null, 2)}\n`);
}
