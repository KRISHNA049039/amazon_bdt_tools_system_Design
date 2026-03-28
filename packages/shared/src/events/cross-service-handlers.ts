import { EventBus } from './event-bus.js';
import type { PlatformEvent } from '../types/index.js';

export interface ServiceRegistry {
  submitJobExecution?: (jobId: string, correlationId: string) => Promise<any>;
  updateCatalog?: (datasetInfo: Record<string, unknown>) => void;
  recordLineage?: (source: string, target: string, jobName: string, runId: string) => void;
  registerCatalogEntry?: (namespace: string, name: string) => void;
  triggerDownstreamTransfer?: (transferInfo: Record<string, unknown>) => Promise<any>;
}

export function wireEventHandlers(eventBus: EventBus, services: ServiceRegistry): void {
  // DJS schedule.triggered → DataNet job execution
  eventBus.subscribe('schedule.triggered', async (event: PlatformEvent) => {
    if (services.submitJobExecution) {
      const jobId = event.payload.jobId as string;
      await services.submitJobExecution(jobId, event.correlationId);
    }
  });

  // DataNet job.completed → DataCentral catalog update and lineage recording
  eventBus.subscribe('job.completed', (event: PlatformEvent) => {
    if (services.updateCatalog) {
      services.updateCatalog({
        jobId: event.payload.jobId,
        runId: event.payload.runId,
        metrics: event.payload.metrics,
      });
    }
    if (services.recordLineage) {
      const source = (event.payload.sourceDataset as string) || '';
      const target = (event.payload.targetDataset as string) || '';
      const jobName = (event.payload.jobName as string) || '';
      const runId = (event.payload.runId as string) || '';
      if (source && target) {
        services.recordLineage(source, target, jobName, runId);
      }
    }
  });

  // DataNet job.completed → EDX downstream transfer triggering
  eventBus.subscribe('job.completed', async (event: PlatformEvent) => {
    if (services.triggerDownstreamTransfer && event.payload.triggerTransfer) {
      await services.triggerDownstreamTransfer(event.payload);
    }
  });

  // Andes namespace.created → DataCentral catalog registration
  eventBus.subscribe('namespace.created', (event: PlatformEvent) => {
    if (services.registerCatalogEntry) {
      services.registerCatalogEntry(
        event.payload.name as string,
        event.payload.namespaceId as string
      );
    }
  });

  // EDX transfer.completed → DataNet downstream job submission
  eventBus.subscribe('transfer.completed', async (event: PlatformEvent) => {
    if (services.submitJobExecution && event.payload.downstreamJobId) {
      await services.submitJobExecution(
        event.payload.downstreamJobId as string,
        event.correlationId
      );
    }
  });
}
