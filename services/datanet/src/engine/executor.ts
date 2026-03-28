import { v4 as uuidv4 } from 'uuid';
import type { ExecutionRecord, Checkpoint, ExecutionMetrics } from '@bdp/shared';
import { eventBus, ValidationError } from '@bdp/shared';
import { jobRepository } from '../repository.js';

export class JobExecutor {
  async submitExecution(jobId: string, correlationId?: string): Promise<ExecutionRecord> {
    const job = jobRepository.getJob(jobId);
    const corrId = correlationId || uuidv4();
    const execution = jobRepository.createExecution(jobId, job.version || 1, corrId);

    await eventBus.publish('job.submitted', 'datanet', {
      runId: execution.runId,
      jobId,
      jobVersion: job.version,
    }, corrId);

    return execution;
  }

  async startExecution(runId: string): Promise<ExecutionRecord> {
    return jobRepository.updateExecution(runId, {
      status: 'running',
      startedAt: new Date().toISOString(),
    });
  }

  async completeExecution(
    runId: string,
    metrics: ExecutionMetrics,
    checkpoint?: Checkpoint
  ): Promise<ExecutionRecord> {
    const execution = jobRepository.getExecution(runId);
    const now = new Date().toISOString();

    const updated = jobRepository.updateExecution(runId, {
      status: 'succeeded',
      completedAt: now,
      metrics,
      checkpoint: checkpoint || execution.checkpoint,
    });

    await eventBus.publish('job.completed', 'datanet', {
      runId,
      jobId: execution.jobId,
      jobVersion: execution.jobVersion,
      metrics,
    }, execution.correlationId);

    return updated;
  }

  async failExecution(
    runId: string,
    error: { code: string; message: string; stackTrace?: string },
    metrics?: Partial<ExecutionMetrics>,
    checkpoint?: Checkpoint
  ): Promise<ExecutionRecord> {
    const execution = jobRepository.getExecution(runId);
    const now = new Date().toISOString();

    const updated = jobRepository.updateExecution(runId, {
      status: 'failed',
      completedAt: now,
      error,
      metrics: { ...execution.metrics, ...metrics },
      checkpoint: checkpoint || execution.checkpoint,
    });

    await eventBus.publish('job.failed', 'datanet', {
      runId,
      jobId: execution.jobId,
      error,
    }, execution.correlationId);

    return updated;
  }

  updateCheckpoint(runId: string, checkpoint: Checkpoint): ExecutionRecord {
    return jobRepository.updateExecution(runId, { checkpoint });
  }

  updateMetrics(runId: string, metrics: Partial<ExecutionMetrics>): ExecutionRecord {
    const execution = jobRepository.getExecution(runId);
    return jobRepository.updateExecution(runId, {
      metrics: { ...execution.metrics, ...metrics },
    });
  }
}

export const jobExecutor = new JobExecutor();
