import { describe, it, expect, beforeEach } from 'vitest';
import * as fc from 'fast-check';
import { v4 as uuidv4 } from 'uuid';
import { EventBus, wireEventHandlers } from './index.js';
import type { ServiceRegistry } from './index.js';

describe('Cross-Service Integration', () => {
  let bus: EventBus;

  beforeEach(() => {
    bus = new EventBus();
  });

  // Property 38: Cross-service catalog synchronization
  it('Property 38: Cross-service catalog synchronization', async () => {
    // Feature: business-data-platform, Property 38: Cross-service catalog synchronization
    const catalogUpdates: any[] = [];
    const catalogRegistrations: any[] = [];

    const services: ServiceRegistry = {
      updateCatalog: (info) => { catalogUpdates.push(info); },
      registerCatalogEntry: (ns, name) => { catalogRegistrations.push({ ns, name }); },
    };

    wireEventHandlers(bus, services);

    await fc.assert(
      fc.asyncProperty(
        fc.string({ minLength: 1, maxLength: 20 }),
        fc.string({ minLength: 1, maxLength: 20 }),
        async (jobId, nsName) => {
          catalogUpdates.length = 0;
          catalogRegistrations.length = 0;

          // Simulate job completion
          await bus.publish('job.completed', 'datanet', { jobId, runId: uuidv4(), metrics: {} });
          expect(catalogUpdates.length).toBe(1);
          expect(catalogUpdates[0].jobId).toBe(jobId);

          // Simulate namespace creation
          await bus.publish('namespace.created', 'andes', { name: nsName, namespaceId: uuidv4() });
          expect(catalogRegistrations.length).toBe(1);
          expect(catalogRegistrations[0].ns).toBe(nsName);
        }
      ),
      { numRuns: 100 }
    );
  });

  // Property 39: Cross-service event triggering
  it('Property 39: Cross-service event triggering', async () => {
    // Feature: business-data-platform, Property 39: Cross-service event triggering
    const jobSubmissions: any[] = [];

    const services: ServiceRegistry = {
      submitJobExecution: async (jobId, corrId) => {
        jobSubmissions.push({ jobId, corrId });
      },
    };

    wireEventHandlers(bus, services);

    await fc.assert(
      fc.asyncProperty(
        fc.string({ minLength: 1, maxLength: 20 }),
        async (downstreamJobId) => {
          jobSubmissions.length = 0;

          // Simulate transfer completion with downstream job
          await bus.publish('transfer.completed', 'edx', {
            transferId: uuidv4(),
            downstreamJobId,
          });

          expect(jobSubmissions.length).toBe(1);
          expect(jobSubmissions[0].jobId).toBe(downstreamJobId);
        }
      ),
      { numRuns: 100 }
    );
  });
});
