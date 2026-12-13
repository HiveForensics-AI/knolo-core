import { randomUUID } from 'node:crypto';
import { chmod, lstat, mkdir, open, rename, unlink, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import path from 'node:path';
import { createInterface } from 'node:readline/promises';
import { normalizeRegistryUrl } from './config.mjs';

const TOKEN_PATTERN = /^kno_[A-Za-z0-9_-]+$/;
const MAX_CREDENTIALS_BYTES = 64 * 1024;
const MAX_TOKEN_STDIN_BYTES = 16 * 1024;
const UTF8_DECODER = new TextDecoder('utf-8', { fatal: true });

export function credentialsPath({ env = process.env, homeDir = homedir() } = {}) {
  const configHome = env.XDG_CONFIG_HOME ? path.resolve(env.XDG_CONFIG_HOME) : path.join(homeDir, '.config');
  return path.join(configHome, 'knolo', 'credentials.json');
}

export async function saveCredentials({ registry, token, env = process.env, homeDir = homedir() } = {}) {
  const normalizedToken = typeof token === 'string' ? token.trim() : token;
  validateToken(normalizedToken);
  if (typeof registry !== 'string' || !registry.trim()) throw new Error('Credential registry is required.');
  const normalizedRegistry = normalizeRegistryUrl(registry);
  const targetPath = credentialsPath({ env, homeDir });
  const directory = path.dirname(targetPath);
  await mkdir(directory, { recursive: true, mode: 0o700 });
  await chmod(directory, 0o700);

  const value = {
    registry: normalizedRegistry,
    token: normalizedToken,
    prefix: normalizedToken.slice(0, 12),
  };
  const tempPath = `${targetPath}.tmp-${process.pid}-${randomUUID()}`;
  try {
    await writeFile(tempPath, `${JSON.stringify(value, null, 2)}\n`, { mode: 0o600, flag: 'wx' });
    await chmod(tempPath, 0o600);
    await rename(tempPath, targetPath);
    await chmod(targetPath, 0o600);
  } finally {
    await unlink(tempPath).catch(() => {});
  }
  return { path: targetPath, registry: normalizedRegistry, prefix: value.prefix };
}

export async function loadCredentials({ env = process.env, homeDir = homedir() } = {}) {
  const filePath = credentialsPath({ env, homeDir });
  const raw = await readBoundedCredentialsFile(filePath);

  let text;
  try {
    text = UTF8_DECODER.decode(raw);
  } catch {
    throw new Error('Invalid UTF-8 in knolo credentials.');
  }

  let value;
  try {
    value = JSON.parse(text);
  } catch {
    throw new Error('Invalid JSON in knolo credentials.');
  }
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Knolo credentials must be a JSON object.');
  if (typeof value.registry !== 'string' || !value.registry.trim()) throw new Error('Knolo credentials are missing registry.');
  if (value.registry !== value.registry.trim()) {
    throw new Error('Knolo credentials registry must not contain surrounding whitespace.');
  }
  const normalizedRegistry = normalizeRegistryUrl(value.registry);
  validateToken(value.token);
  if (typeof value.prefix !== 'string' || value.prefix !== value.token.slice(0, 12)) throw new Error('Knolo credentials have an invalid token prefix.');
  return { path: filePath, registry: normalizedRegistry, token: value.token, prefix: value.prefix };
}

async function readBoundedCredentialsFile(filePath) {
  let linkStat;
  try {
    linkStat = await lstat(filePath);
  } catch (error) {
    if (error?.code === 'ENOENT') throw new Error('Not logged in. Run "knolo login" first.');
    throw error;
  }
  if (linkStat.isSymbolicLink() || !linkStat.isFile()) {
    throw new Error('Knolo credentials must be a regular file.');
  }
  if (linkStat.size > MAX_CREDENTIALS_BYTES) {
    throw new Error('Knolo credentials file is too large.');
  }

  let handle;
  try {
    handle = await open(filePath, 'r');
  } catch (error) {
    if (error?.code === 'ENOENT') throw new Error('Not logged in. Run "knolo login" first.');
    throw error;
  }
  try {
    const fdStat = await handle.stat();
    if (!fdStat.isFile()) {
      throw new Error('Knolo credentials must be a regular file.');
    }
    if (fdStat.size > MAX_CREDENTIALS_BYTES) {
      throw new Error('Knolo credentials file is too large.');
    }
    const buffer = Buffer.allocUnsafe(MAX_CREDENTIALS_BYTES + 1);
    let offset = 0;
    while (offset < buffer.length) {
      const { bytesRead } = await handle.read(buffer, offset, buffer.length - offset, null);
      if (bytesRead === 0) break;
      offset += bytesRead;
      if (offset > MAX_CREDENTIALS_BYTES) {
        throw new Error('Knolo credentials file is too large.');
      }
    }
    return buffer.subarray(0, offset);
  } finally {
    await handle.close();
  }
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
    let totalBytes = 0;
    for await (const chunk of input) {
      const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      totalBytes += buf.byteLength;
      if (totalBytes > MAX_TOKEN_STDIN_BYTES) {
        throw new Error('Hub token input exceeds maximum size.');
      }
      chunks.push(buf);
    }
    try {
      return UTF8_DECODER.decode(Buffer.concat(chunks, totalBytes)).trim();
    } catch {
      throw new Error('Hub token input is not valid UTF-8.');
    }
  }

  const readline = createInterface({ input, output });
  try {
    return (await readline.question('Hub token (kno_…): ')).trim();
  } finally {
    readline.close();
  }
}

export function validateToken(token) {
  if (typeof token !== 'string' || !TOKEN_PATTERN.test(token)) {
    throw new Error('Token must start with kno_ and contain only base64url characters.');
  }
}
