import { createHash } from 'crypto';
import { v4 as uuidv4 } from 'uuid';
import type { AuditLogEntry, ComplianceReport } from '@bdp/shared';
import { edxRepository } from '../repository.js';

export function verifyIntegrity(entry: AuditLogEntry): boolean {
  const { integrityHash, ...rest } = entry;
  const content = JSON.stringify({ ...rest, id: entry.id });
  const computed = createHash('sha256').update(content).digest('hex');
  return computed === integrityHash;
}

export function exportAuditLog(filters?: {
  startTime?: string;
  endTime?: string;
  actor?: string;
  action?: string;
  outcome?: string;
}): string {
  return edxRepository.exportAuditLog(filters);
}

export function generateComplianceReport(
  startTime: string,
  endTime: string
): ComplianceReport {
  const entries = edxRepository.queryAuditLog({ startTime, endTime });
  const policies = edxRepository.getAllPolicies();

  const byPolicyMap = new Map<string, { policyId: string; policyName: string; transferCount: number; deniedCount: number }>();
  const byDatasetMap = new Map<string, { datasetId: string; datasetName: string; transferCount: number }>();

  let totalTransfers = 0;
  let totalDenied = 0;
  let totalFailed = 0;

  for (const entry of entries) {
    if (entry.action === 'transfer') {
      totalTransfers++;
      if (entry.outcome === 'denied') totalDenied++;
      if (entry.outcome === 'failure') totalFailed++;

      // Aggregate by source (as dataset proxy)
      const dsKey = entry.source || 'unknown';
      const existing = byDatasetMap.get(dsKey) || { datasetId: dsKey, datasetName: dsKey, transferCount: 0 };
      existing.transferCount++;
      byDatasetMap.set(dsKey, existing);
    }
  }

  // Aggregate by policy
  for (const policy of policies) {
    byPolicyMap.set(policy.id!, {
      policyId: policy.id!,
      policyName: policy.name,
      transferCount: entries.filter(e => e.action === 'transfer' && e.outcome !== 'denied').length,
      deniedCount: entries.filter(e => e.outcome === 'denied').length,
    });
  }

  return {
    reportId: uuidv4(),
    generatedAt: new Date().toISOString(),
    period: { start: startTime, end: endTime },
    byPolicy: Array.from(byPolicyMap.values()),
    byDataset: Array.from(byDatasetMap.values()),
    totalTransfers,
    totalDenied,
    totalFailed,
  };
}
