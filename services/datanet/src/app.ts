import express from 'express';
import { errorHandler, correlationMiddleware, authService } from '@bdp/shared';
import { jobsRouter } from './routes/jobs.js';

export function createDataNetApp() {
  const app = express();
  app.use(express.json());
  app.use(correlationMiddleware());

  app.use('/api/v1/jobs', jobsRouter);

  app.use(errorHandler);
  return app;
}
