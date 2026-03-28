import { describe, it, expect, beforeEach } from 'vitest';
import * as fc from 'fast-check';
import { v4 as uuidv4 } from 'uuid';
import { createHash } from 'crypto';
import { eventBus } from '@bdp/shared';
import type { AccessPolicy } from '@bdp/shared';
import { EdxRepository } from './repository.js';
import { edxRepository } from './repository.js';
import { computeChecksum, resumeTransfer, simulateChunkedTransfer } from './engine/transfer.js';
import { evaluatePolicies, isPolicyExpired } from './engine/policy.js';
import { verifyIntegrity, generateComplianceReport } from './engine/audit.js';

describe('EDX - Transfer', () => {
  beforeEach(() => {
    edxRepository.clear();
    eventBus.clear();
  });

  // Property 25: Transfer integrity verification
  it('Property 25: Transfer integrity verification', () => {
    // Feature: business-data-platform, Property 25: Transfer integrity verification
    fc.assert(
      fc.property(
        fc.string({ minLength: 1, maxLength: 1000 }),
        (data) => {
          const sourceChecksum = computeChecksum(data);
          const destChecksum = computeChecksum(data);
          expect(sourceChecksum).toBe(destChecksum);

          // Different data should produce different checksums
          const altChecksum = computeChecksum(data + 'x');
          if (data.length > 0) {
            expect(altChecksum).not.toBe(sourceChecksum);
          }
        }
      ),
      { numRuns: 100 }
    );
  });

  // Property 26: Resumable transfer continuation
  it('Property 26: Resumable transfer continuation', () => {
    // Feature: business-data-platform, Property 26: Resumable transfer continuation
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 100 }),
        (lastChunk) => {
          edxRepository.clear();
          const transfer = edxRepository.createTransfer({
            source: { type: 'internal', system: 'sys', location: '/data', credentials: 'ref' },
            destination: { type: 'external', system: 'ext', location: '/out', credentials: 'ref' },
            format: 'json',
            encryption: { algorithm: 'AES-256-GCM', keyReference: 'key-1' },
            createdBy: 'user',
          });

          edxRepository.updateTransfer(transfer.id!, { lastConfirmedChunk: lastChunk, status: 'failed' });
          const startChunk = resumeTransfer(transfer.id!);
          expect(startChunk).toBe(lastChunk + 1);
        }
      ),
      { numRuns: 100 }
    );
  });

  // Property 4: Execution record completeness on terminal states (transfers)
  it('Property 4: Execution record completeness on terminal states (transfers)', () => {
    // Feature: business-data-platform, Property 4: Execution record completeness on terminal states
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 10000 }),
        fc.integer({ min: 0, max: 10000 }),
        (sizeBytes, durationMs) => {
          edxRepository.clear();
          const transfer = edxRepository.createTransfer({
            source: { type: 'internal', system: 'sys', location: '/data', credentials: 'ref' },
            destination: { type: 'external', system: 'ext', location: '/out', credentials: 'ref' },
            format: 'json',
            encryption: { algorithm: 'AES-256-GCM', keyReference: 'key-1' },
            createdBy: 'user',
          });

          const checksum = computeChecksum('test-data');
          edxRepository.updateTransfer(transfer.id!, {
            status: 'completed',
            checksum,
            metadata: { sizeBytes, durationMs, recordCount: 1, checksum, chunksTransferred: 1 },
          });

          const completed = edxRepository.getTransfer(transfer.id!);
          expect(completed.status).toBe('completed');
          expect(completed.checksum).toBeTruthy();
          expect(completed.metadata).toBeTruthy();
          expect(completed.metadata!.sizeBytes).toBe(sizeBytes);
        }
      ),
      { numRuns: 100 }
    );
  });

  // Property 2: Entity persistence round-trip (policies)
  it('Property 2: Entity persistence round-trip (policies)', () => {
    // Feature: business-data-platform, Property 2: Entity persistence round-trip
    fc.assert(
      fc.property(
        fc.string({ minLength: 1, maxLength: 30 }),
        fc.array(fc.string({ minLength: 1, maxLength: 20 }), { minLength: 1, maxLength: 5 }),
        fc.subarray(['read' as const, 'write' as const, 'transfer' as const], { minLength: 1 }),
        (name, principals, operations) => {
          edxRepository.clear();
          const created = edxRepository.createPolicy({
            name,
            principals,
            operations,
            dataScope: { namespaces: [], datasets: [], classifications: [] },
            expiresAt: null,
          });

          const retrieved = edxRepository.getPolicy(created.id!);
          expect(retrieved.name).toBe(name);
          expect(retrieved.principals).toEqual(principals);
          expect(retrieved.operations).toEqual(operations);
          expect(retrieved.id).toBeTruthy();
          expect(retrieved.createdAt).toBeTruthy();
          expect(retrieved.status).toBe('active');
        }
      ),
      { numRuns: 100 }
    );
  });
});

