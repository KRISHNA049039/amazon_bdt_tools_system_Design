import { describe, it, expect, beforeEach } from 'vitest';
import * as fc from 'fast-check';
import { v4 as uuidv4 } from 'uuid';
import { schemaRegistry, SchemaRegistry } from '@bdp/shared';
import { AndesRepository } from './repository.js';
import { andesRepository } from './repository.js';
import { ingestBatch, ingestStreaming } from './engine/ingestion.js';
import { evaluateRetentionAction } from './engine/retention.js';
import type { RetentionPolicy } from '@bdp/shared';

describe('Andes - Schema and Namespace', () => {
  let repo: AndesRepository;

  beforeEach(() => {
    repo = new AndesRepository();
    andesRepository.clear();
  });

  // Property 11: Schema validation on write
  it('Property 11: Schema validation on write', () => {
    // Feature: business-data-platform, Property 11: Schema validation on write
    fc.assert(
      fc.property(
        fc.string({ minLength: 1, maxLength: 20 }),
        fc.boolean(),
        (name, includeRequired) => {
          andesRepository.clear();
          const ns = andesRepository.createNamespace({ name: `ns-${uuidv4().slice(0,8)}`, description: 'test', owner: 'owner' });
          const schema = {
            type: 'object',
            properties: { name: { type: 'string' }, age: { type: 'number' } },
            required: ['name'],
          };
          andesRepository.registerSchema(ns.id!, schema, 'backward', 'test');

          const validRecord = { name };
          const invalidRecord = includeRequired ? { name } : { age: 42 };

          const validResult = ingestBatch(ns.id!, [validRecord]);
          expect(validResult.acceptedRecords).toBe(1);

          if (!includeRequired) {
            const invalidResult = ingestBatch(ns.id!, [invalidRecord]);
            expect(invalidResult.rejectedRecords).toBe(1);
            expect(invalidResult.deadLetterCount).toBe(1);
          }
        }
      ),
      { numRuns: 100 }
    );
  });

  // Property 12: Schema backward compatibility enforcement
  it('Property 12: Schema backward compatibility enforcement', () => {
    // Feature: business-data-platform, Property 12: Schema backward compatibility enforcement
    fc.assert(
      fc.property(
        fc.boolean(),
        (addRequiredField) => {
          const registry = new SchemaRegistry();
          const v1 = { type: 'object', properties: { name: { type: 'string' } }, required: ['name'] };
          registry.register('compat-test', v1, 'backward');

          if (addRequiredField) {
            // Adding a new required field is NOT backward compatible
            const v2 = { type: 'object', properties: { name: { type: 'string' }, email: { type: 'string' } }, required: ['name', 'email'] };
            expect(() => registry.register('compat-test', v2, 'backward')).toThrow();
          } else {
            // Adding an optional field IS backward compatible
            const v2 = { type: 'object', properties: { name: { type: 'string' }, email: { type: 'string' } }, required: ['name'] };
            const entry = registry.register('compat-test', v2, 'backward');
            expect(entry.version).toBe(2);
          }
        }
      ),
      { numRuns: 100 }
    );
  });

  // Property 13: Schema-versioned read consistency
  it('Property 13: Schema-versioned read consistency', () => {
    // Feature: business-data-platform, Property 13: Schema-versioned read consistency
    fc.assert(
      fc.property(
        fc.string({ minLength: 1, maxLength: 50 }),
        (name) => {
          andesRepository.clear();
          const ns = andesRepository.createNamespace({ name: `ns-${uuidv4().slice(0,8)}`, description: 'test', owner: 'owner' });
          const schema = { type: 'object', properties: { name: { type: 'string' } }, required: ['name'] };
          andesRepository.registerSchema(ns.id!, schema, 'backward', 'test');

          const record = { name };
          andesRepository.storeData(ns.id!, record, 1);

          const data = andesRepository.readData(ns.id!, 1);
          expect(data.length).toBe(1);
          expect(data[0].record.name).toBe(name);
        }
      ),
      { numRuns: 100 }
    );
  });

  // Property 3: Version history preservation (schemas)
  it('Property 3: Version history preservation (schemas)', () => {
    // Feature: business-data-platform, Property 3: Version history preservation
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 5 }),
        (numVersions) => {
          andesRepository.clear();
          const ns = andesRepository.createNamespace({ name: `ns-${uuidv4().slice(0,8)}`, description: 'test', owner: 'owner' });

          for (let i = 0; i < numVersions; i++) {
            const schema = {
              type: 'object',
              properties: { name: { type: 'string' }, [`field${i}`]: { type: 'string' } },
              required: ['name'],
            };
            andesRepository.registerSchema(ns.id!, schema, 'none', 'test');
          }

          const versions = andesRepository.getSchemaVersions(ns.id!);
          expect(versions.length).toBe(numVersions);
          const current = andesRepository.getNamespace(ns.id!);
          expect(current.currentSchemaVersion).toBe(numVersions);
        }
      ),
      { numRuns: 100 }
    );
  });
});

