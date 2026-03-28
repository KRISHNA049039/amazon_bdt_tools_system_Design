import { v4 as uuidv4 } from 'uuid';
import type { Namespace, SchemaVersion, RetentionPolicy, DeadLetterEntry } from '@bdp/shared';
import { NotFoundError, ConflictError } from '@bdp/shared';

export class AndesRepository {
  private namespaces: Map<string, Namespace> = new Map();
  private schemas: Map<string, SchemaVersion[]> = new Map();
  private retentionPolicies: Map<string, RetentionPolicy> = new Map();
  private deadLetterEntries: Map<string, DeadLetterEntry[]> = new Map();
  private dataStore: Map<string, Array<{ record: Record<string, unknown>; schemaVersion: number; id: string }>> = new Map();

  createNamespace(input: { name: string; description: string; owner: string }): Namespace {
    // Check uniqueness
    for (const ns of this.namespaces.values()) {
      if (ns.name === input.name) throw new ConflictError(`Namespace '${input.name}' already exists`);
    }
    const id = uuidv4();
    const ns: Namespace = {
      id,
      name: input.name,
      description: input.description,
      currentSchemaVersion: 0,
      retentionPolicy: null,
      createdAt: new Date().toISOString(),
      owner: input.owner,
    };
    this.namespaces.set(id, ns);
    this.schemas.set(id, []);
    this.deadLetterEntries.set(id, []);
    this.dataStore.set(id, []);
    return ns;
  }

  getNamespace(id: string): Namespace {
    const ns = this.namespaces.get(id);
    if (!ns) throw new NotFoundError(`Namespace not found: ${id}`);
    return ns;
  }

  registerSchema(nsId: string, schema: Record<string, unknown>, compatibilityMode: SchemaVersion['compatibilityMode'], createdBy: string): SchemaVersion {
    const ns = this.getNamespace(nsId);
    const versions = this.schemas.get(nsId) || [];
    const nextVersion = versions.length + 1;

    const sv: SchemaVersion = {
      namespaceId: nsId,
      version: nextVersion,
      schema,
      compatibilityMode,
      createdAt: new Date().toISOString(),
      createdBy,
    };
    versions.push(sv);
    this.schemas.set(nsId, versions);
    this.namespaces.set(nsId, { ...ns, currentSchemaVersion: nextVersion });
    return sv;
  }

  getSchemaVersion(nsId: string, version: number): SchemaVersion {
    const versions = this.schemas.get(nsId) || [];
    const sv = versions.find(v => v.version === version);
    if (!sv) throw new NotFoundError(`Schema version ${version} not found`);
    return sv;
  }

  getSchemaVersions(nsId: string): SchemaVersion[] {
    this.getNamespace(nsId);
    return this.schemas.get(nsId) || [];
  }

  getLatestSchema(nsId: string): SchemaVersion | null {
    const versions = this.schemas.get(nsId) || [];
    return versions.length > 0 ? versions[versions.length - 1] : null;
  }

  setRetentionPolicy(nsId: string, policy: Omit<RetentionPolicy, 'namespaceId' | 'appliedAt' | 'modifiedAt'>): RetentionPolicy {
    this.getNamespace(nsId);
    const now = new Date().toISOString();
    const existing = this.retentionPolicies.get(nsId);
    const rp: RetentionPolicy = {
      namespaceId: nsId,
      retentionDays: policy.retentionDays,
      action: policy.action,
      legalHold: policy.legalHold,
      appliedAt: existing?.appliedAt || now,
      modifiedAt: now,
    };
    this.retentionPolicies.set(nsId, rp);
    return rp;
  }

  getRetentionPolicy(nsId: string): RetentionPolicy | null {
    return this.retentionPolicies.get(nsId) || null;
  }

  addDeadLetterEntry(nsId: string, entry: Omit<DeadLetterEntry, 'id' | 'receivedAt'>): DeadLetterEntry {
    const full: DeadLetterEntry = {
      id: uuidv4(),
      ...entry,
      receivedAt: new Date().toISOString(),
    };
    const entries = this.deadLetterEntries.get(nsId) || [];
    entries.push(full);
    this.deadLetterEntries.set(nsId, entries);
    return full;
  }

  getDeadLetterEntries(nsId: string): DeadLetterEntry[] {
    return this.deadLetterEntries.get(nsId) || [];
  }

  storeData(nsId: string, record: Record<string, unknown>, schemaVersion: number): string {
    const id = uuidv4();
    const store = this.dataStore.get(nsId) || [];
    store.push({ record, schemaVersion, id });
    this.dataStore.set(nsId, store);
    return id;
  }

  readData(nsId: string, schemaVersion?: number): Array<{ record: Record<string, unknown>; schemaVersion: number; id: string }> {
    const store = this.dataStore.get(nsId) || [];
    if (schemaVersion !== undefined) {
      return store.filter(d => d.schemaVersion === schemaVersion);
    }
    return store;
  }

  deleteOldData(nsId: string, beforeDate: Date): number {
    // In a real system, records would have timestamps
    // For now, this is a placeholder
    return 0;
  }

  archiveOldData(nsId: string, beforeDate: Date): number {
    return 0;
  }

  clear(): void {
    this.namespaces.clear();
    this.schemas.clear();
    this.retentionPolicies.clear();
    this.deadLetterEntries.clear();
    this.dataStore.clear();
  }
}

export const andesRepository = new AndesRepository();
