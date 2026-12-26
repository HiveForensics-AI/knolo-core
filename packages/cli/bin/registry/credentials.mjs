import { randomUUID } from 'node:crypto';
import { chmod, mkdir, readFile, rename, unlink, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import path from 'node:path';
import { createInterface } from 'node:readline/promises';

const TOKEN_PATTERN = /^kno_[A-Za-z0-9_-]+$/;
const CONTROL_CHAR_PATTERN = /[\u0000-\u001f\u007f]/;
const MAX_TOKEN_STDIN_BYTES = 4096;

function readOwnOption(options, key) {
  if (!options || typeof options !== 'object') return undefined;
  try {
    return Object.prototype.hasOwnProperty.call(options, key)
      ? options[key]
      : undefined;
  } catch {
    return undefined;
  }
}

export function credentialsPath(options = {}) {
  const rawEnv = readOwnOption(options, 'env');
  const rawHomeDir = readOwnOption(options, 'homeDir');
  const env = rawEnv === undefined ? process.env : rawEnv;
  const homeDir = rawHomeDir === undefined ? homedir() : rawHomeDir;
  if (
    typeof homeDir !== 'string' ||
    homeDir.trim().length === 0 ||
    homeDir.includes('\0')
  ) {
    throw new Error('Credential homeDir must be a non-empty string without NUL bytes.');
  }
  let rawXdg;
  try {
    rawXdg =
      env && typeof env === 'object' && Object.hasOwn(env, 'XDG_CONFIG_HOME')
        ? env.XDG_CONFIG_HOME
        : undefined;
  } catch {
    rawXdg = undefined;
  }
  if (typeof rawXdg === 'string' && rawXdg.includes('\0')) {
    throw new Error('XDG_CONFIG_HOME must not contain NUL bytes.');
  }
  // Per the XDG Base Directory Specification, relative XDG_CONFIG_HOME values
  // must be ignored rather than resolving inside the current working directory.
  const configHome =
    typeof rawXdg === 'string' && rawXdg.length > 0 && path.isAbsolute(rawXdg)
      ? path.resolve(rawXdg)
      : path.join(homeDir, '.config');
  return path.join(configHome, 'knolo', 'credentials.json');
}

export async function saveCredentials({ registry, token, env = process.env, homeDir = homedir() } = {}) {
  const normalizedToken = typeof token === 'string' ? token.trim() : token;
  validateToken(normalizedToken);
  if (
    typeof registry !== 'string' ||
    registry.trim().length === 0 ||
    CONTROL_CHAR_PATTERN.test(registry)
  ) {
    throw new Error('Credential registry is required.');
  }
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
    await writeFile(tempPath, `${JSON.stringify(value, null, 2)}\n`, {
      flag: 'wx',
      mode: 0o600,
    });
    await chmod(tempPath, 0o600);
    await rename(tempPath, targetPath);
    await chmod(targetPath, 0o600);
  } finally {
    await unlink(tempPath).catch(() => {});
  }
  return { path: targetPath, registry, prefix: value.prefix };
}

export async function loadCredentials({ env = process.env, homeDir = homedir() } = {}) {
  const filePath = credentialsPath({ env, homeDir });
  let text;
  try {
    text = await readFile(filePath, 'utf8');
  } catch (error) {
    if (error?.code === 'ENOENT') throw new Error('Not logged in. Run "knolo login" first.');
    throw error;
  }

  let value;
  try {
    value = JSON.parse(text);
  } catch {
    throw new Error('Invalid JSON in knolo credentials.');
  }
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Knolo credentials must be a JSON object.');
  if (typeof value.registry !== 'string' || !value.registry) throw new Error('Knolo credentials are missing registry.');
  validateToken(value.token);
  if (typeof value.prefix !== 'string' || value.prefix !== value.token.slice(0, 12)) throw new Error('Knolo credentials have an invalid token prefix.');
  return { path: filePath, registry: value.registry, token: value.token, prefix: value.prefix };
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
    let total = 0;
    for await (const chunk of input) {
      const bytes = Buffer.from(chunk);
      total += bytes.length;
      if (total > MAX_TOKEN_STDIN_BYTES) {
        throw new Error(`Token input exceeds ${MAX_TOKEN_STDIN_BYTES} bytes.`);
      }
      chunks.push(bytes);
    }
    return Buffer.concat(chunks, total).toString('utf8').trim();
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
