import { Router } from 'express';
import { ValidationError, eventBus, schemaRegistry } from '@bdp/shared';
import { andesRepository } from '../repository.js';
import { ingestBatch, ingestStreaming } from '../engine/ingestion.js';

export const namespacesRouter = Router();

namespacesRouter.post('/', async (req, res, next) => {
  try {
    const { name, description, owner } = req.body;
    if (!name || !description || !owner) {
      throw new ValidationError('name, description, and owner are required');
    }
    const ns = andesRepository.createNamespace({ name, description, owner });
    await eventBus.publish('namespace.created', 'andes', { namespaceId: ns.id, name: ns.name });
    res.status(201).json(ns);
  } catch (err) { next(err); }
});

namespacesRouter.get('/:nsId', (req, res, next) => {
  try {
    res.json(andesRepository.getNamespace(req.params.nsId));
  } catch (err) { next(err); }
});

namespacesRouter.post('/:nsId/schemas', async (req, res, next) => {
  try {
    const { schema, compatibilityMode, createdBy } = req.body;
    if (!schema) throw new ValidationError('schema is required');

    const nsId = req.params.nsId;
    const existing = andesRepository.getSchemaVersions(nsId);
    const mode = compatibilityMode || 'backward';

    if (existing.length > 0 && mode !== 'none') {
      const latest = existing[existing.length - 1];
      const compatible = schemaRegistry.checkCompatibility(latest.schema, schema, mode);
      if (!compatible) {
        throw new ValidationError(`Schema is not ${mode}-compatible`);
      }
    }

    const sv = andesRepository.registerSchema(nsId, schema, mode, createdBy || 'system');
    await eventBus.publish('schema.registered', 'andes', { namespaceId: nsId, version: sv.version });
    res.status(201).json(sv);
  } catch (err) { next(err); }
});

namespacesRouter.get('/:nsId/schemas/:version', (req, res, next) => {
  try {
    res.json(andesRepository.getSchemaVersion(req.params.nsId, parseInt(req.params.version)));
  } catch (err) { next(err); }
});

namespacesRouter.post('/:nsId/data', (req, res, next) => {
  try {
    const records = req.body.records || [];
    const result = ingestBatch(req.params.nsId, records);
    res.status(201).json(result);
  } catch (err) { next(err); }
});

namespacesRouter.post('/:nsId/stream', (req, res, next) => {
  try {
    const records = req.body.records || [];
    const result = ingestStreaming(req.params.nsId, records);
    res.status(201).json(result);
  } catch (err) { next(err); }
});

namespacesRouter.get('/:nsId/data', (req, res, next) => {
  try {
    const version = req.query.version ? parseInt(req.query.version as string) : undefined;
    res.json(andesRepository.readData(req.params.nsId, version));
  } catch (err) { next(err); }
});

namespacesRouter.put('/:nsId/retention', (req, res, next) => {
  try {
    const { retentionDays, action, legalHold } = req.body;
    const policy = andesRepository.setRetentionPolicy(req.params.nsId, { retentionDays, action, legalHold });
    res.json(policy);
  } catch (err) { next(err); }
});

namespacesRouter.get('/:nsId/dlq', (req, res, next) => {
  try {
    res.json(andesRepository.getDeadLetterEntries(req.params.nsId));
  } catch (err) { next(err); }
});
