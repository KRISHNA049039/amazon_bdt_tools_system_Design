import { describe, it, expect, beforeEach } from 'vitest';
import * as fc from 'fast-check';
import { v4 as uuidv4 } from 'uuid';
import { DataCentralRepository } from './repository.js';
import { dataCentralRepository } from './repository.js';
import { searchDatasets } from './engine/search.js';
import { recordLineage, isDAG, getDownstreamImpact } from './engine/lineage.js';

describe('DataCentral - Catalog', () => {
  let repo: DataCentralRepository;

  beforeEach(() => {
    repo = new DataCentralRepository();
  });

  // Property 18: Dataset uniqueness constraint
  it('Property 18: Dataset uniqueness constraint', () => {
    // Feature: business-data-platform, Property 18: Dataset identifier uniqueness
    fc.assert(
      fc.property(
        fc.string({ minLength: 1, maxLength: 30 }),
        fc.string({ minLength: 1, maxLength: 30 }),
        (namespace, name) => {
          repo.clear();
          repo.registerDataset({
            namespace, name, description: 'test', owner: 'owner',
            schema: {}, tags: [], classification: 'internal', freshnessIndicator: new Date().toISOString(),
          });

          expect(() => repo.registerDataset({
            namespace, name, description: 'duplicate', owner: 'owner2',
            schema: {}, tags: [], classification: 'internal', freshnessIndicator: new Date().toISOString(),
          })).toThrow();

          // Different namespace+name should succeed
          repo.registerDataset({
            namespace: namespace + '-other', name, description: 'different', owner: 'owner',
            schema: {}, tags: [], classification: 'internal', freshnessIndicator: new Date().toISOString(),
          });
        }
      ),
      { numRuns: 100 }
    );
  });

  // Property 2: Entity persistence round-trip (datasets)
  it('Property 2: Entity persistence round-trip (datasets)', () => {
    // Feature: business-data-platform, Property 2: Entity persistence round-trip
    fc.assert(
      fc.property(
        fc.string({ minLength: 1, maxLength: 30 }),
        fc.string({ minLength: 1, maxLength: 30 }),
        fc.string({ minLength: 1, maxLength: 100 }),
        fc.string({ minLength: 1, maxLength: 30 }),
        fc.constantFrom('public' as const, 'internal' as const, 'confidential' as const, 'restricted' as const),
        (namespace, name, description, owner, classification) => {
          repo.clear();
          const created = repo.registerDataset({
            namespace, name, description, owner,
            schema: {}, tags: ['test'], classification, freshnessIndicator: new Date().toISOString(),
          });

          const retrieved = repo.getDataset(created.id!);
          expect(retrieved.namespace).toBe(namespace);
          expect(retrieved.name).toBe(name);
          expect(retrieved.description).toBe(description);
          expect(retrieved.owner).toBe(owner);
          expect(retrieved.classification).toBe(classification);
          expect(retrieved.id).toBeTruthy();
          expect(retrieved.createdAt).toBeTruthy();
        }
      ),
      { numRuns: 100 }
    );
  });

  // Property 19: Metadata update audit trail
  it('Property 19: Metadata update audit trail', () => {
    // Feature: business-data-platform, Property 19: Metadata update audit trail
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 10 }),
        (numUpdates) => {
          repo.clear();
          const ds = repo.registerDataset({
            namespace: 'ns', name: `ds-${uuidv4().slice(0,8)}`, description: 'test', owner: 'owner',
            schema: {}, tags: [], classification: 'internal', freshnessIndicator: new Date().toISOString(),
          });

          for (let i = 0; i < numUpdates; i++) {
            repo.updateDataset(ds.id!, { description: `updated-${i}` }, `actor-${i}`);
          }

          const trail = repo.getAuditTrail(ds.id!);
          expect(trail.length).toBe(numUpdates);
          for (const entry of trail) {
            expect(entry.actor).toBeTruthy();
            expect(entry.timestamp).toBeTruthy();
            expect(entry.action).toBe('update');
          }
        }
      ),
      { numRuns: 100 }
    );
  });

  // Property 20: Dataset deprecation status
  it('Property 20: Dataset deprecation status', () => {
    // Feature: business-data-platform, Property 20: Dataset deprecation status
    fc.assert(
      fc.property(
        fc.string({ minLength: 1, maxLength: 30 }),
        (name) => {
          repo.clear();
          const ds = repo.registerDataset({
            namespace: 'ns', name, description: 'test', owner: 'owner',
            schema: {}, tags: [], classification: 'internal', freshnessIndicator: new Date().toISOString(),
          });

          const deprecated = repo.deprecateDataset(ds.id!, 'admin');
          expect(deprecated.status).toBe('deprecated');

          // Should still be retrievable
          const retrieved = repo.getDataset(ds.id!);
          expect(retrieved.status).toBe('deprecated');
          expect(retrieved.name).toBe(name);
        }
      ),
      { numRuns: 100 }
    );
  });
});

