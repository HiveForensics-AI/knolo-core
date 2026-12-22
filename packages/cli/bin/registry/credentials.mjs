import { randomUUID } from 'node:crypto';
import { constants as fsConstants } from 'node:fs';
import { chmod, mkdir, open, rename, unlink, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import path from 'node:path';
import { createInterface } from 'node:readline/promises';

const TOKEN_PATTERN = /^kno_[A-Za-z0-9_-]+$/;
const HAS_OWN = Object.prototype.hasOwnProperty;
const FATAL_UTF8 = new TextDecoder('utf-8', { fatal: true });
const MAX_CREDENTIALS_BYTES = 64 * 1024;
const OPEN_NONBLOCK_RDONLY = fsConstants.O_RDONLY | (fsConstants.O_NONBLOCK ?? 0);

function ownField(obj, key) {
  return obj && typeof obj === 'object' && HAS_OWN.call(obj, key) ? obj[key] : undefined;
}

async function readBoundedCredentialsText(filePath) {
  const handle = await open(filePath, OPEN_NONBLOCK_RDONLY);
  try {
    const info = await handle.stat();
    if (!info.isFile()) throw new Error('Knolo credentials path must be a regular file.');
    if (info.size > MAX_CREDENTIALS_BYTES) throw new Error('Knolo credentials file exceeds size limit.');
    const chunks = [];
    let total = 0;
    for (;;) {
      const want = Math.min(8192, MAX_CREDENTIALS_BYTES - total + 1);
      const buf = Buffer.allocUnsafe(want);
      const { bytesRead } = await handle.read(buf, 0, want, null);
      if (bytesRead === 0) break;
      total += bytesRead;
      if (total > MAX_CREDENTIALS_BYTES) throw new Error('Knolo credentials file exceeds size limit.');
      chunks.push(buf.subarray(0, bytesRead));
    }
    return FATAL_UTF8.decode(Buffer.concat(chunks, total));
  } finally {
    await handle.close().catch(() => {});
  }
}

export function credentialsPath(options = {}) {
  const opts = options && typeof options === 'object' ? options : {};
  const env = ownField(opts, 'env') ?? process.env;
  const homeDir = ownField(opts, 'homeDir') ?? homedir();
  const xdg = ownField(env, 'XDG_CONFIG_HOME');
  const configHome = typeof xdg === 'string' && xdg ? path.resolve(xdg) : path.join(homeDir, '.config');
  return path.join(configHome, 'knolo', 'credentials.json');
}

export async function saveCredentials({ registry, token, env = process.env, homeDir = homedir() } = {}) {
  const normalizedToken = typeof token === 'string' ? token.trim() : token;
  validateToken(normalizedToken);
  if (typeof registry !== 'string' || !registry) throw new Error('Credential registry is required.');
  const targetPath = credentialsPath({ env, homeDir });
  const directory = path.dirname(targetPath);
  await mkdir(directory, { recursive: true, mode: 0o700 });
  await chmod(directory, 0o700);

  const value = {
    registry,
    token: normalizedToken,
    prefix: normalizedToken.slice(0, 12),
  };
  const tempPath = `${targetPath}.tmp-${process.pid}-${randomUUID()}`;
  try {
    await writeFile(tempPath, `${JSON.stringify(value, null, 2)}\n`, { mode: 0o600 });
    await chmod(tempPath, 0o600);
    await rename(tempPath, targetPath);
    await chmod(targetPath, 0o600);
  } finally {
    await unlink(tempPath).catch(() => {});
  }
  return { path: targetPath, registry, prefix: value.prefix };
}

export async function loadCredentials(options = {}) {
  const filePath = credentialsPath(options);
  let text;
  try {
    text = await readBoundedCredentialsText(filePath);
  } catch (error) {
    if (error?.code === 'ENOENT') throw new Error('Not logged in. Run "knolo login" first.');
    if (error?.name === 'TypeError' && /encoded/i.test(String(error.message))) {
      throw new Error('Knolo credentials file is not valid UTF-8.');
    }
    throw error;
  }

  let value;
  try {
    value = JSON.parse(text);
  } catch {
    throw new Error('Invalid JSON in knolo credentials.');
  }
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Knolo credentials must be a JSON object.');
  const registry = ownField(value, 'registry');
  const token = ownField(value, 'token');
  const prefix = ownField(value, 'prefix');
  if (typeof registry !== 'string' || !registry) throw new Error('Knolo credentials are missing registry.');
  validateToken(token);
  if (typeof prefix !== 'string' || prefix !== token.slice(0, 12)) throw new Error('Knolo credentials have an invalid token prefix.');
  return { path: filePath, registry, token, prefix };
}

export async function removeCredentials({ env = process.env, homeDir = homedir() } = {}) {
  const filePath = credentialsPath({ env, homeDir });
  try {
    await unlink(filePath);
    return { path: filePath, removed: true };
  } catch (error) {
    if (error?.code === 'ENOENT') return { path: filePath, removed: false };
    throw error;
  }
}

export async function promptForToken({ input = process.stdin, output = process.stderr, forceStdin = false } = {}) {
  if (forceStdin || !input.isTTY) {
    const chunks = [];
    for await (const chunk of input) chunks.push(Buffer.from(chunk));
    return Buffer.concat(chunks).toString('utf8').trim();
  }

  const readline = createInterface({ input, output });
  try {
    return (await readline.question('Hub token (kno_…): ')).trim();
  } finally {
    readline.close();
  }
}

export function validateToken(token) {
  if (typeof token !== 'string' || !TOKEN_PATTERN.test(token.trim())) {
    throw new Error('Token must start with kno_ and contain only base64url characters.');
  }
}
