import { describe, it, expect, beforeEach } from 'vitest';
import * as fc from 'fast-check';
import { v4 as uuidv4 } from 'uuid';
import {
  AuthService, SchemaRegistry, EventBus, Logger,
  serialize, deserialize, deserializeWithVersion, validateAgainstSchema,
  ValidationError, AuthenticationError, AuthorizationError,
  NotFoundError, ConflictError, PlatformError,
  schemaRegistry,
} from './index.js';
import type { Permission, AuthToken, RetryPolicy } from './index.js';

// ============ Auth Service Tests (Tasks 1.5, 1.6, 1.7) ============

describe('AuthService', () => {
  let auth: AuthService;

  beforeEach(() => {
    auth = new AuthService();
    auth.createRole('admin', [{ resource: '*', actions: ['read', 'write', 'execute'] }]);
    auth.createRole('reader', [{ resource: 'datasets:*', actions: ['read'] }]);
  });

  it('should issue tokens with required claims', () => {
    const token = auth.issueToken('user-1', ['admin']);
    expect(token.tokenId).toBeTruthy();
    expect(token.subject).toBe('user-1');
    expect(token.roles).toContain('admin');
    expect(token.issuedAt).toBeTruthy();
    expect(token.expiresAt).toBeTruthy();
    expect(new Date(token.expiresAt) > new Date(token.issuedAt)).toBe(true);
  });

  it('should validate tokens', () => {
    const token = auth.issueToken('user-1', ['admin']);
    const validated = auth.validateToken(token.tokenId);
    expect(validated.subject).toBe('user-1');
  });

  it('should reject expired tokens', () => {
    const token = auth.issueToken('user-1', ['admin'], -1000);
    expect(() => auth.validateToken(token.tokenId)).toThrow(AuthenticationError);
  });

  it('should reject revoked tokens', () => {
    const token = auth.issueToken('user-1', ['admin']);
    auth.revokeToken(token.tokenId);
    expect(() => auth.validateToken(token.tokenId)).toThrow(AuthenticationError);
  });

  it('should check permissions correctly', () => {
    const token = auth.issueToken('user-1', ['admin']);
    expect(auth.checkPermission(token, 'jobs:123', 'read')).toBe(true);
    expect(auth.checkPermission(token, 'jobs:123', 'write')).toBe(true);
  });

  it('should deny permissions for reader role on write', () => {
    const token = auth.issueToken('user-1', ['reader']);
    expect(auth.checkPermission(token, 'datasets:123', 'read')).toBe(true);
    expect(auth.checkPermission(token, 'datasets:123', 'write')).toBe(false);
  });

  // Property 35: Token issuance contains required claims
  it('Property 35: Token issuance contains required claims', () => {
    // Feature: business-data-platform, Property 35: Token issuance contains required claims
    fc.assert(
      fc.property(
        fc.string({ minLength: 1, maxLength: 50 }),
        fc.subarray(['admin', 'reader'], { minLength: 1 }),
        fc.integer({ min: 1000, max: 86400000 }),
        (subject, roles, expiryMs) => {
          const token = auth.issueToken(subject, roles, expiryMs);
          expect(token.tokenId).toBeTruthy();
          expect(token.subject).toBe(subject);
          expect(token.roles.length).toBeGreaterThan(0);
          expect(token.issuedAt).toBeTruthy();
          expect(token.expiresAt).toBeTruthy();
          expect(new Date(token.expiresAt).getTime()).toBeGreaterThan(new Date(token.issuedAt).getTime());
          expect(token.revoked).toBe(false);
        }
      ),
      { numRuns: 100 }
    );
  });

  // Property 36: Token-based authorization enforcement
  it('Property 36: Token-based authorization enforcement', () => {
    // Feature: business-data-platform, Property 36: Token-based authorization enforcement
    fc.assert(
      fc.property(
        fc.string({ minLength: 1, maxLength: 50 }),
        fc.boolean(),
        fc.boolean(),
        (subject, shouldExpire, shouldRevoke) => {
          const expiryMs = shouldExpire ? -1000 : 3600000;
          const token = auth.issueToken(subject, ['admin'], expiryMs);
          if (shouldRevoke) auth.revokeToken(token.tokenId);

          if (shouldExpire || shouldRevoke) {
            expect(() => auth.validateToken(token.tokenId)).toThrow();
          } else {
            const validated = auth.validateToken(token.tokenId);
            expect(auth.checkPermission(validated, 'any:resource', 'read')).toBe(true);
          }
        }
      ),
      { numRuns: 100 }
    );
  });
});

// ============ Schema Registry Tests (Task 1.8) ============

describe('SchemaRegistry', () => {
  let registry: SchemaRegistry;

  beforeEach(() => {
    registry = new SchemaRegistry();
  });

  it('should register and retrieve schemas', () => {
    const schema = { type: 'object', properties: { name: { type: 'string' } }, required: ['name'] };
    const entry = registry.register('test-ns', schema);
    expect(entry.version).toBe(1);
    expect(entry.namespace).toBe('test-ns');

    const retrieved = registry.get('test-ns', 1);
    expect(retrieved.definition).toEqual(schema);
  });

  it('should reject backward-incompatible changes', () => {
    const v1 = { type: 'object', properties: { name: { type: 'string' } }, required: ['name'] };
    registry.register('test-ns', v1, 'backward');

    const v2 = { type: 'object', properties: { name: { type: 'string' }, age: { type: 'number' } }, required: ['name', 'age'] };
    expect(() => registry.register('test-ns', v2, 'backward')).toThrow();
  });

  it('should accept backward-compatible changes', () => {
    const v1 = { type: 'object', properties: { name: { type: 'string' } }, required: ['name'] };
    registry.register('test-ns', v1, 'backward');

    const v2 = { type: 'object', properties: { name: { type: 'string' }, age: { type: 'number' } }, required: ['name'] };
    const entry = registry.register('test-ns', v2, 'backward');
    expect(entry.version).toBe(2);
  });
});

