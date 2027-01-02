import { existsSync } from 'node:fs';
import { register } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

const RETRIES = 2;

let hookRegistered = false;
let nextEpoch = 0;

function ensureHook() {
  if (!hookRegistered) {
    register(
      new URL('./core-load-hook.mjs', import.meta.url).href,
      import.meta.url
    );
    hookRegistered = true;
  }
}

function specifierFor(candidate) {
  if (
    typeof candidate !== 'string' ||
    !candidate.trim() ||
    candidate !== candidate.trim() ||
    candidate.includes('\0')
  ) {
    throw new TypeError('Core module candidate must be a non-empty string.');
  }
  if (/^(?:file|node|data):/i.test(candidate)) {
    const normalized = candidate.replace(
      /^(file|node|data):/i,
      (_, scheme) => `${scheme.toLowerCase()}:`
    );
    if (normalized.startsWith('file:')) {
      let filePath;
      try {
        filePath = fileURLToPath(new URL(normalized));
      } catch {
        throw new TypeError('Core module candidate must be a valid file URL.');
      }
      if (filePath.includes('\0')) {
        throw new TypeError('Core module candidate must not contain NUL bytes.');
      }
    }
    return normalized;
  }
  if (
    candidate.startsWith('/') ||
    candidate.startsWith('.') ||
    /^[A-Za-z]:[\\/]/.test(candidate)
  ) {
    return pathToFileURL(candidate).href;
  }
  if (/^[A-Za-z][A-Za-z0-9+.-]*:/.test(candidate)) {
    throw new TypeError('Unsupported core module candidate scheme.');
  }
  return candidate;
}

function isEntryMissing(specifier, error) {
  if (error?.code === 'ERR_UNKNOWN_BUILTIN_MODULE') {
    return /^node:/i.test(specifier);
  }
  if (error?.code === 'ERR_PACKAGE_PATH_NOT_EXPORTED') {
    if (/^file:/i.test(specifier)) return false;
    try {
      import.meta.resolve(specifier);
      return false;
    } catch {
      return true;
    }
  }
  if (error?.code !== 'ERR_MODULE_NOT_FOUND') return false;
  if (/^(?:node|data):/i.test(specifier)) return true;
  let href;
  try {
    href = /^file:/i.test(specifier)
      ? specifier
      : import.meta.resolve(specifier);
  } catch {
    return true;
  }
  try {
    const url = new URL(href);
    if (url.protocol !== 'file:') return true;
    return !existsSync(fileURLToPath(url));
  } catch {
    return true;
  }
}

async function withEpoch(specifier) {
  if (/^(?:node|data):/i.test(specifier)) {
    return specifier;
  }
  const href = /^file:/i.test(specifier)
    ? specifier
    : import.meta.resolve(specifier);
  const url = new URL(href);
  if (url.protocol !== 'file:') {
    return href;
  }
  ensureHook();
  nextEpoch += 1;
  url.searchParams.set('knolo-epoch', String(nextEpoch));
  return url.href;
}

function delay(ms) {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

const hasOwn = (value, key) =>
  Object.prototype.hasOwnProperty.call(value, key);
const stringValueOf = String.prototype.valueOf;

function isBoxedString(value) {
  if (!value || typeof value !== 'object') return false;
  try {
    stringValueOf.call(value);
    return true;
  } catch {
    return false;
  }
}

export async function loadCoreModule(candidates, ready) {
  if (
    !candidates ||
    typeof candidates === 'string' ||
    isBoxedString(candidates) ||
    typeof candidates[Symbol.iterator] !== 'function'
  ) {
    throw new TypeError('Core module candidates must be an iterable.');
  }
  if (Array.isArray(candidates)) {
    for (let index = 0; index < candidates.length; index += 1) {
      if (!hasOwn(candidates, index)) {
        throw new TypeError(
          'Core module candidates must not be a sparse array.'
        );
      }
    }
  }
  if (typeof ready !== 'function') {
    throw new TypeError('Core module readiness predicate must be a function.');
  }
  let lastError = null;
  for (const candidate of candidates) {
    const specifier = specifierFor(candidate);
    let missing = false;
    for (let epoch = 0; epoch <= RETRIES; epoch += 1) {
      try {
        const href = epoch === 0 ? specifier : await withEpoch(specifier);
        const loaded = await import(href);
        if (ready(loaded)) return loaded;
        lastError = new Error('module did not export the expected API');
      } catch (error) {
        lastError = error;
        if (isEntryMissing(specifier, error)) {
          missing = true;
          break;
        }
      }
      if (epoch < RETRIES) await delay(25 * (epoch + 1));
    }
    if (missing) continue;
    break;
  }
  throw lastError ?? new Error('module did not export the expected API');
}
