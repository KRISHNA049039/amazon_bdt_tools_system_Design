import type { Schedule, TriggerRecord, ExecutionRecord } from '@bdp/shared';
import { scheduleRepository } from '../repository.js';

export type OverlapOutcome = 'executed' | 'skipped' | 'queued';

export function evaluateOverlapPolicy(
  schedule: Schedule,
  hasRunningExecution: boolean
): OverlapOutcome {
  if (!hasRunningExecution) return 'executed';

  switch (schedule.overlapPolicy) {
    case 'skip':
      return 'skipped';
    case 'queue':
      return 'queued';
    case 'allow_parallel':
      return 'executed';
    default:
      return 'skipped';
  }
}

export function recordTriggerOutcome(
  scheduleId: string,
  outcome: OverlapOutcome,
  executionRunId: string | null,
  reason: string | null
): TriggerRecord {
  return scheduleRepository.addTriggerRecord(scheduleId, {
    scheduleId,
    firedAt: new Date().toISOString(),
    outcome,
    executionRunId,
    reason,
  });
}