// ============ Serialization Tests (Tasks 1.9, 1.10, 1.11) ============

describe('Serialization', () => {
  beforeEach(() => {
    schemaRegistry.clear();
  });

  // Property 33: Serialization round-trip
  it('Property 33: Serialization round-trip', () => {
    // Feature: business-data-platform, Property 33: Serialization round-trip
    const schema = { type: 'object', properties: { name: { type: 'string' }, value: { type: 'number' } }, required: ['name'] };
    schemaRegistry.register('ser-ns', schema);

    fc.assert(
      fc.property(
        fc.record({ name: fc.string({ minLength: 1 }), value: fc.double({ min: -1000, max: 1000, noNaN: true }) }),
        (data) => {
          const serialized = serialize(data, 'ser-ns');
          const deserialized = deserialize(serialized);
          expect(deserialized.name).toBe(data.name);
          expect(deserialized.value).toBe(data.value);
        }
      ),
      { numRuns: 100 }
    );
  });

  it('should reject malformed payloads', () => {
    const schema = { type: 'object', properties: { name: { type: 'string' } }, required: ['name'] };
    schemaRegistry.register('mal-ns', schema);

    expect(() => deserialize({
      format: 'json',
      schemaNamespace: 'mal-ns',
      schemaVersion: 1,
      data: 'not-json{{{',
    })).toThrow();
  });

  // Property 34: Schema version compatibility transformation
  it('Property 34: Schema version compatibility transformation', () => {
    // Feature: business-data-platform, Property 34: Schema version compatibility transformation
    const v1 = { type: 'object', properties: { name: { type: 'string' } }, required: ['name'] };
    const v2 = { type: 'object', properties: { name: { type: 'string' }, age: { type: 'number', default: 0 } }, required: ['name'] };
    schemaRegistry.register('compat-ns', v1, 'backward');
    schemaRegistry.register('compat-ns', v2, 'backward');

    fc.assert(
      fc.property(
        fc.string({ minLength: 1 }),
        (name) => {
          const payload = serialize({ name }, 'compat-ns', 1);
          const result = deserializeWithVersion(payload, 2);
          expect(result.name).toBe(name);
          expect(result.age).toBe(0); // default value applied
        }
      ),
      { numRuns: 100 }
    );
  });
});

// ============ Event Bus Tests (Task 1.4) ============

describe('EventBus', () => {
  let bus: EventBus;

  beforeEach(() => {
    bus = new EventBus();
  });

  it('should publish and subscribe to events', async () => {
    const received: any[] = [];
    bus.subscribe('test.event', (event) => { received.push(event); });

    await bus.publish('test.event', 'test', { data: 'hello' });
    expect(received).toHaveLength(1);
    expect(received[0].payload.data).toBe('hello');
  });

  it('should propagate correlation IDs', async () => {
    const corrId = uuidv4();
    const received: any[] = [];
    bus.subscribe('test.event', (event) => { received.push(event); });

    await bus.publish('test.event', 'test', {}, corrId);
    expect(received[0].correlationId).toBe(corrId);
  });

  it('should support unsubscribe', async () => {
    const received: any[] = [];
    const unsub = bus.subscribe('test.event', (event) => { received.push(event); });
    unsub();

    await bus.publish('test.event', 'test', {});
    expect(received).toHaveLength(0);
  });
});

// ============ Logger Tests (Task 1.12, 1.13) ============

describe('Logger', () => {
  // Property 37: Structured log correlation
  it('Property 37: Structured log correlation', () => {
    // Feature: business-data-platform, Property 37: Structured log correlation
    fc.assert(
      fc.property(
        fc.string({ minLength: 1, maxLength: 20 }),
        fc.string({ minLength: 1, maxLength: 100 }),
        fc.uuid(),
        (service, message, correlationId) => {
          const logger = new Logger(service);
          const entry = logger.info(message, correlationId);
          expect(entry.correlationId).toBe(correlationId);
          expect(entry.correlationId.length).toBeGreaterThan(0);
          expect(entry.service).toBe(service);
          expect(entry.timestamp).toBeTruthy();

          // All entries with same correlationId should share it
          logger.warn('another', correlationId);
          const entries = logger.getEntries(correlationId);
          expect(entries.length).toBe(2);
          for (const e of entries) {
            expect(e.correlationId).toBe(correlationId);
          }
        }
      ),
      { numRuns: 100 }
    );
  });
});

// ============ Error Framework Tests (Task 1.3) ============

describe('Error Framework', () => {
  it('should format error responses correctly', () => {
    const err = new ValidationError('Bad input', 'corr-123', [
      { field: 'name', constraint: 'required', message: 'Name is required' },
    ]);
    const response = err.toErrorResponse();
    expect(response.error.code).toBe('VALIDATION_ERROR');
    expect(response.error.details).toHaveLength(1);
    expect(response.error.correlationId).toBe('corr-123');
  });

  it('should have correct status codes', () => {
    expect(new ValidationError('').statusCode).toBe(400);
    expect(new AuthenticationError('').statusCode).toBe(401);
    expect(new AuthorizationError('').statusCode).toBe(403);
    expect(new NotFoundError('').statusCode).toBe(404);
    expect(new ConflictError('').statusCode).toBe(409);
  });
});
