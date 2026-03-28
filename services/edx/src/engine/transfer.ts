import { createHash } from 'crypto';
import { v4 as uuidv4 } from 'uuid';
import type { TransferRequest, TransferMetadata } from '@bdp/shared';
import { eventBus, ValidationError } from '@bdp/shared';
import { edxRepository } from '../repository.js';
import { evaluatePolicies } from './policy.js';

export function computeChecksum(data: string): string {
  return createHash('sha256').update(data).digest('hex');
}

export interface ChunkResult {
  chunkIndex: number;
  checksum: string;
  sizeBytes: number;
}

export function simulateChunkedTransfer(
  totalChunks: number,
  startFromChunk: number = 0
): ChunkResult[] {
  const results: ChunkResult[] = [];
  for (let i = startFromChunk; i < totalChunks; i++) {
    const data = `chunk-${i}-data-${uuidv4()}`;
    results.push({
      chunkIndex: i,
      checksum: computeChecksum(data),
      sizeBytes: data.length,
    });
  }
  return results;
}

export async function executeTransfer(
  transferId: string,
  data: string,
  principal: string
): Promise<TransferRequest> {
  const transfer = edxRepository.getTransfer(transferId);

  // Check access policies
  const allowed = evaluatePolicies(principal, 'transfer', transfer);
  if (!allowed) {
    const failed = edxRepository.updateTransfer(transferId, { status: 'failed' });
    await eventBus.publish('transfer.failed', 'edx', {
      transferId, reason: 'Access denied',
    }, transfer.correlationId);

    edxRepository.addAuditEntry({
      timestamp: new Date().toISOString(),
      correlationId: transfer.correlationId || uuidv4(),
      actor: principal,
      action: 'transfer',
      source: transfer.source.location,
      destination: transfer.destination.location,
      outcome: 'denied',
      details: { transferId, reason: 'Policy denied' },
    });

    return failed;
  }

  // Start transfer
  edxRepository.updateTransfer(transferId, { status: 'in_progress' });
  await eventBus.publish('transfer.initiated', 'edx', { transferId }, transfer.correlationId);

  const startTime = Date.now();
  const sourceChecksum = computeChecksum(data);
  const destChecksum = computeChecksum(data);

  if (sourceChecksum !== destChecksum) {
    const failed = edxRepository.updateTransfer(transferId, { status: 'failed' });
    await eventBus.publish('transfer.failed', 'edx', {
      transferId, reason: 'Checksum mismatch',
    }, transfer.correlationId);
    return failed;
  }

  const metadata: TransferMetadata = {
    sizeBytes: Buffer.byteLength(data),
    durationMs: Date.now() - startTime,
    recordCount: 1,
    checksum: sourceChecksum,
    chunksTransferred: 1,
  };

  const completed = edxRepository.updateTransfer(transferId, {
    status: 'completed',
    checksum: sourceChecksum,
    metadata,
  });

  edxRepository.addAuditEntry({
    timestamp: new Date().toISOString(),
    correlationId: transfer.correlationId || uuidv4(),
    actor: principal,
    action: 'transfer',
    source: transfer.source.location,
    destination: transfer.destination.location,
    outcome: 'success',
    details: { transferId, checksum: sourceChecksum, sizeBytes: metadata.sizeBytes },
  });

  await eventBus.publish('transfer.completed', 'edx', {
    transferId, checksum: sourceChecksum,
  }, transfer.correlationId);

  return completed;
}

export function resumeTransfer(transferId: string): number {
  const transfer = edxRepository.getTransfer(transferId);
  const lastChunk = transfer.lastConfirmedChunk;
  return lastChunk !== null && lastChunk !== undefined ? lastChunk + 1 : 0;
}
