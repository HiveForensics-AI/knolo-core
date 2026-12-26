// Zero-dependency reference preflight helpers matching the six skills in this pack.
// Intended for unit testing and agent verification of untrusted archive/XML inputs.
import path from 'node:path';

const ALLOWED_ENTRY_TYPES = new Set(['file', 'directory']);
const FORMULA_TRIGGER_RE = /^[\u0000-\u0020]*[=+\-@\t\r]/;
const CONTROL_CHAR_RE = /[\u0000-\u001f\u007f]/;
const DRIVE_PREFIX_RE = /^[a-zA-Z]:/;

/**
 * Validate an archive member name against a target extraction directory.
 * Rejects NUL/control bytes, absolute paths, drive prefixes, UNC paths,
 * traversal segments, non-regular entry types, and sibling prefix escapes.
 */
export function checkArchiveEntry(destRoot, entryName, options = {}) {
  const entryType = options.entryType ?? 'file';
  if (typeof entryName !== 'string' || entryName.length === 0) {
    return { ok: false, reason: 'empty entry name' };
  }
  if (!ALLOWED_ENTRY_TYPES.has(entryType)) {
    return { ok: false, reason: `disallowed entry type: ${entryType}` };
  }
  if (CONTROL_CHAR_RE.test(entryName)) {
    return { ok: false, reason: 'entry name contains control or NUL byte' };
  }
  if (entryName.startsWith('/') || entryName.startsWith('\\')) {
    return { ok: false, reason: 'absolute or UNC archive entry path' };
  }
  const normalized = entryName.replace(/\\/g, '/');
  if (DRIVE_PREFIX_RE.test(normalized)) {
    return { ok: false, reason: 'Windows drive-prefixed archive entry path' };
  }
  const segments = normalized.split('/');
  if (segments.some((seg) => seg === '..')) {
    return { ok: false, reason: 'parent directory traversal segment' };
  }
  const rootAbs = path.resolve(destRoot);
  const resolved = path.resolve(rootAbs, normalized);
  if (resolved !== rootAbs && !resolved.startsWith(rootAbs + path.sep)) {
    return { ok: false, reason: 'resolved path escapes extraction root' };
  }
  return { ok: true, resolved };
}

/**
 * Enforce decompression ratio, entry size, cumulative size, entry count, and depth budgets.
 */
export function checkArchiveBudget(stats, limits = {}) {
  const {
    maxEntryBytes = 50 * 1024 * 1024,
    maxTotalBytes = 200 * 1024 * 1024,
    maxRatio = 100,
    minRatioCheckBytes = 4096,
    maxEntries = 10_000,
    maxDepth = 2,
  } = limits;

  const {
    compressedBytes,
    uncompressedBytes,
    totalUncompressedBytes = uncompressedBytes,
    entryCount = 1,
    depth = 1,
  } = stats ?? {};

  const fields = {
    compressedBytes,
    uncompressedBytes,
    totalUncompressedBytes,
    entryCount,
    depth,
  };
  for (const [name, value] of Object.entries(fields)) {
    if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
      return {
        ok: false,
        reason: `${name} must be a finite non-negative number`,
      };
    }
  }

  if (depth > maxDepth) {
    return { ok: false, reason: `nesting depth ${depth} exceeds ${maxDepth}` };
  }
  if (entryCount > maxEntries) {
    return { ok: false, reason: `entry count ${entryCount} exceeds ${maxEntries}` };
  }
  if (uncompressedBytes > maxEntryBytes) {
    return { ok: false, reason: `entry size ${uncompressedBytes} exceeds ${maxEntryBytes}` };
  }
  if (totalUncompressedBytes > maxTotalBytes) {
    return { ok: false, reason: `total size ${totalUncompressedBytes} exceeds ${maxTotalBytes}` };
  }
  if (uncompressedBytes >= minRatioCheckBytes) {
    if (compressedBytes <= 0) {
      return { ok: false, reason: 'non-empty entry has zero compressed bytes' };
    }
    const ratio = uncompressedBytes / compressedBytes;
    if (ratio > maxRatio) {
      return { ok: false, reason: `compression ratio ${ratio.toFixed(1)} exceeds ${maxRatio}` };
    }
  }
  return { ok: true };
}

