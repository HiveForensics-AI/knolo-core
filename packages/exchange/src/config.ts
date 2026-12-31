import { readFileSync } from 'node:fs';
import * as path from 'node:path';

export type ExchangeReceivePolicy = {
  senders: string[];
  kinds: ['knowledge-image'];
  maxBytes: number;
  namespaces: string[];
};

export type ExchangeConfig = {
  configPath: string;
  identity: {
    principal: string;
    keyId: string;
    privateKeyPath: string;
    keyringPath: string;
  };
  listen: { host: string; port: number };
  tls: { certPath: string; keyPath: string; caPath?: string };
  adminToken?: string;
  storePath: string;
  peers: Record<string, { principal: string; keyId: string; url: string }>;
  policy: { receive: ExchangeReceivePolicy; adopt: 'deny' | 'allow' };
};

const PRINCIPAL = /^[\x21-\x7e]{1,256}$/;
const UTF8 = new TextDecoder('utf-8', { fatal: true });

export function loadExchangeConfig(configPath: string): ExchangeConfig {
  const absolute = path.resolve(configPath);
  const raw = JSON.parse(
    UTF8.decode(readFileSync(absolute)).replace(/^\uFEFF/, '')
  ) as unknown;
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new Error('V5 exchange config must be a JSON object.');
  }
  const record = raw as Record<string, unknown>;
  const base = path.dirname(absolute);
  const identity = asRecord(ownField(record, 'identity'), 'identity');
  const tls = asRecord(ownField(record, 'tls'), 'tls');
  const policy = asRecord(ownField(record, 'policy'), 'policy');
  const receive = asRecord(ownField(policy, 'receive'), 'policy.receive');
  const listen = parseListen(asString(ownField(record, 'listen'), 'listen'));
  const rawAdminToken = ownField(record, 'adminToken');
  const adminToken =
    rawAdminToken === undefined
      ? undefined
      : asString(rawAdminToken, 'adminToken');
  if (listen.host !== '127.0.0.1' && listen.host !== '::1' && !adminToken) {
    throw new Error(
      'V5 exchange listen address requires adminToken when it is not loopback.'
    );
  }
  const adopt = ownField(policy, 'adopt');
  if (adopt !== 'deny' && adopt !== 'allow')
    throw new Error('V5 exchange adopt must be allow or deny.');
  const kinds = asStringArray(
    ownField(receive, 'kinds'),
    'policy.receive.kinds'
  );
  if (kinds.length !== 1 || kinds[0] !== 'knowledge-image') {
    throw new Error(
      'V5 exchange policy kinds must be knowledge-image in this version.'
    );
  }
  const senders = asStringArray(
    ownField(receive, 'senders'),
    'policy.receive.senders'
  );
  if (
    senders.length === 0 ||
    senders.some((sender) => !PRINCIPAL.test(sender))
  ) {
    throw new Error('V5 exchange policy senders are malformed.');
  }
  const namespaces = asStringArray(
    ownField(receive, 'namespaces'),
    'policy.receive.namespaces'
  );
  if (namespaces.some((namespace) => !namespace.trim())) {
    throw new Error('V5 exchange policy namespaces are malformed.');
  }
  const maxBytes = asPositive(
    ownField(receive, 'maxBytes'),
    'policy.receive.maxBytes'
  );
  const peers = parsePeers(ownField(record, 'peers'));
  const rawCa = ownField(tls, 'ca');
  return {
    configPath: absolute,
    identity: {
      principal: asPrincipal(
        ownField(identity, 'principal'),
        'identity.principal'
      ),
      keyId: asPrincipal(ownField(identity, 'keyId'), 'identity.keyId'),
      privateKeyPath: resolveExisting(
        base,
        asString(ownField(identity, 'privateKeyPath'), 'identity.privateKeyPath')
      ),
      keyringPath: resolveExisting(
        base,
        asString(ownField(identity, 'keyringPath'), 'identity.keyringPath')
      ),
    },
    listen,
    tls: {
      certPath: resolveExisting(base, asString(ownField(tls, 'cert'), 'tls.cert')),
      keyPath: resolveExisting(base, asString(ownField(tls, 'key'), 'tls.key')),
      ...(rawCa === undefined
        ? {}
        : { caPath: resolveExisting(base, asString(rawCa, 'tls.ca')) }),
    },
    ...(adminToken === undefined ? {} : { adminToken }),
    storePath: path.resolve(base, asString(ownField(record, 'store'), 'store')),
    peers,
    policy: {
      receive: { senders, kinds: ['knowledge-image'], maxBytes, namespaces },
      adopt,
    },
  };
}