describe('EDX - Access Policies', () => {
  beforeEach(() => {
    edxRepository.clear();
    eventBus.clear();
  });

  // Property 27: Access policy evaluation with deny-by-default
  it('Property 27: Access policy evaluation with deny-by-default', () => {
    // Feature: business-data-platform, Property 27: Access policy evaluation with deny-by-default
    fc.assert(
      fc.property(
        fc.string({ minLength: 1, maxLength: 20 }),
        fc.boolean(),
        (principal, hasPolicy) => {
          edxRepository.clear();

          if (hasPolicy) {
            edxRepository.createPolicy({
              name: 'allow-policy',
              principals: [principal],
              operations: ['transfer'],
              dataScope: { namespaces: [], datasets: [], classifications: [] },
              expiresAt: null,
            });
          }

          const allowed = evaluatePolicies(principal, 'transfer');

          if (hasPolicy) {
            expect(allowed).toBe(true);
          } else {
            // Deny by default when no policy exists
            expect(allowed).toBe(false);
          }
        }
      ),
      { numRuns: 100 }
    );
  });

  // Property 28: Expired policy blocks access
  it('Property 28: Expired policy blocks access', () => {
    // Feature: business-data-platform, Property 28: Expired policy blocks access
    fc.assert(
      fc.property(
        fc.string({ minLength: 1, maxLength: 20 }),
        (principal) => {
          edxRepository.clear();

          // Create an expired policy
          const pastDate = new Date(Date.now() - 86400000).toISOString();
          edxRepository.createPolicy({
            name: 'expired-policy',
            principals: [principal],
            operations: ['transfer'],
            dataScope: { namespaces: [], datasets: [], classifications: [] },
            expiresAt: pastDate,
          });

          const allowed = evaluatePolicies(principal, 'transfer');
          expect(allowed).toBe(false);
        }
      ),
      { numRuns: 100 }
    );
  });
});

