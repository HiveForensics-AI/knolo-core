// A failed ESM graph stays cached for the exact URLs that failed. Retrying
// only the entry file links it against those failed dependencies and reports
// a missing export that the built file has. Copy the entry's knolo-epoch
// query onto every other file in that dist tree so the retry is a new graph.

function normalizeFilePathname(pathname) {
  return pathname.replace(
    /^\/([A-Za-z]):\//,
    (_, drive) => `/${drive.toLowerCase()}:/`
  );
}

export async function resolve(specifier, context, nextResolve) {
  const next = await nextResolve(specifier, context);
  const parent = context?.parentURL;
  if (!parent || !next || typeof next.url !== 'string') return next;
  let parentUrl;
  let nextUrl;
  try {
    parentUrl = new URL(parent);
    nextUrl = new URL(next.url);
  } catch {
    return next;
  }
  const epoch = parentUrl.searchParams.get('knolo-epoch');
  if (!epoch) return next;
  if (parentUrl.protocol !== 'file:' || nextUrl.protocol !== 'file:') return next;
  if (parentUrl.host.toLowerCase() !== nextUrl.host.toLowerCase()) return next;
  const parentPath = normalizeFilePathname(parentUrl.pathname);
  const distAt = parentPath.lastIndexOf('/dist/');
  if (distAt < 0) return next;
  const distRoot = parentPath.slice(0, distAt + '/dist/'.length);
  const nextPath = normalizeFilePathname(nextUrl.pathname);
  if (!nextPath.startsWith(distRoot)) return next;
  if (nextUrl.searchParams.get('knolo-epoch') === epoch) return next;
  nextUrl.searchParams.set('knolo-epoch', epoch);
  return { ...next, format: next.format, shortCircuit: true, url: nextUrl.href };
}
