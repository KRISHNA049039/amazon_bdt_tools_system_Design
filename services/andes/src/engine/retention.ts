import type { RetentionPolicy } from '@bdp/shared';
import { andesRepository } from '../repository.js';

export interface RetentionResult {
  action: 'archive' | 'delete' | 'skipped';
  reason: string;
  recordsAffected: number;
}

export function enforceRetention(nsId: string): RetentionResult {
  const policy = andesRepository.getRetentionPolicy(nsId);

  if (!policy) {
    return { action: 'skipped', reason: 'No retention policy configured', recordsAffected: 0 };
  }

  if (policy.legalHold) {
    return { action: 'skipped', reason: 'Legal hold active', recordsAffected: 0 };
  }

  const cutoffDate = new Date(Date.now() - policy.retentionDays * 24 * 60 * 60 * 1000);

  if (policy.action === 'delete') {
    const count = andesRepository.deleteOldData(nsId, cutoffDate);
    return { action: 'delete', reason: `Deleted data older than ${policy.retentionDays} days`, recordsAffected: count };
  }

  if (policy.action === 'archive') {
    const count = andesRepository.archiveOldData(nsId, cutoffDate);
    return { action: 'archive', reason: `Archived data older than ${policy.retentionDays} days`, recordsAffected: count };
  }

  return { action: 'skipped', reason: 'Unknown action', recordsAffected: 0 };
}

export function evaluateRetentionAction(policy: RetentionPolicy): 'archive' | 'delete' | 'skipped' {
  if (policy.legalHold) return 'skipped';
  return policy.action;
}