describe('EDX - Audit', () => {
  beforeEach(() => {
    edxRepository.clear();
  });

  // Property 29: Audit log completeness
  it('Property 29: Audit log completeness', () => {
    // Feature: business-data-platform, Property 29: Audit log completeness
    fc.assert(
      fc.property(
        fc.string({ minLength: 1, maxLength: 20 }),
        fc.string({ minLength: 1, maxLength: 20 }),
        fc.constantFrom('success' as const, 'failure' as const, 'denied' as const),
        (actor, action, outcome) => {
          edxRepository.clear();
          const entry = edxRepository.addAuditEntry({
            timestamp: new Date().toISOString(),
            correlationId: uuidv4(),
            actor,
            action,
            source: 'source-sys',
            destination: 'dest-sys',
            outcome,
            details: {},
          });

          expect(entry.id).toBeTruthy();
          expect(entry.timestamp).toBeTruthy();
          expect(entry.actor).toBe(actor);
          expect(entry.action).toBe(action);
          expect(entry.source).toBeTruthy();
          expect(entry.destination).toBeTruthy();
          expect(entry.outcome).toBe(outcome);
          expect(entry.integrityHash).toBeTruthy();
        }
      ),
      { numRuns: 100 }
    );
  });

  // Property 30: Audit query filtering
  it('Property 30: Audit query filtering', () => {
    // Feature: business-data-platform, Property 30: Audit query filtering
    fc.assert(
      fc.property(
        fc.constantFrom('actor-a', 'actor-b', 'actor-c'),
        fc.constantFrom('transfer', 'policy-check', 'access-check'),
        fc.constantFrom('success' as const, 'failure' as const, 'denied' as const),
        (actor, action, outcome) => {
          edxRepository.clear();

          // Add multiple entries
          for (let i = 0; i < 5; i++) {
            edxRepository.addAuditEntry({
              timestamp: new Date().toISOString(),
              correlationId: uuidv4(),
              actor: i % 2 === 0 ? actor : 'other-actor',
              action: i % 2 === 0 ? action : 'other-action',
              source: 'src', destination: 'dst',
              outcome: i % 2 === 0 ? outcome : 'success',
              details: {},
            });
          }

          const filtered = edxRepository.queryAuditLog({ actor });
          for (const entry of filtered) {
            expect(entry.actor).toBe(actor);
          }

          const filteredByAction = edxRepository.queryAuditLog({ action });
          for (const entry of filteredByAction) {
            expect(entry.action).toBe(action);
          }
        }
      ),
      { numRuns: 100 }
    );
  });

  // Property 31: Audit export integrity
  it('Property 31: Audit export integrity', () => {
    // Feature: business-data-platform, Property 31: Audit export integrity
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 10 }),
        (count) => {
          edxRepository.clear();

          for (let i = 0; i < count; i++) {
            edxRepository.addAuditEntry({
              timestamp: new Date().toISOString(),
              correlationId: uuidv4(),
              actor: `actor-${i}`,
              action: 'transfer',
              source: 'src', destination: 'dst',
              outcome: 'success',
              details: {},
            });
          }

          const exported = edxRepository.exportAuditLog();
          const parsed = JSON.parse(exported);
          expect(Array.isArray(parsed)).toBe(true);
          expect(parsed.length).toBe(count);

          // Verify each entry has an integrity hash
          for (const entry of parsed) {
            expect(entry.integrityHash).toBeTruthy();
            expect(typeof entry.integrityHash).toBe('string');
          }
        }
      ),
      { numRuns: 100 }
    );
  });

  // Property 32: Compliance report aggregation correctness
  it('Property 32: Compliance report aggregation correctness', () => {
    // Feature: business-data-platform, Property 32: Compliance report aggregation correctness
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 10 }),
        fc.integer({ min: 0, max: 5 }),
        (successCount, deniedCount) => {
          edxRepository.clear();

          // Create a policy
          edxRepository.createPolicy({
            name: 'test-policy',
            principals: ['user'],
            operations: ['transfer'],
            dataScope: { namespaces: [], datasets: [], classifications: [] },
            expiresAt: null,
          });

          const now = new Date();
          const startTime = new Date(now.getTime() - 86400000).toISOString();
          const endTime = new Date(now.getTime() + 86400000).toISOString();

          for (let i = 0; i < successCount; i++) {
            edxRepository.addAuditEntry({
              timestamp: now.toISOString(),
              correlationId: uuidv4(),
              actor: 'user', action: 'transfer',
              source: 'src', destination: 'dst',
              outcome: 'success', details: {},
            });
          }
          for (let i = 0; i < deniedCount; i++) {
            edxRepository.addAuditEntry({
              timestamp: now.toISOString(),
              correlationId: uuidv4(),
              actor: 'user', action: 'transfer',
              source: 'src', destination: 'dst',
              outcome: 'denied', details: {},
            });
          }

          const report = generateComplianceReport(startTime, endTime);
          expect(report.totalTransfers).toBe(successCount + deniedCount);
          expect(report.totalDenied).toBe(deniedCount);
        }
      ),
      { numRuns: 100 }
    );
  });
});
