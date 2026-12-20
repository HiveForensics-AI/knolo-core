// Deterministic FDM 3D-Printing Preflight Gate Evaluator.
// Usage: node examples/fdm-3dprint-preflight-pack/preflight.mjs <job.json>
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

export function evaluatePreflight(job) {
  const findings = [];
  const nozzle = Number(job.nozzleDiameterMm ?? 0.4);
  const layer = Number(job.layerHeightMm ?? 0.2);
  const mat = String(job.material || 'PLA').toUpperCase();

  // 1. Overhang & bridge gate
  if (!job.supportsEnabled) {
    if (layer >= 0.2 && Number(job.maxOverhangDeg ?? 0) > 45) {
      findings.push({
        gate: 'overhang',
        severity: 'REJECT',
        skill: 'fdm-overhang-and-bridge-limits',
        query: 'overhang 45 degrees stepover bridge',
        message: `Unsupported overhang ${job.maxOverhangDeg} deg exceeds 45 deg limit at ${layer} mm layer height.`,
      });
    }
    if (Number(job.maxBridgeMm ?? 0) > 25) {
      findings.push({
        gate: 'bridge',
        severity: 'REJECT',
        skill: 'fdm-overhang-and-bridge-limits',
        query: 'bridge 25 mm supports',
        message: `Unsupported bridge span ${job.maxBridgeMm} mm exceeds 25 mm limit.`,
      });
    }
  }

  // 2. Wall thickness gate
  const wall = Number(job.minWallThicknessMm ?? 0);
  if (wall < 2 * nozzle) {
    findings.push({
      gate: 'wall-thickness',
      severity: 'REJECT',
      skill: 'fdm-wall-thickness-and-nozzle-multiples',
      query: 'minimum printable wall nozzle diameter',
      message: `Wall thickness ${wall} mm is below 2x nozzle floor (${(2 * nozzle).toFixed(2)} mm).`,
    });
  } else if (job.structural && nozzle >= 0.4 && wall < 1.6) {
    findings.push({
      gate: 'wall-thickness',
      severity: 'WARN',
      skill: 'fdm-wall-thickness-and-nozzle-multiples',
      query: 'structural wall 1.60 mm four perimeters',
      message: `Structural wall ${wall} mm is below recommended 1.60 mm floor for a 0.4 mm nozzle.`,
    });
  }

  // 3. Clearance & fit gate
  if (job.hasMatingParts && job.matingClearanceMm !== null && job.matingClearanceMm !== undefined) {
    const clr = Number(job.matingClearanceMm);
    if (job.printInPlace && clr < 0.3) {
      findings.push({
        gate: 'clearance',
        severity: 'REJECT',
        skill: 'fdm-clearance-and-fit-tolerances',
        query: 'print-in-place hinge radial clearance',
        message: `Print-in-place clearance ${clr} mm is below 0.30 mm fusion floor.`,
      });
    } else if (!job.printInPlace && clr < 0.15) {
      findings.push({
        gate: 'clearance',
        severity: 'REJECT',
        skill: 'fdm-clearance-and-fit-tolerances',
        query: 'radial clearance mating parts',
        message: `Mating radial clearance ${clr} mm is below 0.15 mm floor.`,
      });
    }
  }

  // 4. Material & enclosure gate
  if (mat === 'ABS' || mat === 'ASA') {
    if (!job.enclosed || Number(job.bedTempC ?? 0) < 90) {
      findings.push({
        gate: 'material-enclosure',
        severity: 'REJECT',
        skill: 'fdm-material-bed-and-enclosure-matrix',
        query: 'ABS enclosed bed temperature',
        message: `${mat} requires a closed enclosure and bed >= 90 C (got enclosed=${Boolean(job.enclosed)}, bedTempC=${job.bedTempC}).`,
      });
    }
  } else if (mat === 'PLA' && job.enclosed && !job.vented) {
    findings.push({
      gate: 'material-enclosure',
      severity: 'WARN',
      skill: 'fdm-material-bed-and-enclosure-matrix',
      query: 'PLA enclosed heat creep',
      message: 'PLA inside an unvented enclosure risks extruder heat creep.',
    });
  }

  // 5. Orientation & stability gate
  if (job.structural && String(job.primaryLoadAxis || '').toUpperCase() === 'Z') {
    findings.push({
      gate: 'anisotropy',
      severity: 'WARN',
      skill: 'fdm-orientation-and-anisotropy',
      query: 'Z axis interlayer adhesion XY plane',
      message: 'Primary structural load aligns with weak Z interlayer axis; re-orient to XY plane.',
    });
  }
  const baseW = Number(job.minBaseWidthMm ?? 0);
  const height = Number(job.heightMm ?? 0);
  if (baseW > 0 && height / baseW > 4.0 && !job.brimEnabled) {
    findings.push({
      gate: 'stability',
      severity: 'WARN',
      skill: 'fdm-orientation-and-anisotropy',
      query: 'height minBaseWidth brim',
      message: `Height-to-base ratio ${(height / baseW).toFixed(2)} exceeds 4.0 without a brim.`,
    });
  }

  const hasReject = findings.some((f) => f.severity === 'REJECT');
  const hasWarn = findings.some((f) => f.severity === 'WARN');
  const decision = hasReject ? 'REJECT' : hasWarn ? 'WARN' : 'PASS';
  return { jobId: job.jobId, partName: job.partName, decision, findings };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const inputPath = process.argv[2];
  if (!inputPath) {
    console.error('Usage: node preflight.mjs <job.json>');
    process.exit(1);
  }
  const job = JSON.parse(readFileSync(inputPath, 'utf8'));
  console.log(JSON.stringify(evaluatePreflight(job), null, 2));
}
