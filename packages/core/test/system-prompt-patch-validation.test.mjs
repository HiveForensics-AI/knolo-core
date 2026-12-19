import assert from 'node:assert/strict';
import test from 'node:test';
import { buildSystemPrompt } from '../dist/index.js';

const templateAgent = (template) => ({
  id: 'prompt.agent',
  version: 1,
  systemPrompt: { format: 'markdown', template },
  retrievalDefaults: { namespace: ['support'] },
});
const lineArrayAgent = () => ({
  ...templateAgent('unused'),
  systemPrompt: ['Line 1', 'Line 2'],
});

const isPatchError = (error) =>
  error instanceof TypeError &&
  error.message ===
    'agent prompt.agent system prompt patch must be an object, not null, a primitive, a function, an array, an ArrayBuffer view or a String object';
const missing = (key) => (error) =>
  error instanceof Error &&
  !(error instanceof TypeError) &&
  error.message ===
    'agent prompt.agent system prompt missing patch value for placeholder: ' +
      key;
const invalidValue = (key) => (error) =>
  error instanceof TypeError &&
  error.message ===
    'agent prompt.agent system prompt patch value for placeholder ' +
      key +
      ' must be a string, boolean, or finite number.';

const INVALID_PATCHES = [
  ['null', null],
  ['a string', 'x'],
  ['a number', 42],
  ['a boolean', true],
  ['a symbol', Symbol('patch')],
  ['an array', []],
  ['a function', function secret() {}],
  ['a String object', new String('secret')],
  [
    'a String object tagged as an Object',
    Object.defineProperty(new String('secret'), Symbol.toStringTag, {
      value: 'Object',
    }),
  ],
  ['a typed array', new Uint8Array([7])],
  ['a DataView', new DataView(new ArrayBuffer(8))],
  ['a Buffer', Buffer.from('AB')],
];

test('buildSystemPrompt rejects primitive, function, array, ArrayBuffer view and String object patches, naming the agent', () => {
  for (const [label, patch] of INVALID_PATCHES) {
    for (const template of [
      'Hello.',
      'Hello {{name}}.',
      '{{length}}',
      '{{0}}',
    ]) {
      assert.throws(
        () => buildSystemPrompt(templateAgent(template), patch),
        isPatchError,
        label + ' with template ' + template
      );
    }
    assert.throws(
      () => buildSystemPrompt(lineArrayAgent(), patch),
      isPatchError,
      label + ' with a line-array prompt'
    );
  }
});

test('an undefined patch is treated like no patch', () => {
  assert.equal(buildSystemPrompt(templateAgent('Hello.'), undefined), 'Hello.');
  assert.equal(
    buildSystemPrompt(lineArrayAgent(), undefined),
    'Line 1\nLine 2'
  );
  assert.throws(
    () => buildSystemPrompt(templateAgent('Hello {{name}}.'), undefined),
    missing('name')
  );
});

test('an own property set to undefined, null, NaN or Infinity is rejected with TypeError', () => {
  for (const invalid of [undefined, null, Number.NaN, Infinity, -Infinity]) {
    assert.throws(
      () =>
        buildSystemPrompt(templateAgent('Hello {{name}}.'), { name: invalid }),
      invalidValue('name')
    );
    assert.throws(
      () =>
        buildSystemPrompt(templateAgent('{{ name }} and {{tone}}'), {
          name: 'Ava',
          tone: invalid,
        }),
      invalidValue('tone')
    );
  }
});

test('values that are not strings, numbers or booleans are rejected, naming the placeholder', () => {
  for (const value of [
    {},
    ['Ava'],
    () => 'Ava',
    Symbol('Ava'),
    1n,
    Object.create(null),
    { toString: null },
    new String('Ava'),
    new Date(0),
    /Ava/,
  ]) {
    assert.throws(
      () =>
        buildSystemPrompt(templateAgent('Hello {{name}}.'), { name: value }),
      invalidValue('name'),
      typeof value
    );
    assert.throws(
      () =>
        buildSystemPrompt(templateAgent('Hello {{name}}.'), {
          get name() {
            return value;
          },
        }),
      invalidValue('name'),
      'getter returning ' + typeof value
    );
  }
});

test('an accessor without a getter is missing, and is reported before any getter runs', () => {
  let reads = 0;
  const patch = {
    get a() {
      reads += 1;
      return 'Ava';
    },
    set b(value) {},
  };
  assert.throws(
    () => buildSystemPrompt(templateAgent('{{a}} {{b}}'), patch),
    missing('b')
  );
  assert.equal(reads, 0);
});

