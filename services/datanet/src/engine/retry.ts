import type { RetryPolicy, ExecutionRecord, Checkpoint } from '@bdp/shared';
import { eventBus } from '@bdp/shared';
import { jobRepository } from '../repository.js';
import { jobExecutor } from './executor.js';

export function computeDelay(policy: RetryPolicy, attempt: number): number {
  let delay: number;
  switch (policy.backoffStrategy) {
    case 'fixed':
      delay = policy.baseDelayMs;
      break;
    case 'exponential':
      delay = policy.baseDelayMs * Math.pow(2, attempt);
      break;
    case 'linear':
      delay = policy.baseDelayMs * (attempt + 1);
      break;
    default:
      delay = policy.baseDelayMs;
  }
  return Math.min(delay, policy.maxDelayMs);
}

export function isRetryableError(policy: RetryPolicy, errorCode: string): boolean {
  if (policy.retryableErrors.length === 0) return true;
  return policy.retryableErrors.includes(errorCode);
}

export class RetryEngine {
  async retryExecution(
    runId: string,
    policy: RetryPolicy,
    errorCode: string
  ): Promise<ExecutionRecord | null> {
    const execution = jobRepository.getExecution(runId);

    if (!isRetryableError(policy, errorCode)) {
      return null;
    }

    if (execution.retryCount >= policy.maxRetries) {
      return null;
    }

    const newRetryCount = execution.retryCount + 1;

    // Mark as retrying
    jobRepository.updateExecution(runId, {
      status: 'retrying',
      retryCount: newRetryCount,
    });

    await eventBus.publish('job.retrying', 'datanet', {
      runId,
      jobId: execution.jobId,
      retryCount: newRetryCount,
      checkpoint: execution.checkpoint,
    }, execution.correlationId);

    // Create new execution that resumes from checkpoint
    const newExecution = jobRepository.createExecution(
      execution.jobId,
      execution.jobVersion,
      execution.correlationId || ''
    );

    // If there's a checkpoint, set it on the new execution
    if (execution.checkpoint) {
      jobRepository.updateExecution(newExecution.runId, {
        checkpoint: execution.checkpoint,
        retryCount: newRetryCount,
      });
    } else {
      jobRepository.updateExecution(newExecution.runId, {
        retryCount: newRetryCount,
      });
    }

    return jobRepository.getExecution(newExecution.runId);
  }

  simulateRetryLoop(
    policy: RetryPolicy,
    errorCode: string,
    alwaysFails: boolean = true
  ): { finalStatus: string; totalRetries: number; delays: number[] } {
    const delays: number[] = [];
    let retries = 0;

    if (!isRetryableError(policy, errorCode)) {
      return { finalStatus: 'failed', totalRetries: 0, delays };
    }

    while (retries < policy.maxRetries) {
      delays.push(computeDelay(policy, retries));
      retries++;
      if (!alwaysFails) break;
    }

    return {
      finalStatus: alwaysFails ? 'failed' : 'succeeded',
      totalRetries: retries,
      delays,
    };
  }
}

export const retryEngine = new RetryEngine();
