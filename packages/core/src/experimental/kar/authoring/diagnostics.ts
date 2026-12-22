/**
 * Machine-readable CEG authoring diagnostics.
 * Severity `error` blocks compilation. `warning` and `info` do not.
 */

export type CegSeverity = 'error' | 'warning' | 'info';

export type CegDiagnostic = {
  severity: CegSeverity;
  code: string;
  path: string;
  message: string;
};

export function diagnostic(
  severity: CegSeverity,
  code: string,
  path: string,
  message: string,
): CegDiagnostic {
  return { severity, code, path, message };
}

const HAS_OWN = Object.prototype.hasOwnProperty;

function assertDenseDiagnostics(diagnostics: unknown): readonly CegDiagnostic[] {
  if (!Array.isArray(diagnostics)) {
    throw new TypeError('CEG diagnostics must be an array.');
  }
  for (let i = 0; i < diagnostics.length; i += 1) {
    if (!HAS_OWN.call(diagnostics, i)) {
      throw new TypeError('CEG diagnostics must not contain sparse holes.');
    }
    const entry = diagnostics[i];
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
      throw new TypeError('CEG diagnostic entries must be objects.');
    }
  }
  return diagnostics as readonly CegDiagnostic[];
}

export function hasErrors(diagnostics: readonly CegDiagnostic[]): boolean {
  const items = assertDenseDiagnostics(diagnostics);
  return items.some((item) => HAS_OWN.call(item, 'severity') && item.severity === 'error');
}

/** Keys that assign through `Object.prototype` instead of creating an own property. */
export function isReservedObjectKey(key: string): boolean {
  return key === '__proto__' || key === 'prototype' || key === 'constructor';
}

export function sortDiagnostics(diagnostics: readonly CegDiagnostic[]): CegDiagnostic[] {
  const items = assertDenseDiagnostics(diagnostics);
  return [...items].sort((left, right) => {
    const severity = severityRank(left.severity) - severityRank(right.severity);
    if (severity !== 0) return severity;
    if (left.code < right.code) return -1;
    if (left.code > right.code) return 1;
    if (left.path < right.path) return -1;
    if (left.path > right.path) return 1;
    if (left.message < right.message) return -1;
    if (left.message > right.message) return 1;
    return 0;
  });
}

function severityRank(severity: CegSeverity): number {
  if (severity === 'error') return 0;
  if (severity === 'warning') return 1;
  return 2;
}
