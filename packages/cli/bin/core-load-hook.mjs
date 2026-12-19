// A failed ESM graph stays cached for the exact URLs that failed. Retrying
// only the entry file links it against those failed dependencies and reports
// a missing export that the built file has. Copy the entry's knolo-epoch
// query onto every other file in that dist tree so the retry is a new graph.

const POSITIVE_INT = /^[1-9]\d*$/;
const ESCAPED_PATH_SEPARATOR = /%2[fF]|%5[cC]|%00/;

function normalizeFilePathname(pathname) {
  return pathname
    .replace(/%[0-9a-fA-F]{2}/g, (match) => match.toUpperCase())
    .replace(/^\/([A-Za-z])(?::|%3A)\//, (_, drive) => `/${drive.toLowerCase()}:/`);
}

function ownString(obj, key) {
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return undefined;
  if (!Object.prototype.hasOwnProperty.call(obj, key)) return undefined;
  return typeof obj[key] === 'string' ? obj[key] : undefined;
}

export async function resolve(specifier, context, nextResolve) {
  const next = await nextResolve(specifier, context);
  const parent = ownString(context, 'parentURL');
  const nextHref = ownString(next, 'url');
  if (!parent || !nextHref) return next;
  let parentUrl;
  let nextUrl;
  try {
    parentUrl = new URL(parent);
    nextUrl = new URL(nextHref);
  } catch {
    return next;
  }
  const parentEpochs = parentUrl.searchParams.getAll('knolo-epoch');
  if (parentEpochs.length !== 1) return next;
  const epoch = parentEpochs[0];
  if (!POSITIVE_INT.test(epoch) || !Number.isSafeInteger(Number(epoch))) {
    return next;
  }
  if (parentUrl.protocol !== 'file:' || nextUrl.protocol !== 'file:') return next;
  if (parentUrl.host.toLowerCase() !== nextUrl.host.toLowerCase()) return next;
  const parentPath = normalizeFilePathname(parentUrl.pathname);
  const distAt = parentPath.lastIndexOf('/dist/');
  if (distAt < 0) return next;
  const distRoot = parentPath.slice(0, distAt + '/dist/'.length);
  const nextPath = normalizeFilePathname(nextUrl.pathname);
  if (!nextPath.startsWith(distRoot) || nextPath.length <= distRoot.length) {
    return next;
  }
  if (ESCAPED_PATH_SEPARATOR.test(nextPath.slice(distRoot.length))) {
    return next;
  }
  const nextEpochs = nextUrl.searchParams.getAll('knolo-epoch');
  if (nextEpochs.length === 1 && nextEpochs[0] === epoch) return next;
  nextUrl.searchParams.set('knolo-epoch', epoch);
  return { ...next, shortCircuit: true, url: nextUrl.href };
}
