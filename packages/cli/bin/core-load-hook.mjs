// A failed ESM graph stays cached for the exact URLs that failed. Retrying
// only the entry file links it against those failed dependencies and reports
// a missing export that the built file has. Copy the entry's knolo-epoch
// query onto every other file in that dist tree so the retry is a new graph.

const VALID_EPOCH_RE = /^[A-Za-z0-9._-]{1,64}$/;
const ENCODED_SLASH_OR_BACKSLASH_RE = /%(?:2f|5c|00)/i;

function normalizeFilePathname(pathname) {
  if (typeof pathname !== 'string' || pathname.length === 0) return null;
  if (ENCODED_SLASH_OR_BACKSLASH_RE.test(pathname)) return null;
  let decoded;
  try {
    decoded = decodeURIComponent(pathname);
  } catch {
    return null;
  }
  if (decoded.includes('\0') || decoded.includes('\\')) return null;
  const segments = decoded.split('/');
  for (let i = 0; i < segments.length; i += 1) {
    if (segments[i] === '.' || segments[i] === '..') {
      return null;
    }
  }
  if (/^\/[A-Za-z]:\//.test(decoded)) {
    return decoded.toLowerCase();
  }
  return decoded;
}

export async function resolve(specifier, context, nextResolve) {
  if (typeof nextResolve !== 'function') {
    throw new TypeError('nextResolve must be a function.');
  }
  const next = await nextResolve(specifier, context);
  let parent;
  let nextUrlRaw;
  try {
    parent =
      context && typeof context === 'object' ? context.parentURL : undefined;
    nextUrlRaw = next && typeof next === 'object' ? next.url : undefined;
  } catch {
    return next;
  }
  if (
    typeof parent !== 'string' ||
    parent.length === 0 ||
    typeof nextUrlRaw !== 'string' ||
    nextUrlRaw.length === 0
  ) {
    return next;
  }
  let parentUrl;
  let nextUrl;
  try {
    parentUrl = new URL(parent);
    nextUrl = new URL(nextUrlRaw);
  } catch {
    return next;
  }
  const epochs = parentUrl.searchParams.getAll('knolo-epoch');
  if (epochs.length !== 1) return next;
  const epoch = epochs[0];
  if (!VALID_EPOCH_RE.test(epoch)) return next;
  if (parentUrl.protocol !== 'file:' || nextUrl.protocol !== 'file:') {
    return next;
  }
  if (
    parentUrl.username ||
    parentUrl.password ||
    nextUrl.username ||
    nextUrl.password
  ) {
    return next;
  }
  if (parentUrl.host.toLowerCase() !== nextUrl.host.toLowerCase()) return next;
  const parentPath = normalizeFilePathname(parentUrl.pathname);
  const nextPath = normalizeFilePathname(nextUrl.pathname);
  if (parentPath === null || nextPath === null) return next;
  const distAt = parentPath.lastIndexOf('/dist/');
  if (distAt < 0) return next;
  const distRoot = parentPath.slice(0, distAt + '/dist/'.length);
  if (!nextPath.startsWith(distRoot)) return next;
  const nextEpochs = nextUrl.searchParams.getAll('knolo-epoch');
  if (nextEpochs.length === 1 && nextEpochs[0] === epoch) return next;
  nextUrl.searchParams.set('knolo-epoch', epoch);
  try {
    const result = { ...next, shortCircuit: true, url: nextUrl.href };
    if (!Object.prototype.hasOwnProperty.call(result, 'format')) {
      const format = next.format;
      if (format !== undefined) {
        result.format = format;
      }
    }
    return result;
  } catch {
    return next;
  }
}
