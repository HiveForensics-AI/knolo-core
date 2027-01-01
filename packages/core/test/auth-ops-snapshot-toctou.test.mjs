import assert from 'node:assert/strict';
import test from 'node:test';
import { executeKnowledgeAuthorizedOperationV5 } from '../dist/index.js';

test('executeKnowledgeAuthorizedOperationV5 reads request, details, and boundary hooks once (TOCTOU getter defense)', () => {
  let opReads = 0;
  let actorReads = 0;
  let stateRootReads = 0;
  let detailsReads = 0;
  let scopeReads = 0;
  let authorizeHookReads = 0;
  let auditHookReads = 0;

  const details = {};
  Object.defineProperty(details, 'scope', {
    enumerable: true,
    get() {
      scopeReads += 1;
      return scopeReads === 1 ? 'read' : 12345;
    },
  });

  const request = {};
  Object.defineProperty(request, 'operation', {
    enumerable: true,
    get() {
      opReads += 1;
      return opReads === 1 ? 'sync' : 'authority';
    },
  });
  Object.defineProperty(request, 'actor', {
    enumerable: true,
    get() {
      actorReads += 1;
      return actorReads === 1 ? 'host-admin' : '';
    },
  });
  Object.defineProperty(request, 'stateRoot', {
    enumerable: true,
    get() {
      stateRootReads += 1;
      return stateRootReads === 1
        ? `sha256-${'a'.repeat(64)}`
        : `sha256-${'f'.repeat(64)}`;
    },
  });
  Object.defineProperty(request, 'details', {
    enumerable: true,
    get() {
      detailsReads += 1;
      return detailsReads === 1 ? details : { scope: 'forged' };
    },
  });

  const authorized = [];
  const audited = [];
  const boundary = {};
  Object.defineProperty(boundary, 'authorize', {
    enumerable: true,
    get() {
      authorizeHookReads += 1;
      if (authorizeHookReads > 1) {
        return () => true;
      }
      return (req) => {
        authorized.push(req);
        return false;
      };
    },
  });
  Object.defineProperty(boundary, 'audit', {
    enumerable: true,
    get() {
      auditHookReads += 1;
      if (auditHookReads > 1) {
        return () => {};
      }
      return (event) => {
        audited.push(event);
      };
    },
  });

  assert.throws(
    () =>
      executeKnowledgeAuthorizedOperationV5(boundary, request, () => 'mutated'),
    /V5 sync operation authorization denied\./
  );

  assert.equal(opReads, 1);
  assert.equal(actorReads, 1);
  assert.equal(stateRootReads, 1);
  assert.equal(detailsReads, 1);
  assert.equal(scopeReads, 1);
  assert.equal(authorizeHookReads, 1);
  assert.equal(auditHookReads, 1);

  assert.equal(authorized.length, 1);
  assert.deepEqual(authorized[0], {
    operation: 'sync',
    actor: 'host-admin',
    stateRoot: `sha256-${'a'.repeat(64)}`,
    details: { scope: 'read' },
  });
  assert.equal(audited.length, 1);
  assert.deepEqual(audited[0], {
    operation: 'sync',
    actor: 'host-admin',
    stateRoot: `sha256-${'a'.repeat(64)}`,
    details: { scope: 'read' },
    allowed: false,
  });
});

test('executeKnowledgeAuthorizedOperationV5 isolates audit snapshot from mutations inside authorize()', () => {
  const details = { scope: 'read' };
  const request = {
    operation: 'sync',
    actor: 'host-admin',
    details,
  };
  const audited = [];
  const boundary = {
    authorize(authReq) {
      authReq.operation = 'authority';
      authReq.actor = 'tampered-arg';
      authReq.details.scope = 'tampered-arg';
      request.operation = 'authority';
      request.actor = 'tampered-caller';
      details.scope = 'tampered-caller';
      boundary.audit = () => {
        throw new Error('audit hook should not be re-read after authorize');
      };
      return true;
    },
    audit(event) {
      audited.push(event);
    },
  };

  const result = executeKnowledgeAuthorizedOperationV5(
    boundary,
    request,
    () => 'ok'
  );
  assert.equal(result, 'ok');
  assert.equal(audited.length, 1);
  assert.deepEqual(audited[0], {
    operation: 'sync',
    actor: 'host-admin',
    details: { scope: 'read' },
    allowed: true,
  });
});

test('executeKnowledgeAuthorizedOperationV5 enforces plain-object own properties and supports null-prototype and __proto__ keys safely', () => {
  const boundary = {
    authorize: () => true,
    audit: () => {},
  };

  const inheritedRequest = Object.create({
    operation: 'sync',
    actor: 'host-admin',
  });
  assert.throws(
    () =>
      executeKnowledgeAuthorizedOperationV5(
        boundary,
        inheritedRequest,
        () => 'nope'
      ),
    /request is required/
  );

  for (const badRequest of [new Date(), new Map(), ['sync'], null]) {
    assert.throws(
      () =>
        executeKnowledgeAuthorizedOperationV5(
          boundary,
          badRequest,
          () => 'nope'
        ),
      /request is required/
    );
  }

  const inheritedDetails = Object.create({ scope: 'admin' });
  assert.throws(
    () =>
      executeKnowledgeAuthorizedOperationV5(
        boundary,
        {
          operation: 'sync',
          actor: 'host-admin',
          details: inheritedDetails,
        },
        () => 'nope'
      ),
    /details must be a record/
  );

  for (const badDetails of [new Date(), new Map(), ['a']]) {
    assert.throws(
      () =>
        executeKnowledgeAuthorizedOperationV5(
          boundary,
          {
            operation: 'sync',
            actor: 'host-admin',
            details: badDetails,
          },
          () => 'nope'
        ),
      /details must be a record/
    );
  }

  const nullProtoReq = Object.create(null);
  nullProtoReq.operation = 'policy';
  nullProtoReq.actor = 'host-admin';
  nullProtoReq.details = JSON.parse('{"__proto__":"safe"}');

  const audited = [];
  class ClassBoundary {
    constructor() {
      this.calls = 0;
    }
    authorize(req) {
      this.calls += 1;
      return req.actor === 'host-admin';
    }
    audit(event) {
      this.calls += 1;
      audited.push(event);
    }
  }
  const classBoundary = new ClassBoundary();
  const res = executeKnowledgeAuthorizedOperationV5(
    classBoundary,
    nullProtoReq,
    () => 'applied'
  );
  assert.equal(res, 'applied');
  assert.equal(classBoundary.calls, 2);
  assert.equal(audited.length, 1);
  assert.equal(Object.getPrototypeOf(audited[0].details), Object.prototype);
  assert.equal(
    Object.getOwnPropertyDescriptor(audited[0].details, '__proto__')?.value,
    'safe'
  );
});
