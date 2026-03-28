import { v4 as uuidv4 } from 'uuid';
import type { TransferRequest, AccessPolicy, AuditLogEntry } from '@bdp/shared';
import { NotFoundError } from '@bdp/shared';
import { createHash } from 'crypto';

export class EdxRepository {
  private transfers: Map<string, TransferRequest> = new Map();
  private policies: Map<string, AccessPolicy> = new Map();
  private auditLog: AuditLogEntry[] = [];

  createTransfer(input: Omit<TransferRequest, 'id' | 'createdAt' | 'status'>): TransferRequest {
    const id = uuidv4();
    const transfer: TransferRequest = {
      id,
      ...input,
      status: 'pending',
      resumable: input.resumable ?? true,
      lastConfirmedChunk: null,
      checksum: null,
      metadata: null,
      createdAt: new Date().toISOString(),
      correlationId: input.correlationId || uuidv4(),
    };
    this.transfers.set(id, transfer);
    return transfer;
  }

  getTransfer(id: string): TransferRequest {
    const t = this.transfers.get(id);
    if (!t) throw new NotFoundError(`Transfer not found: ${id}`);
    return t;
  }

  updateTransfer(id: string, updates: Partial<TransferRequest>): TransferRequest {
    const existing = this.getTransfer(id);
    const updated = { ...existing, ...updates };
    this.transfers.set(id, updated);
    return updated;
  }

  createPolicy(input: Omit<AccessPolicy, 'id' | 'createdAt' | 'status'>): AccessPolicy {
    const id = uuidv4();
    const policy: AccessPolicy = {
      id,
      ...input,
      status: 'active',
      createdAt: new Date().toISOString(),
    };
    this.policies.set(id, policy);
    return policy;
  }

  getPolicy(id: string): AccessPolicy {
    const p = this.policies.get(id);
    if (!p) throw new NotFoundError(`Policy not found: ${id}`);
    return p;
  }

  updatePolicy(id: string, updates: Partial<AccessPolicy>): AccessPolicy {
    const existing = this.getPolicy(id);
    const updated = { ...existing, ...updates };
    this.policies.set(id, updated);
    return updated;
  }

  deletePolicy(id: string): void {
    this.getPolicy(id);
    this.policies.delete(id);
  }

  getAllPolicies(): AccessPolicy[] {
    return Array.from(this.policies.values());
  }

  addAuditEntry(entry: Omit<AuditLogEntry, 'id' | 'integrityHash'>): AuditLogEntry {
    const id = uuidv4();
    const content = JSON.stringify({ ...entry, id });
    const integrityHash = createHash('sha256').update(content).digest('hex');
    const full: AuditLogEntry = { ...entry, id, integrityHash };
    this.auditLog.push(full);
    return full;
  }

  queryAuditLog(filters?: {
    startTime?: string;
    endTime?: string;
    actor?: string;
    action?: string;
    outcome?: string;
  }): AuditLogEntry[] {
    let results = [...this.auditLog];
    if (filters) {
      if (filters.startTime) results = results.filter(e => e.timestamp >= filters.startTime!);
      if (filters.endTime) results = results.filter(e => e.timestamp <= filters.endTime!);
      if (filters.actor) results = results.filter(e => e.actor === filters.actor);
      if (filters.action) results = results.filter(e => e.action === filters.action);
      if (filters.outcome) results = results.filter(e => e.outcome === filters.outcome);
    }
    return results;
  }

  exportAuditLog(filters?: Parameters<typeof this.queryAuditLog>[0]): string {
    const entries = this.queryAuditLog(filters);
    return JSON.stringify(entries, null, 2);
  }

  clear(): void {
    this.transfers.clear();
    this.policies.clear();
    this.auditLog = [];
  }
}

export const edxRepository = new EdxRepository();
