import { Router } from 'express';
import { ScheduleSchema, ValidationError } from '@bdp/shared';
import { scheduleRepository } from '../repository.js';
import { isValidCronExpression, computeNextFireTime } from '../engine/scheduler.js';

export const schedulesRouter = Router();

schedulesRouter.post('/', (req, res, next) => {
  try {
    const parsed = ScheduleSchema.safeParse(req.body);
    if (!parsed.success) {
      throw new ValidationError('Invalid schedule', '', parsed.error.errors.map(e => ({
        field: e.path.join('.'),
        constraint: e.code,
        message: e.message,
      })));
    }
    const data = parsed.data;
    if (data.trigger.type === 'cron' && !isValidCronExpression(data.trigger.expression)) {
      throw new ValidationError('Invalid cron expression');
    }
    if (data.trigger.type === 'interval' && data.trigger.intervalMs <= 0) {
      throw new ValidationError('Interval must be positive');
    }
    const schedule = scheduleRepository.createSchedule(data);
    const nextFireTime = computeNextFireTime(schedule);
    const updated = scheduleRepository.updateSchedule(schedule.id!, { nextFireTime });
    res.status(201).json(updated);
  } catch (err) { next(err); }
});

schedulesRouter.get('/:scheduleId', (req, res, next) => {
  try {
    res.json(scheduleRepository.getSchedule(req.params.scheduleId));
  } catch (err) { next(err); }
});

schedulesRouter.put('/:scheduleId', (req, res, next) => {
  try {
    res.json(scheduleRepository.updateSchedule(req.params.scheduleId, req.body));
  } catch (err) { next(err); }
});

schedulesRouter.delete('/:scheduleId', (req, res, next) => {
  try {
    scheduleRepository.deleteSchedule(req.params.scheduleId);
    res.status(204).send();
  } catch (err) { next(err); }
});

schedulesRouter.post('/:scheduleId/pause', (req, res, next) => {
  try {
    res.json(scheduleRepository.pauseSchedule(req.params.scheduleId));
  } catch (err) { next(err); }
});

schedulesRouter.post('/:scheduleId/resume', (req, res, next) => {
  try {
    res.json(scheduleRepository.resumeSchedule(req.params.scheduleId));
  } catch (err) { next(err); }
});

schedulesRouter.get('/:scheduleId/history', (req, res, next) => {
  try {
    res.json(scheduleRepository.getTriggerHistory(req.params.scheduleId));
  } catch (err) { next(err); }
});