describe('Andes - Ingestion', () => {
  beforeEach(() => {
    andesRepository.clear();
  });

  // Property 16: Batch ingestion count invariant
  it('Property 16: Batch ingestion count invariant', () => {
    // Feature: business-data-platform, Property 16: Batch ingestion count invariant
    fc.assert(
      fc.property(
        fc.array(
          fc.oneof(
            fc.record({ name: fc.string({ minLength: 1 }) }),
            fc.record({ invalid: fc.integer() })
          ),
          { minLength: 1, maxLength: 20 }
        ),
        (records) => {
          andesRepository.clear();
          const ns = andesRepository.createNamespace({ name: `ns-${uuidv4().slice(0,8)}`, description: 'test', owner: 'owner' });
          const schema = { type: 'object', properties: { name: { type: 'string' } }, required: ['name'] };
          andesRepository.registerSchema(ns.id!, schema, 'backward', 'test');

          const result = ingestBatch(ns.id!, records);
          expect(result.totalRecords).toBe(records.length);
          expect(result.acceptedRecords + result.rejectedRecords).toBe(records.length);
          expect(result.deadLetterCount).toBe(result.rejectedRecords);
        }
      ),
      { numRuns: 100 }
    );
  });

  // Property 17: Streaming deduplication
  it('Property 17: Streaming deduplication', () => {
    // Feature: business-data-platform, Property 17: Streaming deduplication
    fc.assert(
      fc.property(
        fc.array(
          fc.record({
            key: fc.stringOf(fc.constantFrom('a', 'b', 'c', 'd', 'e'), { minLength: 1, maxLength: 3 }),
            data: fc.record({ name: fc.string({ minLength: 1 }) }),
          }),
          { minLength: 1, maxLength: 20 }
        ),
        (records) => {
          andesRepository.clear();
          const ns = andesRepository.createNamespace({ name: `ns-${uuidv4().slice(0,8)}`, description: 'test', owner: 'owner' });
          const schema = { type: 'object', properties: { name: { type: 'string' } }, required: ['name'] };
          andesRepository.registerSchema(ns.id!, schema, 'backward', 'test');

          const result = ingestStreaming(ns.id!, records);
          const uniqueKeys = new Set(records.map(r => r.key));
          expect(result.acceptedRecords + result.rejectedRecords + result.deduplicatedCount).toBe(records.length);

          // Stored records should have no duplicate keys
          const stored = andesRepository.readData(ns.id!);
          expect(stored.length).toBeLessThanOrEqual(uniqueKeys.size);
        }
      ),
      { numRuns: 100 }
    );
  });
});

describe('Andes - Retention', () => {
  // Property 14: Retention respects legal hold
  it('Property 14: Retention policy respects legal hold', () => {
    // Feature: business-data-platform, Property 14: Retention policy respects legal hold
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 365 }),
        fc.constantFrom('archive' as const, 'delete' as const),
        (retentionDays, action) => {
          const policy: RetentionPolicy = {
            namespaceId: uuidv4(),
            retentionDays,
            action,
            legalHold: true,
          };
          const result = evaluateRetentionAction(policy);
          expect(result).toBe('skipped');
        }
      ),
      { numRuns: 100 }
    );
  });

  // Property 15: Retention action matches policy
  it('Property 15: Retention action matches policy', () => {
    // Feature: business-data-platform, Property 15: Retention action matches policy
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 365 }),
        fc.constantFrom('archive' as const, 'delete' as const),
        (retentionDays, action) => {
          const policy: RetentionPolicy = {
            namespaceId: uuidv4(),
            retentionDays,
            action,
            legalHold: false,
          };
          const result = evaluateRetentionAction(policy);
          expect(result).toBe(action);
        }
      ),
      { numRuns: 100 }
    );
  });
});
