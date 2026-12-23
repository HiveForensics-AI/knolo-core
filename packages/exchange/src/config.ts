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
const CONTROL_CHAR = /[\u0000-\u001f\u007f]/;
const UTF8 = new TextDecoder('utf-8', { fatal: true });

export function loadExchangeConfig(configPath: string): ExchangeConfig {
  const validConfigPath = asString(configPath, 'configPath');
  const absolute = path.resolve(validConfigPath);
  const raw = JSON.parse(
    UTF8.decode(readFileSync(absolute)).replace(/^\uFEFF/, '')
  ) as unknown;
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new Error('V5 exchange config must be a JSON object.');
  }
  const record = raw as Record<string, unknown>;
  const base = path.dirname(absolute);
  const identity = asRecord(record.identity, 'identity');
  const tls = asRecord(record.tls, 'tls');
  const policy = asRecord(record.policy, 'policy');
  const receive = asRecord(policy.receive, 'policy.receive');
  const listen = parseListen(asString(record.listen, 'listen'));
  const adminToken =
    record.adminToken === undefined
      ? undefined
      : asString(record.adminToken, 'adminToken');
  if (
    adminToken !== undefined &&
    (CONTROL_CHAR.test(adminToken) || adminToken.trim() !== adminToken)
  ) {
    throw new Error('V5 exchange adminToken is malformed.');
  }
  if (listen.host !== '127.0.0.1' && listen.host !== '::1' && !adminToken) {
    throw new Error(
      'V5 exchange listen address requires adminToken when it is not loopback.'
    );
  }
  if (policy.adopt !== 'deny' && policy.adopt !== 'allow')
    throw new Error('V5 exchange adopt must be allow or deny.');
  const kinds = asStringArray(receive.kinds, 'policy.receive.kinds');
  if (kinds.length !== 1 || kinds[0] !== 'knowledge-image') {
    throw new Error(
      'V5 exchange policy kinds must be knowledge-image in this version.'
    );
  }
  const senders = asStringArray(receive.senders, 'policy.receive.senders');
  if (
    senders.length === 0 ||
    senders.some((sender) => !PRINCIPAL.test(sender))
  ) {
    throw new Error('V5 exchange policy senders are malformed.');
  }
  const namespaces = asStringArray(
    receive.namespaces,
    'policy.receive.namespaces'
  );
  if (
    namespaces.some(
      (namespace) => !namespace.trim() || CONTROL_CHAR.test(namespace)
    )
  ) {
    throw new Error('V5 exchange policy namespaces are malformed.');
  }
  const maxBytes = asPositive(receive.maxBytes, 'policy.receive.maxBytes');
  const peers = parsePeers(record.peers);
  return {
    configPath: absolute,
    identity: {
      principal: asPrincipal(identity.principal, 'identity.principal'),
      keyId: asPrincipal(identity.keyId, 'identity.keyId'),
      privateKeyPath: resolveExisting(
        base,
        asString(identity.privateKeyPath, 'identity.privateKeyPath')
      ),
      keyringPath: resolveExisting(
        base,
        asString(identity.keyringPath, 'identity.keyringPath')
      ),
    },
    listen,
    tls: {
      certPath: resolveExisting(base, asString(tls.cert, 'tls.cert')),
      keyPath: resolveExisting(base, asString(tls.key, 'tls.key')),
      ...(tls.ca === undefined
        ? {}
        : { caPath: resolveExisting(base, asString(tls.ca, 'tls.ca')) }),
    },
    ...(adminToken === undefined ? {} : { adminToken }),
    storePath: path.resolve(base, asString(record.store, 'store')),
    peers,
    policy: {
      receive: { senders, kinds: ['knowledge-image'], maxBytes, namespaces },
      adopt: policy.adopt,
    },
  };
}

export function peerByName(
  config: ExchangeConfig,
  name: string
): { principal: string; keyId: string; url: string } {
  let peers: Record<string, { principal: string; keyId: string; url: string }>;
  try {
    if (!isRecordObject(config) || !isRecordObject(config.peers)) {
      throw new Error('V5 exchange config peers must be an object.');
    }
    peers = config.peers as Record<
      string,
      { principal: string; keyId: string; url: string }
    >;
  } catch {
    throw new Error('V5 exchange config peers must be an object.');
  }
  if (typeof name !== 'string' || !name) {
    throw new Error('V5 exchange peer name must be a non-empty string.');
  }
  if (!Object.prototype.hasOwnProperty.call(peers, name)) {
    throw new Error(`V5 exchange peer was not configured: ${name}.`);
  }
  const peer = peers[name]!;
  return peer;
}

function parsePeers(value: unknown): ExchangeConfig['peers'] {
  const record = asRecord(value, 'peers');
  const peers = Object.create(null) as ExchangeConfig['peers'];
  for (const [name, entry] of Object.entries(record)) {
    if (!PRINCIPAL.test(name))
      throw new Error('V5 exchange peer name is malformed.');
    const peer = asRecord(entry, `peers.${name}`);
    const principal = asPrincipal(peer.principal, `peers.${name}.principal`);
    if (principal !== name)
      throw new Error(`V5 exchange peer ${name} must use that principal.`);
    const url = asString(peer.url, `peers.${name}.url`);
    if (!isValidHttpsUrl(url))
      throw new Error(`V5 exchange peer ${name} url must be https.`);
    peers[name] = {
      principal,
      keyId: asPrincipal(peer.keyId, `peers.${name}.keyId`),
      url: url.replace(/\/+$/, ''),
    };
  }
  return peers;
}

function parseListen(value: string): { host: string; port: number } {
  const match = /^(127\.0\.0\.1|::1|0\.0\.0\.0):(0|[1-9]\d{0,4})$/.exec(value);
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

function isRecordObject(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object') return false;
  try {
    return !Array.isArray(value);
  } catch {
    return false;
  }
}

function asRecord(value: unknown, label: string): Record<string, unknown> {
  if (!isRecordObject(value))
    throw new Error(`V5 exchange ${label} must be an object.`);
  return value;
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
  const out: string[] = [];
  for (let i = 0; i < value.length; i += 1) {
    if (
      !Object.prototype.hasOwnProperty.call(value, i) ||
      typeof value[i] !== 'string'
    ) {
      throw new Error(`V5 exchange ${label} must be an array of strings.`);
    }
    out.push(value[i]);
  }
  return out;
}

function asPositive(value: unknown, label: string): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 1) {
    throw new Error(`V5 exchange ${label} must be a positive integer.`);
  }
  return value;
}

function isValidHttpsUrl(value: string): boolean {
  if (CONTROL_CHAR.test(value) || /[\s?#]/.test(value)) {
    return false;
  }
  let parsed: URL;
  try {
    parsed = new URL(value);
  } catch {
    return false;
  }
  const schemeEnd = value.indexOf('://');
  const rest = schemeEnd >= 0 ? value.slice(schemeEnd + 3) : '';
  const authorityEnd = rest.search(/[/?#]/);
  const authority = authorityEnd === -1 ? rest : rest.slice(0, authorityEnd);
  return (
    parsed.protocol === 'https:' &&
    parsed.hostname.length > 0 &&
    parsed.username.length === 0 &&
    parsed.password.length === 0 &&
    !authority.includes('@') &&
    parsed.search.length === 0 &&
    parsed.hash.length === 0
  );
}
