import { describe, it, expect, beforeEach } from 'vitest';
import * as fc from 'fast-check';
import { v4 as uuidv4 } from 'uuid';
import type { Schedule } from '@bdp/shared';
import { ScheduleRepository } from './repository.js';
import { evaluateOverlapPolicy } from './engine/overlap.js';
import { isValidCronExpression, computeNextFireTime } from './engine/scheduler.js';

describe('DJS - Schedule Management', () => {
  let repo: ScheduleRepository;

  beforeEach(() => {
    repo = new ScheduleRepository();
  });

  // Property 8: Schedule trigger type acceptance
  it('Property 8: Schedule trigger type acceptance', () => {
    // Feature: business-data-platform, Property 8: Schedule trigger type acceptance
    fc.assert(
      fc.property(
        fc.oneof(
          fc.record({
            type: fc.constant('cron' as const),
            expression: fc.constantFrom('0 * * * *', '*/5 * * * *', '0 0 * * *'),
            timezone: fc.constant('UTC'),
          }),
          fc.record({
            type: fc.constant('interval' as const),
            intervalMs: fc.integer({ min: 1000, max: 86400000 }),
            startTime: fc.constant(new Date().toISOString()),
          }),
          fc.record({
            type: fc.constant('event' as const),
            eventType: fc.string({ minLength: 1, maxLength: 50 }),
            filter: fc.constant({}),
          })
        ),
        fc.constantFrom('skip' as const, 'queue' as const, 'allow_parallel' as const),
        (trigger, overlapPolicy) => {
          const schedule = repo.createSchedule({
            jobId: uuidv4(),
            trigger,
            overlapPolicy,
          });
          expect(schedule.id).toBeTruthy();
          expect(schedule.trigger).toEqual(trigger);
          expect(schedule.status).toBe('active');
        }
      ),
      { numRuns: 100 }
    );
  });

  it('should reject invalid cron expressions', () => {
    expect(isValidCronExpression('invalid')).toBe(false);
    expect(isValidCronExpression('')).toBe(false);
  });

  it('should accept valid cron expressions', () => {
    expect(isValidCronExpression('0 * * * *')).toBe(true);
    expect(isValidCronExpression('*/5 * * * *')).toBe(true);
  });

  // Property 9: Schedule pause preserves configuration
  it('Property 9: Schedule pause preserves configuration', () => {
    // Feature: business-data-platform, Property 9: Schedule pause preserves configuration
    fc.assert(
      fc.property(
        fc.constantFrom('skip' as const, 'queue' as const, 'allow_parallel' as const),
        (overlapPolicy) => {
          const schedule = repo.createSchedule({
            jobId: uuidv4(),
            trigger: { type: 'interval', intervalMs: 60000, startTime: new Date().toISOString() },
            overlapPolicy,
          });

          const paused = repo.pauseSchedule(schedule.id!);
          expect(paused.status).toBe('paused');
          expect(paused.trigger).toEqual(schedule.trigger);
          expect(paused.overlapPolicy).toBe(overlapPolicy);
          expect(paused.jobId).toBe(schedule.jobId);

          const resumed = repo.resumeSchedule(schedule.id!);
          expect(resumed.status).toBe('active');
          expect(resumed.nextFireTime).toBeTruthy();
          expect(new Date(resumed.nextFireTime!).getTime()).toBeGreaterThan(Date.now() - 1000);
        }
      ),
      { numRuns: 100 }
    );
  });

  // Property 2: Entity persistence round-trip (schedules)
  it('Property 2: Entity persistence round-trip (schedules)', () => {
    // Feature: business-data-platform, Property 2: Entity persistence round-trip
    fc.assert(
      fc.property(
        fc.constantFrom('skip' as const, 'queue' as const, 'allow_parallel' as const),
        fc.integer({ min: 1000, max: 86400000 }),
        (overlapPolicy, intervalMs) => {
          const jobId = uuidv4();
          const trigger = { type: 'interval' as const, intervalMs, startTime: new Date().toISOString() };
          const schedule = repo.createSchedule({ jobId, trigger, overlapPolicy });

          const retrieved = repo.getSchedule(schedule.id!);
          expect(retrieved.jobId).toBe(jobId);
          expect(retrieved.trigger).toEqual(trigger);
          expect(retrieved.overlapPolicy).toBe(overlapPolicy);
          expect(retrieved.id).toBeTruthy();
          expect(retrieved.createdAt).toBeTruthy();
        }
      ),
      { numRuns: 100 }
    );
  });
});

describe('DJS - Overlap Policy', () => {
  // Property 10: Overlap policy enforcement
  it('Property 10: Overlap policy enforcement', () => {
    // Feature: business-data-platform, Property 10: Overlap policy enforcement
    fc.assert(
      fc.property(
        fc.constantFrom('skip' as const, 'queue' as const, 'allow_parallel' as const),
        fc.boolean(),
        (policy, hasRunning) => {
          const schedule: Schedule = {
            id: uuidv4(),
            jobId: uuidv4(),
            trigger: { type: 'interval', intervalMs: 60000, startTime: new Date().toISOString() },
            overlapPolicy: policy,
            status: 'active',
          };

          const outcome = evaluateOverlapPolicy(schedule, hasRunning);

          if (!hasRunning) {
            expect(outcome).toBe('executed');
          } else {
            switch (policy) {
              case 'skip':
                expect(outcome).toBe('skipped');
                break;
              case 'queue':
                expect(outcome).toBe('queued');
                break;
              case 'allow_parallel':
                expect(outcome).toBe('executed');
                break;
            }
          }
        }
      ),
      { numRuns: 100 }
    );
  });
});
