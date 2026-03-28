import { v4 as uuidv4 } from 'uuid';
import type { DatasetRegistration, AuditEntry, LineageNode, LineageEdge } from '@bdp/shared';
import { NotFoundError, ConflictError } from '@bdp/shared';

export class DataCentralRepository {
  private datasets: Map<string, DatasetRegistration> = new Map();
  private auditTrails: Map<string, AuditEntry[]> = new Map();
  private lineageNodes: Map<string, LineageNode> = new Map();
  private lineageEdges: LineageEdge[] = [];

  registerDataset(input: Omit<DatasetRegistration, 'id' | 'createdAt' | 'updatedAt' | 'status' | 'auditTrail'>): DatasetRegistration {
    // Check uniqueness
    for (const ds of this.datasets.values()) {
      if (ds.namespace === input.namespace && ds.name === input.name) {
        throw new ConflictError(`Dataset '${input.namespace}/${input.name}' already exists`);
      }
    }
    const id = uuidv4();
    const now = new Date().toISOString();
    const dataset: DatasetRegistration = {
      id,
      ...input,
      status: 'active',
      createdAt: now,
      updatedAt: now,
      auditTrail: [],
    };
    this.datasets.set(id, dataset);
    this.auditTrails.set(id, []);
    return dataset;
  }

  getDataset(id: string): DatasetRegistration {
    const ds = this.datasets.get(id);
    if (!ds) throw new NotFoundError(`Dataset not found: ${id}`);
    return { ...ds, auditTrail: this.auditTrails.get(id) || [] };
  }

  updateDataset(id: string, updates: Partial<DatasetRegistration>, actor: string): DatasetRegistration {
    const existing = this.getDataset(id);
    const now = new Date().toISOString();

    const auditEntry: AuditEntry = {
      timestamp: now,
      actor,
      action: 'update',
      previousValue: { ...existing, auditTrail: undefined } as any,
      newValue: updates as any,
    };

    const trail = this.auditTrails.get(id) || [];
    trail.push(auditEntry);
    this.auditTrails.set(id, trail);

    const updated: DatasetRegistration = {
      ...existing,
      ...updates,
      updatedAt: now,
      auditTrail: trail,
    };
    this.datasets.set(id, updated);
    return updated;
  }

  deprecateDataset(id: string, actor: string): DatasetRegistration {
    return this.updateDataset(id, { status: 'deprecated' }, actor);
  }

  getAllDatasets(): DatasetRegistration[] {
    return Array.from(this.datasets.values()).map(ds => ({
      ...ds,
      auditTrail: this.auditTrails.get(ds.id!) || [],
    }));
  }

  getAuditTrail(datasetId: string): AuditEntry[] {
    return this.auditTrails.get(datasetId) || [];
  }

  // Lineage methods
  addLineageNode(node: Omit<LineageNode, 'id'>): LineageNode {
    const id = uuidv4();
    const full: LineageNode = { id, ...node };
    this.lineageNodes.set(id, full);
    return full;
  }

  getLineageNode(id: string): LineageNode {
    const node = this.lineageNodes.get(id);
    if (!node) throw new NotFoundError(`Lineage node not found: ${id}`);
    return node;
  }

  findLineageNodeByName(name: string, type: 'dataset' | 'job'): LineageNode | undefined {
    return Array.from(this.lineageNodes.values()).find(n => n.name === name && n.type === type);
  }

  addLineageEdge(edge: LineageEdge): LineageEdge {
    // DAG validation: check for cycles
    if (this.wouldCreateCycle(edge.source, edge.target)) {
      throw new ConflictError('Adding this edge would create a cycle in the lineage graph');
    }
    this.lineageEdges.push(edge);
    return edge;
  }

  private wouldCreateCycle(source: string, target: string): boolean {
    // Check if target can reach source (which would mean adding source->target creates a cycle)
    const visited = new Set<string>();
    const queue = [target];
    while (queue.length > 0) {
      const current = queue.shift()!;
      if (current === source) return true;
      if (visited.has(current)) continue;
      visited.add(current);
      for (const edge of this.lineageEdges) {
        if (edge.source === current) {
          queue.push(edge.target);
        }
      }
    }
    return false;
  }

  getUpstreamLineage(nodeId: string): { nodes: LineageNode[]; edges: LineageEdge[] } {
    const nodes = new Map<string, LineageNode>();
    const edges: LineageEdge[] = [];
    const queue = [nodeId];
    const visited = new Set<string>();

    while (queue.length > 0) {
      const current = queue.shift()!;
      if (visited.has(current)) continue;
      visited.add(current);

      const node = this.lineageNodes.get(current);
      if (node) nodes.set(current, node);

      for (const edge of this.lineageEdges) {
        if (edge.target === current) {
          edges.push(edge);
          queue.push(edge.source);
        }
      }
    }

    return { nodes: Array.from(nodes.values()), edges };
  }

  getDownstreamLineage(nodeId: string): { nodes: LineageNode[]; edges: LineageEdge[] } {
    const nodes = new Map<string, LineageNode>();
    const edges: LineageEdge[] = [];
    const queue = [nodeId];
    const visited = new Set<string>();

    while (queue.length > 0) {
      const current = queue.shift()!;
      if (visited.has(current)) continue;
      visited.add(current);

      const node = this.lineageNodes.get(current);
      if (node) nodes.set(current, node);

      for (const edge of this.lineageEdges) {
        if (edge.source === current) {
          edges.push(edge);
          queue.push(edge.target);
        }
      }
    }

    return { nodes: Array.from(nodes.values()), edges };
  }

  getDownstreamOwners(nodeId: string): string[] {
    const downstream = this.getDownstreamLineage(nodeId);
    const owners = new Set<string>();
    for (const node of downstream.nodes) {
      if (node.type === 'dataset') {
        // Find the dataset registration for this node
        for (const ds of this.datasets.values()) {
          if (ds.name === node.name || ds.id === node.id) {
            owners.add(ds.owner);
          }
        }
      }
    }
    return Array.from(owners);
  }

  getAllLineageEdges(): LineageEdge[] {
    return [...this.lineageEdges];
  }

  clear(): void {
    this.datasets.clear();
    this.auditTrails.clear();
    this.lineageNodes.clear();
    this.lineageEdges = [];
  }
}

export const dataCentralRepository = new DataCentralRepository();
