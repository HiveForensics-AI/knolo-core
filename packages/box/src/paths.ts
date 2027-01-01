import path from 'node:path';

const WINDOWS_DRIVE = /^[A-Za-z]:/u;

export function uppercaseWindowsDriveLetter(value: string): string {
  if (typeof value !== 'string' || !WINDOWS_DRIVE.test(value)) return value;
  return value[0].toUpperCase() + value.slice(1);
}

export function canonicalBoxPath(input: string): string {
  return uppercaseWindowsDriveLetter(path.resolve(input));
}

export function storedBoxPath(input: string): string {
  const canonical = canonicalBoxPath(input);
  if (path.sep === '\\' || WINDOWS_DRIVE.test(canonical)) {
    return canonical.replaceAll('\\', '/');
  }
  return canonical;
}

export function posixRelativePath(from: string, to: string): string {
  return path.relative(from, to).split(path.sep).join('/');
}
