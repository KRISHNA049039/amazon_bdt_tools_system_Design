import { Router } from 'express';
import { CreateJobDefinitionSchema, ValidationError } from '@bdp/shared';
import { jobRepository } from '../repository.js';
import { jobExecutor } from '../engine/executor.js';

export const jobsRouter = Router();

jobsRouter.post('/', (req, res, next) => {
  try {
    const parsed = CreateJobDefinitionSchema.safeParse(req.body);
    if (!parsed.success) {
      throw new ValidationError('Invalid job definition', '', parsed.error.errors.map(e => ({
        field: e.path.join('.'),
        constraint: e.code,
        message: e.message,
      })));
    }
    const subject = (req as any).subject || 'system';
    const job = jobRepository.createJob(parsed.data, subject);
    res.status(201).json(job);
  } catch (err) { next(err); }
});

jobsRouter.get('/:jobId', (req, res, next) => {
  try {
    const job = jobRepository.getJob(req.params.jobId);
    res.json(job);
  } catch (err) { next(err); }
});

jobsRouter.put('/:jobId', (req, res, next) => {
  try {
    const job = jobRepository.updateJob(req.params.jobId, req.body);
    res.json(job);
  } catch (err) { next(err); }
});

jobsRouter.get('/:jobId/versions', (req, res, next) => {
  try {
    const versions = jobRepository.getJobVersions(req.params.jobId);
    res.json(versions);
  } catch (err) { next(err); }
});

jobsRouter.post('/:jobId/execute', async (req, res, next) => {
  try {
    const correlationId = (req as any).correlationId;
    const execution = await jobExecutor.submitExecution(req.params.jobId, correlationId);
    res.status(201).json(execution);
  } catch (err) { next(err); }
});

jobsRouter.get('/executions/:runId', (req, res, next) => {
  try {
    const execution = jobRepository.getExecution(req.params.runId);
    res.json(execution);
  } catch (err) { next(err); }
});

jobsRouter.post('/executions/:runId/retry', async (req, res, next) => {
  try {
    const execution = jobRepository.getExecution(req.params.runId);
    const job = jobRepository.getJob(execution.jobId);
    const retried = await jobExecutor.submitExecution(execution.jobId, execution.correlationId);
    res.status(201).json(retried);
  } catch (err) { next(err); }
});
