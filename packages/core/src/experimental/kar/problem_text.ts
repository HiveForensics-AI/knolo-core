/** Quoted, short, and without raw control or text direction characters. */
export function quote(text: string): string {
  const short = text.length > 80 ? `${text.slice(0, 77)}...` : text;
  // JSON.stringify escapes only the control characters below U+0020.
  return JSON.stringify(short).replace(
    /[\u007f-\u009f\u2028-\u202e\u2066-\u2069]/g,
    (char) => `\\u${char.charCodeAt(0).toString(16).padStart(4, '0')}`
  );
}

/** The path of a member: `path.key`, or `path["odd key"]`. */
export function memberPath(path: string, key: string): string {
  if (!/^\w{1,40}$/.test(key)) return `${path}[${quote(key)}]`;
  return path ? `${path}.${key}` : key;
}
