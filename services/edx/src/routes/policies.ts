import { Router } from 'express';
import { ValidationError } from '@bdp/shared';
import { edxRepository } from '../repository.js';

export const policiesRouter = Router();

policiesRouter.post('/', (req, res, next) => {
  try {
    const { name, principals, operations, dataScope, timeWindow, expiresAt } = req.body;
    if (!name || !principals || !operations || !dataScope) {
      throw new ValidationError('name, principals, operations, and dataScope are required');
    }
    const policy = edxRepository.createPolicy({
      name, principals, operations, dataScope,
      timeWindow: timeWindow || null,
      expiresAt: expiresAt || null,
    });
    res.status(201).json(policy);
  } catch (err) { next(err); }
});

policiesRouter.get('/:policyId', (req, res, next) => {
  try {
    res.json(edxRepository.getPolicy(req.params.policyId));
  } catch (err) { next(err); }
});

policiesRouter.put('/:policyId', (req, res, next) => {
  try {
    res.json(edxRepository.updatePolicy(req.params.policyId, req.body));
  } catch (err) { next(err); }
});

policiesRouter.delete('/:policyId', (req, res, next) => {
  try {
    edxRepository.deletePolicy(req.params.policyId);
    res.status(204).send();
  } catch (err) { next(err); }
});
