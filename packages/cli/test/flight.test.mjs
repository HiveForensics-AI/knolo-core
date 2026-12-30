import osFold from 'node:os';
import { createHash as createHashFold } from 'node:crypto';
import {
  mkdtempSync as mkdtempSyncFold,
  rmSync as rmSyncFold,
  writeFileSync as writeFileSyncFold,
} from 'node:fs';
import { createKnowledgeImageV5 as createKnowledgeImageV5Fold } from '@knolo/core';
import {
  parseFlightEvents as parseFlightEventsFold,
  parseFlightLogBindingMeta as parseFlightLogBindingMetaFold,
  runFlightCli as runFlightCliFold,
} from '../bin/flight.mjs';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  closeSync,
  existsSync,
  ftruncateSync,
  lstatSync,
  mkdtempSync,
  openSync,
  readFileSync,
  rmSync,
  statSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { createKnowledgeImageV5 } from '../../core/dist/index.js';
import { KAR_CLI_MAX_IMAGE_BYTES } from '../bin/kar-limits.mjs';
import {
  MAX_FLIGHT_EVENT_BYTES,
  MAX_FLIGHT_EVENTS,
  parseFlightEvents,
  renderEventText,
  runFlightCli,
} from '../bin/flight.mjs';

const cliPath = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../bin/knolo.mjs'
);
const fixture = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../../../examples/flight-ops'
);

function run(args, cwd) {
  const result = spawnSync(process.execPath, [cliPath, ...args], {
    cwd,
    encoding: 'utf8',
  });
  return {
    status: result.status ?? 1,
    stdout: result.stdout ?? '',
    stderr: result.stderr ?? '',
  };
}

function event(partial) {
  const row = {
    id: 'arming',
    kind: 'arming',
    timestampUs: 1,
    byteStart: 0,
    byteEnd: 0,
    fields: { state: 'armed' },
    text: '',
    ...partial,
  };
  row.text = partial.text ?? renderEventText(row);
  return row;
}

function document(events, byteLength = 4) {
  return {
    format: 'flight-events-1',
    parser: { id: 'knolo-flight-fixture', version: '1' },
    log: { sha256: `sha256-${'ab'.repeat(32)}`, byteLength, format: 'ulog' },
    events,
  };
}

test('flight help states the evidence limit', () => {
  const root = run(['help'], process.cwd());
  assert.equal(root.status, 0);
  assert.match(root.stdout, /flight/);
  const help = run(['flight', '--help'], process.cwd());
  assert.equal(help.status, 0, help.stderr);
  assert.match(help.stdout, /verify-log/);
  assert.match(help.stdout, /does not mean a flight was safe/);
  assert.doesNotMatch(help.stdout, /Claim proven/);
});

test('parser rejects unsorted events, foreign formats, and over-cap lists', () => {
  const later = event({ id: 'later', timestampUs: 2 });
  const earlier = event({ id: 'earlier', timestampUs: 1 });
  const unsorted = parseFlightEvents(document([later, earlier]));
  assert.equal(unsorted.ok, false);
  assert.equal(unsorted.code, 'FLIGHT_EVENTS_INVALID');
  const foreign = document([event({})]);
  foreign.log.format = 'dji';
  const rejected = parseFlightEvents(foreign);
  assert.equal(rejected.ok, false);
  assert.match(rejected.message, /ulog, dataflash, or rosbag2/);
  for (const format of ['dataflash', 'rosbag2']) {
    const accepted = document([event({})]);
    accepted.log.format = format;
    assert.equal(parseFlightEvents(accepted).ok, true, format);
  }
  const many = [];
  for (let index = 0; index < MAX_FLIGHT_EVENTS + 1; index += 1) {
    many.push(
      event({ id: `e${index}`, timestampUs: index, fields: { state: 'armed' } })
    );
  }
  const capped = parseFlightEvents(document(many));
  assert.equal(capped.ok, false);
  assert.equal(capped.code, 'FLIGHT_TOO_MANY_EVENTS');
});

