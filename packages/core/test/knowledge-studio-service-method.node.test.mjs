import assert from 'node:assert/strict';
import test from 'node:test';
import { createKnowledgeImageV5 } from '../dist/index.js';
import { createKnowledgeStudioServiceV5 } from '../dist/node.js';

const service = () =>
  createKnowledgeStudioServiceV5({ load: async () => ({}) });

test('handle answers a request whose method is not a string with 400', async () => {
  const s = service();
  for (const method of [undefined, null, 1]) {
    for (const url of [
      'https://studio.invalid/studio/v5',
      'https://studio.invalid/other',
    ]) {
      const response = await s.handle({ url, method });
      assert.equal(response.status, 400, `${String(method)} ${url}`);
      assert.deepEqual(await response.json(), {
        error: 'invalid_request_method',
      });
    }
  }
});

test('handle keeps its responses for real requests and invalid URLs', async () => {
  const s = service();
  assert.equal(
    (await s.handle(new Request('https://studio.invalid/other'))).status,
    404
  );
  assert.equal(
    (
      await s.handle(
        new Request('https://studio.invalid/studio/v5', { method: 'POST' })
      )
    ).status,
    405
  );
  assert.equal(
    (await s.handle(new Request('https://studio.invalid/studio/v5'))).status,
    503
  );
  const invalid = await s.handle(null);
  assert.equal(invalid.status, 400);
  assert.deepEqual(await invalid.json(), { error: 'invalid_request_url' });
  const lower = await s.handle({
    url: 'https://studio.invalid/studio/v5',
    method: 'get',
  });
  assert.equal(lower.status, 503);
});

test('handle still serves the snapshot for GET and HEAD', async () => {
  const image = createKnowledgeImageV5({
    objects: [
      {
        kind: 'metadata',
        bytes: new TextEncoder().encode('studio service'),
        meta: {},
      },
    ],
  });
  const s = createKnowledgeStudioServiceV5({
    load: () => ({ image: image.bytes }),
  });
  const get = await s.handle(new Request('https://studio.invalid/studio/v5'));
  assert.equal(get.status, 200);
  assert.equal((await get.json()).readOnly, true);
  const head = await s.handle(
    new Request('https://studio.invalid/studio/v5', { method: 'HEAD' })
  );
  assert.equal(head.status, 200);
  assert.equal(await head.text(), '');
});

test('handle reads request.method only once', async () => {
  const s = service();
  let reads = 0;
  const response = await s.handle({
    url: 'https://studio.invalid/other',
    get method() {
      reads += 1;
      return reads === 1 ? 'GET' : 1;
    },
  });
  assert.equal(response.status, 404);
  assert.equal(reads, 1);
});

test('V5 Studio service reads request.url and options.authorizeRead once so routing and auth see the same URL', async () => {
  let urlReads = 0;
  let authorizeReadPropReads = 0;
  let authorizedUrl = null;
  const options = {
    load: () => ({
      image: {
        format: 'knolo-image-v5',
        stateRoot: 'sha256-' + '0'.repeat(64),
      },
      leases: [],
      sync: { peers: [] },
      receipts: [],
    }),
    get authorizeRead() {
      authorizeReadPropReads += 1;
      return ({ url }) => {
        authorizedUrl = url;
        return false;
      };
    },
  };
  const service = createKnowledgeStudioServiceV5(options);
  const response = await service.handle({
    method: 'GET',
    get url() {
      urlReads += 1;
      return urlReads === 1
        ? 'https://studio.invalid/studio/v5'
        : 'https://studio.invalid/other';
    },
  });
  assert.equal(response.status, 403);
  assert.deepEqual(await response.json(), {
    error: 'studio_read_not_authorized',
  });
  assert.equal(urlReads, 1);
  assert.equal(authorizeReadPropReads, 1);
  assert.equal(authorizedUrl, 'https://studio.invalid/studio/v5');
});

