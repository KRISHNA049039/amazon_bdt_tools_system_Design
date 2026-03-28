import type { LineageGraph, LineageNode, LineageEdge } from '@bdp/shared';
import { dataCentralRepository } from '../repository.js';

export function recordLineage(
  sourceDatasetName: string,
  targetDatasetName: string,
  jobName: string,
  jobRunId: string | null
): { sourceNode: LineageNode; targetNode: LineageNode; jobNode: LineageNode; edges: LineageEdge[] } {
  // Get or create nodes
  let sourceNode = dataCentralRepository.findLineageNodeByName(sourceDatasetName, 'dataset');
  if (!sourceNode) {
    sourceNode = dataCentralRepository.addLineageNode({ type: 'dataset', name: sourceDatasetName, metadata: {} });
  }

  let targetNode = dataCentralRepository.findLineageNodeByName(targetDatasetName, 'dataset');
  if (!targetNode) {
    targetNode = dataCentralRepository.addLineageNode({ type: 'dataset', name: targetDatasetName, metadata: {} });
  }

  let jobNode = dataCentralRepository.findLineageNodeByName(jobName, 'job');
  if (!jobNode) {
    jobNode = dataCentralRepository.addLineageNode({ type: 'job', name: jobName, metadata: {} });
  }

  const now = new Date().toISOString();

  // source -> job -> target
  const edge1: LineageEdge = { source: sourceNode.id, target: jobNode.id, jobRunId, timestamp: now };
  const edge2: LineageEdge = { source: jobNode.id, target: targetNode.id, jobRunId, timestamp: now };

  dataCentralRepository.addLineageEdge(edge1);
  dataCentralRepository.addLineageEdge(edge2);

  return { sourceNode, targetNode, jobNode, edges: [edge1, edge2] };
}

export function getLineageGraph(datasetId: string): LineageGraph {
  const upstream = dataCentralRepository.getUpstreamLineage(datasetId);
  const downstream = dataCentralRepository.getDownstreamLineage(datasetId);

  const nodeMap = new Map<string, LineageNode>();
  for (const n of [...upstream.nodes, ...downstream.nodes]) {
    nodeMap.set(n.id, n);
  }

  const edgeSet = new Set<string>();
  const edges: LineageEdge[] = [];
  for (const e of [...upstream.edges, ...downstream.edges]) {
    const key = `${e.source}-${e.target}`;
    if (!edgeSet.has(key)) {
      edgeSet.add(key);
      edges.push(e);
    }
  }

  return {
    datasetId,
    nodes: Array.from(nodeMap.values()),
    edges,
  };
}

export function getDownstreamImpact(datasetNodeId: string): string[] {
  return dataCentralRepository.getDownstreamOwners(datasetNodeId);
}

export function isDAG(): boolean {
  const edges = dataCentralRepository.getAllLineageEdges();
  const adjacency = new Map<string, string[]>();
  const allNodes = new Set<string>();

  for (const edge of edges) {
    allNodes.add(edge.source);
    allNodes.add(edge.target);
    const adj = adjacency.get(edge.source) || [];
    adj.push(edge.target);
    adjacency.set(edge.source, adj);
  }

  // Topological sort to detect cycles
  const visited = new Set<string>();
  const inStack = new Set<string>();

  function hasCycle(node: string): boolean {
    if (inStack.has(node)) return true;
    if (visited.has(node)) return false;
    visited.add(node);
    inStack.add(node);
    for (const neighbor of adjacency.get(node) || []) {
      if (hasCycle(neighbor)) return true;
    }
    inStack.delete(node);
    return false;
  }

  for (const node of allNodes) {
    if (hasCycle(node)) return false;
  }
  return true;
}