test('ingest is byte-identical and refuses a mismatched log', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'knolo-flight-cli-'));
  try {
    writeFileSync(
      path.join(dir, 'events.json'),
      readFileSync(path.join(fixture, 'events.json'))
    );
    writeFileSync(
      path.join(dir, 'sample.log'),
      readFileSync(path.join(fixture, 'sample.log'))
    );
    const first = run(
      [
        'flight',
        'ingest',
        '--events',
        'events.json',
        '--log',
        'sample.log',
        '--out',
        'a.knolo',
        '--json',
      ],
      dir
    );
    assert.equal(first.status, 0, first.stderr || first.stdout);
    const second = run(
      [
        'flight',
        'ingest',
        '--events',
        'events.json',
        '--log',
        'sample.log',
        '--out',
        'b.knolo',
      ],
      dir
    );
    assert.equal(second.status, 0, second.stderr || second.stdout);
    const left = readFileSync(path.join(dir, 'a.knolo'));
    const right = readFileSync(path.join(dir, 'b.knolo'));
    assert.equal(Buffer.compare(left, right), 0);
    const printed = JSON.parse(first.stdout);
    assert.match(printed.stateRoot, /^sha256-[0-9a-f]{64}$/);
    const again = run(
      [
        'flight',
        'ingest',
        '--events',
        'events.json',
        '--log',
        'sample.log',
        '--out',
        'a.knolo',
      ],
      dir
    );
    assert.equal(again.status, 1);
    assert.match(again.stderr, /Refusing to overwrite/);
    const bad = Buffer.from(readFileSync(path.join(dir, 'sample.log')));
    bad[0] ^= 1;
    writeFileSync(path.join(dir, 'bad.log'), bad);
    const refused = run(
      [
        'flight',
        'ingest',
        '--events',
        'events.json',
        '--log',
        'bad.log',
        '--out',
        'c.knolo',
      ],
      dir
    );
    assert.equal(refused.status, 1);
    assert.match(refused.stderr, /FLIGHT_LOG_MISMATCH/);
    assert.equal(existsSync(path.join(dir, 'c.knolo')), false);
    const hash = createHash('sha256').update(bad).digest('hex');
    assert.notEqual(
      `sha256-${hash}`,
      JSON.parse(readFileSync(path.join(dir, 'events.json'), 'utf8')).log.sha256
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('dataflash and rosbag2 documents ingest and refuse a flipped log', () => {
  for (const format of ['dataflash', 'rosbag2']) {
    const dir = mkdtempSync(path.join(tmpdir(), `knolo-flight-${format}-`));
    try {
      const log = Buffer.from(`knolo ${format} fixture\n`);
      const digest = `sha256-${createHash('sha256').update(log).digest('hex')}`;
      const body = document(
        [event({ id: format, timestampUs: 1 })],
        log.length
      );
      body.log.format = format;
      body.log.sha256 = digest;
      writeFileSync(path.join(dir, 'events.json'), JSON.stringify(body));
      writeFileSync(path.join(dir, 'sample.log'), log);
      const first = run(
        [
          'flight',
          'ingest',
          '--events',
          'events.json',
          '--log',
          'sample.log',
          '--out',
          'a.knolo',
          '--json',
        ],
        dir
      );
      assert.equal(first.status, 0, first.stderr || first.stdout);
      const second = run(
        [
          'flight',
          'ingest',
          '--events',
          'events.json',
          '--log',
          'sample.log',
          '--out',
          'b.knolo',
        ],
        dir
      );
      assert.equal(second.status, 0, second.stderr || second.stdout);
      assert.equal(
        Buffer.compare(
          readFileSync(path.join(dir, 'a.knolo')),
          readFileSync(path.join(dir, 'b.knolo'))
        ),
        0
      );
      const flipped = Buffer.from(log);
      flipped[0] ^= 1;
      writeFileSync(path.join(dir, 'bad.log'), flipped);
      const refused = run(
        [
          'flight',
          'ingest',
          '--events',
          'events.json',
          '--log',
          'bad.log',
          '--out',
          'c.knolo',
        ],
        dir
      );
      assert.equal(refused.status, 1);
      assert.match(refused.stderr, /FLIGHT_LOG_MISMATCH/);
      assert.equal(existsSync(path.join(dir, 'c.knolo')), false);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }
});

test('flight event schema uses the ingest token and per-kind fields', () => {
  const schemaPath = path.resolve(
    fixture,
    '../../schemas/experimental/flight/flight-events-v1.schema.json'
  );
  const schema = JSON.parse(readFileSync(schemaPath, 'utf8'));
  const token = '^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$';
  const phrase = '^[a-z0-9][a-z0-9 -]{0,160}$';
  assert.equal(schema.$defs.token.pattern, token);
  assert.equal(schema.$defs.phrase.pattern, phrase);
  assert.equal(schema.properties.parser.properties.id.$ref, '#/$defs/token');
  assert.equal(
    schema.properties.parser.properties.version.$ref,
    '#/$defs/token'
  );
  assert.equal(schema.$defs.event.properties.id.$ref, '#/$defs/token');
  assert.deepEqual(schema.properties.log.properties.format.enum, [
    'ulog',
    'dataflash',
    'rosbag2',
  ]);
  assert.equal(new RegExp(token).test('my parser'), false);
  assert.equal(new RegExp(token).test('knolo-flight-fixture'), true);
  const expected = {
    arming: ['state'],
    'nav-mode': ['mode'],
    'failsafe-assert': ['name'],
    'failsafe-clear': ['name'],
    'geofence-breach': ['name'],
    'geofence-clear': [],
    'battery-threshold': ['level'],
    'link-loss': [],
    'link-restored': [],
    'scan-summary': ['phrase'],
  };
  const branches = schema.$defs.event.oneOf;
  assert.equal(branches.length, Object.keys(expected).length);
  const fixtureDoc = JSON.parse(
    readFileSync(path.join(fixture, 'events.json'), 'utf8')
  );
  for (const row of fixtureDoc.events) {
    const branch = branches.find(
      (item) => item.properties.kind.const === row.kind
    );
    assert.ok(branch, row.kind);
    assert.match(row.text, new RegExp(branch.properties.text.pattern));
    assert.deepEqual(
      Object.keys(row.fields),
      branch.properties.fields.required ?? []
    );
  }
  for (const branch of branches) {
    const kind = branch.properties.kind.const;
    assert.deepEqual(branch.properties.fields.required ?? [], expected[kind]);
    assert.equal(branch.properties.fields.additionalProperties, false);
    const sample = event({
      id: 'sample',
      kind,
      timestampUs: 0,
      fields: Object.fromEntries(
        (expected[kind] ?? []).map((name) => [
          name,
          name === 'phrase' ? 'scan phrase' : 'token',
        ])
      ),
    });
    assert.match(sample.text, new RegExp(branch.properties.text.pattern));
  }
});

test('synthetic format fixtures lock their image roots', () => {
  for (const spec of [
    { dir: 'dataflash', log: 'sample.bin' },
    { dir: 'rosbag2', log: 'sample.mcap' },
  ]) {
    const source = path.join(fixture, spec.dir);
    const expected = JSON.parse(
      readFileSync(path.join(source, 'expected.json'), 'utf8')
    );
    const logBytes = readFileSync(path.join(source, spec.log));
    assert.ok(logBytes.length > 0 && logBytes.length < 100 * 1024, spec.dir);
    const dir = mkdtempSync(path.join(tmpdir(), `knolo-flight-${spec.dir}-`));
    try {
      writeFileSync(
        path.join(dir, 'events.json'),
        readFileSync(path.join(source, 'events.json'))
      );
      writeFileSync(path.join(dir, spec.log), logBytes);
      const first = run(
        [
          'flight',
          'ingest',
          '--events',
          'events.json',
          '--log',
          spec.log,
          '--out',
          'a.knolo',
          '--json',
        ],
        dir
      );
      assert.equal(first.status, 0, first.stderr || first.stdout);
      assert.equal(
        JSON.parse(first.stdout).stateRoot,
        expected.flightStateRoot
      );
      const second = run(
        [
          'flight',
          'ingest',
          '--events',
          'events.json',
          '--log',
          spec.log,
          '--out',
          'b.knolo',
        ],
        dir
      );
      assert.equal(second.status, 0, second.stderr || second.stdout);
      assert.equal(
        Buffer.compare(
          readFileSync(path.join(dir, 'a.knolo')),
          readFileSync(path.join(dir, 'b.knolo'))
        ),
        0
      );
      const flipped = Buffer.from(logBytes);
      flipped[0] ^= 1;
      writeFileSync(path.join(dir, 'bad.log'), flipped);
      const refused = run(
        [
          'flight',
          'ingest',
          '--events',
          'events.json',
          '--log',
          'bad.log',
          '--out',
          'c.knolo',
        ],
        dir
      );
      assert.equal(refused.status, 1);
      assert.match(refused.stderr, /FLIGHT_LOG_MISMATCH/);
      assert.equal(existsSync(path.join(dir, 'c.knolo')), false);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }
});

test('verify-log matches the sample and refuses a flipped log or a non-flight image', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'knolo-flight-verify-'));
  try {
    writeFileSync(
      path.join(dir, 'events.json'),
      readFileSync(path.join(fixture, 'events.json'))
    );
    writeFileSync(
      path.join(dir, 'sample.log'),
      readFileSync(path.join(fixture, 'sample.log'))
    );
    const ingested = run(
      [
        'flight',
        'ingest',
        '--events',
        'events.json',
        '--log',
        'sample.log',
        '--out',
        'a.knolo',
        '--json',
      ],
      dir
    );
    assert.equal(ingested.status, 0, ingested.stderr || ingested.stdout);
    const before = readFileSync(path.join(dir, 'a.knolo'));
    const verified = run(
      ['flight', 'verify-log', '--image', 'a.knolo', '--log', 'sample.log'],
      dir
    );
    assert.equal(verified.status, 0, verified.stderr || verified.stdout);
    assert.match(verified.stdout, /FLIGHT LOG VERIFIED/);
    assert.match(verified.stdout, /not a safety or compliance determination/);
    const json = run(
      [
        'flight',
        'verify-log',
        '--image',
        'a.knolo',
        '--log',
        'sample.log',
        '--json',
      ],
      dir
    );
    assert.equal(json.status, 0, json.stderr || json.stdout);
    const printed = JSON.parse(json.stdout);
    assert.equal(printed.ok, true);
    assert.equal(printed.stateRoot, JSON.parse(ingested.stdout).stateRoot);
    assert.equal(
      printed.logSha256,
      JSON.parse(readFileSync(path.join(dir, 'events.json'), 'utf8')).log.sha256
    );
    const bad = Buffer.from(readFileSync(path.join(dir, 'sample.log')));
    bad[0] ^= 1;
    writeFileSync(path.join(dir, 'bad.log'), bad);
    const refused = run(
      ['flight', 'verify-log', '--image', 'a.knolo', '--log', 'bad.log'],
      dir
    );
    assert.equal(refused.status, 1);
    assert.match(refused.stderr, /FLIGHT_LOG_MISMATCH/);
    assert.equal(
      Buffer.compare(before, readFileSync(path.join(dir, 'a.knolo'))),
      0
    );
    const plain = await createKnowledgeImageV5({
      actor: 'knolo-flight',
      sequence: 1,
      objects: [
        {
          kind: 'chunk',
          bytes: Buffer.from('note'),
          meta: { source: 'note.txt' },
        },
      ],
    });
    writeFileSync(path.join(dir, 'plain.knolo'), plain.bytes);
    const missing = run(
      ['flight', 'verify-log', '--image', 'plain.knolo', '--log', 'sample.log'],
      dir
    );
    assert.equal(missing.status, 1);
    assert.match(missing.stderr, /FLIGHT_EVENTS_INVALID/);
    assert.match(missing.stderr, /one flight-log object/);
    const huge = path.join(dir, 'huge.knolo');
    const fd = openSync(huge, 'w');
    try {
      ftruncateSync(fd, KAR_CLI_MAX_IMAGE_BYTES + 1);
    } finally {
      closeSync(fd);
    }
    const capped = run(
      ['flight', 'verify-log', '--image', 'huge.knolo', '--log', 'sample.log'],
      dir
    );
    assert.equal(capped.status, 1);
    assert.match(capped.stderr, /KAR_INPUT_TOO_LARGE/);
    assert.equal(existsSync(path.join(dir, 'a.knolo')), true);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('an oversized event file is refused', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'knolo-flight-size-'));
  try {
    writeFileSync(
      path.join(dir, 'events.json'),
      Buffer.alloc(MAX_FLIGHT_EVENT_BYTES + 1, 0x61)
    );
    writeFileSync(path.join(dir, 'sample.log'), Buffer.from('x'));
    const refused = run(
      [
        'flight',
        'ingest',
        '--events',
        'events.json',
        '--log',
        'sample.log',
        '--out',
        'out.knolo',
      ],
      dir
    );
    assert.equal(refused.status, 1);
    assert.match(refused.stderr, /FLIGHT_EVENTS_TOO_LARGE/);
    assert.equal(existsSync(path.join(dir, 'out.knolo')), false);
    assert.equal(
      statSync(path.join(dir, 'events.json')).size > MAX_FLIGHT_EVENT_BYTES,
      true
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('parseFlightEvents rejects Object.prototype keys in event.kind cleanly', () => {
  for (const kind of ['toString', 'constructor', 'valueOf', '__proto__']) {
    for (const fields of [{}, { state: 'armed' }]) {
      const result = parseFlightEvents(
        document([event({ kind, fields, text: '' })])
      );
      assert.equal(result.ok, false, kind);
      assert.equal(result.code, 'FLIGHT_EVENTS_INVALID', kind);
    }
  }
});

test('flight CLI rejects unknown flags, cross-subcommand flags, empty values, and extra arguments', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'knolo-flight-args-'));
  try {
    writeFileSync(
      path.join(dir, 'events.json'),
      readFileSync(path.join(fixture, 'events.json'))
    );
    writeFileSync(
      path.join(dir, 'sample.log'),
      readFileSync(path.join(fixture, 'sample.log'))
    );
    const ingested = run(
      [
        'flight',
        'ingest',
        '--events',
        'events.json',
        '--log',
        'sample.log',
        '--out',
        'ok.knolo',
      ],
      dir
    );
    assert.equal(ingested.status, 0, ingested.stderr);

    const cases = [
      [
        [
          'flight',
          'ingest',
          '--events',
          'events.json',
          '--log',
          'sample.log',
          '--out',
          'bad.knolo',
          '--bogus',
          '1',
        ],
        /Unknown flight option "--bogus"/,
      ],
      [
        [
          'flight',
          'ingest',
          '--events',
          'events.json',
          '--log',
          'sample.log',
          '--out',
          'bad.knolo',
          '--',
          'extra',
        ],
        /Unknown flight option "--"/,
      ],
      [
        [
          'flight',
          'ingest',
          '--events',
          'events.json',
          '--log',
          'sample.log',
          '--out',
          'bad.knolo',
          '--constructor',
          'x',
        ],
        /Unknown flight option "--constructor"/,
      ],
      [
        [
          'flight',
          'ingest',
          '--events',
          'events.json',
          '--log',
          'sample.log',
          '--out',
          'bad.knolo',
          '-x',
        ],
        /Unknown flight option "-x"/,
      ],
      [
        ['flight', '--image', 'ok.knolo'],
        /Unknown option "--image" without a flight command/,
      ],
      [
        ['flight', '--json'],
        /Unknown option "--json" without a flight command/,
      ],
      [['flight', 'help', 'stray'], /Unexpected flight argument "stray"/],
      [
        ['flight', 'help', '--image', 'ok.knolo'],
        /Unknown option "--image" for flight help/,
      ],
      [
        [
          'flight',
          'ingest',
          '--events',
          'events.json',
          '--log',
          'sample.log',
          '--out',
          'bad.knolo',
          '--image',
          'ok.knolo',
        ],
        /Unknown option "--image" for flight ingest/,
      ],
      [
        [
          'flight',
          'verify-log',
          '--image',
          'ok.knolo',
          '--log',
          'sample.log',
          '--out',
          'bad.knolo',
        ],
        /Unknown option "--out" for flight verify-log/,
      ],
      [
        [
          'flight',
          'verify-log',
          '--image',
          'ok.knolo',
          '--log',
          'sample.log',
          '--events',
          'events.json',
        ],
        /Unknown option "--events" for flight verify-log/,
      ],
      [
        [
          'flight',
          'ingest',
          '--events',
          '',
          '--log',
          'sample.log',
          '--out',
          'bad.knolo',
        ],
        /Missing value for --events/,
      ],
      [
        [
          'flight',
          'ingest',
          '--events',
          '   ',
          '--log',
          'sample.log',
          '--out',
          'bad.knolo',
        ],
        /Missing value for --events/,
      ],
      [
        ['flight', 'verify-log', '--image', '', '--log', 'sample.log'],
        /Missing value for --image/,
      ],
      [
        [
          'flight',
          'ingest',
          'stray',
          '--events',
          'events.json',
          '--log',
          'sample.log',
          '--out',
          'bad.knolo',
        ],
        /Unexpected flight argument "stray"/,
      ],
      [
        [
          'flight',
          'verify-log',
          'stray',
          '--image',
          'ok.knolo',
          '--log',
          'sample.log',
        ],
        /Unexpected flight argument "stray"/,
      ],
    ];
    for (const [args, pattern] of cases) {
      const res = run(args, dir);
      assert.equal(res.status, 1, args.join(' '));
      assert.match(res.stderr, pattern, args.join(' '));
      assert.equal(res.stdout, '', args.join(' '));
    }
    await assert.rejects(
      () => runFlightCli(['ingest', '--image', 'ok.knolo', '--help']),
      /Unknown option "--image" for flight ingest/
    );
    await assert.rejects(
      () => runFlightCli(['bogus', '--help']),
      /Unknown flight command "bogus"/
    );
    assert.equal(existsSync(path.join(dir, 'bad.knolo')), false);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('flight CLI rejects duplicate value flags, invalid UTF-8 events, and accepts BOM-prefixed events JSON', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'knolo-flight-harden-'));
  try {
    const rawEvents = readFileSync(path.join(fixture, 'events.json'));
    const rawLog = readFileSync(path.join(fixture, 'sample.log'));
    writeFileSync(path.join(dir, 'events.json'), rawEvents);
    writeFileSync(path.join(dir, 'sample.log'), rawLog);

    const dup = run(
      [
        'flight',
        'ingest',
        '--events',
        'events.json',
        '--events',
        'events.json',
        '--log',
        'sample.log',
        '--out',
        'dup.knolo',
      ],
      dir
    );
    assert.equal(dup.status, 1);
    assert.match(dup.stderr, /Duplicate flight option "--events"/);
    assert.equal(existsSync(path.join(dir, 'dup.knolo')), false);

    // Invalid UTF-8 inside a JSON string must fail closed instead of substituting U+FFFD.
    const idx = rawEvents.indexOf(Buffer.from('flight-events-1'));
    assert.ok(idx > 0);
    const badUtf8 = Buffer.concat([
      rawEvents.subarray(0, idx),
      Buffer.from([0xff]),
      rawEvents.subarray(idx + 1),
    ]);
    writeFileSync(path.join(dir, 'bad-utf8.json'), badUtf8);
    const rejected = run(
      [
        'flight',
        'ingest',
        '--events',
        'bad-utf8.json',
        '--log',
        'sample.log',
        '--out',
        'bad.knolo',
      ],
      dir
    );
    assert.equal(rejected.status, 1);
    assert.match(rejected.stderr, /FLIGHT_EVENTS_INVALID/);
    assert.equal(existsSync(path.join(dir, 'bad.knolo')), false);

    // UTF-8 BOM-prefixed valid events.json should ingest cleanly.
    writeFileSync(
      path.join(dir, 'bom-events.json'),
      Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), rawEvents])
    );
    const bom = run(
      [
        'flight',
        'ingest',
        '--events',
        'bom-events.json',
        '--log',
        'sample.log',
        '--out',
        'bom.knolo',
      ],
      dir
    );
    assert.equal(bom.status, 0, bom.stderr);
    assert.equal(existsSync(path.join(dir, 'bom.knolo')), true);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('parseFlightEvents rejects negative zero integers and sparse events arrays', () => {
  const negByteLength = parseFlightEvents({
    ...document([]),
    log: { sha256: 'sha256-' + 'a'.repeat(64), byteLength: -0, format: 'ulog' },
  });
  assert.equal(negByteLength.ok, false);
  assert.equal(negByteLength.code, 'FLIGHT_EVENTS_INVALID');

  for (const field of ['timestampUs', 'byteStart', 'byteEnd']) {
    const ev = event({ timestampUs: 0, byteStart: 0, byteEnd: 0 });
    ev[field] = -0;
    const res = parseFlightEvents(document([ev]));
    assert.equal(res.ok, false, field);
    assert.equal(res.code, 'FLIGHT_EVENTS_INVALID', field);
  }

  const sparse = [event({})];
  sparse.length = 2;
  const sparseRes = parseFlightEvents(document(sparse));
  assert.equal(sparseRes.ok, false);
  assert.equal(sparseRes.code, 'FLIGHT_EVENTS_INVALID');
  assert.match(sparseRes.message, /sparse/);
});

test('flight CLI rejects duplicate --json flag and JSON -0 offsets', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'knolo-flight-neg0-dup-'));
  try {
    const rawEvents = readFileSync(path.join(fixture, 'events.json'), 'utf8');
    const rawLog = readFileSync(path.join(fixture, 'sample.log'));
    writeFileSync(path.join(dir, 'events.json'), rawEvents);
    writeFileSync(path.join(dir, 'sample.log'), rawLog);

    const dupIngest = run(
      [
        'flight',
        'ingest',
        '--events',
        'events.json',
        '--log',
        'sample.log',
        '--out',
        'dup.knolo',
        '--json',
        '--json',
      ],
      dir
    );
    assert.equal(dupIngest.status, 1);
    assert.match(dupIngest.stderr, /Duplicate flight option "--json"/);
    assert.equal(existsSync(path.join(dir, 'dup.knolo')), false);

    const ok = run(
      [
        'flight',
        'ingest',
        '--events',
        'events.json',
        '--log',
        'sample.log',
        '--out',
        'ok.knolo',
        '--json',
      ],
      dir
    );
    assert.equal(ok.status, 0, ok.stderr);

    const dupVerify = run(
      [
        'flight',
        'verify-log',
        '--image',
        'ok.knolo',
        '--log',
        'sample.log',
        '--json',
        '--json',
      ],
      dir
    );
    assert.equal(dupVerify.status, 1);
    assert.match(dupVerify.stderr, /Duplicate flight option "--json"/);

    // JSON.parse produces -0 for "-0" literals; CLI ingest must fail closed.
    const negZeroJson = rawEvents.replace('"byteStart": 0', '"byteStart": -0');
    assert.notEqual(negZeroJson, rawEvents);
    writeFileSync(path.join(dir, 'neg-zero.json'), negZeroJson);
    const negZeroRes = run(
      [
        'flight',
        'ingest',
        '--events',
        'neg-zero.json',
        '--log',
        'sample.log',
        '--out',
        'neg0.knolo',
      ],
      dir
    );
    assert.equal(negZeroRes.status, 1);
    assert.match(negZeroRes.stderr, /FLIGHT_EVENTS_INVALID/);
    assert.equal(existsSync(path.join(dir, 'neg0.knolo')), false);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('flight ingest refuses a dangling symlink at --out without writing through it', (t) => {
  const dir = mkdtempSync(path.join(tmpdir(), 'knolo-flight-symlink-'));
  try {
    const rawLog = readFileSync(path.join(fixture, 'sample.log'));
    const rawEvents = readFileSync(path.join(fixture, 'events.json'), 'utf8');
    writeFileSync(path.join(dir, 'sample.log'), rawLog);
    writeFileSync(path.join(dir, 'events.json'), rawEvents);

    const target = path.join(dir, 'outside-target.knolo');
    const link = path.join(dir, 'dangling-out.knolo');
    try {
      symlinkSync(target, link, 'file');
    } catch (error) {
      if (
        error?.code === 'EPERM' ||
        error?.code === 'EACCES' ||
        error?.code === 'ENOSYS'
      ) {
        t.skip('symlink privilege unavailable');
        return;
      }
      throw error;
    }

    const res = run(
      [
        'flight',
        'ingest',
        '--events',
        'events.json',
        '--log',
        'sample.log',
        '--out',
        'dangling-out.knolo',
      ],
      dir
    );
    assert.equal(res.status, 1);
    assert.match(res.stderr, /Refusing to overwrite/);
    assert.equal(existsSync(target), false);
    assert.equal(lstatSync(link).isSymbolicLink(), true);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('flight verify-log rejects chunk objects masquerading as flight-log metadata and rejects non-canonical byteLength metadata', async (t) => {
  const dir = mkdtempSyncFold(path.join(osFold.tmpdir(), 'knolo-flight-bind-'));
  t.after(() => rmSyncFold(dir, { recursive: true, force: true }));

  const logBytes = Buffer.from('flight-log-sample');
  const logPath = path.join(dir, 'sample.ulg');
  writeFileSyncFold(logPath, logBytes);
  const sha = `sha256-${createHashFold('sha256').update(logBytes).digest('hex')}`;

  // 1. A chunk (not metadata) with role === 'flight-log' must be rejected.
  const chunkForged = createKnowledgeImageV5Fold({
    actor: 'knolo-flight',
    sequence: 1,
    objects: [
      {
        kind: 'chunk',
        bytes: Buffer.from('forged chunk'),
        meta: {
          source: 'flight-log.txt',
          role: 'flight-log',
          logSha256: sha,
          byteLength: String(logBytes.length),
        },
      },
    ],
  });
  const chunkImgPath = path.join(dir, 'forged-chunk.knolo');
  writeFileSyncFold(chunkImgPath, chunkForged.bytes);
  await assert.rejects(
    () =>
      runFlightCliFold([
        'verify-log',
        '--image',
        chunkImgPath,
        '--log',
        logPath,
      ]),
    /FLIGHT_EVENTS_INVALID: image must contain one flight-log object/
  );

  // 2. Leading-zero / non-canonical byteLength string like "017" or "+17" or whitespace " 17 " must fail closed.
  const badLenImg = createKnowledgeImageV5Fold({
    actor: 'knolo-flight',
    sequence: 1,
    objects: [
      {
        kind: 'metadata',
        bytes: Buffer.from('meta'),
        meta: {
          source: 'flight-log.txt',
          role: 'flight-log',
          logSha256: sha,
          byteLength: `0${logBytes.length}`,
        },
      },
    ],
  });
  const badLenPath = path.join(dir, 'bad-len.knolo');
  writeFileSyncFold(badLenPath, badLenImg.bytes);
  await assert.rejects(
    () =>
      runFlightCliFold(['verify-log', '--image', badLenPath, '--log', logPath]),
    /FLIGHT_EVENTS_INVALID: flight-log metadata is not a sha256 and byte length/
  );

  // 3. Negative zero numeric byteLength must be rejected explicitly via Object.is(rawLength, -0).
  assert.throws(
    () => parseFlightLogBindingMetaFold({ logSha256: sha, byteLength: -0 }),
    /FLIGHT_EVENTS_INVALID: flight-log metadata is not a sha256 and byte length/
  );
  assert.throws(
    () => parseFlightLogBindingMetaFold({ logSha256: sha, byteLength: '-0' }),
    /FLIGHT_EVENTS_INVALID: flight-log metadata is not a sha256 and byte length/
  );
  assert.throws(
    () =>
      parseFlightLogBindingMetaFold(
        Object.create({ logSha256: sha, byteLength: 0 })
      ),
    /FLIGHT_EVENTS_INVALID: flight-log metadata is not a sha256 and byte length/
  );
  assert.deepEqual(
    parseFlightLogBindingMetaFold({ logSha256: sha, byteLength: 0 }),
    { sha256: sha, byteLength: 0 }
  );

  const negZeroEvents = parseFlightEventsFold({
    format: 'flight-events-1',
    parser: { name: 'px4', version: '1', format: 'ulog' },
    log: { path: 'sample.ulg', sha256: sha, byteLength: -0 },
    events: [],
  });
  assert.equal(negZeroEvents.ok, false);
  assert.equal(negZeroEvents.code, 'FLIGHT_EVENTS_INVALID');
});

test('parseFlightLogBindingMeta rejects revoked Proxy, throwing getters, and stripped exotics without throwing TypeError', () => {
  const sha = `sha256-${'a'.repeat(64)}`;
  const rev = Proxy.revocable({ logSha256: sha, byteLength: 0 }, {});
  rev.revoke();
  const rejected = Promise.reject(new Error('silent'));
  rejected.catch(() => {});
  const exotics = [
    rev.proxy,
    Object.assign(Object.setPrototypeOf(new Error('x'), null), {
      logSha256: sha,
      byteLength: 0,
    }),
    Object.assign(Object.setPrototypeOf(new WeakRef({}), null), {
      logSha256: sha,
      byteLength: 0,
    }),
    Object.assign(
      Object.setPrototypeOf(new FinalizationRegistry(() => {}), null),
      { logSha256: sha, byteLength: 0 }
    ),
    Object.assign(Object.setPrototypeOf(Promise.resolve(1), null), {
      logSha256: sha,
      byteLength: 0,
    }),
    Object.assign(Object.setPrototypeOf(rejected, null), {
      logSha256: sha,
      byteLength: 0,
    }),
    Object.assign(Object.setPrototypeOf(new URL('https://example.com'), null), {
      logSha256: sha,
      byteLength: 0,
    }),
    Object.assign(Object.setPrototypeOf(new URLSearchParams('a=1'), null), {
      logSha256: sha,
      byteLength: 0,
    }),
    Object.assign(Object.setPrototypeOf(new DOMException('boom'), null), {
      logSha256: sha,
      byteLength: 0,
    }),
    Object.assign(
      Object.setPrototypeOf(new DOMException('boom'), Object.prototype),
      {
        logSha256: sha,
        byteLength: 0,
      }
    ),
    {
      logSha256: sha,
      get byteLength() {
        throw new Error('boom');
      },
    },
  ];
  for (const bad of exotics) {
    assert.throws(
      () => parseFlightLogBindingMetaFold(bad),
      (err) =>
        err instanceof Error &&
        !(err instanceof TypeError) &&
        /FLIGHT_EVENTS_INVALID: flight-log metadata is not a sha256 and byte length/.test(
          err.message
        )
    );
  }
});

test('parseFlightEvents fails closed on revoked Proxy and stripped exotics without throwing TypeError', () => {
  const rev = Proxy.revocable({}, {});
  rev.revoke();
  const revRes = parseFlightEventsFold(rev.proxy);
  assert.equal(revRes.ok, false);
  assert.equal(revRes.code, 'FLIGHT_EVENTS_INVALID');

  const throwingKeys = new Proxy(
    {},
    {
      ownKeys() {
        throw new Error('boom');
      },
    }
  );
  const tkRes = parseFlightEventsFold(throwingKeys);
  assert.equal(tkRes.ok, false);
  assert.equal(tkRes.code, 'FLIGHT_EVENTS_INVALID');

  for (const exotic of [
    Object.setPrototypeOf(new Error('x'), null),
    Object.setPrototypeOf(new WeakRef({}), null),
    Object.setPrototypeOf(new URL('https://example.com'), null),
    Object.setPrototypeOf(new DOMException('boom'), null),
    Object.setPrototypeOf(new DOMException('boom'), Object.prototype),
  ]) {
    const res = parseFlightEventsFold(exotic);
    assert.equal(res.ok, false);
    assert.equal(res.code, 'FLIGHT_EVENTS_INVALID');
  }
});
