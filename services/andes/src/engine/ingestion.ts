import { v4 as uuidv4 } from 'uuid';
import type { IngestionResult, ValidationError as VError } from '@bdp/shared';
import { validateAgainstSchema } from '@bdp/shared';
import { andesRepository } from '../repository.js';

export function ingestBatch(
  nsId: string,
  records: Record<string, unknown>[]
): IngestionResult {
  const ns = andesRepository.getNamespace(nsId);
  const schema = andesRepository.getLatestSchema(nsId);
  const batchId = uuidv4();

  let accepted = 0;
  let rejected = 0;

  for (const record of records) {
    if (schema) {
      try {
        validateAgainstSchema(record, schema.schema);
        andesRepository.storeData(nsId, record, schema.version);
        accepted++;
      } catch (err: any) {
        rejected++;
        andesRepository.addDeadLetterEntry(nsId, {
          batchId,
          record,
          validationErrors: err.details || [{ field: '', constraint: 'schema', message: err.message, value: null }],
        });
      }
    } else {
      // No schema registered, accept all
      andesRepository.storeData(nsId, record, 0);
      accepted++;
    }
  }

  return {
    batchId,
    totalRecords: records.length,
    acceptedRecords: accepted,
    rejectedRecords: rejected,
    deadLetterCount: rejected,
    deduplicatedCount: 0,
  };
}

export function ingestStreaming(
  nsId: string,
  records: Array<{ key: string; data: Record<string, unknown> }>
): IngestionResult {
  const ns = andesRepository.getNamespace(nsId);
  const schema = andesRepository.getLatestSchema(nsId);
  const batchId = uuidv4();

  const seenKeys = new Set<string>();
  let accepted = 0;
  let rejected = 0;
  let deduplicated = 0;

  for (const { key, data } of records) {
    if (seenKeys.has(key)) {
      deduplicated++;
      continue;
    }
    seenKeys.add(key);

    if (schema) {
      try {
        validateAgainstSchema(data, schema.schema);
        andesRepository.storeData(nsId, data, schema.version);
        accepted++;
      } catch (err: any) {
        rejected++;
        andesRepository.addDeadLetterEntry(nsId, {
          batchId,
          record: data,
          validationErrors: err.details || [{ field: '', constraint: 'schema', message: err.message, value: null }],
        });
      }
    } else {
      andesRepository.storeData(nsId, data, 0);
      accepted++;
    }
  }

  return {
    batchId,
    totalRecords: records.length,
    acceptedRecords: accepted,
    rejectedRecords: rejected,
    deadLetterCount: rejected,
    deduplicatedCount: deduplicated,
  };
}