test('V5 Studio service returns 400 when request.method throws or is refused by a Proxy without calling load or authorizeRead', async () => {
  let loadCalled = false;
  let authorizeCalled = false;
  const service = createKnowledgeStudioServiceV5({
    load: () => {
      loadCalled = true;
      throw new Error('should not load');
    },
    authorizeRead: () => {
      authorizeCalled = true;
      return true;
    },
  });

  const throwingRequest = {
    url: 'https://studio.invalid/studio/v5',
    get method() {
      throw new Error('boom method');
    },
  };
  const res1 = await service.handle(throwingRequest);
  assert.equal(res1.status, 400);
  assert.deepEqual(await res1.json(), { error: 'invalid_request_method' });

  const proxyRequest = new Proxy(
    { url: 'https://studio.invalid/studio/v5' },
    {
      get(target, prop, receiver) {
        if (prop === 'method') throw new TypeError('refused');
        return Reflect.get(target, prop, receiver);
      },
    }
  );
  const res2 = await service.handle(proxyRequest);
  assert.equal(res2.status, 400);
  assert.deepEqual(await res2.json(), { error: 'invalid_request_method' });

  assert.equal(loadCalled, false);
  assert.equal(authorizeCalled, false);
});

test('V5 Studio service coerces non-string request.url once so mutable toString() cannot diverge between routing and authorizeRead', async () => {
  let toStringCalls = 0;
  let authorizedUrl = null;
  const service = createKnowledgeStudioServiceV5({
    load: () => ({
      image: {
        format: 'knolo-image-v5',
        stateRoot: 'sha256-' + '0'.repeat(64),
      },
      leases: [],
      sync: { peers: [] },
      receipts: [],
    }),
    authorizeRead: ({ url }) => {
      authorizedUrl = url;
      return false;
    },
  });

  const mutableUrl = {
    toString() {
      toStringCalls += 1;
      return toStringCalls === 1
        ? 'https://studio.invalid/studio/v5'
        : 'https://studio.invalid/other';
    },
  };
  const res = await service.handle({ method: 'GET', url: mutableUrl });
  assert.equal(res.status, 403);
  assert.deepEqual(await res.json(), { error: 'studio_read_not_authorized' });
  assert.equal(toStringCalls, 1);
  assert.equal(typeof authorizedUrl, 'string');
  assert.equal(authorizedUrl, 'https://studio.invalid/studio/v5');

  const throwingUrl = {
    toString() {
      throw new Error('boom url');
    },
  };
  const res2 = await service.handle({ method: 'GET', url: throwingUrl });
  assert.equal(res2.status, 400);
  assert.deepEqual(await res2.json(), { error: 'invalid_request_url' });
});

test('V5 Studio service invokes authorizeRead via Reflect.apply so overridden or throwing .call cannot bypass or break auth', async () => {
  let loadCalls = 0;
  let realCalls = 0;
  let observedThis = null;

  const denyFn = function () {
    realCalls += 1;
    observedThis = this;
    return false;
  };
  denyFn.call = () => true;

  const options1 = {
    load: () => {
      loadCalls += 1;
      throw new Error('should not load');
    },
    authorizeRead: denyFn,
  };
  const res1 = await createKnowledgeStudioServiceV5(options1).handle(
    new Request('https://studio.invalid/studio/v5')
  );
  assert.equal(res1.status, 403);
  assert.deepEqual(await res1.json(), { error: 'studio_read_not_authorized' });
  assert.equal(realCalls, 1);
  assert.equal(observedThis, options1);
  assert.equal(loadCalls, 0);

  // Function whose .call is a throwing getter still runs the real callback.
  let realCalls2 = 0;
  const denyThrowingCall = function () {
    realCalls2 += 1;
    return false;
  };
  Object.defineProperty(denyThrowingCall, 'call', {
    get() {
      throw new Error('boom .call');
    },
  });
  const res2 = await createKnowledgeStudioServiceV5({
    load: () => {
      loadCalls += 1;
      throw new Error('should not load');
    },
    authorizeRead: denyThrowingCall,
  }).handle(new Request('https://studio.invalid/studio/v5'));
  assert.equal(res2.status, 403);
  assert.equal(realCalls2, 1);
  assert.equal(loadCalls, 0);

  // Non-callable object carrying a .call method is rejected fail-closed.
  const res3 = await createKnowledgeStudioServiceV5({
    load: () => {
      loadCalls += 1;
      throw new Error('should not load');
    },
    authorizeRead: { call: () => true },
  }).handle(new Request('https://studio.invalid/studio/v5'));
  assert.equal(res3.status, 403);
  assert.deepEqual(await res3.json(), { error: 'studio_read_not_authorized' });
  assert.equal(loadCalls, 0);

  // Throwing authorizeRead getter or rejecting callback fails closed with 403 and never calls load.
  const res4 = await createKnowledgeStudioServiceV5({
    load: () => {
      loadCalls += 1;
      throw new Error('should not load');
    },
    get authorizeRead() {
      throw new Error('boom authorizeRead getter');
    },
  }).handle(new Request('https://studio.invalid/studio/v5'));
  assert.equal(res4.status, 403);
  assert.deepEqual(await res4.json(), { error: 'studio_read_not_authorized' });
  assert.equal(loadCalls, 0);

  const res5 = await createKnowledgeStudioServiceV5({
    load: () => {
      loadCalls += 1;
      throw new Error('should not load');
    },
    authorizeRead: async () => {
      throw new Error('internal auth failure');
    },
  }).handle(new Request('https://studio.invalid/studio/v5'));
  assert.equal(res5.status, 403);
  assert.deepEqual(await res5.json(), { error: 'studio_read_not_authorized' });
  assert.equal(loadCalls, 0);
});

