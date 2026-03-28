import { Router } from 'express';
import { DatasetRegistrationSchema, ValidationError, eventBus } from '@bdp/shared';
import { dataCentralRepository } from '../repository.js';
import { searchDatasets } from '../engine/search.js';
import { getLineageGraph } from '../engine/lineage.js';

export const datasetsRouter = Router();

datasetsRouter.post('/', async (req, res, next) => {
  try {
    const { namespace, name, description, owner, schema, tags, classification } = req.body;
    if (!namespace || !name || !owner) {
      throw new ValidationError('namespace, name, and owner are required');
    }
    const dataset = dataCentralRepository.registerDataset({
      namespace, name, description: description || '', owner,
      schema: schema || {}, tags: tags || [], classification: classification || 'internal',
      freshnessIndicator: new Date().toISOString(),
    });
    await eventBus.publish('dataset.registered', 'datacentral', { datasetId: dataset.id, name: dataset.name });
    res.status(201).json(dataset);
  } catch (err) { next(err); }
});

datasetsRouter.get('/search', (req, res, next) => {
  try {
    const query = {
      query: (req.query.q as string) || '',
      filters: {
        classification: req.query.classification ? (req.query.classification as string).split(',') : undefined,
        owner: req.query.owner ? (req.query.owner as string).split(',') : undefined,
        tags: req.query.tags ? (req.query.tags as string).split(',') : undefined,
      },
      page: parseInt(req.query.page as string) || 1,
      pageSize: parseInt(req.query.pageSize as string) || 20,
    };
    res.json(searchDatasets(query));
  } catch (err) { next(err); }
});

datasetsRouter.get('/:datasetId', (req, res, next) => {
  try {
    res.json(dataCentralRepository.getDataset(req.params.datasetId));
  } catch (err) { next(err); }
});

datasetsRouter.put('/:datasetId', async (req, res, next) => {
  try {
    const actor = (req as any).subject || 'system';
    const updated = dataCentralRepository.updateDataset(req.params.datasetId, req.body, actor);
    await eventBus.publish('dataset.updated', 'datacentral', { datasetId: updated.id });
    res.json(updated);
  } catch (err) { next(err); }
});

datasetsRouter.post('/:datasetId/deprecate', async (req, res, next) => {
  try {
    const actor = (req as any).subject || 'system';
    const deprecated = dataCentralRepository.deprecateDataset(req.params.datasetId, actor);
    await eventBus.publish('dataset.deprecated', 'datacentral', { datasetId: deprecated.id });
    res.json(deprecated);
  } catch (err) { next(err); }
});

datasetsRouter.get('/lineage/:datasetId', (req, res, next) => {
  try {
    res.json(getLineageGraph(req.params.datasetId));
  } catch (err) { next(err); }
});
