import path from 'node:path';

const USAGE = 'Usage: knolo receipt preview [--summary] <bundle.json> [...]';

function bucket(field) {
  if (field === 'null') return 'empty';
  if (typeof field === 'string') return field;
  return field.count === 0 ? 'empty' : field.status;
}

// Count bundles, not terms or hits. Only the Core preview supplies field names.
function recordPreview(summary, preview) {
  const { redactionConsistency, callerRedaction, fields } = preview;
  const omitted =
    redactionConsistency === 'matches' && callerRedaction === 'declared';
  if (redactionConsistency === 'conflict') summary.redaction.conflict++;
  else if (redactionConsistency === 'unknown') summary.redaction.unknown++;
  else if (omitted) summary.redaction.callerOmitted++;
  else summary.redaction.callerRetained++;

  for (const [name, field] of Object.entries(fields)) {
    const counts = (summary.fields[name] ??= {
      present: 0,
      empty: 0,
      absent: 0,
      unexpected: 0,
      presentAfterCallerOmission: 0,
    });
    const state = bucket(field);
    counts[state]++;
    if (omitted && state === 'present') counts.presentAfterCallerOmission++;
  }
}

/**
 * Use the receipt command's bounded JSON reader. Print once, after all
 * inputs succeed. Reader diagnostics can include paths or document text.
 */
export async function previewReceiptFiles(args, options, readJson) {
  const { core, cwd = process.cwd(), print = console.log } = options;
  const aggregate = args[0] === '--summary';
  const files = aggregate ? args.slice(1) : args;
  if (
    files.length === 0 ||
    (!aggregate && files.length !== 1) ||
    files.some((file) => !file || file.startsWith('-'))
  ) {
    throw new Error(USAGE);
  }
  if (typeof core?.previewKnoloQueryReceiptSharing !== 'function') {
    throw new Error('Receipt preview requires a compatible @knolo/core build.');
  }

  const summary = {
    bundles: files.length,
    redaction: { callerOmitted: 0, callerRetained: 0, conflict: 0, unknown: 0 },
    fields: {},
    queryReview: 'do-not-share-private-queries',
  };
  for (const [index, file] of files.entries()) {
    let bundle;
    try {
      bundle = await readJson(path.resolve(cwd, file), 'Receipt bundle');
    } catch {
      throw new Error(`Cannot read input ${index + 1} as a UTF-8 JSON bundle.`);
    }
    const preview = core.previewKnoloQueryReceiptSharing(bundle);
    if (preview.status !== 'recognized') {
      throw new Error(`Expected a v1 query bundle at input ${index + 1}.`);
    }
    if (!aggregate) {
      print(JSON.stringify(preview, null, 2));
      return preview;
    }
    recordPreview(summary, preview);
  }
  print(JSON.stringify(summary, null, 2));
  return summary;
}