test('V5 Studio service denies falsy non-undefined authorizeRead values on GET and HEAD before calling load', async () => {
  const image = createKnowledgeImageV5({
    objects: [
      {
        kind: 'metadata',
        bytes: new TextEncoder().encode('studio auth check'),
        meta: {},
      },
    ],
  });
  const invalidValues = [null, false, 0, '', Number.NaN];
  for (const method of ['GET', 'HEAD']) {
    for (const badValue of invalidValues) {
      let readCount = 0;
      let loadCalls = 0;
      const options = {
        load: async () => {
          loadCalls += 1;
          return { image };
        },
        get authorizeRead() {
          readCount += 1;
          return badValue;
        },
      };
      const res = await createKnowledgeStudioServiceV5(options).handle(
        new Request('https://studio.invalid/studio/v5', { method })
      );
      assert.equal(
        res.status,
        403,
        `expected 403 for ${method} with ${String(badValue)}`
      );
      assert.deepEqual(await res.json(), {
        error: 'studio_read_not_authorized',
      });
      assert.equal(
        readCount,
        1,
        `expected single read of authorizeRead for ${method} with ${String(badValue)}`
      );
      assert.equal(
        loadCalls,
        0,
        `load must not be called for ${method} with ${String(badValue)}`
      );
    }
  }

  // Controls: omitted authorizeRead, explicit undefined, and valid callback returning true/false.
  for (const method of ['GET', 'HEAD']) {
    let omittedLoads = 0;
    const omittedRes = await createKnowledgeStudioServiceV5({
      load: async () => {
        omittedLoads += 1;
        return { image };
      },
    }).handle(new Request('https://studio.invalid/studio/v5', { method }));
    assert.equal(omittedRes.status, 200);
    assert.equal(omittedLoads, 1);

    let undefLoads = 0;
    const undefRes = await createKnowledgeStudioServiceV5({
      load: async () => {
        undefLoads += 1;
        return { image };
      },
      authorizeRead: undefined,
    }).handle(new Request('https://studio.invalid/studio/v5', { method }));
    assert.equal(undefRes.status, 200);
    assert.equal(undefLoads, 1);

    let allowLoads = 0;
    const allowRes = await createKnowledgeStudioServiceV5({
      load: async () => {
        allowLoads += 1;
        return { image };
      },
      authorizeRead: () => true,
    }).handle(new Request('https://studio.invalid/studio/v5', { method }));
    assert.equal(allowRes.status, 200);
    assert.equal(allowLoads, 1);

    let denyLoads = 0;
    const denyRes = await createKnowledgeStudioServiceV5({
      load: async () => {
        denyLoads += 1;
        return { image };
      },
      authorizeRead: () => false,
    }).handle(new Request('https://studio.invalid/studio/v5', { method }));
    assert.equal(denyRes.status, 403);
    assert.equal(denyLoads, 0);
  }
});