/**
 * Reject high-risk XML constructs before passing text to an XML parser.
 * Note: always pair this with parser-level DTD/entity disabling as defense in depth.
 */
export function checkXmlPreflight(xmlText, limits = {}) {
  const maxBytes = limits.maxBytes ?? 16 * 1024 * 1024;
  if (typeof xmlText !== 'string') {
    return { ok: false, reason: 'XML input must be a string' };
  }
  if (Buffer.byteLength(xmlText, 'utf8') > maxBytes) {
    return { ok: false, reason: `XML payload exceeds ${maxBytes} bytes` };
  }
  if (/<!\s*doctype\b/i.test(xmlText)) {
    return { ok: false, reason: 'DOCTYPE declaration disallowed' };
  }
  if (/<!\s*entity\b/i.test(xmlText)) {
    return { ok: false, reason: 'ENTITY declaration disallowed' };
  }
  if (/<\?\s*xml-stylesheet\b/i.test(xmlText)) {
    return { ok: false, reason: 'xml-stylesheet processing instruction disallowed' };
  }
  if (/\bxsi:(?:noNamespace)?schemaLocation\s*=/i.test(xmlText)) {
    return { ok: false, reason: 'external schemaLocation reference disallowed' };
  }
  if (/<\s*(?:[a-zA-Z0-9_-]+:)?include\b[^>]*\bhref\s*=/i.test(xmlText)) {
    return { ok: false, reason: 'XInclude href directive disallowed' };
  }
  return { ok: true };
}

/**
 * Reject obvious active-content hazards in HTML/SVG/XHTML snippets.
 * Note: preflight only; always use a real parser-based allowlist sanitizer for rendering.
 */
export function checkSvgOrHtmlFragment(markup) {
  if (typeof markup !== 'string') {
    return { ok: false, reason: 'markup input must be a string' };
  }
  let invalidEntity = false;
  const decodeNumericEntity = (raw, radix) => {
    const codePoint = Number.parseInt(raw, radix);
    if (!Number.isFinite(codePoint) || codePoint < 0 || codePoint > 0x10ffff) {
      invalidEntity = true;
      return '';
    }
    return String.fromCodePoint(codePoint);
  };
  const decoded = markup
    .replace(/&#x([0-9a-f]+);?/gi, (_, hex) => decodeNumericEntity(hex, 16))
    .replace(/&#([0-9]+);?/g, (_, dec) => decodeNumericEntity(dec, 10));
  if (invalidEntity) {
    return { ok: false, reason: 'invalid numeric character reference' };
  }

  if (/<\s*(?:[a-zA-Z0-9_-]+:)?(?:script|foreignObject|iframe|object|embed|applet)\b/i.test(decoded)) {
    return { ok: false, reason: 'active HTML/SVG element disallowed' };
  }
  if (/\bon[a-z]+\s*=/i.test(decoded)) {
    return { ok: false, reason: 'inline event handler attribute disallowed' };
  }
  const compact = decoded.replace(/[\u0000-\u0020]+/g, '').toLowerCase();
  if (
    compact.includes('javascript:') ||
    compact.includes('vbscript:') ||
    compact.includes('data:text/html') ||
    compact.includes('data:image/svg+xml')
  ) {
    return { ok: false, reason: 'active URI scheme disallowed' };
  }
  return { ok: true };
}

/**
 * Flag spreadsheet cell text values that trigger formula execution when opened.
 */
export function checkSpreadsheetCell(value) {
  if (typeof value !== 'string') {
    return { ok: true };
  }
  if (value.includes('\0')) {
    return { ok: false, reason: 'cell contains NUL byte' };
  }
  if (FORMULA_TRIGGER_RE.test(value)) {
    return { ok: false, reason: 'potential spreadsheet formula injection prefix' };
  }
  return { ok: true };
}