export function peerByName(
  config: ExchangeConfig,
  name: string
): { principal: string; keyId: string; url: string } {
  if (!Object.prototype.hasOwnProperty.call(config.peers, name)) {
    throw new Error(`V5 exchange peer was not configured: ${name}.`);
  }
  const peer = config.peers[name]!;
  return peer;
}

function parsePeers(value: unknown): ExchangeConfig['peers'] {
  const record = asRecord(value, 'peers');
  const peers = Object.create(null) as ExchangeConfig['peers'];
  for (const [name, entry] of Object.entries(record)) {
    if (!PRINCIPAL.test(name))
      throw new Error('V5 exchange peer name is malformed.');
    const peer = asRecord(entry, `peers.${name}`);
    const principal = asPrincipal(
      ownField(peer, 'principal'),
      `peers.${name}.principal`
    );
    if (principal !== name)
      throw new Error(`V5 exchange peer ${name} must use that principal.`);
    const url = asString(ownField(peer, 'url'), `peers.${name}.url`);
    if (!isValidHttpsUrl(url))
      throw new Error(`V5 exchange peer ${name} url must be https.`);
    peers[name] = {
      principal,
      keyId: asPrincipal(ownField(peer, 'keyId'), `peers.${name}.keyId`),
      url: url.replace(/\/$/, ''),
    };
  }
  return peers;
}

function parseListen(value: string): { host: string; port: number } {
  const match = /^(127\.0\.0\.1|::1|0\.0\.0\.0):(\d+)$/.exec(value);
  if (!match)
    throw new Error(
      'V5 exchange listen must be 127.0.0.1, ::1, or 0.0.0.0 with a port.'
    );
  const port = Number(match[2]);
  if (!Number.isInteger(port) || port < 0 || port > 65535)
    throw new Error('V5 exchange listen port is invalid.');
  return { host: match[1], port };
}

function resolveExisting(base: string, filePath: string): string {
  return path.resolve(base, filePath);
}

function ownField(record: Record<string, unknown>, key: string): unknown {
  return Object.prototype.hasOwnProperty.call(record, key)
    ? record[key]
    : undefined;
}

function asRecord(value: unknown, label: string): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value))
    throw new Error(`V5 exchange ${label} must be an object.`);
  return value as Record<string, unknown>;
}

function asString(value: unknown, label: string): string {
  if (typeof value !== 'string' || !value.trim() || value.includes('\0'))
    throw new Error(`V5 exchange ${label} must be a string.`);
  return value;
}

function asPrincipal(value: unknown, label: string): string {
  const text = asString(value, label);
  if (!PRINCIPAL.test(text))
    throw new Error(`V5 exchange ${label} is malformed.`);
  return text;
}

function asStringArray(value: unknown, label: string): string[] {
  if (!Array.isArray(value)) {
    throw new Error(`V5 exchange ${label} must be an array of strings.`);
  }
  for (let i = 0; i < value.length; i += 1) {
    if (
      !Object.prototype.hasOwnProperty.call(value, i) ||
      typeof value[i] !== 'string'
    ) {
      throw new Error(`V5 exchange ${label} must be an array of strings.`);
    }
  }
  return value as string[];
}

function asPositive(value: unknown, label: string): number {
  if (
    typeof value !== 'number' ||
    !Number.isSafeInteger(value) ||
    Object.is(value, -0) ||
    value < 1
  ) {
    throw new Error(`V5 exchange ${label} must be a positive integer.`);
  }
  return value;
}

function isValidHttpsUrl(value: string): boolean {
  if (/[\u0000-\u0020\u007f]|\s|[?#]/.test(value)) {
    return false;
  }
  let parsed: URL;
  try {
    parsed = new URL(value);
  } catch {
    return false;
  }
  return (
    parsed.protocol === 'https:' &&
    parsed.hostname.length > 0 &&
    parsed.username.length === 0 &&
    parsed.password.length === 0 &&
    parsed.search.length === 0 &&
    parsed.hash.length === 0
  );
}