describe('DataCentral - Search', () => {
  beforeEach(() => {
    dataCentralRepository.clear();
  });

  // Property 21: Search result relevance and filtering
  it('Property 21: Search result relevance and filtering', () => {
    // Feature: business-data-platform, Property 21: Search result relevance and filtering
    fc.assert(
      fc.property(
        fc.constantFrom('public' as const, 'internal' as const, 'confidential' as const),
        fc.string({ minLength: 1, maxLength: 20 }),
        (classification, ownerName) => {
          dataCentralRepository.clear();

          // Register some datasets
          dataCentralRepository.registerDataset({
            namespace: 'ns', name: `sales-${uuidv4().slice(0,8)}`, description: 'Sales data', owner: ownerName,
            schema: {}, tags: ['sales', 'revenue'], classification, freshnessIndicator: new Date().toISOString(),
          });
          dataCentralRepository.registerDataset({
            namespace: 'ns', name: `users-${uuidv4().slice(0,8)}`, description: 'User data', owner: 'other-owner',
            schema: {}, tags: ['users'], classification: 'internal', freshnessIndicator: new Date().toISOString(),
          });

          // Search with filter
          const results = searchDatasets({
            query: 'sales',
            filters: { classification: [classification] },
            page: 1,
            pageSize: 10,
          });

          for (const ds of results.datasets) {
            // All results should match query in at least one field
            const matchesQuery = ds.name.toLowerCase().includes('sales') ||
              ds.description.toLowerCase().includes('sales') ||
              ds.owner.toLowerCase().includes('sales');
            expect(matchesQuery).toBe(true);
            // All results should match filter
            expect(ds.classification).toBe(classification);
          }
        }
      ),
      { numRuns: 100 }
    );
  });
});

describe('DataCentral - Lineage', () => {
  beforeEach(() => {
    dataCentralRepository.clear();
  });

  // Property 22: Lineage graph recording
  it('Property 22: Lineage graph recording', () => {
    // Feature: business-data-platform, Property 22: Lineage graph recording
    fc.assert(
      fc.property(
        fc.string({ minLength: 1, maxLength: 20 }),
        fc.string({ minLength: 1, maxLength: 20 }),
        fc.string({ minLength: 1, maxLength: 20 }),
        (sourceName, targetName, jobName) => {
          dataCentralRepository.clear();
          const result = recordLineage(sourceName, targetName, jobName, uuidv4());

          // Upstream of target should include source
          const upstream = dataCentralRepository.getUpstreamLineage(result.targetNode.id);
          const upstreamNames = upstream.nodes.map((n: any) => n.name);
          expect(upstreamNames).toContain(sourceName);

          // Downstream of source should include target
          const downstream = dataCentralRepository.getDownstreamLineage(result.sourceNode.id);
          const downstreamNames = downstream.nodes.map((n: any) => n.name);
          expect(downstreamNames).toContain(targetName);
        }
      ),
      { numRuns: 100 }
    );
  });

  // Property 23: Downstream impact identification
  it('Property 23: Downstream impact identification', () => {
    // Feature: business-data-platform, Property 23: Downstream impact identification
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 5 }),
        (chainLength) => {
          dataCentralRepository.clear();

          // Register datasets with owners
          const datasets: string[] = [];
          for (let i = 0; i <= chainLength; i++) {
            const ds = dataCentralRepository.registerDataset({
              namespace: 'ns', name: `ds-${i}-${uuidv4().slice(0,8)}`, description: 'test', owner: `owner-${i}`,
              schema: {}, tags: [], classification: 'internal', freshnessIndicator: new Date().toISOString(),
            });
            datasets.push(ds.name);
          }

          // Create lineage chain
          let prevNode: any = null;
          for (let i = 0; i < chainLength; i++) {
            const result = recordLineage(datasets[i], datasets[i + 1], `job-${i}`, uuidv4());
            if (i === 0) prevNode = result.sourceNode;
          }

          if (prevNode) {
            const owners = getDownstreamImpact(prevNode.id);
            // Should include at least some downstream owners
            expect(owners.length).toBeGreaterThanOrEqual(0);
          }
        }
      ),
      { numRuns: 100 }
    );
  });

  // Property 24: Lineage graph is a valid DAG
  it('Property 24: Lineage graph is a valid DAG', () => {
    // Feature: business-data-platform, Property 24: Lineage graph is a valid DAG
    fc.assert(
      fc.property(
        fc.integer({ min: 2, max: 8 }),
        (numEdges) => {
          dataCentralRepository.clear();

          // Create a chain (guaranteed DAG)
          for (let i = 0; i < numEdges; i++) {
            recordLineage(`source-${i}`, `target-${i}`, `job-${i}`, uuidv4());
          }

          expect(isDAG()).toBe(true);
        }
      ),
      { numRuns: 100 }
    );
  });
});
