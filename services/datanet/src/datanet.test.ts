import { describe, it, expect, beforeEach } from 'vitest';
import * as fc from 'fast-check';
import { v4 as uuidv4 } from 'uuid';
import { ValidationError, NotFoundError, EventBus, eventBus } from '@bdp/shared';
import type { CreateJobDefinition, RetryPolicy } from '@bdp/shared';
import { JobRepository } from './repository.js';
import { jobRepository } from './repository.js';
import { JobExecutor } from './engine/executor.js';
import { RetryEngine, computeDelay, isRetryableError } from './engine/retry.js';

const validJobInput = (): CreateJobDefinition => ({
  name: 'test-job',
  type: 'batch',
  source: { type: 's3', location: 's3://bucket/input' },
  destination: { type: 's3', location: 's3://bucket/output' },
  transformationRules: [{ field: 'name', operation: 'uppercase' }],
  retryPolicy: { maxRetries: 3, backoffStrategy: 'exponential', baseDelayMs: 1000, maxDelayMs: 30000, retryableErrors: ['TIMEOUT'] },
});

// Generators
const jobTypeArb = fc.constantFrom('batch' as const, 'streaming' as const, 'transform' as const);
const jobInputArb = fc.record({
  name: fc.string({ minLength: 1, maxLength: 100 }),
  type: jobTypeArb,
  source: fc.record({ type: fc.string({ minLength: 1 }), location: fc.string({ minLength: 1 }) }),
  destination: fc.record({ type: fc.string({ minLength: 1 }), location: fc.string({ minLength: 1 }) }),
  transformationRules: fc.array(fc.record({ field: fc.string({ minLength: 1 }), operation: fc.string({ minLength: 1 }) }), { minLength: 0, maxLength: 5 }),
  retryPolicy: fc.record({
    maxRetries: fc.integer({ min: 0, max: 10 }),
    backoffStrategy: fc.constantFrom('fixed' as const, 'exponential' as const, 'linear' as const),
    baseDelayMs: fc.integer({ min: 100, max: 10000 }),
    maxDelayMs: fc.integer({ min: 1000, max: 60000 }),
    retryableErrors: fc.array(fc.string({ minLength: 1 }), { minLength: 0, maxLength: 3 }),
  }),
});

describe('DataNet - Job Repository', () => {
  let repo: JobRepository;

  beforeEach(() => {
    repo = new JobRepository();
  });

  // Property 1: Job definition validation
  it('Property 1: Job definition validation', () => {
    // Feature: business-data-platform, Property 1: Job definition validation
    fc.assert(
      fc.property(jobInputArb, (input) => {
        const job = repo.createJob(input as CreateJobDefinition, 'test-user');
        expect(job.id).toBeTruthy();
        expect(job.name).toBe(input.name);
        expect(job.type).toBe(input.type);
        expect(job.version).toBe(1);
      }),
      { numRuns: 100 }
    );
  });

  // Property 2: Entity persistence round-trip (jobs)
  it('Property 2: Entity persistence round-trip (jobs)', () => {
    // Feature: business-data-platform, Property 2: Entity persistence round-trip
    fc.assert(
      fc.property(jobInputArb, (input) => {
        const created = repo.createJob(input as CreateJobDefinition, 'test-user');
        const retrieved = repo.getJob(created.id!);
        expect(retrieved.name).toBe(input.name);
        expect(retrieved.type).toBe(input.type);
        expect(retrieved.source).toEqual(input.source);
        expect(retrieved.destination).toEqual(input.destination);
        expect(retrieved.id).toBeTruthy();
        expect(retrieved.createdAt).toBeTruthy();
      }),
      { numRuns: 100 }
    );
  });

  // Property 3: Version history preservation (jobs)
  it('Property 3: Version history preservation (jobs)', () => {
    // Feature: business-data-platform, Property 3: Version history preservation
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 10 }),
        (numUpdates) => {
          const job = repo.createJob(validJobInput(), 'test-user');
          for (let i = 0; i < numUpdates; i++) {
            repo.updateJob(job.id!, { name: `updated-${i}` });
          }
          const versions = repo.getJobVersions(job.id!);
          expect(versions.length).toBe(numUpdates + 1);
          const current = repo.getJob(job.id!);
          expect(current.version).toBe(numUpdates + 1);
        }
      ),
      { numRuns: 100 }
    );
  });
});

