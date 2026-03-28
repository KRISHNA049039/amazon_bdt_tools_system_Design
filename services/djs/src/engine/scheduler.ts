import { eventBus } from '@bdp/shared';
import type { Schedule } from '@bdp/shared';
import { scheduleRepository } from '../repository.js';

export function computeNextFireTime(schedule: Schedule): string | null {
  const trigger = schedule.trigger;
  const now = Date.now();

  if (trigger.type === 'interval') {
    const start = new Date(trigger.startTime).getTime();
    if (now < start) return trigger.startTime;
    const elapsed = now - start;
    const intervals = Math.ceil(elapsed / trigger.intervalMs);
    return new Date(start + intervals * trigger.intervalMs).toISOString();
  }

  if (trigger.type === 'cron') {
    // Simplified: return 1 minute from now for cron
    return new Date(now + 60000).toISOString();
  }

  // Event triggers don't have a computed next fire time
  return null;
}

export function isValidCronExpression(expression: string): boolean {
  const parts = expression.trim().split(/\s+/);
  if (parts.length < 5 || parts.length > 6) return false;
  // Basic validation: each part should be a valid cron field
  const patterns = [
    /^(\*|[0-9]|[1-5][0-9])(\/[0-9]+)?$|^(\*|[0-9]|[1-5][0-9])(-([0-9]|[1-5][0-9]))?$/,
    /^(\*|[0-9]|1[0-9]|2[0-3])(\/[0-9]+)?$|^(\*|[0-9]|1[0-9]|2[0-3])(-([0-9]|1[0-9]|2[0-3]))?$/,
    /^(\*|[1-9]|[12][0-9]|3[01])(\/[0-9]+)?$/,
    /^(\*|[1-9]|1[0-2])(\/[0-9]+)?$/,
    /^(\*|[0-7])(\/[0-9]+)?$/,
  ];
  for (let i = 0; i < Math.min(parts.length, 5); i++) {
    if (!patterns[i].test(parts[i]) && parts[i] !== '*') {
      // Allow common cron patterns
      if (!/^[\d*,\-\/]+$/.test(parts[i])) return false;
    }
  }
  return true;
}

export async function fireSchedule(schedule: Schedule): Promise<void> {
  await eventBus.publish('schedule.triggered', 'djs', {
    scheduleId: schedule.id,
    jobId: schedule.jobId,
    firedAt: new Date().toISOString(),
  });
}
