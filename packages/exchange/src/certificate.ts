import { generateKeyPairSync, randomBytes, sign } from 'node:crypto';
import { isIP } from 'node:net';

const VALID_YEARS = 10;

const OID = {
  ecdsaWithSha256: '2a8648ce3d040302',
  commonName: '550403',
  keyUsage: '551d0f',
  subjectAltName: '551d11',
  basicConstraints: '551d13',
  extendedKeyUsage: '551d25',
  serverAuth: '2b06010505070301',
};

/**
 * Create a TLS key and a self-signed certificate for the given hosts. Node can
 * read certificates but not write them, so this builds the X.509 structure of
 * RFC 5280. The certificate is not a CA: it cannot sign another one.
 */
export function createServerCertificate(
  name: string,
  hosts: readonly string[],
  now = new Date()
): { certificate: string; privateKey: string } {
  const { publicKey, privateKey } = generateKeyPairSync('ec', {
    namedCurve: 'P-256',
  });
  const serial = randomBytes(16);
  serial[0] = (serial[0]! & 0x7f) | 0x40; // positive, and never zero
  const from = new Date(now);
  from.setUTCDate(from.getUTCDate() - 1); // a peer's clock may be behind
  const until = new Date(now);
  until.setUTCFullYear(until.getUTCFullYear() + VALID_YEARS);

  const algorithm = sequence(oid(OID.ecdsaWithSha256));
  const subject = sequence(
    set(sequence(oid(OID.commonName), der(0x0c, Buffer.from(name))))
  );
  const names = [...new Set(hosts)].map((host) =>
    isIP(host) ? der(0x87, addressBytes(host)) : der(0x82, Buffer.from(host))
  );
  const extensions = sequence(
    extension(OID.basicConstraints, sequence(), true),
    extension(OID.keyUsage, der(0x03, Buffer.from([7, 0x80])), true),
    extension(OID.extendedKeyUsage, sequence(oid(OID.serverAuth))),
    extension(OID.subjectAltName, sequence(...names))
  );
  const body = sequence(
    der(0xa0, integer(Buffer.from([2]))), // version 3
    integer(serial),
    algorithm,
    subject, // issuer
    sequence(time(from), time(until)),
    subject,
    publicKey.export({ type: 'spki', format: 'der' }),
    der(0xa3, extensions)
  );
  const signature = sign('sha256', body, privateKey);
  const certificate = sequence(
    body,
    algorithm,
    der(0x03, Buffer.concat([Buffer.from([0]), signature]))
  );
  const lines = certificate.toString('base64').match(/.{1,64}/g)!;
  return {
    certificate: `-----BEGIN CERTIFICATE-----\n${lines.join('\n')}\n-----END CERTIFICATE-----\n`,
    privateKey: privateKey.export({ type: 'pkcs8', format: 'pem' }).toString(),
  };
}

function der(tag: number, content: Uint8Array): Buffer {
  const { length } = content;
  const header =
    length < 0x80
      ? [tag, length]
      : length < 0x100
        ? [tag, 0x81, length]
        : [tag, 0x82, length >> 8, length & 0xff];
  return Buffer.concat([Buffer.from(header), content]);
}

function sequence(...items: Uint8Array[]): Buffer {
  return der(0x30, Buffer.concat(items));
}

function set(...items: Uint8Array[]): Buffer {
  return der(0x31, Buffer.concat(items));
}

function integer(bytes: Uint8Array): Buffer {
  return der(0x02, bytes);
}

function oid(hex: string): Buffer {
  return der(0x06, Buffer.from(hex, 'hex'));
}

function extension(id: string, value: Uint8Array, critical = false): Buffer {
  return sequence(
    oid(id),
    ...(critical ? [der(0x01, Buffer.from([0xff]))] : []),
    der(0x04, value)
  );
}

/** RFC 5280 uses UTCTime before 2050 and GeneralizedTime from then on. */
function time(date: Date): Buffer {
  const digits = `${date.toISOString().replace(/\D/g, '').slice(0, 14)}Z`;
  return date.getUTCFullYear() < 2050
    ? der(0x17, Buffer.from(digits.slice(2)))
    : der(0x18, Buffer.from(digits));
}

function addressBytes(address: string): Buffer {
  if (isIP(address) === 4) return Buffer.from(address.split('.').map(Number));
  const [head = '', tail = ''] = address.split('::');
  const groups = (text: string) => (text ? text.split(':') : []);
  const start = groups(head);
  const end = groups(tail);
  const zeros = Array<string>(8 - start.length - end.length).fill('0');
  const bytes = Buffer.alloc(16);
  [...start, ...zeros, ...end].forEach((group, index) =>
    bytes.writeUInt16BE(parseInt(group, 16), index * 2)
  );
  return bytes;
}
