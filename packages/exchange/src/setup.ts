import {
  X509Certificate,
  createHash,
  generateKeyPairSync,
  randomBytes,
  randomUUID,
} from 'node:crypto';
import {
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { isIP } from 'node:net';
import * as path from 'node:path';
import { createServerCertificate } from './certificate.js';
import { isValidHttpsUrl, loadExchangeConfig, parseListen } from './config.js';

const CARD_FORMAT = 'knolo-exchange-peer-v1';
const MAX_CARD_BYTES = 65_536;
const DEFAULT_LISTEN = '127.0.0.1:8443';
const DEFAULT_MAX_IMAGE_BYTES = 50_000_000;
/** Also names files and object keys, so it is narrower than a principal. */
const NAME = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/;

/** What a peer needs to know about an agent. It holds no secret. */
export type ExchangePeerCard = {
  format: typeof CARD_FORMAT;
  principal: string;
  keyId: string;
  publicKey: string;
  url: string;
  certificate: string;
};

export type ExchangeSetupOptions = {
  name: string;
  outDir: string;
  /** Address `serve` binds. Defaults to 127.0.0.1:8443. */
  listen?: string;
  /** Address peers use. Defaults to the listen address. */
  url?: string;
};

export type ExchangeSetupResult = {
  configPath: string;
  cardPath: string;
  url: string;
  fingerprint: string;
};

export type ExchangeTrustResult = {
  principal: string;
  url: string;
  fingerprint: string;
};

type KeyringFile = {
  keyringRoot?: unknown;
  keys: Array<{ principal: string; keyId: string; publicKey: string }>;
};
type ConfigFile = {
  tls: { ca?: string };
  peers: Record<string, { principal: string; keyId: string; url: string }>;
  policy: { receive: { senders: string[] } };
};

/**
 * Create the keys, the TLS certificate, and the config of one agent, and the
 * card that its peers pass to `trustExchangePeer`.
 */
export async function createExchangeSetup(
  options: ExchangeSetupOptions
): Promise<ExchangeSetupResult> {
  const { name } = options;
  if (typeof name !== 'string' || !NAME.test(name))
    throw new Error(
      'V5 exchange agent name must be 1 to 64 letters, digits, ".", "_" or "-", and start with a letter or digit.'
    );
  const listen = options.listen ?? DEFAULT_LISTEN;
  const { host, port } = parseListen(listen);
  const isPublic = host === '0.0.0.0';
  if (options.url === undefined && (isPublic || port === 0))
    throw new Error(
      `V5 exchange listen address ${listen} needs --url, the https address that peers use.`
    );
  const url = (
    options.url ?? `https://${isIP(host) === 6 ? `[${host}]` : host}:${port}`
  ).replace(/\/$/, '');
  if (!isValidHttpsUrl(url)) throw new Error('V5 exchange url must be https.');

  const outDir = path.resolve(options.outDir);
  const keyId = `${name}-1`;
  const signing = generateKeyPairSync('ed25519');
  const publicKey = signing.publicKey
    .export({ type: 'spki', format: 'der' })
    .subarray(-32)
    .toString('base64');
  const tls = createServerCertificate(name, [
    urlHost(url),
    'localhost',
    '127.0.0.1',
    '::1',
  ]);
  const card: ExchangePeerCard = {
    format: CARD_FORMAT,
    principal: name,
    keyId,
    publicKey,
    url,
    certificate: tls.certificate,
  };
  const config = {
    identity: {
      principal: name,
      keyId,
      privateKeyPath: `${name}.pem`,
      keyringPath: 'keyring.json',
    },
    listen,
    tls: { cert: 'tls.crt', key: 'tls.key', ca: 'ca.crt' },
    ...(isPublic ? { adminToken: randomBytes(32).toString('base64url') } : {}),
    store: 'store',
    peers: {},
    policy: {
      receive: {
        senders: [name],
        kinds: ['knowledge-image'],
        maxBytes: DEFAULT_MAX_IMAGE_BYTES,
        namespaces: [],
      },
      adopt: 'deny',
    },
  };
  const cardName = `${name}.peer.json`;
  // exchange.json comes last, so a directory that has one is complete.
  const files: Array<[string, string, number]> = [
    [
      `${name}.pem`,
      signing.privateKey.export({ type: 'pkcs8', format: 'pem' }).toString(),
      0o600,
    ],
    ['tls.key', tls.privateKey, 0o600],
    ['tls.crt', tls.certificate, 0o644],
    ['ca.crt', tls.certificate, 0o644],
    [
      'keyring.json',
      toJson({ keys: [{ principal: name, keyId, publicKey }] }),
      0o644,
    ],
    [cardName, toJson(card), 0o644],
    ['exchange.json', toJson(config), 0o600],
  ];
  for (const [file] of files) {
    if (existsSync(path.join(outDir, file)))
      throw new Error(`V5 exchange directory already has ${file}: ${outDir}`);
  }
  mkdirSync(outDir, { recursive: true });
  for (const [file, content, mode] of files)
    writeFileSync(path.join(outDir, file), content, { flag: 'wx', mode });
  return {
    configPath: path.join(outDir, 'exchange.json'),
    cardPath: path.join(outDir, cardName),
    url,
    fingerprint: keyFingerprint(publicKey),
  };
}

/**
 * Add a peer to an agent's config: its signing key, its TLS certificate, its
 * address, and the right to send. The caller must compare the fingerprint with
 * the peer over another channel, because the card itself proves nothing.
 */
export function trustExchangePeer(input: {
  configPath: string;
  cardPath: string;
}): ExchangeTrustResult {
  const card = readCard(input.cardPath);
  const { principal, keyId, publicKey, url, certificate } = card;
  const loaded = loadExchangeConfig(input.configPath);
  if (principal === loaded.identity.principal)
    throw new Error(
      `V5 exchange peer card belongs to this agent: ${principal}.`
    );
  const caPath = loaded.tls.caPath;
  if (caPath === undefined)
    throw new Error(
      'V5 exchange config needs tls.ca, the file that holds the certificates of peers.'
    );
  const keyring = readJson(loaded.identity.keyringPath) as KeyringFile;
  if (keyring.keyringRoot !== undefined)
    throw new Error(
      'V5 exchange keyring has a keyringRoot, so a key cannot be added to it.'
    );
  const known = keyring.keys.filter((key) => key.principal === principal);
  if (known.some((key) => key.keyId !== keyId || key.publicKey !== publicKey))
    throw new Error(
      `V5 exchange keyring already trusts another key of ${principal}. Remove it first if the peer has a new key.`
    );
  // The config comes last: until it names the peer, nothing is accepted.
  if (known.length === 0) {
    keyring.keys.push({ principal, keyId, publicKey });
    replaceFile(loaded.identity.keyringPath, toJson(keyring));
  }
  const authorities = readFileSync(caPath, 'utf8');
  if (!authorities.includes(certificate))
    replaceFile(caPath, `${authorities.trimEnd()}\n${certificate}`);
  const config = readJson(loaded.configPath) as ConfigFile;
  config.peers[principal] = { principal, keyId, url };
  const { receive } = config.policy;
  if (!receive.senders.includes(principal)) receive.senders.push(principal);
  replaceFile(loaded.configPath, toJson(config));
  return { principal, url, fingerprint: keyFingerprint(publicKey) };
}

function readCard(cardPath: string): ExchangePeerCard {
  if (statSync(cardPath).size > MAX_CARD_BYTES)
    throw new Error('V5 exchange peer card exceeds size limit.');
  const raw = readJson(cardPath);
  if (!raw || typeof raw !== 'object' || Array.isArray(raw))
    throw new Error('V5 exchange peer card must be a JSON object.');
  const { format, principal, keyId, publicKey, url, certificate } =
    raw as Record<string, unknown>;
  if (format !== CARD_FORMAT)
    throw new Error(`V5 exchange peer card format must be ${CARD_FORMAT}.`);
  if (typeof principal !== 'string' || !NAME.test(principal))
    throw new Error('V5 exchange peer card principal is malformed.');
  if (typeof keyId !== 'string' || !NAME.test(keyId))
    throw new Error('V5 exchange peer card keyId is malformed.');
  if (
    typeof publicKey !== 'string' ||
    Buffer.from(publicKey, 'base64').length !== 32 ||
    Buffer.from(publicKey, 'base64').toString('base64') !== publicKey
  )
    throw new Error(
      'V5 exchange peer card public key must be 32 bytes in base64.'
    );
  if (typeof url !== 'string' || !isValidHttpsUrl(url))
    throw new Error('V5 exchange peer card url must be https.');
  return {
    format,
    principal,
    keyId,
    publicKey,
    url,
    certificate: checkCertificate(certificate, urlHost(url)),
  };
}

/**
 * The certificate goes into the file of trusted authorities. Accept only one
 * that vouches for itself and for this host, so that a card cannot add an
 * authority over other peers.
 */
function checkCertificate(value: unknown, host: string): string {
  let parsed: X509Certificate;
  try {
    parsed = new X509Certificate(value as string);
  } catch {
    throw new Error('V5 exchange peer card certificate is malformed.');
  }
  const pem = parsed.toString();
  if (pem.trim() !== (value as string).trim())
    throw new Error('V5 exchange peer card must hold exactly one certificate.');
  if (parsed.ca || !parsed.verify(parsed.publicKey))
    throw new Error(
      'V5 exchange peer card certificate must be self-signed and not a CA.'
    );
  const matches = isIP(host) ? parsed.checkIP(host) : parsed.checkHost(host);
  if (matches === undefined)
    throw new Error(
      `V5 exchange peer card certificate does not cover ${host}.`
    );
  return pem;
}

function urlHost(url: string): string {
  return new URL(url).hostname.replace(/^\[|\]$/g, '');
}

function keyFingerprint(publicKey: string): string {
  const digest = createHash('sha256').update(publicKey, 'base64');
  return `sha256-${digest.digest('hex')}`;
}

function readJson(filePath: string): unknown {
  return JSON.parse(readFileSync(filePath, 'utf8').replace(/^\uFEFF/, ''));
}

function toJson(value: unknown): string {
  return `${JSON.stringify(value, null, 2)}\n`;
}

function replaceFile(filePath: string, content: string): void {
  const temp = `${filePath}.${randomUUID()}.tmp`;
  try {
    writeFileSync(temp, content, {
      flag: 'wx',
      mode: statSync(filePath).mode & 0o777,
    });
    renameSync(temp, filePath);
  } catch (error) {
    rmSync(temp, { force: true });
    throw error;
  }
}