test('values read through getters are checked when they are read', () => {
  let reads = 0;
  const repeated = {
    get name() {
      reads += 1;
      return reads > 1 ? undefined : 'Ava';
    },
  };
  assert.throws(
    () => buildSystemPrompt(templateAgent('{{name}} {{name}}'), repeated),
    invalidValue('name')
  );
  assert.equal(reads, 2);
  const changesLater = {
    get a() {
      this.b = undefined;
      return 'Ava';
    },
    b: 'Original',
  };
  assert.throws(
    () => buildSystemPrompt(templateAgent('{{a}} {{b}}'), changesLater),
    invalidValue('b')
  );
  const becomesObject = {
    get a() {
      this.b = {};
      return 'Ava';
    },
    b: 'Original',
  };
  assert.throws(
    () => buildSystemPrompt(templateAgent('{{a}} {{b}}'), becomesObject),
    invalidValue('b')
  );
});

test('missing, empty and invalid placeholder values are reported before any patch getter runs', () => {
  for (const [patch, check] of [
    [{}, missing('b')],
    [{ b: undefined }, invalidValue('b')],
    [{ b: null }, invalidValue('b')],
    [{ b: {} }, invalidValue('b')],
  ]) {
    let reads = 0;
    Object.defineProperty(patch, 'a', {
      enumerable: true,
      get() {
        reads += 1;
        return 'Ava';
      },
    });
    assert.throws(
      () => buildSystemPrompt(templateAgent('{{a}} {{b}}'), patch),
      check
    );
    assert.equal(reads, 0);
  }
});

test('get or value keys inherited by property descriptors do not bypass the pre-check', () => {
  const cases = [
    [
      'value',
      'inherited value',
      (patch) => Object.defineProperty(patch, 'b', { set() {} }),
    ],
    [
      'get',
      () => 'inherited getter',
      (patch) => Object.assign(patch, { b: undefined }),
    ],
  ];
  for (const [key, inherited, addB] of cases) {
    let reads = 0;
    const patch = addB({
      get a() {
        reads += 1;
        return 'Ava';
      },
    });
    let thrown;
    // Only the buildSystemPrompt() call runs while Object.prototype is changed.
    Object.defineProperty(Object.prototype, key, {
      value: inherited,
      writable: true,
      configurable: true,
    });
    try {
      buildSystemPrompt(templateAgent('{{a}} {{b}}'), patch);
    } catch (error) {
      thrown = error;
    } finally {
      delete Object.prototype[key];
    }
    const expectedCheck = key === 'value' ? missing('b') : invalidValue('b');
    assert.ok(expectedCheck(thrown), key + ': ' + thrown);
    assert.equal(reads, 0, key);
  }
});

test('valid patches still render, including falsy own values', () => {
  assert.equal(buildSystemPrompt(templateAgent('Hello.')), 'Hello.');
  assert.equal(buildSystemPrompt(templateAgent('Hello.'), {}), 'Hello.');
  assert.equal(
    buildSystemPrompt(templateAgent('{{a}}|{{b}}|{{c}}|{{d}}'), {
      a: 0,
      b: false,
      c: '',
      d: 'Ava',
    }),
    '0|false||Ava'
  );
  const bare = Object.assign(Object.create(null), { name: 'Ava' });
  assert.equal(buildSystemPrompt(templateAgent('{{name}}'), bare), 'Ava');
  // Symbol.toStringTag does not turn a keyed object into a String object.
  assert.equal(
    buildSystemPrompt(templateAgent('{{name}}'), {
      name: 'Ava',
      [Symbol.toStringTag]: 'String',
    }),
    'Ava'
  );
  // The brand check never reads Symbol.toStringTag.
  const throwingTag = { name: 'Ava' };
  Object.defineProperty(throwingTag, Symbol.toStringTag, {
    get() {
      throw new Error('Symbol.toStringTag was read');
    },
  });
  assert.equal(
    buildSystemPrompt(templateAgent('{{name}}'), throwingTag),
    'Ava'
  );
  assert.equal(
    buildSystemPrompt(templateAgent('{{name}}'), {
      get name() {
        return 'Getter';
      },
    }),
    'Getter'
  );
  assert.equal(
    buildSystemPrompt(lineArrayAgent(), Object.create({ ignored: true })),
    'Line 1\nLine 2'
  );
});