describe('DataNet - Execution', () => {
  let repo: JobRepository;
  let executor: JobExecutor;

  beforeEach(() => {
    repo = new JobRepository();
    executor = new JobExecutor();
    jobRepository.clear();
    eventBus.clear();
  });

  // Property 5: Execution submission produces unique run ID
  it('Property 5: Execution submission produces unique run ID', () => {
    // Feature: business-data-platform, Property 5: Execution submission produces unique run ID
    fc.assert(
      fc.property(
        fc.integer({ min: 2, max: 20 }),
        (count) => {
          jobRepository.clear();
          const job = jobRepository.createJob(validJobInput(), 'test-user');
          const runIds = new Set<string>();

          for (let i = 0; i < count; i++) {
            const exec = jobRepository.createExecution(job.id!, 1, uuidv4());
            expect(runIds.has(exec.runId)).toBe(false);
            runIds.add(exec.runId);
          }
          expect(runIds.size).toBe(count);
        }
      ),
      { numRuns: 100 }
    );
  });

  // Property 4: Execution record completeness on terminal states
  it('Property 4: Execution record completeness on terminal states', () => {
    // Feature: business-data-platform, Property 4: Execution record completeness on terminal states
    fc.assert(
      fc.property(
        fc.constantFrom('succeeded', 'failed'),
        fc.integer({ min: 0, max: 1000 }),
        fc.integer({ min: 0, max: 1000 }),
        (status, processed, failed) => {
          jobRepository.clear();
          const job = jobRepository.createJob(validJobInput(), 'test-user');
          const exec = jobRepository.createExecution(job.id!, 1, uuidv4());

          const metrics = { recordsProcessed: processed, recordsFailed: failed, bytesRead: 100, bytesWritten: 50 };
          const now = new Date().toISOString();

          jobRepository.updateExecution(exec.runId, {
            status: status as any,
            completedAt: now,
            metrics,
          });

          const updated = jobRepository.getExecution(exec.runId);
          expect(updated.status).toBe(status);
          expect(updated.completedAt).toBeTruthy();
          expect(updated.startedAt).toBeTruthy();
          expect(updated.metrics.recordsProcessed).toBe(processed);
        }
      ),
      { numRuns: 100 }
    );
  });
});

describe('DataNet - Retry', () => {
  // Property 6: Retry policy adherence
  it('Property 6: Retry policy adherence', () => {
    // Feature: business-data-platform, Property 6: Retry policy adherence
    const retryEngine = new RetryEngine();

    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 10 }),
        fc.constantFrom('fixed' as const, 'exponential' as const, 'linear' as const),
        fc.integer({ min: 100, max: 5000 }),
        fc.integer({ min: 5000, max: 60000 }),
        (maxRetries, strategy, baseDelay, maxDelay) => {
          const policy: RetryPolicy = {
            maxRetries,
            backoffStrategy: strategy,
            baseDelayMs: baseDelay,
            maxDelayMs: maxDelay,
            retryableErrors: ['TIMEOUT'],
          };

          const result = retryEngine.simulateRetryLoop(policy, 'TIMEOUT', true);
          expect(result.totalRetries).toBe(maxRetries);
          expect(result.finalStatus).toBe('failed');
          expect(result.delays.length).toBe(maxRetries);

          // All delays should be <= maxDelayMs
          for (const delay of result.delays) {
            expect(delay).toBeLessThanOrEqual(maxDelay);
          }
        }
      ),
      { numRuns: 100 }
    );
  });

  // Property 7: Checkpoint-based retry resumption
  it('Property 7: Checkpoint-based retry resumption', async () => {
    // Feature: business-data-platform, Property 7: Checkpoint-based retry resumption
    const retryEngine = new RetryEngine();

    await fc.assert(
      fc.asyncProperty(
        fc.string({ minLength: 1, maxLength: 50 }),
        fc.string({ minLength: 1, maxLength: 50 }),
        async (offset, partition) => {
          jobRepository.clear();
          eventBus.clear();
          const job = jobRepository.createJob(validJobInput(), 'test-user');
          const exec = jobRepository.createExecution(job.id!, 1, uuidv4());

          const checkpoint = { offset, partition, timestamp: new Date().toISOString(), metadata: {} };
          jobRepository.updateExecution(exec.runId, {
            status: 'failed',
            checkpoint,
            error: { code: 'TIMEOUT', message: 'timed out' },
          });

          const retried = await retryEngine.retryExecution(exec.runId, job.retryPolicy, 'TIMEOUT');
          expect(retried).not.toBeNull();
          if (retried) {
            const retriedExec = jobRepository.getExecution(retried.runId);
            expect(retriedExec.checkpoint?.offset).toBe(offset);
          }
        }
      ),
      { numRuns: 100 }
    );
  });
});
