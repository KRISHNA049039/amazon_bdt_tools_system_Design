import { v4 as uuidv4 } from 'uuid';
import type { JobDefinition, ExecutionRecord, ExecutionMetrics, Checkpoint, ExecutionError, CreateJobDefinition } from '@bdp/shared';
import { NotFoundError, ConflictError } from '@bdp/shared';

interface StoredJobVersion {
  id: string;
  jobId: string;
  version: number;
  type: JobDefinition['type'];
  source: JobDefinition['source'];
  destination: JobDefinition['destination'];
  transformationRules: JobDefinition['transformationRules'];
  retryPolicy: JobDefinition['retryPolicy'];
  createdAt: string;
}

export class JobRepository {
  private jobs: Map<string, JobDefinition> = new Map();
  private versions: Map<string, StoredJobVersion[]> = new Map();
  private executions: Map<string, ExecutionRecord> = new Map();

  createJob(input: CreateJobDefinition, createdBy: string): JobDefinition {
    const id = uuidv4();
    const now = new Date().toISOString();
    const job: JobDefinition = {
      id,
      name: input.name,
      version: 1,
      type: input.type,
      source: input.source,
      destination: input.destination,
      transformationRules: input.transformationRules,
      retryPolicy: input.retryPolicy,
      createdAt: now,
      updatedAt: now,
      createdBy,
    };
    this.jobs.set(id, job);

    const versionRecord: StoredJobVersion = {
      id: uuidv4(),
      jobId: id,
      version: 1,
      type: input.type,
      source: input.source,
      destination: input.destination,
      transformationRules: input.transformationRules,
      retryPolicy: input.retryPolicy,
      createdAt: now,
    };
    this.versions.set(id, [versionRecord]);
    return job;
  }

  getJob(jobId: string): JobDefinition {
    const job = this.jobs.get(jobId);
    if (!job) throw new NotFoundError(`Job not found: ${jobId}`);
    return job;
  }

  updateJob(jobId: string, input: Partial<CreateJobDefinition>): JobDefinition {
    const existing = this.getJob(jobId);
    const now = new Date().toISOString();
    const newVersion = (existing.version || 1) + 1;

    const updated: JobDefinition = {
      ...existing,
      ...input,
      version: newVersion,
      updatedAt: now,
    };
    this.jobs.set(jobId, updated);

    const versionRecord: StoredJobVersion = {
      id: uuidv4(),
      jobId,
      version: newVersion,
      type: updated.type,
      source: updated.source,
      destination: updated.destination,
      transformationRules: updated.transformationRules,
      retryPolicy: updated.retryPolicy,
      createdAt: now,
    };
    const versions = this.versions.get(jobId) || [];
    versions.push(versionRecord);
    this.versions.set(jobId, versions);

    return updated;
  }

  getJobVersions(jobId: string): StoredJobVersion[] {
    this.getJob(jobId); // ensure exists
    return this.versions.get(jobId) || [];
  }

  getJobVersion(jobId: string, version: number): StoredJobVersion {
    const versions = this.getJobVersions(jobId);
    const v = versions.find(v => v.version === version);
    if (!v) throw new NotFoundError(`Version ${version} not found for job ${jobId}`);
    return v;
  }

  createExecution(jobId: string, jobVersion: number, correlationId: string): ExecutionRecord {
    this.getJob(jobId); // ensure exists
    const record: ExecutionRecord = {
      runId: uuidv4(),
      jobId,
      jobVersion,
      status: 'pending',
      startedAt: new Date().toISOString(),
      completedAt: null,
      checkpoint: null,
      metrics: { recordsProcessed: 0, recordsFailed: 0, bytesRead: 0, bytesWritten: 0 },
      error: null,
      retryCount: 0,
      correlationId,
    };
    this.executions.set(record.runId, record);
    return record;
  }

  getExecution(runId: string): ExecutionRecord {
    const exec = this.executions.get(runId);
    if (!exec) throw new NotFoundError(`Execution not found: ${runId}`);
    return exec;
  }

  updateExecution(runId: string, updates: Partial<ExecutionRecord>): ExecutionRecord {
    const existing = this.getExecution(runId);
    const updated = { ...existing, ...updates };
    this.executions.set(runId, updated);
    return updated;
  }

  getExecutionsByJob(jobId: string): ExecutionRecord[] {
    return Array.from(this.executions.values()).filter(e => e.jobId === jobId);
  }

  getRunningExecutions(jobId: string): ExecutionRecord[] {
    return this.getExecutionsByJob(jobId).filter(
      e => e.status === 'running' || e.status === 'pending'
    );
  }

  clear(): void {
    this.jobs.clear();
    this.versions.clear();
    this.executions.clear();
  }
}

export const jobRepository = new JobRepository();
