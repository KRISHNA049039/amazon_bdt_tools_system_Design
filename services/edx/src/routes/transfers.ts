import { Router } from 'express';
import { ValidationError } from '@bdp/shared';
import { edxRepository } from '../repository.js';
import { executeTransfer, resumeTransfer } from '../engine/transfer.js';
import { exportAuditLog, generateComplianceReport } from '../engine/audit.js';

export const transfersRouter = Router();

transfersRouter.post('/', (req, res, next) => {
  try {
    const { source, destination, format, encryption, createdBy } = req.body;
    if (!source || !destination || !format || !encryption) {
      throw new ValidationError('source, destination, format, and encryption are required');
    }
    const transfer = edxRepository.createTransfer({ source, destination, format, encryption, createdBy });
    res.status(201).json(transfer);
  } catch (err) { next(err); }
});

transfersRouter.get('/:transferId', (req, res, next) => {
  try {
    res.json(edxRepository.getTransfer(req.params.transferId));
  } catch (err) { next(err); }
});

transfersRouter.post('/:transferId/resume', (req, res, next) => {
  try {
    const startChunk = resumeTransfer(req.params.transferId);
    res.json({ transferId: req.params.transferId, resumeFromChunk: startChunk });
  } catch (err) { next(err); }
});

transfersRouter.get('/:transferId/audit', (req, res, next) => {
  try {
    const transfer = edxRepository.getTransfer(req.params.transferId);
    const entries = edxRepository.queryAuditLog();
    const filtered = entries.filter(e => (e.details as any)?.transferId === req.params.transferId);
    res.json(filtered);
  } catch (err) { next(err); }
});

// Audit endpoints
transfersRouter.get('/audit', (req, res, next) => {
  try {
    const entries = edxRepository.queryAuditLog({
      startTime: req.query.startTime as string,
      endTime: req.query.endTime as string,
      actor: req.query.actor as string,
      action: req.query.action as string,
      outcome: req.query.outcome as string,
    });
    res.json(entries);
  } catch (err) { next(err); }
});

transfersRouter.post('/audit/export', (req, res, next) => {
  try {
    const exported = exportAuditLog(req.body);
    res.type('application/json').send(exported);
  } catch (err) { next(err); }
});

transfersRouter.post('/compliance/report', (req, res, next) => {
  try {
    const { startTime, endTime } = req.body;
    const report = generateComplianceReport(startTime, endTime);
    res.json(report);
  } catch (err) { next(err); }
});
